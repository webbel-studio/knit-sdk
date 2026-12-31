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
import { type Setter, batch, createEffect, createSignal, on, onCleanup } from "solid-js";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSpaces,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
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
  setAdminBackdoorOpen: Setter<boolean>;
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

/**
 * State of the site admin controls (counts for the ⚙ dot, space settings, export, admin shortcut).
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor.
 */
export function useKnitSiteAdmin(
  options: MaybeAccessor<UseKnitSiteAdminOptions> = {},
): UseKnitSiteAdminResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const { refresh } = useKnitAuth();
  const session = useKnitSession();
  const { upsertSpace } = useKnitSpaces({ enabled: false });
  const moderation = useKnitModerationSignal();
  const messages = useKnitMessages();

  const [openReportsCount, setOpenReportsCount] = createSignal(0);
  const [pendingCount, setPendingCount] = createSignal(0);
  const [savingSpaceKey, setSavingSpaceKey] = createSignal<KnitSpaceKey | null>(null);
  const [isSavingSiteSettings, setIsSavingSiteSettings] = createSignal(false);
  const [pendingWiden, setPendingWiden] = createSignal<KnitPendingWiden | null>(null);
  const [adminBackdoorOpen, setAdminBackdoorOpen] = createSignal(false);
  const [isExporting, setIsExporting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Keep a stale response from overwriting a count fetched later or set by the panel
  let reportsCountSeq = 0;
  let pendingCountSeq = 0;
  const setReportsCountNow = (count: number) => {
    reportsCountSeq++;
    setOpenReportsCount(count);
  };
  const setPendingCountNow = (count: number) => {
    pendingCountSeq++;
    setPendingCount(count);
  };

  const refreshOpenReportsCount = async () => {
    if (!session.canManageSite) {
      setOpenReportsCount(0);
      return;
    }
    const seq = ++reportsCountSeq;
    try {
      const res = await client.listReports({ status: "open", pageSize: 1 });
      if (seq !== reportsCountSeq) return;
      setOpenReportsCount(res.openCount);
    } catch {
      // A failure to fetch the unprocessed report count is not fatal
    }
  };

  const refreshPendingCount = async () => {
    if (!session.canManageSite) {
      setPendingCount(0);
      return;
    }
    const seq = ++pendingCountSeq;
    try {
      const res = await client.listPendingReplies({ pageSize: 1 });
      if (seq !== pendingCountSeq) return;
      setPendingCount(res.pendingCount);
    } catch {
      // A failure to fetch the pending count is not fatal
    }
  };

  createEffect(
    on([() => session.canManageSite, () => moderation.version], ([canManageSite]) => {
      if (!canManageSite) {
        batch(() => {
          setOpenReportsCount(0);
          setPendingCount(0);
        });
        return;
      }
      void refreshOpenReportsCount();
      void refreshPendingCount();
    }),
  );

  // On logout or user switch, keep the next person from confirming the previous admin's pending "widen" confirmation
  // Also discard responses to in-flight changes by generation number (so the previous admin's pending confirmation and space state do not show on the next person's screen)
  let settingsGen = 0;
  useOnSessionChange(() => {
    settingsGen++;
    batch(() => {
      setSavingSpaceKey(null);
      setPendingWiden(null);
      setError(null);
    });
  });

  const spaceSettingsGuard = useExclusiveRun();
  const siteSettingsGuard = useExclusiveRun();
  const exportGuard = useExclusiveRun();

  const updateSpaceSettings = async (
    spaceKey: KnitSpaceKey,
    input: KnitUpdateSpaceSettingsInput,
  ): Promise<boolean> => {
    if (!spaceSettingsGuard.enter()) return false;
    const gen = settingsGen;
    batch(() => {
      setSavingSpaceKey(spaceKey);
      setError(null);
      // When another change starts, drop the previous pending confirmation (so a stale one does not remain)
      setPendingWiden(null);
    });
    try {
      const res = await client.updateSpaceSettings(spaceKey, input);
      if (gen !== settingsGen) return false;
      upsertSpace(res.space);
      return true;
    } catch (err) {
      if (gen !== settingsGen) return false;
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
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.spaceSettingsUpdateFailed,
        }),
      );
      return false;
    } finally {
      if (gen === settingsGen) setSavingSpaceKey(null);
      spaceSettingsGuard.leave();
    }
  };

  const cancelWiden = () => setPendingWiden(null);
  const confirmWiden = async (): Promise<boolean> => {
    const widen = pendingWiden();
    if (!widen) return false;
    const { spaceKey, input, from } = widen;
    setPendingWiden(null);
    return updateSpaceSettings(spaceKey, { ...input, confirmWiden: true, confirmedFrom: from });
  };

  createEffect(
    on(
      () => o().enableAdminShortcut ?? false,
      (enabled) => {
        if (!enabled) return;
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
        onCleanup(() => window.removeEventListener("keydown", onKeyDown));
      },
    ),
  );

  const updateSiteSettings = async (input: KnitUpdateSiteSettingsInput): Promise<boolean> => {
    if (!siteSettingsGuard.enter()) return false;
    setIsSavingSiteSettings(true);
    setError(null);
    try {
      await client.updateSiteSettings(input);
      await refresh();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.siteSettingsUpdateFailed,
        }),
      );
      return false;
    } finally {
      setIsSavingSiteSettings(false);
      siteSettingsGuard.leave();
    }
  };

  const exportData = async (): Promise<KnitExportPayload | null> => {
    if (!exportGuard.enter()) return null;
    setIsExporting(true);
    setError(null);
    try {
      return await client.exportSiteData();
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: messages.errors.exportFailed }));
      return null;
    } finally {
      setIsExporting(false);
      exportGuard.leave();
    }
  };

  return {
    get pendingWiden() {
      return pendingWiden();
    },
    confirmWiden,
    cancelWiden,
    get openReportsCount() {
      return openReportsCount();
    },
    setOpenReportsCount: setReportsCountNow,
    refreshOpenReportsCount,
    get pendingCount() {
      return pendingCount();
    },
    setPendingCount: setPendingCountNow,
    refreshPendingCount,
    get adminBackdoorOpen() {
      return adminBackdoorOpen();
    },
    setAdminBackdoorOpen,
    get isExporting() {
      return isExporting();
    },
    get isSavingSiteSettings() {
      return isSavingSiteSettings();
    },
    get savingSpaceKey() {
      return savingSpaceKey();
    },
    get error() {
      return error();
    },
    updateSiteSettings,
    updateSpaceSettings,
    exportData,
  };
}
