"use client";

import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitServiceWorkerPath,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from(rawData, (ch) => ch.charCodeAt(0));
}

function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Which account this browser is registered for. A browser has one push endpoint per origin and the
 * server moves it to whoever registered last, so there is one record per origin, not one per user.
 */
function pushRegStorageKey(): string | null {
  if (typeof window === "undefined") return null;
  return `knit_push_reg:${window.location.origin}`;
}

function registrationRecord(siteId: string, userId: string, endpoint: string): string {
  return JSON.stringify([siteId, userId, endpoint]);
}

function isRecordedRegistration(
  siteId: string | undefined,
  userId: string | null,
  endpoint: string,
): boolean {
  const key = pushRegStorageKey();
  if (!key || !siteId || !userId) return false;
  try {
    return window.localStorage.getItem(key) === registrationRecord(siteId, userId, endpoint);
  } catch {
    return false;
  }
}

/** How many records of the earlier format on this origin, of any site and user, name the endpoint */
function countLegacyRegistrations(endpoint: string): number {
  const prefix = "knit_push_reg:";
  const suffix = `:${window.location.origin}`;
  let count = 0;
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key?.startsWith(prefix) || !key.endsWith(suffix)) continue;
    // `{siteId}:{userId}` (empty for the key of the current format)
    if (key.slice(prefix.length, -suffix.length).split(":").length !== 2) continue;
    if (window.localStorage.getItem(key) === endpoint) count++;
  }
  return count;
}

/**
 * Moves a record of the earlier format (key per site and user, value = endpoint) to the current one, when it
 * names this browser's endpoint. A record in the current format is newer, so it is never replaced.
 * When several records name the endpoint (a shared browser), which one the server holds is unknown, so none
 * is moved and registering again settles it
 */
function migrateLegacyRegistration(
  siteId: string | undefined,
  userId: string | null,
  endpoint: string,
): boolean {
  const key = pushRegStorageKey();
  if (!key || !siteId || !userId) return false;
  const legacyKey = `knit_push_reg:${siteId}:${userId}:${window.location.origin}`;
  try {
    if (window.localStorage.getItem(key) !== null) return false;
    if (window.localStorage.getItem(legacyKey) !== endpoint) return false;
    if (countLegacyRegistrations(endpoint) !== 1) return false;
    window.localStorage.setItem(key, registrationRecord(siteId, userId, endpoint));
    window.localStorage.removeItem(legacyKey);
    return true;
  } catch {
    return false;
  }
}

