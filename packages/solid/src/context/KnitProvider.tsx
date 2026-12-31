import {
  type KnitAutoTagResolver,
  type KnitCapability,
  type KnitClient,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
  type KnitSiteConfig,
  type KnitSpace,
  KnitStore,
  type KnitStoreState,
  type KnitTokenStorage,
  type LoginPopupOptions,
  knitCapabilitiesOf,
} from "@webbel/knit-core";
import {
  DEFAULT_KNIT_LOCALE,
  DEFAULT_KNIT_MESSAGES,
  type KnitMessages,
  type KnitMessagesInput,
  resolveKnitMessages,
} from "@webbel/knit-ui-shared";
import {
  ModerationSignal,
  OwnerPanelHosts,
  SpacesCache,
  SubscriptionsCache,
  sessionKeyOf,
} from "@webbel/knit-ui-shared/internal";
import {
  type Accessor,
  type Component,
  type JSX,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
  untrack,
  useContext,
} from "solid-js";
import type { KnitMarkdownComponents } from "../components/KnitMarkdown";
import type { KnitMarkdownEditorProps } from "../editor/types";
import { type MaybeAccessor, readThrough, resolveAccessor } from "../utils/accessor";

const OWNER_PANEL_TABS = ["settings", "moderation", "notifications", "members", "export"] as const;

/** Owner panel tab */
export type KnitOwnerPanelTab = (typeof OWNER_PANEL_TABS)[number];

/**
 * Open/close state of the owner panel. `isOpen` and `tab` are getters: read them inside JSX,
 * effects or memos, and do not destructure the object.
 */
export interface KnitOwnerPanelControls {
  readonly isOpen: boolean;
  readonly tab: KnitOwnerPanelTab;
  /** Open the panel (opens on the given tab if one is passed) */
  open: (tab?: KnitOwnerPanelTab) => void;
  close: () => void;
  setTab: (tab: KnitOwnerPanelTab) => void;
}

/** Whether the server-rendered default styles were already emitted for this Provider */
interface SsrInjectedFlag {
  value: boolean;
}

interface KnitContextValue {
  store: KnitStore;
  /** Reactive view of the store state (getter properties) */
  state: KnitStoreState;
  spacesCache: SpacesCache;
  subscriptionsCache: SubscriptionsCache;
  moderationSignal: ModerationSignal;
  ownerPanelHosts: OwnerPanelHosts;
  ownerPanel: KnitOwnerPanelControls;
  notifyAuthChange: () => void;
  markdownComponents: Accessor<KnitMarkdownComponents | undefined>;
  markdownEditor: Accessor<Component<KnitMarkdownEditorProps> | undefined>;
  resolveAutoTags: Accessor<KnitAutoTagResolver | undefined>;
  /** Reactive view of the merged messages (getter properties with the same keys as `KnitMessages`) */
  messages: KnitMessages;
  locale: Accessor<string>;
  /** Has a value only when `locale` is set explicitly (used for the login popup language) */
  explicitLocale: Accessor<string | undefined>;
  serviceWorkerPath: Accessor<string | undefined>;
  injectStyles: Accessor<boolean>;
  styleNonce: Accessor<string | undefined>;
  ssrInjected: SsrInjectedFlag;
  ssrEditorInjected: SsrInjectedFlag;
  capabilities: Accessor<KnitCapability[]>;
}

const KnitContext = createContext<KnitContextValue>();

/** Color scheme of the Knit UI. "auto" follows the site's own markers and the system setting */
export type KnitTheme = "light" | "dark" | "auto";

