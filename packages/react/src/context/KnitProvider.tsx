"use client";

import {
  type KnitAutoTagResolver,
  type KnitCapability,
  type KnitClient,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
  type KnitSpace,
  KnitStore,
  type KnitStoreState,
  type KnitTokenStorage,
  type LoginPopupOptions,
  knitCapabilitiesOf,
} from "@webbel/knit-core";
import type { KnitMarkdownEditorProps } from "@webbel/knit-editor";
import {
  type ComponentType,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { KnitMarkdownComponents } from "../components/KnitMarkdown";
import {
  DEFAULT_KNIT_LOCALE,
  DEFAULT_KNIT_MESSAGES,
  type KnitMessages,
  type KnitMessagesInput,
  resolveKnitMessages,
} from "../messages";
import { ModerationSignal } from "./moderationSignal";
import { OwnerPanelHosts } from "./ownerPanelHosts";
import { sessionKeyOf } from "./sessionKey";
import { SpacesCache } from "./spacesCache";
import { SubscriptionsCache } from "./subscriptionsCache";

const OWNER_PANEL_TABS = ["settings", "moderation", "notifications", "members", "export"] as const;

/** Owner panel tab */
export type KnitOwnerPanelTab = (typeof OWNER_PANEL_TABS)[number];

export interface KnitOwnerPanelControls {
  isOpen: boolean;
  tab: KnitOwnerPanelTab;
  /** Open the panel (opens on the given tab if one is passed) */
  open: (tab?: KnitOwnerPanelTab) => void;
  close: () => void;
  setTab: (tab: KnitOwnerPanelTab) => void;
}

interface KnitContextValue {
  store: KnitStore;
  spacesCache: SpacesCache;
  subscriptionsCache: SubscriptionsCache;
  moderationSignal: ModerationSignal;
  ownerPanelHosts: OwnerPanelHosts;
  ownerPanel: KnitOwnerPanelControls;
  notifyAuthChange: () => void;
  markdownComponents?: KnitMarkdownComponents;
  markdownEditor?: ComponentType<KnitMarkdownEditorProps>;
  resolveAutoTags?: KnitAutoTagResolver;
  messages: KnitMessages;
  locale: string;
  /** Has a value only when `locale` is set explicitly (used for the login popup language) */
  explicitLocale?: string;
  serviceWorkerPath?: string;
  injectStyles: boolean;
  styleNonce?: string;
  ssrNonceInjectedRef: React.MutableRefObject<boolean>;
}

const KnitContext = createContext<KnitContextValue | null>(null);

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
   * The store is created once on first mount, so switching to another client after mounting has no effect.
   */
  client?: KnitClient;
  initialData?: KnitSiteBootstrapResponse | null;
  onAuthChange?: () => void;
  /** Customizes Markdown elements rendered by `KnitMarkdown` */
  markdownComponents?: KnitMarkdownComponents;
  /** Replaces the Markdown editor component rendered by `Composer.Editor` */
  markdownEditor?: ComponentType<KnitMarkdownEditorProps>;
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
   * Recommended `false` for strict-CSP sites that import `@webbel/knit-react/styles.css` manually, and for sites with fully custom CSS.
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
  children: ReactNode;
}