/** `null` forgets the registration */
function writeRegistrationRecord(record: string | null): void {
  const key = pushRegStorageKey();
  if (!key) return;
  try {
    if (record) {
      window.localStorage.setItem(key, record);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore errors when storage is unavailable.
  }
}

async function findMatchingRegistration(
  swPath: string,
): Promise<ServiceWorkerRegistration | undefined> {
  const expectedUrl = new URL(swPath, window.location.origin).href;
  if (typeof navigator.serviceWorker.getRegistrations === "function") {
    const regs = await navigator.serviceWorker.getRegistrations();
    const matched = regs.find((reg) => {
      const urls = [
        reg.active?.scriptURL,
        reg.waiting?.scriptURL,
        reg.installing?.scriptURL,
      ].filter((u): u is string => Boolean(u));
      return urls.includes(expectedUrl);
    });
    if (matched) return matched;
  }
  const fallback = await navigator.serviceWorker.getRegistration(swPath);
  if (!fallback) return undefined;
  const fallbackUrl =
    fallback.active?.scriptURL ?? fallback.waiting?.scriptURL ?? fallback.installing?.scriptURL;
  return fallbackUrl === expectedUrl ? fallback : undefined;
}

async function waitForActiveWorker(registration: ServiceWorkerRegistration): Promise<void> {
  if (registration.active) return;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;
  if (worker.state === "activated") return;
  await new Promise<void>((resolve, reject) => {
    const onStateChange = () => {
      if (worker.state === "activated") {
        worker.removeEventListener("statechange", onStateChange);
        resolve();
      } else if (worker.state === "redundant") {
        worker.removeEventListener("statechange", onStateChange);
        reject(new Error("Service Worker became redundant."));
      }
    };
    worker.addEventListener("statechange", onStateChange);
  });
}

/** Registration is per device, so every hook instance has to see a change made by another one. */
const registrationListeners = new Set<() => void>();

function notifyRegistrationChanged() {
  for (const listener of registrationListeners) listener();
}

export interface UseKnitPushSubscriptionOptions {
  /** Path to the Service Worker file placed on the host site (falls back to KnitProvider's `serviceWorkerPath`) */
  serviceWorkerPath?: string;
}

export interface UseKnitPushSubscriptionResult {
  isSupported: boolean;
  isAvailable: boolean;
  /** Whether this browser is registered to receive Web Push for the signed-in user */
  isSubscribed: boolean;
  /** Whether `isSubscribed` has been determined (it is `false` while still checking) */
  isChecked: boolean;
  isWorking: boolean;
  permission: NotificationPermission | "unsupported";
  error: string | null;
  clearError: () => void;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
}

export function useKnitPushSubscription(
  options: UseKnitPushSubscriptionOptions = {},
): UseKnitPushSubscriptionResult {
  const providerSwPath = useKnitServiceWorkerPath();
  const serviceWorkerPath = options.serviceWorkerPath ?? providerSwPath;
  const client = useKnitClient();
  const site = useKnitSite();
  const messages = useKnitMessages();
  const { user, isAuthenticated } = useKnitSession();
  const userId = isAuthenticated ? (user?.id ?? null) : null;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const isSupported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  const vapidPublicKey = site?.push?.vapidPublicKey ?? null;
  const isAvailable =
    isSupported &&
    Boolean(serviceWorkerPath) &&
    site?.push?.enabled === true &&
    Boolean(vapidPublicKey);

  const [isSubscribed, setIsSubscribed] = useState(false);
  const statusKey = `${site?.id ?? ""}:${userId ?? ""}:${serviceWorkerPath ?? ""}`;
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const [registrationVersion, setRegistrationVersion] = useState(0);
  const [isWorking, setIsWorking] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    isSupported ? Notification.permission : "unsupported",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const listener = () => setRegistrationVersion((v) => v + 1);
    registrationListeners.add(listener);
    return () => {
      registrationListeners.delete(listener);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: registrationVersion re-runs the check
  useEffect(() => {
    if (!isSupported || !isAuthenticated || !serviceWorkerPath) {
      setIsSubscribed(false);
      setCheckedKey(statusKey);
      return;
    }
    let cancelled = false;
    findMatchingRegistration(serviceWorkerPath)
      .then((reg) => reg?.pushManager.getSubscription() ?? null)
      .then((sub) => {
        if (cancelled) return;
        setCheckedKey(statusKey);
        if (!sub) {
          setIsSubscribed(false);
          return;
        }
        // Without the permission nothing is shown, whatever was registered before
        setIsSubscribed(
          Notification.permission === "granted" &&
            (isRecordedRegistration(site?.id, userId, sub.endpoint) ||
              migrateLegacyRegistration(site?.id, userId, sub.endpoint)),
        );
      })
      .catch(() => {
        if (cancelled) return;
        setCheckedKey(statusKey);
        setIsSubscribed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    isSupported,
    serviceWorkerPath,
    site?.id,
    userId,
    statusKey,
    registrationVersion,
  ]);

  const clearError = useCallback(() => setError(null), []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!isAvailable || !vapidPublicKey || !isAuthenticated || !serviceWorkerPath) return false;
    setIsWorking(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setError(
          perm === "denied"
            ? messagesRef.current.errors.pushPermissionDenied
            : messagesRef.current.errors.pushPermissionDismissed,
        );
        return false;
      }
      const registration = await navigator.serviceWorker.register(serviceWorkerPath);
      await waitForActiveWorker(registration);
      const existing = await registration.pushManager.getSubscription();
      const sub =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
        }));
      const p256dhBuf = sub.getKey("p256dh");
      const authBuf = sub.getKey("auth");
      if (!p256dhBuf || !authBuf) {
        throw new Error("Missing push subscription keys.");
      }
      await client.registerPushSubscription({
        endpoint: sub.endpoint,
        keys: {
          p256dh: arrayBufferToBase64Url(p256dhBuf),
          auth: arrayBufferToBase64Url(authBuf),
        },
        origin: window.location.origin,
      });
      if (site?.id && userId) {
        writeRegistrationRecord(registrationRecord(site.id, userId, sub.endpoint));
      }
      setIsSubscribed(true);
      notifyRegistrationChanged();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: messagesRef.current.errors.pushSubscribeFailed,
        }),
      );
      return false;
    } finally {
      setIsWorking(false);
    }
  }, [client, isAuthenticated, isAvailable, serviceWorkerPath, site?.id, userId, vapidPublicKey]);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    if (!isSupported || !isAuthenticated || !serviceWorkerPath) return false;
    setIsWorking(true);
    setError(null);
    try {
      const reg = await findMatchingRegistration(serviceWorkerPath);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await client.deletePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      writeRegistrationRecord(null);
      setIsSubscribed(false);
      notifyRegistrationChanged();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: messagesRef.current.errors.pushSubscribeFailed,
        }),
      );
      return false;
    } finally {
      setIsWorking(false);
    }
  }, [client, isAuthenticated, isSupported, serviceWorkerPath]);

  return {
    isSupported,
    isAvailable,
    isSubscribed,
    isChecked: checkedKey === statusKey,
    isWorking,
    permission,
    error,
    clearError,
    subscribe,
    unsubscribe,
  };
}