export interface KnitProviderProps {
  /** Publishable site key (pk_...) */
  publishableKey: string;
  /** Base URL of the Knit API / auth server (e.g. "https://api.knit.webbel.net") */
  apiUrl: string;
  /** Set only when the auth server URL differs from apiUrl */
  authBaseUrl?: string;
  /** BFF endpoint prefix (e.g. "/api/knit"). BFF + HttpOnly cookie mode when set, Direct mode otherwise */
  bffBasePath?: string;
  /** Where to store the session token in Direct mode */
  tokenStorage?: KnitTokenStorage | null;
  /**
   * Set to pass in the KnitClient used for requests (e.g. a client with a replaced `fetchImpl`).
   * When set, it takes precedence over `bffBasePath` / `tokenStorage`. Session expiry is handled by the passed client's `onSessionExpired`.
   * The store is created once when the Provider is created (as are `publishableKey`, `apiUrl`,
   * `authBaseUrl`, `bffBasePath`, `tokenStorage` and `initialData`), so changing them afterwards has no effect.
   */
  client?: KnitClient;
  initialData?: KnitSiteBootstrapResponse | null;
  onAuthChange?: () => void;
  /** Customizes Markdown elements rendered by `KnitMarkdown` */
  markdownComponents?: KnitMarkdownComponents;
  /** Replaces the Markdown editor component rendered by `Composer.Editor` */
  markdownEditor?: Component<KnitMarkdownEditorProps>;
  /** Custom function that derives auto tags from post bodies, etc. */
  resolveAutoTags?: KnitAutoTagResolver;
  /**
   * UI and error text. Pass a partial override (unset keys keep the English defaults), or several
   * laid over each other in order, later ones winning: a language pack, then your site's own
   * wording (`[KNIT_MESSAGES_JA, siteMessages]`).
   */
  messages?: KnitMessagesInput;
  /**
   * Locale used for date formatting, etc. (default: "en-US").
   * When set, it is also used as the login popup language (otherwise the popup follows the reader's browser language).
   */
  locale?: string;
  /**
   * Whether to inject the tier-2 standard UI styles automatically as <style data-knit-styles> (default: true).
   * Recommended `false` for strict-CSP sites that import `@webbel/knit-solid/styles.css` manually, and for sites with fully custom CSS.
   */
  injectStyles?: boolean;
  /**
   * Pins the color scheme of everything inside the Provider (default: "auto").
   * "auto" follows `class="dark"` / `data-knit-theme` on the page and the system setting.
   * Use "light" for a site that has no dark mode, so posts do not turn dark alone when the system is dark.
   */
  theme?: KnitTheme;
  /** Nonce added to the auto-injected <style> in strict CSP (style-src 'nonce-...') environments */
  styleNonce?: string;
  /**
   * Path to the Service Worker file placed on the host site (e.g. "/knit-sw.js").
   * Web Push options are shown only when this prop is provided.
   */
  serviceWorkerPath?: string;
  children?: JSX.Element;
}

/** A signal that follows an external store through `subscribe`, unsubscribing on cleanup */
function createSubscribedSignal<T>(
  subscribe: (listener: () => void) => () => void,
  getSnapshot: () => T,
): Accessor<T> {
  // `equals: false` because a store may hand out the same object after mutating it
  const [value, setValue] = createSignal<T>(getSnapshot(), { equals: false });
  onCleanup(subscribe(() => setValue(() => getSnapshot())));
  return value;
}

/** Whether two `messages` props are the same object, or arrays with the same items */
function sameLayers(a: KnitMessagesInput | undefined, b: KnitMessagesInput | undefined): boolean {
  if (a === b) return true;
  return (
    Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])
  );
}

