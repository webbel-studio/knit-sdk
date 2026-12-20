"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitServiceWorkerPath,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";
import { resolveKnitErrorMessage } from "../utils/errors";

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

function pushRegStorageKey(siteId: string | undefined, userId: string | null): string | null {
  if (!siteId || !userId || typeof window === "undefined") return null;
  return `knit_push_reg:${siteId}:${userId}:${window.location.origin}`;
}

function readRecordedEndpoint(siteId: string | undefined, userId: string | null): string | null {
  const key = pushRegStorageKey(siteId, userId);
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRecordedEndpoint(
  siteId: string | undefined,
  userId: string | null,
  endpoint: string | null,
): void {
  const key = pushRegStorageKey(siteId, userId);
  if (!key) return;
  try {
    if (endpoint) {
      window.localStorage.setItem(key, endpoint);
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

export interface UseKnitPushSubscriptionOptions {
  /** Path to the Service Worker file placed on the host site (falls back to KnitProvider's `serviceWorkerPath`) */
  serviceWorkerPath?: string;
}

export interface UseKnitPushSubscriptionResult {
  isSupported: boolean;
  isAvailable: boolean;
  isSubscribed: boolean;
  isWorking: boolean;
  permission: NotificationPermission | "unsupported";
  error: string | null;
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
  const [isWorking, setIsWorking] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    isSupported ? Notification.permission : "unsupported",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupported || !isAuthenticated || !serviceWorkerPath) {
      setIsSubscribed(false);
      return;
    }
    let cancelled = false;
    findMatchingRegistration(serviceWorkerPath)
      .then((reg) => reg?.pushManager.getSubscription() ?? null)
      .then((sub) => {
        if (cancelled) return;
        if (!sub) {
          setIsSubscribed(false);
          return;
        }
        const recorded = readRecordedEndpoint(site?.id, userId);
        setIsSubscribed(recorded === sub.endpoint);
      })
      .catch(() => {
        if (!cancelled) setIsSubscribed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isSupported, serviceWorkerPath, site?.id, userId]);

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
      writeRecordedEndpoint(site?.id, userId, sub.endpoint);
      setIsSubscribed(true);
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
      writeRecordedEndpoint(site?.id, userId, null);
      setIsSubscribed(false);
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
  }, [client, isAuthenticated, isSupported, serviceWorkerPath, site?.id, userId]);

  return {
    isSupported,
    isAvailable,
    isSubscribed,
    isWorking,
    permission,
    error,
    subscribe,
    unsubscribe,
  };
}
