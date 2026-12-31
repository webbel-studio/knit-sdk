"use client";

import {
  type KnitExportPayload,
  KnitRequestError,
  type KnitSpaceKey,
  type KnitSpaceLockedMode,
  type KnitSpaceReadableBy,
  type KnitUpdateSiteSettingsInput,
  type KnitUpdateSpaceSettingsInput,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useExclusiveRun } from "./useExclusiveRun";
import { useOnSessionChange } from "./useOnSessionChange";

export interface UseKnitSiteAdminOptions {
  /** Enable the `?knit_admin=1` query and the `Cmd/Ctrl+Shift+K` backdoor shortcut (default: false) */
  enableAdminShortcut?: boolean;
}

/**
 * A change that widens who can read, awaiting confirmation (the API refused it with 409 `SPACE_WIDEN_UNCONFIRMED`).
 * Show the counts and who will gain access, get confirmation, then resend with `confirmWiden`
 */
export interface KnitPendingWiden {
  spaceKey: KnitSpaceKey;
  input: KnitUpdateSpaceSettingsInput;
  /** Who can read after the change (a change that keeps `members` but shows headlines is `lockedMode: "headline"`) */
  to: "public" | "members" | "headline" | "membersHeadline";
  postCount: number;
  replyCount: number;
  /** State when the confirmation was shown (sent again on resend. The API stops it if it changed meanwhile) */
  from: { readableBy: KnitSpaceReadableBy; lockedMode: KnitSpaceLockedMode };
}

export interface UseKnitSiteAdminResult {
  /** The widening change awaiting confirmation (null if none) */
  pendingWiden: KnitPendingWiden | null;
  /** Confirm and resend */
  confirmWiden: () => Promise<boolean>;
  cancelWiden: () => void;
  openReportsCount: number;
  setOpenReportsCount: (count: number) => void;
  refreshOpenReportsCount: () => Promise<void>;
  /** Number of pending replies (for the ⚙ dot. Fetched by site admins only) */
  pendingCount: number;
  setPendingCount: (count: number) => void;
  refreshPendingCount: () => Promise<void>;
  adminBackdoorOpen: boolean;
  setAdminBackdoorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isExporting: boolean;
  isSavingSiteSettings: boolean;
  /** Key of the space whose settings (default reply policy, reply depth) are being saved */
  savingSpaceKey: KnitSpaceKey | null;
  error: string | null;
  updateSiteSettings: (input: KnitUpdateSiteSettingsInput) => Promise<boolean>;
  /** Change space settings. Creating and deleting spaces and the post shape are Console only */
  updateSpaceSettings: (
    spaceKey: KnitSpaceKey,
    input: KnitUpdateSpaceSettingsInput,
  ) => Promise<boolean>;
  exportData: () => Promise<KnitExportPayload | null>;
}