export function KnitProvider(props: KnitProviderProps) {
  // The store is created once, from the initial props
  const store = untrack(
    () =>
      new KnitStore({
        publishableKey: props.publishableKey,
        apiUrl: props.apiUrl,
        authBaseUrl: props.authBaseUrl,
        bffBasePath: props.bffBasePath,
        tokenStorage: props.tokenStorage,
        client: props.client,
        initialData: props.initialData,
      }),
  );
  const hadInitialData = untrack(() => Boolean(props.initialData));

  const spacesCache = new SpacesCache(store.client);
  const subscriptionsCache = new SubscriptionsCache(store.client);
  const moderationSignal = new ModerationSignal();

  // The space list and subscriptions depend on the viewer (non-members do not get members-only spaces). Reset on login and logout
  // The key is the same as useOnSessionChange (user, block, admin permission). Reset when only permissions change too.
  // Synced straight from the store subscription (not through a signal) so the caches are already
  // reset when any other listener of the same store change runs.
  // This must subscribe BEFORE createSubscribedSignal: Solid effects run synchronously on signal
  // writes, so a later reset would wipe what an effect (e.g. ensureLoaded) just requested
  const currentSessionKey = () => {
    const user = store.getState().user;
    return sessionKeyOf(user, Boolean(user?.canManageSite));
  };
  let previousSessionKey = currentSessionKey();
  const syncSessionCaches = () => {
    const nextKey = currentSessionKey();
    if (previousSessionKey === nextKey) return;
    previousSessionKey = nextKey;
    spacesCache.reset();
    subscriptionsCache.reset();
  };
  onCleanup(store.subscribe(syncSessionCaches));

  const state = createSubscribedSignal(store.subscribe, store.getState);
  const stateView = readThrough(state, store.getState());

  // The Provider holds the owner panel's open/close state, so a button outside the toolbar can open the same panel
  const [panelState, setPanelState] = createSignal<{ isOpen: boolean; tab: KnitOwnerPanelTab }>({
    isOpen: false,
    tab: "settings",
  });
  const ownerPanel: KnitOwnerPanelControls = {
    get isOpen() {
      return panelState().isOpen;
    },
    get tab() {
      return panelState().tab;
    },
    // Ignore unknown values, e.g. when an event is passed as in `onClick={open}`
    open: (tab) =>
      setPanelState((prev) => ({
        isOpen: true,
        tab: tab && OWNER_PANEL_TABS.includes(tab) ? tab : prev.tab,
      })),
    close: () => setPanelState((prev) => ({ ...prev, isOpen: false })),
    setTab: (tab) => setPanelState((prev) => ({ ...prev, tab })),
  };

  // Close when the part that renders the panel is gone from the page (so it does not open by itself when placed again)
  const ownerPanelHosts = new OwnerPanelHosts(() =>
    setPanelState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev)),
  );

  const notifyAuthChange = () => {
    props.onAuthChange?.();
  };

  onMount(() => {
    syncSessionCaches();
    if (!hadInitialData) void store.refresh();
  });

  const explicitLocale = createMemo(() => props.locale);
  const locale = createMemo(() => props.locale ?? DEFAULT_KNIT_LOCALE);
  // An inline `[KNIT_MESSAGES_JA, siteMessages]` is a new array whenever the prop is re-evaluated:
  // keep the previous one while its layers stay the same, so the resolved messages do not recompute
  const stableMessages = createMemo(() => props.messages, undefined, { equals: sameLayers });
  const messages = createMemo(() => resolveKnitMessages(stableMessages()));

  const contextValue: KnitContextValue = {
    store,
    state: stateView,
    spacesCache,
    subscriptionsCache,
    moderationSignal,
    ownerPanelHosts,
    ownerPanel,
    notifyAuthChange,
    markdownComponents: () => props.markdownComponents,
    markdownEditor: () => props.markdownEditor,
    resolveAutoTags: () => props.resolveAutoTags,
    messages: readThrough(messages, DEFAULT_KNIT_MESSAGES),
    locale,
    explicitLocale,
    serviceWorkerPath: () => props.serviceWorkerPath,
    injectStyles: () => props.injectStyles ?? true,
    styleNonce: () => props.styleNonce,
    ssrInjected: { value: false },
    ssrEditorInjected: { value: false },
    capabilities: createMemo(() => knitCapabilitiesOf(state().user)),
  };

  // `display: contents` keeps the wrapper out of the layout. It is always rendered so changing `theme` does not remount the children
  return (
    <KnitContext.Provider value={contextValue}>
      <div
        data-knit-theme={(props.theme ?? "auto") === "auto" ? undefined : props.theme}
        style={{ display: "contents" }}
      >
        {props.children}
      </div>
    </KnitContext.Provider>
  );
}

function useKnitContext(): KnitContextValue {
  const ctx = useContext(KnitContext);
  if (!ctx) {
    throw new Error("Knit hooks must be used within a <KnitProvider>.");
  }
  return ctx;
}

/** Style settings that do not crash when a tier-2 component is used alone outside the Provider */
export function useOptionalKnitStyleConfig(): {
  injectStyles: Accessor<boolean>;
  styleNonce: Accessor<string | undefined>;
  /** Null outside a Provider (the server then cannot deduplicate the injected styles) */
  ssrInjected: SsrInjectedFlag | null;
  ssrEditorInjected: SsrInjectedFlag | null;
} {
  const ctx = useContext(KnitContext);
  if (!ctx) {
    return {
      injectStyles: () => true,
      styleNonce: () => undefined,
      ssrInjected: null,
      ssrEditorInjected: null,
    };
  }
  return {
    injectStyles: ctx.injectStyles,
    styleNonce: ctx.styleNonce,
    ssrInjected: ctx.ssrInjected,
    ssrEditorInjected: ctx.ssrEditorInjected,
  };
}

