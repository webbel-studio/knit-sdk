import {
  type KnitCreateRootPostInput,
  KnitError,
  KnitRequestError,
  type KnitSessionUser,
  type KnitSpaceKey,
  type KnitSpaceRootTypeKey,
} from "@webbel/knit-core";
import { batch, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { useKnitAuth, useKnitClient, useKnitSession } from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";

export interface UseKnitInquiryOptions {
  space: string;
  type?: string;
  /** Template containing `{id}`. Relative paths are resolved against `window.location.origin`. */
  threadUrlTemplate?: string;
  /** Custom sessionStorage key prefix for draft persistence. */
  storageKey?: string;
  /**
   * When true, apply the entered form name to the user's display name after a fresh email OTP sign-in
   * if the account still has its default email-derived display name. Never overwrites a customized name.
   * Defaults to false.
   */
  applyNameToProfile?: boolean;
}

export type KnitInquiryStep = "form" | "done";

export interface KnitInquiryDraft {
  name: string;
  email: string;
  title: string;
  body: string;
}

export interface KnitInquiryResult {
  postId: string;
  receipt: string;
  threadUrl: string | null;
  email: string;
}

export interface KnitInquiryError {
  code: string;
  status?: number;
  retryAfterSeconds?: number;
}

export interface UseKnitInquiryResult {
  readonly step: KnitInquiryStep;
  readonly mode: "guest" | "signedIn";
  readonly draft: KnitInquiryDraft;
  setDraft: (patch: Partial<KnitInquiryDraft>) => void;
  clearDraft: () => void;
  submit: () => Promise<void>;
  startAnother: () => void;
  readonly result: KnitInquiryResult | null;
  readonly error: KnitInquiryError | null;
  readonly busy: boolean;
}

interface StoredDraft extends KnitInquiryDraft {
  savedAt: number;
}

const EMPTY_DRAFT: KnitInquiryDraft = { name: "", email: "", title: "", body: "" };
const SIMPLE_EMAIL_RE = /^[^\s@<>"'\\]+@[^\s@<>"'\\]+\.[^\s@<>"'\\]+$/;

/**
 * Format a post ID as a short human-readable inquiry receipt number.
 * Strips the leading `pst_` prefix, takes the first 8 characters in uppercase, and prepends `#`.
 */
export function formatInquiryReceipt(postId: string): string {
  const raw = postId.startsWith("pst_") ? postId.slice(4) : postId;
  return `#${raw.slice(0, 8).toUpperCase()}`;
}

function defaultDisplayNameFromEmail(email: string): string {
  return (email.split("@")[0] || "User").slice(0, 40);
}

function shouldApplyNameToProfile(user: KnitSessionUser, enteredName: string): boolean {
  if (!enteredName) return false;
  if (user.name === enteredName) return false;
  const currentName = user.name.trim();
  if (!currentName) return true;
  return currentName === defaultDisplayNameFromEmail(user.email);
}

function safeGetStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function resolveAbsoluteThreadUrlTemplate(template: string | undefined): string | undefined {
  if (!template) return undefined;
  if (/^https?:\/\//i.test(template)) return template;
  if (typeof window === "undefined" || !window.location?.origin) return undefined;
  const path = template.startsWith("/") ? template : `/${template}`;
  return `${window.location.origin}${path}`;
}

function buildThreadUrl(template: string | undefined, postId: string): string | null {
  if (!template) return null;
  const abs = resolveAbsoluteThreadUrlTemplate(template);
  if (!abs) return null;
  return abs.replace("{id}", encodeURIComponent(postId));
}

function toInquiryError(err: unknown): KnitInquiryError {
  if (err instanceof KnitRequestError) {
    return {
      code: err.code,
      status: err.status,
      ...(err.retryAfterSeconds !== undefined ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
    };
  }
  if (err instanceof KnitError) {
    return { code: err.code };
  }
  return { code: "UNKNOWN_ERROR" };
}

/**
 * State and actions of an authenticated inquiry form. Returns a getter object: read the fields
 * inside JSX, effects or memos, and do not destructure it. `options` may be an accessor.
 */
export function useKnitInquiry(
  options: MaybeAccessor<UseKnitInquiryOptions>,
): UseKnitInquiryResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const { login, setSessionUser } = useKnitAuth();
  const session = useKnitSession();

  const draftStorageKey = createMemo(() => {
    const opts = o();
    const keyBase =
      opts.storageKey ?? `knit:inquiry:v1:${client.publishableKey ?? "bff"}:${opts.space}`;
    return `${keyBase}:draft`;
  });

  const [step, setStep] = createSignal<KnitInquiryStep>("form");
  const [draft, setDraftState] = createSignal<KnitInquiryDraft>(EMPTY_DRAFT);
  const [result, setResult] = createSignal<KnitInquiryResult | null>(null);
  const [error, setError] = createSignal<KnitInquiryError | null>(null);
  const [busy, setBusy] = createSignal(false);

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let submitting = false;
  let currentDraft: KnitInquiryDraft = EMPTY_DRAFT;

  const mode = createMemo<"guest" | "signedIn">(() =>
    session.isAuthenticated ? "signedIn" : "guest",
  );

  // Restore draft from sessionStorage once on mount
  onMount(() => {
    const storage = safeGetStorage();
    if (!storage) return;
    try {
      const rawDraft = storage.getItem(draftStorageKey());
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft) as Partial<StoredDraft>;
        const restored: KnitInquiryDraft = {
          name: typeof parsed.name === "string" ? parsed.name : "",
          email: typeof parsed.email === "string" ? parsed.email : "",
          title: typeof parsed.title === "string" ? parsed.title : "",
          body: typeof parsed.body === "string" ? parsed.body : "",
        };
        currentDraft = restored;
        setDraftState(restored);
      }
    } catch {
      // Ignore corrupt storage entries
    }
  });

  onCleanup(() => {
    if (saveTimer) clearTimeout(saveTimer);
  });

  const persistDraftNow = (next: KnitInquiryDraft) => {
    const storage = safeGetStorage();
    if (!storage) return;
    try {
      if (!next.name && !next.email && !next.title && !next.body) {
        storage.removeItem(draftStorageKey());
      } else {
        const payload: StoredDraft = { ...next, savedAt: Date.now() };
        storage.setItem(draftStorageKey(), JSON.stringify(payload));
      }
    } catch {
      // Ignore storage quota errors
    }
  };

  const removeStoredDraft = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const storage = safeGetStorage();
    if (!storage) return;
    try {
      storage.removeItem(draftStorageKey());
    } catch {
      // Ignore
    }
  };

  const setDraft = (patch: Partial<KnitInquiryDraft>) => {
    const next = { ...currentDraft, ...patch };
    currentDraft = next;
    setDraftState(next);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persistDraftNow(next), 150);
  };

  const clearDraft = () => {
    currentDraft = EMPTY_DRAFT;
    batch(() => {
      setDraftState(EMPTY_DRAFT);
      setError(null);
    });
    removeStoredDraft();
  };

  const submit = async () => {
    if (submitting) return;
    setError(null);

    const opts = o();
    const snapshot = currentDraft;
    const trimmedName = snapshot.name.trim();
    const trimmedEmail = snapshot.email.trim();
    const trimmedTitle = snapshot.title.trim();
    const trimmedBody = snapshot.body.trim();

    if (!trimmedBody) {
      setError({ code: "VALIDATION_ERROR" });
      return;
    }

    let currentUser: KnitSessionUser | null =
      session.isAuthenticated && session.user ? session.user : null;
    let didAuthenticate = false;

    if (!currentUser) {
      if (!trimmedName || !trimmedEmail || !SIMPLE_EMAIL_RE.test(trimmedEmail)) {
        setError({ code: "VALIDATION_ERROR" });
        return;
      }

      // Guard synchronously right after validation to prevent double submissions.
      submitting = true;
      // Start the popup synchronously before any await so iOS Safari treats
      // window.open("about:blank") inside KnitStore as a direct user gesture.
      setBusy(true);
      const loginPromise = login({
        loginHint: trimmedEmail,
        authMethod: "email_otp",
      });

      // Persist the draft immediately so it survives even if anything interrupts the flow.
      persistDraftNow(snapshot);

      try {
        currentUser = await loginPromise;
        didAuthenticate = true;
      } catch (err) {
        batch(() => {
          setError(toInquiryError(err));
          setBusy(false);
        });
        submitting = false;
        return;
      }
    } else {
      submitting = true;
      setBusy(true);
    }

    try {
      if (
        opts.applyNameToProfile &&
        didAuthenticate &&
        shouldApplyNameToProfile(currentUser, trimmedName)
      ) {
        try {
          const updated = await client.updateMyProfile({ name: trimmedName });
          setSessionUser(updated.user);
        } catch {
          // Non-fatal: still proceed to send the inquiry
        }
      }

      const input: KnitCreateRootPostInput = {
        space: opts.space as KnitSpaceKey,
        ...(opts.type ? { typeKey: opts.type as KnitSpaceRootTypeKey<KnitSpaceKey> } : {}),
        title: trimmedTitle || null,
        body: trimmedBody,
        status: "published",
      };

      const { post } = await client.createPost(input);
      const receipt = formatInquiryReceipt(post.id);
      const threadUrl = buildThreadUrl(opts.threadUrlTemplate, post.id);

      removeStoredDraft();
      currentDraft = EMPTY_DRAFT;
      batch(() => {
        setDraftState(EMPTY_DRAFT);
        setResult({
          postId: post.id,
          receipt,
          threadUrl,
          email: currentUser.email,
        });
        setStep("done");
      });
    } catch (err) {
      setError(toInquiryError(err));
    } finally {
      submitting = false;
      setBusy(false);
    }
  };

  const startAnother = () => {
    currentDraft = EMPTY_DRAFT;
    removeStoredDraft();
    batch(() => {
      setError(null);
      setResult(null);
      setDraftState(EMPTY_DRAFT);
      setStep("form");
    });
  };

  return {
    get step() {
      return step();
    },
    get mode() {
      return mode();
    },
    get draft() {
      return draft();
    },
    setDraft,
    clearDraft,
    submit,
    startAnother,
    get result() {
      return result();
    },
    get error() {
      return error();
    },
    get busy() {
      return busy();
    },
  };
}
