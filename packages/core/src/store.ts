import { KnitClient, KnitError, type KnitTokenStorage } from "./client";
import { generatePkcePair, generateRandomBase64Url } from "./pkce";
import type { KnitRole, KnitSessionUser, KnitSiteBootstrapResponse, KnitSiteConfig } from "./types";

export interface KnitStoreState {
  site: KnitSiteConfig | null;
  user: KnitSessionUser | null;
  role: KnitRole;
  isLoading: boolean;
  isAuthenticating: boolean;
  /** Developer-facing English message. Choose display text from errorCode */
  error: string | null;
  /** Error code (from KnitError in @webbel/knit-core, null for other errors) */
  errorCode: string | null;
}

function errorCodeOf(err: unknown): string | null {
  return err instanceof KnitError ? err.code : null;
}

function openBlankPopup(): Window | null {
  const width = 460;
  const height = 620;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  return window.open(
    "about:blank",
    "knit-auth-popup",
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
  );
}

function closePopupQuietly(popup: Window | null): void {
  try {
    if (popup && !popup.closed) popup.close();
  } catch {
    // Ignore errors when closing a popup that may already be closed or restricted
  }
}

export interface KnitStoreConfig {
  /** Publishable site key (pk_...) */
  publishableKey: string;
  /** Base URL of the Knit API / auth server (e.g. "https://api.knit.webbel.net") */
  apiUrl: string;
  /** Set only when the auth server URL differs from apiUrl */
  authBaseUrl?: string;
  /** BFF endpoint prefix (BFF + HttpOnly cookie mode when set, Direct mode otherwise) */
  bffBasePath?: string;
  /** Where to store the session token in Direct mode */
  tokenStorage?: KnitTokenStorage | null;
  initialData?: KnitSiteBootstrapResponse | null;
  client?: KnitClient;
}

export interface LoginPopupOptions {
  prompt?: "login";
  /**
   * Locale of the login screen. Pass a single BCP 47 tag (e.g. "en-US", "ja-JP").
   * Added to the popup URL as `ui_locales`. The server resolves it to a supported language (English or Japanese).
   * If unset or unsupported, the reader's browser Accept-Language is used (English if none).
   */
  locale?: string;
  /**
   * Email address to prefill or target in the login popup (OIDC standard `login_hint`).
   * Empty or whitespace-only strings are ignored.
   */
  loginHint?: string;
  /**
   * Restrict the popup authentication method.
   * When set to `"email_otp"` together with a valid `loginHint`, the popup shows only the email verification code flow.
   */
  authMethod?: "email_otp";
}

type Listener = () => void;

const POPUP_MESSAGE_TYPE = "knit:auth:callback";
const POPUP_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
/**
 * Time to wait for a late message after the popup is seen closed.
 * The popup waits for us to close it after sending its result (closing itself after 1 second is only a fallback),
 * so a close with no message means the reader closed it by hand. Long enough not to drop a message delayed by a busy page, short enough not to keep a cancel waiting
 */
const POPUP_CLOSE_GRACE_MS = 500;
/** Interval for checking whether the popup closed */
const POPUP_POLL_MS = 150;

export class KnitStore {
  readonly publishableKey: string;
  readonly apiUrl: string;
  readonly authBaseUrl: string;
  readonly client: KnitClient;

  private state: KnitStoreState;
  private readonly listeners = new Set<Listener>();
  private forceLoginPromptOnNextAuth = false;

  constructor(config: KnitStoreConfig) {
    this.publishableKey = config.publishableKey;
    this.apiUrl = config.apiUrl.replace(/\/+$/, "");
    this.authBaseUrl = (config.authBaseUrl ?? config.apiUrl).replace(/\/+$/, "");
    this.client =
      config.client ??
      new KnitClient({
        publishableKey: this.publishableKey,
        apiUrl: this.apiUrl,
        bffBasePath: config.bffBasePath,
        tokenStorage: config.tokenStorage,
        onSessionExpired: () => {
          this.setState({
            user: null,
            role: "guest",
          });
        },
      });

    this.state = {
      site: config.initialData?.site ?? null,
      user: config.initialData?.session.user ?? null,
      role: config.initialData?.session.role ?? "guest",
      isLoading: !config.initialData,
      isAuthenticating: false,
      error: null,
      errorCode: null,
    };
  }