/**
 * The Service Worker path configured on KnitProvider (an accessor: call it to read).
 * `undefined` when Web Push is not opted in, and outside the Provider.
 */
export function useKnitServiceWorkerPath(): Accessor<string | undefined> {
  const ctx = useContext(KnitContext);
  return ctx?.serviceWorkerPath ?? (() => undefined);
}

/** The shared subscriptions cache */
export function useKnitSubscriptionsCache(): SubscriptionsCache {
  return useKnitContext().subscriptionsCache;
}

/** The shared subscriptions cache (null outside KnitProvider) */
export function useOptionalKnitSubscriptionsCache(): SubscriptionsCache | null {
  return useContext(KnitContext)?.subscriptionsCache ?? null;
}

/** The `KnitClient` of the Provider's store. It never changes after the Provider is created */
export function useKnitClient(): KnitClient {
  return useKnitContext().store.client;
}

/**
 * The customization props of the Provider. A getter object: read `markdownComponents`,
 * `markdownEditor` and `resolveAutoTags` where they are used (they follow the Provider's props).
 * Do not destructure it.
 */
export function useKnitCustomization(): {
  readonly markdownComponents: KnitMarkdownComponents | undefined;
  readonly markdownEditor: Component<KnitMarkdownEditorProps> | undefined;
  readonly resolveAutoTags: KnitAutoTagResolver | undefined;
} {
  const ctx = useKnitContext();
  return {
    get markdownComponents() {
      return ctx.markdownComponents();
    },
    get markdownEditor() {
      return ctx.markdownEditor();
    },
    get resolveAutoTags() {
      return ctx.resolveAutoTags();
    },
  };
}

/**
 * The merged UI and error text. Falls back safely to the default dictionary outside the Provider.
 * Unlike the scalar hooks, this returns an object with the same keys as `KnitMessages` whose
 * properties are getters, so `messages.errors.x` reads like React and follows Provider changes
 * when read inside JSX, effects or memos. Do not destructure it.
 */
export function useKnitMessages(): KnitMessages {
  const ctx = useContext(KnitContext);
  return ctx?.messages ?? DEFAULT_KNIT_MESSAGES;
}

/**
 * The locale (an accessor: call it to read, `locale()`). Falls back safely to the default locale
 * outside the Provider.
 */
export function useKnitLocale(): Accessor<string> {
  const ctx = useContext(KnitContext);
  return ctx?.locale ?? (() => DEFAULT_KNIT_LOCALE);
}

/** The store state as an object with getter properties. Do not destructure it. */
export function useKnitState(): KnitStoreState {
  return useKnitContext().state;
}

/**
 * Session of the viewer. A getter object with the same fields as React's `useKnitSession`:
 * read the fields inside JSX, effects or memos, and do not destructure it.
 */
export function useKnitSession(): {
  readonly user: KnitSessionUser | null;
  readonly role: KnitStoreState["role"];
  readonly isAuthenticated: boolean;
  readonly isOwner: boolean;
  /** What the signed-in user can do on this site (plan and block applied). Empty for readers */
  readonly capabilities: KnitCapability[];
  /** Whether the signed-in user has the capability. Prefer this over checking the role name */
  can: (capability: KnitCapability) => boolean;
  /** Site admin (the owner, and editors where the plan allows). Used for approval, moderation and settings actions */
  readonly canManageSite: boolean;
  readonly isLoading: boolean;
  readonly isAuthenticating: boolean;
  /** Developer-facing English message. When showing it on screen, translate errorCode with messages.errorCodes */
  readonly error: string | null;
  readonly errorCode: string | null;
} {
  const ctx = useKnitContext();
  const state = ctx.state;
  const capabilities = ctx.capabilities;
  return {
    get user() {
      return state.user;
    },
    get role() {
      return state.role;
    },
    get isAuthenticated() {
      return Boolean(state.user);
    },
    get isOwner() {
      return state.role === "owner";
    },
    get capabilities() {
      return capabilities();
    },
    can: (capability) => capabilities().includes(capability),
    get canManageSite() {
      return Boolean(state.user?.canManageSite);
    },
    get isLoading() {
      return state.isLoading;
    },
    get isAuthenticating() {
      return state.isAuthenticating;
    },
    get error() {
      return state.error;
    },
    get errorCode() {
      return state.errorCode;
    },
  };
}