export function KnitProvider({
  publishableKey,
  apiUrl,
  authBaseUrl,
  bffBasePath,
  tokenStorage,
  client,
  initialData,
  onAuthChange,
  markdownComponents,
  markdownEditor,
  resolveAutoTags,
  messages,
  locale: explicitLocale,
  injectStyles = true,
  theme = "auto",
  styleNonce,
  serviceWorkerPath,
  children,
}: KnitProviderProps) {
  const [store] = useState(
    () =>
      new KnitStore({
        publishableKey,
        apiUrl,
        authBaseUrl,
        bffBasePath,
        tokenStorage,
        client,
        initialData,
      }),
  );

  const [spacesCache] = useState(() => new SpacesCache(store.client));
  const [subscriptionsCache] = useState(() => new SubscriptionsCache(store.client));
  const [moderationSignal] = useState(() => new ModerationSignal());

  // The Provider holds the owner panel's open/close state, so a button outside the toolbar can open the same panel
  const [panelState, setPanelState] = useState<{ isOpen: boolean; tab: KnitOwnerPanelTab }>({
    isOpen: false,
    tab: "settings",
  });
  const ownerPanel = useMemo<KnitOwnerPanelControls>(
    () => ({
      isOpen: panelState.isOpen,
      tab: panelState.tab,
      // Ignore unknown values, e.g. when an event is passed as in `onClick={open}`
      open: (tab) =>
        setPanelState((prev) => ({
          isOpen: true,
          tab: tab && OWNER_PANEL_TABS.includes(tab) ? tab : prev.tab,
        })),
      close: () => setPanelState((prev) => ({ ...prev, isOpen: false })),
      setTab: (tab) => setPanelState((prev) => ({ ...prev, tab })),
    }),
    [panelState],
  );

  // Close when the part that renders the panel is gone from the page (so it does not open by itself when placed again)
  const [ownerPanelHosts] = useState(
    () =>
      new OwnerPanelHosts(() =>
        setPanelState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev)),
      ),
  );

  // The space list depends on the viewer (non-members do not get members-only spaces). Refetch on login and logout
  // The key is the same as useOnSessionChange (user, block, admin permission). Refetch when only permissions change too
  const getSessionKey = () => {
    const user = store.getState().user;
    return sessionKeyOf(user, Boolean(user?.canManageSite));
  };
  const sessionKey = useSyncExternalStore(store.subscribe, getSessionKey, getSessionKey);
  const previousSessionKeyRef = useRef(sessionKey);
  useEffect(() => {
    const syncSessionCaches = () => {
      const user = store.getState().user;
      const nextKey = sessionKeyOf(user, Boolean(user?.canManageSite));
      if (previousSessionKeyRef.current === nextKey) return;
      previousSessionKeyRef.current = nextKey;
      spacesCache.reset();
      subscriptionsCache.reset();
    };
    syncSessionCaches();
    return store.subscribe(syncSessionCaches);
  }, [store, spacesCache, subscriptionsCache]);

  const onAuthChangeRef = useRef(onAuthChange);
  onAuthChangeRef.current = onAuthChange;

  const notifyAuthChange = useCallback(() => {
    onAuthChangeRef.current?.();
  }, []);

  useEffect(() => {
    if (!initialData) {
      void store.refresh();
    }
  }, [initialData, store]);

  const locale = explicitLocale ?? DEFAULT_KNIT_LOCALE;
  const ssrNonceInjectedRef = useRef(false);
  // An inline `[KNIT_MESSAGES_JA, siteMessages]` is a new array on every render: keep it while its
  // layers stay the same, so the context does not change on every render
  const stableMessages = useStableLayers(messages);
  const resolvedMessages = useMemo(() => resolveKnitMessages(stableMessages), [stableMessages]);

  const contextValue = useMemo<KnitContextValue>(
    () => ({
      store,
      spacesCache,
      subscriptionsCache,
      moderationSignal,
      ownerPanelHosts,
      ownerPanel,
      notifyAuthChange,
      markdownComponents,
      markdownEditor,
      resolveAutoTags,
      messages: resolvedMessages,
      locale,
      explicitLocale,
      serviceWorkerPath,
      injectStyles,
      styleNonce,
      ssrNonceInjectedRef,
    }),
    [
      store,
      spacesCache,
      subscriptionsCache,
      moderationSignal,
      ownerPanelHosts,
      ownerPanel,
      notifyAuthChange,
      markdownComponents,
      markdownEditor,
      resolveAutoTags,
      resolvedMessages,
      locale,
      explicitLocale,
      serviceWorkerPath,
      injectStyles,
      styleNonce,
    ],
  );

  // `display: contents` keeps the wrapper out of the layout. It is always rendered so changing `theme` does not remount the children
  return (
    <KnitContext.Provider value={contextValue}>
      <div data-knit-theme={theme === "auto" ? undefined : theme} style={{ display: "contents" }}>
        {children}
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

/** Hook for style settings that does not crash when a tier-2 component is used alone outside the Provider */
export function useOptionalKnitStyleConfig(): {
  injectStyles: boolean;
  styleNonce?: string;
  ssrNonceInjectedRef: React.MutableRefObject<boolean> | null;
} {
  const ctx = useContext(KnitContext);
  if (!ctx) {
    return { injectStyles: true, styleNonce: undefined, ssrNonceInjectedRef: null };
  }
  return {
    injectStyles: ctx.injectStyles,
    styleNonce: ctx.styleNonce,
    ssrNonceInjectedRef: ctx.ssrNonceInjectedRef,
  };
}

/** Hook for the Service Worker path configured on KnitProvider (undefined if Web Push is not opted in) */
export function useKnitServiceWorkerPath(): string | undefined {
  return useContext(KnitContext)?.serviceWorkerPath;
}

/** Hook for the shared subscriptions cache */
export function useKnitSubscriptionsCache(): SubscriptionsCache {
  return useKnitContext().subscriptionsCache;
}

/** Hook for the optional shared subscriptions cache (returns null outside KnitProvider) */
export function useOptionalKnitSubscriptionsCache(): SubscriptionsCache | null {
  return useContext(KnitContext)?.subscriptionsCache ?? null;
}

export function useKnitClient() {
  return useKnitContext().store.client;
}

export function useKnitCustomization() {
  const { markdownComponents, markdownEditor, resolveAutoTags } = useKnitContext();
  return { markdownComponents, markdownEditor, resolveAutoTags };
}

/** Hook for text that falls back safely to the default dictionary outside the Provider */
export function useKnitMessages(): KnitMessages {
  const ctx = useContext(KnitContext);
  return ctx?.messages ?? DEFAULT_KNIT_MESSAGES;
}

/** Hook for the locale that falls back safely to the default locale outside the Provider */
export function useKnitLocale(): string {
  const ctx = useContext(KnitContext);
  return ctx?.locale ?? DEFAULT_KNIT_LOCALE;
}

export function useKnitState(): KnitStoreState {
  const { store } = useKnitContext();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useKnitSession() {
  const state = useKnitState();
  const capabilities = knitCapabilitiesOf(state.user);
  return {
    user: state.user,
    role: state.role,
    isAuthenticated: Boolean(state.user),
    isOwner: state.role === "owner",
    /** What the signed-in user can do on this site (plan and block applied). Empty for readers */
    capabilities,
    /** Whether the signed-in user has the capability. Prefer this over checking the role name */
    can: (capability: KnitCapability) => capabilities.includes(capability),
    /** Site admin (the owner, and editors where the plan allows). Used for approval, moderation and settings actions */
    canManageSite: Boolean(state.user?.canManageSite),
    isLoading: state.isLoading,
    isAuthenticating: state.isAuthenticating,
    /** Developer-facing English message. When showing it on screen, translate errorCode with messages.errorCodes */
    error: state.error,
    errorCode: state.errorCode,
  };
}

export function useKnitSite() {
  const state = useKnitState();
  return state.site;
}

export function useKnitAuth() {
  const { store, notifyAuthChange, explicitLocale } = useKnitContext();

  const login = useCallback(
    async (options?: LoginPopupOptions) => {
      // Prefer the caller's options.locale, otherwise use the locale given explicitly to KnitProvider
      const locale = options?.locale ?? explicitLocale;
      const user = await store.loginWithPopup(locale ? { ...options, locale } : options);
      notifyAuthChange();
      return user;
    },
    [store, notifyAuthChange, explicitLocale],
  );

  const logout = useCallback(async () => {
    await store.logout();
    notifyAuthChange();
  }, [store, notifyAuthChange]);

  const refresh = useCallback(async () => {
    return store.refresh();
  }, [store]);

  const setSessionUser = useCallback(
    (user: KnitSessionUser | null) => {
      store.setSessionUser(user);
    },
    [store],
  );

  const deleteAccount = useCallback(async () => {
    await store.deleteMyAccount();
    notifyAuthChange();
  }, [store, notifyAuthChange]);

  return { login, logout, refresh, setSessionUser, deleteAccount };
}

/**
 * Settings of the spaces the viewer can read (key, name, post shape, default reply policy, reply depth). Fetched once per Provider.
 * `spaces` is null before fetching and on failure
 */
export function useKnitSpaces(options: { enabled?: boolean } = {}): {
  spaces: KnitSpace[] | null;
  getSpace: (key: string | null | undefined) => KnitSpace | null;
  reload: () => Promise<void>;
  upsertSpace: (space: KnitSpace) => void;
} {
  const { spacesCache } = useKnitContext();
  const spaces = useSyncExternalStore(
    spacesCache.subscribe,
    spacesCache.getSnapshot,
    spacesCache.getSnapshot,
  );
  const enabled = options.enabled ?? true;
  useEffect(() => {
    if (enabled) spacesCache.ensureLoaded();
  }, [spacesCache, enabled]);
  const getSpace = useCallback(
    (key: string | null | undefined) => (key ? (spaces?.find((s) => s.key === key) ?? null) : null),
    [spaces],
  );
  const reload = useCallback(() => spacesCache.reload(), [spacesCache]);
  const upsertSpace = useCallback((space: KnitSpace) => spacesCache.upsert(space), [spacesCache]);
  return { spaces, getSpace, reload, upsertSpace };
}

/**
 * Open/close of the owner panel (`KnitOwnerPanel`). Opens the single modal on the page from anywhere.
 * Calling `open()` from your own button opens the same panel as the toolbar's ⚙
 */
export function useKnitOwnerPanel(): KnitOwnerPanelControls {
  return useKnitContext().ownerPanel;
}

/**
 * Version that advances on every approval, rejection, report handling, block or reply deletion. Comment sections, lists and counts refetch when it changes.
 * `notify` reports a change and returns the new version
 */
export function useKnitModerationSignal(): { version: number; notify: () => number } {
  const { moderationSignal } = useKnitContext();
  const version = useSyncExternalStore(
    moderationSignal.subscribe,
    moderationSignal.getSnapshot,
    moderationSignal.getSnapshot,
  );
  return { version, notify: moderationSignal.notify };
}

/** Whether this part is the one that renders among the owner panels placed on the page */
export function useIsOwnerPanelHost(): boolean {
  const { ownerPanelHosts } = useKnitContext();
  const id = useId();
  const hostId = useSyncExternalStore(
    ownerPanelHosts.subscribe,
    ownerPanelHosts.getSnapshot,
    () => null,
  );
  useEffect(() => ownerPanelHosts.register(id), [ownerPanelHosts, id]);
  return hostId === id;
}

/**
 * Returns the previous array while `value` is an array with the same items, else `value` itself.
 * Uses the "adjust state while rendering" pattern rather than writing a ref during render.
 */
function useStableLayers<T>(value: T): T {
  const [previous, setPrevious] = useState(value);
  if (
    previous !== value &&
    !(
      Array.isArray(previous) &&
      Array.isArray(value) &&
      previous.length === value.length &&
      previous.every((item, i) => item === value[i])
    )
  ) {
    setPrevious(value);
    return value;
  }
  return previous;
}