  getState = (): KnitStoreState => {
    return this.state;
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setState(patch: Partial<KnitStoreState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  async refresh(): Promise<KnitSiteBootstrapResponse | null> {
    this.setState({ isLoading: true, error: null, errorCode: null });
    try {
      const data = await this.client.getSite();
      this.setState({
        site: data.site,
        user: data.session.user,
        role: data.session.role,
        isLoading: false,
      });
      return data;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load site session.";
      this.setState({ isLoading: false, error: message, errorCode: errorCodeOf(err) });
      return null;
    }
  }

  async loginWithPopup(options: LoginPopupOptions = {}): Promise<KnitSessionUser> {
    if (typeof window === "undefined") {
      throw new Error("loginWithPopup can only be invoked in the browser.");
    }
    if (this.state.isAuthenticating) {
      throw new KnitError("AUTH_IN_PROGRESS", "A login is already in progress.");
    }

    let popup: Window | null = null;

    try {
      // Open synchronously before the first await so iOS Safari treats it as a user gesture
      popup = openBlankPopup();
      this.setState({ isAuthenticating: true, error: null, errorCode: null });

      const popupWindow = popup;
      if (!popupWindow) {
        throw new KnitError(
          "POPUP_BLOCKED",
          "The login popup was blocked. Allow popups for this site and try again.",
        );
      }

      const pkce = await generatePkcePair();
      const state = generateRandomBase64Url(24);
      const origin = window.location.origin;
      const isBff = this.client.mode === "bff";
      const responseMode = isBff ? "query" : "web_message";
      const redirectUri = isBff
        ? `${origin}${this.client.bffBasePath ?? "/api/knit"}/auth/callback`
        : origin;
      const expectedMessageOrigin = isBff ? origin : new URL(this.authBaseUrl).origin;

      const popupUrl = new URL(`${this.authBaseUrl}/auth/popup`);
      popupUrl.searchParams.set("publishable_key", this.publishableKey);
      popupUrl.searchParams.set("redirect_uri", redirectUri);
      popupUrl.searchParams.set("response_mode", responseMode);
      popupUrl.searchParams.set("code_challenge", pkce.codeChallenge);
      popupUrl.searchParams.set("code_challenge_method", pkce.codeChallengeMethod);
      popupUrl.searchParams.set("state", state);

      const effectivePrompt =
        options.prompt ?? (this.forceLoginPromptOnNextAuth ? "login" : undefined);
      if (effectivePrompt) {
        popupUrl.searchParams.set("prompt", effectivePrompt);
      }
      const locale = options.locale?.trim();
      if (locale) {
        popupUrl.searchParams.set("ui_locales", locale);
      }
      const loginHint = options.loginHint?.trim();
      if (loginHint) {
        popupUrl.searchParams.set("login_hint", loginHint);
      }
      if (options.authMethod === "email_otp") {
        popupUrl.searchParams.set("auth_method", options.authMethod);
      }

      if (popupWindow.closed) {
        throw new KnitError("LOGIN_CANCELLED", "Login was cancelled.");
      }

      const { code } = await new Promise<{ code: string }>((resolve, reject) => {
        let settled = false;
        let closeGraceTimer: number | undefined;

        const cleanup = () => {
          window.removeEventListener("message", onMessage);
          window.clearInterval(pollTimer);
          window.clearTimeout(timeoutTimer);
          window.clearTimeout(closeGraceTimer);
        };

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== expectedMessageOrigin) return;
          // A message arriving late from a closed popup may have a null source. In that case,
          // accept only messages whose unguessable state matches while the popup is closed (the origin is checked above)
          const sourceUnknown = event.source === null;
          if (!sourceUnknown && event.source !== popupWindow) return;
          if (sourceUnknown && !popupWindow.closed) return;
          const payload = event.data as
            | { type?: string; code?: string; state?: string; error?: string }
            | undefined;
          if (!payload || payload.type !== POPUP_MESSAGE_TYPE) return;
          if (sourceUnknown && payload.state !== state) return;

          settled = true;
          cleanup();
          // The popup waits for us to close it after sending its result
          try {
            if (!popupWindow.closed) popupWindow.close();
          } catch {
            // Even if we cannot close it, the popup closes itself
          }

          if (payload.error) {
            reject(new KnitError("AUTH_POPUP_ERROR", payload.error));
            return;
          }
          if (payload.state !== state || !payload.code) {
            reject(
              new KnitError(
                "AUTH_STATE_MISMATCH",
                "Login state verification failed (state mismatch).",
              ),
            );
            return;
          }
          resolve({ code: payload.code });
        };

        // After sending its result the popup is closed by us (we close it after receiving, so it can be told apart from a manual close).
        // To avoid dropping a message from an old popup that closes itself right after sending, wait a little after seeing it closed
        const pollTimer = window.setInterval(() => {
          if (popupWindow.closed && !settled && closeGraceTimer === undefined) {
            window.clearInterval(pollTimer);
            closeGraceTimer = window.setTimeout(() => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(new KnitError("LOGIN_CANCELLED", "Login was cancelled."));
            }, POPUP_CLOSE_GRACE_MS);
          }
        }, POPUP_POLL_MS);

        const timeoutTimer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanup();
            if (!popupWindow.closed) popupWindow.close();
            reject(new KnitError("LOGIN_TIMEOUT", "Login timed out. Please try again."));
          }
        }, POPUP_TIMEOUT_MS);

        window.addEventListener("message", onMessage);

        // Navigate after registering listeners so an immediate postMessage is not missed
        try {
          popupWindow.location.replace(popupUrl.toString());
        } catch (err) {
          settled = true;
          cleanup();
          reject(err);
        }
      });

      const exchanged = await this.client.exchangeAuthCode({
        code,
        codeVerifier: pkce.codeVerifier,
        redirectUri,
      });

      this.forceLoginPromptOnNextAuth = false;
      this.setState({
        user: exchanged.user,
        role: exchanged.role,
        isAuthenticating: false,
        error: null,
        errorCode: null,
      });

      // For owners, also sync the latest site settings such as ngWords
      await this.refresh();
      return exchanged.user;
    } catch (err) {
      closePopupQuietly(popup);
      const message = err instanceof Error ? err.message : "Login failed.";
      this.setState({ isAuthenticating: false, error: message, errorCode: errorCodeOf(err) });
      throw err;
    }
  }

  async logout(): Promise<void> {
    this.setState({ isLoading: true, error: null, errorCode: null });
    try {
      await this.client.logout();
      this.forceLoginPromptOnNextAuth = true;
      this.setState({
        user: null,
        role: "guest",
        isLoading: false,
      });
      await this.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Logout failed.";
      this.setState({ isLoading: false, error: message, errorCode: errorCodeOf(err) });
      throw err;
    }
  }

  setSessionUser(user: KnitSessionUser | null): void {
    this.setState({
      user,
      role: user ? user.role : "guest",
    });
  }

  async deleteMyAccount(): Promise<void> {
    await this.client.deleteMyAccount();
    this.forceLoginPromptOnNextAuth = true;
    this.setState({
      user: null,
      role: "guest",
      error: null,
      errorCode: null,
    });
    await this.refresh();
  }
}