export function useKnitSiteAdmin(options: UseKnitSiteAdminOptions = {}): UseKnitSiteAdminResult {
  const { enableAdminShortcut = false } = options;
  const client = useKnitClient();
  const { refresh } = useKnitAuth();
  const { canManageSite } = useKnitSession();
  const { upsertSpace } = useKnitSpaces({ enabled: false });
  const { version: moderationVersion } = useKnitModerationSignal();
  const messages = useKnitMessages();
  const { errors } = messages;

  const [openReportsCount, setOpenReportsCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [savingSpaceKey, setSavingSpaceKey] = useState<KnitSpaceKey | null>(null);
  const [isSavingSiteSettings, setIsSavingSiteSettings] = useState(false);
  const [pendingWiden, setPendingWiden] = useState<KnitPendingWiden | null>(null);
  const [adminBackdoorOpen, setAdminBackdoorOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep a stale response from overwriting a count fetched later or set by the panel
  const reportsCountSeqRef = useRef(0);
  const pendingCountSeqRef = useRef(0);
  const setReportsCountNow = useCallback((count: number) => {
    reportsCountSeqRef.current++;
    setOpenReportsCount(count);
  }, []);
  const setPendingCountNow = useCallback((count: number) => {
    pendingCountSeqRef.current++;
    setPendingCount(count);
  }, []);

  const refreshOpenReportsCount = useCallback(async () => {
    if (!canManageSite) {
      setOpenReportsCount(0);
      return;
    }
    const seq = ++reportsCountSeqRef.current;
    try {
      const res = await client.listReports({ status: "open", pageSize: 1 });
      if (seq !== reportsCountSeqRef.current) return;
      setOpenReportsCount(res.openCount);
    } catch {
      // A failure to fetch the unprocessed report count is not fatal
    }
  }, [client, canManageSite]);

  const refreshPendingCount = useCallback(async () => {
    if (!canManageSite) {
      setPendingCount(0);
      return;
    }
    const seq = ++pendingCountSeqRef.current;
    try {
      const res = await client.listPendingReplies({ pageSize: 1 });
      if (seq !== pendingCountSeqRef.current) return;
      setPendingCount(res.pendingCount);
    } catch {
      // A failure to fetch the pending count is not fatal
    }
  }, [client, canManageSite]);

  useEffect(() => {
    void moderationVersion;
    if (!canManageSite) {
      setOpenReportsCount(0);
      setPendingCount(0);
      return;
    }
    void refreshOpenReportsCount();
    void refreshPendingCount();
  }, [canManageSite, moderationVersion, refreshOpenReportsCount, refreshPendingCount]);

  // On logout or user switch, keep the next person from confirming the previous admin's pending "widen" confirmation
  // Also discard responses to in-flight changes by generation number (so the previous admin's pending confirmation and space state do not show on the next person's screen)
  const settingsGenRef = useRef(0);
  useOnSessionChange(() => {
    settingsGenRef.current++;
    setSavingSpaceKey(null);
    setPendingWiden(null);
    setError(null);
  });

  const spaceSettingsGuard = useExclusiveRun();
  const siteSettingsGuard = useExclusiveRun();
  const exportGuard = useExclusiveRun();

  const updateSpaceSettings = useCallback(
    async (spaceKey: KnitSpaceKey, input: KnitUpdateSpaceSettingsInput): Promise<boolean> => {
      if (!spaceSettingsGuard.enter()) return false;
      const gen = settingsGenRef.current;
      setSavingSpaceKey(spaceKey);
      setError(null);
      // When another change starts, drop the previous pending confirmation (so a stale one does not remain)
      setPendingWiden(null);
      try {
        const res = await client.updateSpaceSettings(spaceKey, input);
        if (gen !== settingsGenRef.current) return false;
        upsertSpace(res.space);
        return true;
      } catch (err) {
        if (gen !== settingsGenRef.current) return false;
        // A widening change is resent after confirmation (not shown as an error)
        if (
          err instanceof KnitRequestError &&
          err.code === "SPACE_WIDEN_UNCONFIRMED" &&
          !input.confirmWiden
        ) {
          const details = err.details ?? {};
          // Decide by what is actually visible (members with headline display is "headline")
          const to =
            details.to === "public"
              ? "public"
              : details.lockedMode === "headline"
                ? details.from === "members"
                  ? "headline"
                  : "membersHeadline"
                : "members";
          setPendingWiden({
            spaceKey,
            input,
            to,
            postCount: Number(details.postCount ?? 0),
            replyCount: Number(details.replyCount ?? 0),
            from: {
              readableBy: details.from as KnitSpaceReadableBy,
              lockedMode: (details.fromLockedMode as KnitSpaceLockedMode | undefined) ?? "hide",
            },
          });
          return false;
        }
        setError(
          resolveKnitErrorMessage(err, messages, { fallback: errors.spaceSettingsUpdateFailed }),
        );
        return false;
      } finally {
        if (gen === settingsGenRef.current) setSavingSpaceKey(null);
        spaceSettingsGuard.leave();
      }
    },
    [client, errors, messages, spaceSettingsGuard, upsertSpace],
  );

  const cancelWiden = useCallback(() => setPendingWiden(null), []);
  const confirmWiden = useCallback(async (): Promise<boolean> => {
    if (!pendingWiden) return false;
    const { spaceKey, input, from } = pendingWiden;
    setPendingWiden(null);
    return updateSpaceSettings(spaceKey, { ...input, confirmWiden: true, confirmedFrom: from });
  }, [pendingWiden, updateSpaceSettings]);

  useEffect(() => {
    if (!enableAdminShortcut) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("knit_admin") === "1") {
      setAdminBackdoorOpen(true);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAdminBackdoorOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableAdminShortcut]);

  const updateSiteSettings = useCallback(
    async (input: KnitUpdateSiteSettingsInput): Promise<boolean> => {
      if (!siteSettingsGuard.enter()) return false;
      setIsSavingSiteSettings(true);
      setError(null);
      try {
        await client.updateSiteSettings(input);
        await refresh();
        return true;
      } catch (err) {
        setError(
          resolveKnitErrorMessage(err, messages, { fallback: errors.siteSettingsUpdateFailed }),
        );
        return false;
      } finally {
        setIsSavingSiteSettings(false);
        siteSettingsGuard.leave();
      }
    },
    [client, errors, messages, refresh, siteSettingsGuard],
  );

  const exportData = useCallback(async (): Promise<KnitExportPayload | null> => {
    if (!exportGuard.enter()) return null;
    setIsExporting(true);
    setError(null);
    try {
      return await client.exportSiteData();
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: errors.exportFailed }));
      return null;
    } finally {
      setIsExporting(false);
      exportGuard.leave();
    }
  }, [client, errors, messages, exportGuard]);

  return {
    pendingWiden,
    confirmWiden,
    cancelWiden,
    openReportsCount,
    setOpenReportsCount: setReportsCountNow,
    refreshOpenReportsCount,
    pendingCount,
    setPendingCount: setPendingCountNow,
    refreshPendingCount,
    adminBackdoorOpen,
    setAdminBackdoorOpen,
    isExporting,
    isSavingSiteSettings,
    savingSpaceKey,
    error,
    updateSiteSettings,
    updateSpaceSettings,
    exportData,
  };
}