/** The site config (null until loaded) as an accessor: call it to read, `site()`. */
export function useKnitSite(): Accessor<KnitSiteConfig | null> {
  const state = useKnitState();
  return () => state.site;
}

/** Login, logout and related actions. Plain functions (nothing reactive), so destructuring is fine here. */
export function useKnitAuth(): {
  login: (options?: LoginPopupOptions) => Promise<KnitSessionUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<KnitSiteBootstrapResponse | null>;
  setSessionUser: (user: KnitSessionUser | null) => void;
  deleteAccount: () => Promise<void>;
} {
  const { store, notifyAuthChange, explicitLocale } = useKnitContext();

  return {
    login: async (options) => {
      // Prefer the caller's options.locale, otherwise use the locale given explicitly to KnitProvider
      const locale = options?.locale ?? explicitLocale();
      const user = await store.loginWithPopup(locale ? { ...options, locale } : options);
      notifyAuthChange();
      return user;
    },
    logout: async () => {
      await store.logout();
      notifyAuthChange();
    },
    refresh: () => store.refresh(),
    setSessionUser: (user) => {
      store.setSessionUser(user);
    },
    deleteAccount: async () => {
      await store.deleteMyAccount();
      notifyAuthChange();
    },
  };
}

/**
 * Settings of the spaces the viewer can read (key, name, post shape, default reply policy, reply depth). Fetched once per Provider.
 * `spaces` is null before fetching and on failure. A getter object: read `spaces` inside JSX,
 * effects or memos, and do not destructure it. `options` may be an accessor.
 */
export function useKnitSpaces(options: MaybeAccessor<{ enabled?: boolean }> = {}): {
  readonly spaces: KnitSpace[] | null;
  getSpace: (key: string | null | undefined) => KnitSpace | null;
  reload: () => Promise<void>;
  upsertSpace: (space: KnitSpace) => void;
} {
  const { spacesCache } = useKnitContext();
  const spaces = createSubscribedSignal(spacesCache.subscribe, spacesCache.getSnapshot);
  createEffect(() => {
    if (resolveAccessor(options).enabled ?? true) spacesCache.ensureLoaded();
  });
  return {
    get spaces() {
      return spaces();
    },
    getSpace: (key) => (key ? (spaces()?.find((s) => s.key === key) ?? null) : null),
    reload: () => spacesCache.reload(),
    upsertSpace: (space) => spacesCache.upsert(space),
  };
}

/**
 * Open/close of the owner panel (`KnitOwnerPanel`). Opens the single modal on the page from anywhere.
 * Calling `open()` from your own button opens the same panel as the toolbar's ⚙.
 * A getter object: do not destructure `isOpen` / `tab`.
 */
export function useKnitOwnerPanel(): KnitOwnerPanelControls {
  return useKnitContext().ownerPanel;
}

/**
 * Version that advances on every approval, rejection, report handling, block or reply deletion. Comment sections, lists and counts refetch when it changes.
 * `notify` reports a change and returns the new version. A getter object: read `version` inside
 * effects or memos, and do not destructure it.
 */
export function useKnitModerationSignal(): { readonly version: number; notify: () => number } {
  const { moderationSignal } = useKnitContext();
  const version = createSubscribedSignal(moderationSignal.subscribe, moderationSignal.getSnapshot);
  return {
    get version() {
      return version();
    },
    notify: moderationSignal.notify,
  };
}

/**
 * Whether this part is the one that renders among the owner panels placed on the page
 * (an accessor: call it to read). It is false until the part has mounted, on the server and
 * during hydration.
 */
export function useIsOwnerPanelHost(): Accessor<boolean> {
  const { ownerPanelHosts } = useKnitContext();
  const id = createUniqueId();
  const [hostId, setHostId] = createSignal<string | null>(null);
  onMount(() => {
    const unsubscribe = ownerPanelHosts.subscribe(() => setHostId(ownerPanelHosts.getSnapshot()));
    const unregister = ownerPanelHosts.register(id);
    setHostId(ownerPanelHosts.getSnapshot());
    onCleanup(() => {
      unsubscribe();
      unregister();
    });
  });
  return () => hostId() === id;
}
