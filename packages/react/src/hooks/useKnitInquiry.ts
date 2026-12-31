"use client";

import {
  type KnitCreateRootPostInput,
  KnitError,
  KnitRequestError,
  type KnitSessionUser,
  type KnitSpaceKey,
  type KnitSpaceRootTypeKey,
} from "@webbel/knit-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useKnitAuth, useKnitClient, useKnitSession } from "../context/KnitProvider";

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
  step: KnitInquiryStep;
  mode: "guest" | "signedIn";
  draft: KnitInquiryDraft;
  setDraft: (patch: Partial<KnitInquiryDraft>) => void;
  clearDraft: () => void;
  submit: () => Promise<void>;
  startAnother: () => void;
  result: KnitInquiryResult | null;
  error: KnitInquiryError | null;
  busy: boolean;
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

export function useKnitInquiry(options: UseKnitInquiryOptions): UseKnitInquiryResult {
  const client = useKnitClient();
  const { login, setSessionUser } = useKnitAuth();
  const { user, isAuthenticated } = useKnitSession();

  const keyBase =
    options.storageKey ?? `knit:inquiry:v1:${client.publishableKey ?? "bff"}:${options.space}`;
  const draftStorageKey = `${keyBase}:draft`;

  const [step, setStep] = useState<KnitInquiryStep>("form");
  const [draft, setDraftState] = useState<KnitInquiryDraft>(EMPTY_DRAFT);
  const [result, setResult] = useState<KnitInquiryResult | null>(null);
  const [error, setError] = useState<KnitInquiryError | null>(null);
  const [busy, setBusy] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = useRef(false);
  const submittingRef = useRef(false);
  const draftRef = useRef<KnitInquiryDraft>(EMPTY_DRAFT);

  const mode: "guest" | "signedIn" = isAuthenticated ? "signedIn" : "guest";

  // Restore draft from sessionStorage once on mount
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const storage = safeGetStorage();
    if (!storage) return;

    try {
      const rawDraft = storage.getItem(draftStorageKey);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft) as Partial<StoredDraft>;
        const restored: KnitInquiryDraft = {
          name: typeof parsed.name === "string" ? parsed.name : "",
          email: typeof parsed.email === "string" ? parsed.email : "",
          title: typeof parsed.title === "string" ? parsed.title : "",
          body: typeof parsed.body === "string" ? parsed.body : "",
        };
        draftRef.current = restored;
        setDraftState(restored);
      }
    } catch {
      // Ignore corrupt storage entries
    }
  }, [draftStorageKey]);

  const persistDraftNow = useCallback(
    (next: KnitInquiryDraft) => {
      const storage = safeGetStorage();
      if (!storage) return;
      try {
        if (!next.name && !next.email && !next.title && !next.body) {
          storage.removeItem(draftStorageKey);
        } else {
          const payload: StoredDraft = { ...next, savedAt: Date.now() };
          storage.setItem(draftStorageKey, JSON.stringify(payload));
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [draftStorageKey],
  );

  const removeStoredDraft = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const storage = safeGetStorage();
    if (!storage) return;
    try {
      storage.removeItem(draftStorageKey);
    } catch {
      // Ignore
    }
  }, [draftStorageKey]);

  const setDraft = useCallback(
    (patch: Partial<KnitInquiryDraft>) => {
      const next = { ...draftRef.current, ...patch };
      draftRef.current = next;
      setDraftState(next);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => persistDraftNow(next), 150);
    },
    [persistDraftNow],
  );

  const clearDraft = useCallback(() => {
    draftRef.current = EMPTY_DRAFT;
    setDraftState(EMPTY_DRAFT);
    setError(null);
    removeStoredDraft();
  }, [removeStoredDraft]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    setError(null);

    const currentDraft = draftRef.current;
    const trimmedName = currentDraft.name.trim();
    const trimmedEmail = currentDraft.email.trim();
    const trimmedTitle = currentDraft.title.trim();
    const trimmedBody = currentDraft.body.trim();

    if (!trimmedBody) {
      setError({ code: "VALIDATION_ERROR" });
      return;
    }

    let currentUser: KnitSessionUser | null = isAuthenticated && user ? user : null;
    let didAuthenticate = false;

    if (!currentUser) {
      if (!trimmedName || !trimmedEmail || !SIMPLE_EMAIL_RE.test(trimmedEmail)) {
        setError({ code: "VALIDATION_ERROR" });
        return;
      }

      // Guard synchronously right after validation to prevent double submissions.
      submittingRef.current = true;
      // Start the popup synchronously before any await so iOS Safari treats
      // window.open("about:blank") inside KnitStore as a direct user gesture.
      setBusy(true);
      const loginPromise = login({
        loginHint: trimmedEmail,
        authMethod: "email_otp",
      });

      // Persist the draft immediately so it survives even if anything interrupts the flow.
      persistDraftNow(currentDraft);

      try {
        currentUser = await loginPromise;
        didAuthenticate = true;
      } catch (err) {
        setError(toInquiryError(err));
        submittingRef.current = false;
        setBusy(false);
        return;
      }
    } else {
      submittingRef.current = true;
      setBusy(true);
    }

    try {
      if (
        options.applyNameToProfile &&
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
        space: options.space as KnitSpaceKey,
        ...(options.type ? { typeKey: options.type as KnitSpaceRootTypeKey<KnitSpaceKey> } : {}),
        title: trimmedTitle || null,
        body: trimmedBody,
        status: "published",
      };

      const { post } = await client.createPost(input);
      const receipt = formatInquiryReceipt(post.id);
      const threadUrl = buildThreadUrl(options.threadUrlTemplate, post.id);

      removeStoredDraft();
      draftRef.current = EMPTY_DRAFT;
      setDraftState(EMPTY_DRAFT);
      setResult({
        postId: post.id,
        receipt,
        threadUrl,
        email: currentUser.email,
      });
      setStep("done");
    } catch (err) {
      setError(toInquiryError(err));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }, [
    client,
    isAuthenticated,
    login,
    options.applyNameToProfile,
    options.space,
    options.threadUrlTemplate,
    options.type,
    persistDraftNow,
    removeStoredDraft,
    setSessionUser,
    user,
  ]);

  const startAnother = useCallback(() => {
    setError(null);
    setResult(null);
    draftRef.current = EMPTY_DRAFT;
    setDraftState(EMPTY_DRAFT);
    removeStoredDraft();
    setStep("form");
  }, [removeStoredDraft]);

  return {
    step,
    mode,
    draft,
    setDraft,
    clearDraft,
    submit,
    startAnother,
    result,
    error,
    busy,
  };
}
