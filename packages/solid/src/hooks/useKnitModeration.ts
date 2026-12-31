import type { KnitBlockedUser, KnitPendingReply, KnitReport } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createSignal, on, onMount, untrack } from "solid-js";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { useExclusiveRun } from "./useExclusiveRun";
import { useOnSessionChange } from "./useOnSessionChange";

export type KnitModerationTab = "pending" | "reports" | "blocks" | "ngWords";
export type KnitReportStatusFilter = "open" | "resolved" | "dismissed" | "all";
export type KnitOwnerReportAction = "dismiss" | "delete_comment" | "block_user";

export interface UseKnitModerationOptions {
  /** The tab shown first. It is read once, when the hook is created */
  initialTab?: KnitModerationTab;
  onOpenCountChange?: (count: number) => void;
  /** Called when the pending count changes (to update the ⚙ dot) */
  onPendingCountChange?: (count: number) => void;
  onModerationChanged?: () => void;
}

export interface UseKnitModerationResult {
  activeTab: KnitModerationTab;
  setActiveTab: (tab: KnitModerationTab) => void;
  pending: KnitPendingReply[];
  pendingCount: number;
  isLoadingPending: boolean;
  busyPendingId: string | null;
  reloadPending: () => Promise<void>;
  /** Publish a pending reply */
  approveReply: (item: KnitPendingReply) => Promise<boolean>;
  /** Reject (delete) a pending reply */
  rejectReply: (item: KnitPendingReply) => Promise<boolean>;
  statusFilter: KnitReportStatusFilter;
  setStatusFilter: (filter: KnitReportStatusFilter) => void;
  reports: KnitReport[];
  openCount: number;
  isLoadingReports: boolean;
  busyReportId: string | null;
  reloadReports: () => Promise<void>;
  resolveReport: (reportId: string, action: KnitOwnerReportAction) => Promise<boolean>;
  blocks: KnitBlockedUser[];
  isLoadingBlocks: boolean;
  busyUnblockId: string | null;
  reloadBlocks: () => Promise<void>;
  unblockUser: (userId: string) => Promise<boolean>;
  ngWords: string[];
  ngWordInput: string;
  setNgWordInput: (value: string) => void;
  addNgWord: (word?: string) => boolean;
  removeNgWord: (word: string) => void;
  isSavingNgWords: boolean;
  saveNgWords: () => Promise<boolean>;
  error: string | null;
}

/**
 * State of the moderation panel (pending replies, reports, blocks, NG words).
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor (`initialTab` is read once).
 */
export function useKnitModeration(
  options: MaybeAccessor<UseKnitModerationOptions> = {},
): UseKnitModerationResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const { notify: notifyModeration } = useKnitModerationSignal();
  const site = useKnitSite();
  const { refresh } = useKnitAuth();
  const session = useKnitSession();
  const messages = useKnitMessages();

  const initialTab = untrack(() => o().initialTab ?? "reports");
  const [activeTab, setActiveTab] = createSignal<KnitModerationTab>(initialTab);
  const [statusFilter, setStatusFilter] = createSignal<KnitReportStatusFilter>("open");
  const [pending, setPending] = createSignal<KnitPendingReply[]>([]);
  const [pendingCount, setPendingCount] = createSignal(0);
  const [isLoadingPending, setIsLoadingPending] = createSignal(initialTab === "pending");
  const [busyPendingId, setBusyPendingId] = createSignal<string | null>(null);
  const [reports, setReports] = createSignal<KnitReport[]>([]);
  const [openCount, setOpenCount] = createSignal(0);
  const [isLoadingReports, setIsLoadingReports] = createSignal(initialTab === "reports");
  const [busyReportId, setBusyReportId] = createSignal<string | null>(null);

  const [blocks, setBlocks] = createSignal<KnitBlockedUser[]>([]);
  const [isLoadingBlocks, setIsLoadingBlocks] = createSignal(false);
  const [busyUnblockId, setBusyUnblockId] = createSignal<string | null>(null);

  const [ngWords, setNgWords] = createSignal<string[]>(untrack(() => site()?.ngWords ?? []));
  const [ngWordInput, setNgWordInput] = createSignal("");
  const [isSavingNgWords, setIsSavingNgWords] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  let pendingSeq = 0;
  let reportsSeq = 0;
  let blocksSeq = 0;
  const pendingActionGuard = useExclusiveRun();
  const reportActionGuard = useExclusiveRun();
  const unblockGuard = useExclusiveRun();
  const ngWordsGuard = useExclusiveRun();

  createEffect(
    on(
      () => site()?.ngWords,
      (words) => {
        if (words) setNgWords(words);
      },
    ),
  );

  const reloadPending = async () => {
    const seq = ++pendingSeq;
    batch(() => {
      setIsLoadingPending(true);
      setError(null);
    });
    try {
      const res = await client.listPendingReplies({ pageSize: 50 });
      if (seq !== pendingSeq) return;
      batch(() => {
        setPending(res.items);
        setPendingCount(res.pendingCount);
      });
      o().onPendingCountChange?.(res.pendingCount);
    } catch (err) {
      if (seq !== pendingSeq) return;
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.pendingLoadFailed }),
      );
    } finally {
      if (seq === pendingSeq) {
        setIsLoadingPending(false);
      }
    }
  };

  const approveReply = async (item: KnitPendingReply): Promise<boolean> => {
    if (!pendingActionGuard.enter()) return false;
    setBusyPendingId(item.id);
    setError(null);
    try {
      await client.approveReply(item.id, { expectedUpdatedAt: item.updatedAt });
      await reloadPending();
      notifyModeration();
      o().onModerationChanged?.();
      return true;
    } catch (err) {
      // Also refresh the latest list when the reply was edited or can no longer be approved.
      // Refetching the list clears the error display, so show the failure reason after it
      await reloadPending();
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.pendingApproveFailed,
        }),
      );
      return false;
    } finally {
      setBusyPendingId(null);
      pendingActionGuard.leave();
    }
  };

  const rejectReply = async (item: KnitPendingReply): Promise<boolean> => {
    if (!pendingActionGuard.enter()) return false;
    setBusyPendingId(item.id);
    setError(null);
    try {
      await client.deletePost(item.id);
      await reloadPending();
      notifyModeration();
      o().onModerationChanged?.();
      return true;
    } catch (err) {
      await reloadPending();
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.commentDeleteFailed }),
      );
      return false;
    } finally {
      setBusyPendingId(null);
      pendingActionGuard.leave();
    }
  };

  const reloadReports = async () => {
    const seq = ++reportsSeq;
    batch(() => {
      setIsLoadingReports(true);
      setError(null);
    });
    try {
      const res = await client.listReports({ status: statusFilter(), pageSize: 50 });
      if (seq !== reportsSeq) return;
      batch(() => {
        setReports(res.items);
        setOpenCount(res.openCount);
      });
      o().onOpenCountChange?.(res.openCount);
    } catch (err) {
      if (seq !== reportsSeq) return;
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.reportsLoadFailed }),
      );
    } finally {
      if (seq === reportsSeq) {
        setIsLoadingReports(false);
      }
    }
  };

  const reloadBlocks = async () => {
    const seq = ++blocksSeq;
    batch(() => {
      setIsLoadingBlocks(true);
      setError(null);
    });
    try {
      const res = await client.listBlockedUsers();
      if (seq !== blocksSeq) return;
      setBlocks(res.items);
    } catch (err) {
      if (seq !== blocksSeq) return;
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.blocksLoadFailed }),
      );
    } finally {
      if (seq === blocksSeq) {
        setIsLoadingBlocks(false);
      }
    }
  };

  // Show counts for both tabs right after opening. For the tab not in view, fetch only the count without touching its list or filters
  onMount(() => {
    if (initialTab !== "reports") {
      const seq = reportsSeq;
      void client
        .listReports({ status: "open", pageSize: 1 })
        .then((res) => {
          if (seq !== reportsSeq) return;
          setOpenCount(res.openCount);
          o().onOpenCountChange?.(res.openCount);
        })
        .catch(() => {
          // A count fetch failure is left to the load when the tab is opened
        });
    }
    if (initialTab !== "pending") {
      const seq = pendingSeq;
      void client
        .listPendingReplies({ pageSize: 1 })
        .then((res) => {
          if (seq !== pendingSeq) return;
          setPendingCount(res.pendingCount);
          o().onPendingCountChange?.(res.pendingCount);
        })
        .catch(() => {});
    }
  });

  // Load the visible tab on setup and whenever the tab changes. Changing the report status filter
  // reloads the reports as well (React's `reloadReports` identity changed with the filter)
  createEffect(
    on([activeTab, statusFilter], ([tab], prev) => {
      if (tab === "pending") {
        if (!prev || prev[0] !== tab) void reloadPending();
      } else if (tab === "reports") {
        void reloadReports();
      } else if (tab === "blocks") {
        if (!prev || prev[0] !== tab) void reloadBlocks();
      }
    }),
  );

  // When the session changes, drop the pending replies, reports and blocks the previous admin could see. If still an admin, refetch the visible tab
  useOnSessionChange(() => {
    pendingSeq++;
    reportsSeq++;
    blocksSeq++;
    batch(() => {
      setPending([]);
      setReports([]);
      setBlocks([]);
      setPendingCount(0);
      setOpenCount(0);
      setError(null);
    });
    if (!session.canManageSite) return;
    const tab = activeTab();
    if (tab === "pending") void reloadPending();
    else if (tab === "reports") void reloadReports();
    else if (tab === "blocks") void reloadBlocks();
  });

  const resolveReport = async (
    reportId: string,
    action: KnitOwnerReportAction,
  ): Promise<boolean> => {
    if (!reportActionGuard.enter()) return false;
    setBusyReportId(reportId);
    setError(null);
    try {
      await client.resolveReport(reportId, { action });
      await reloadReports();
      if (action === "block_user") {
        // Blocking a user deletes their pending replies
        await reloadPending();
        void reloadBlocks();
      }
      notifyModeration();
      o().onModerationChanged?.();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.reportResolveFailed }),
      );
      return false;
    } finally {
      setBusyReportId(null);
      reportActionGuard.leave();
    }
  };

  const unblockUser = async (userId: string): Promise<boolean> => {
    if (!unblockGuard.enter()) return false;
    setBusyUnblockId(userId);
    setError(null);
    try {
      await client.unblockUser(userId);
      setBlocks((prev) => prev.filter((item) => item.userId !== userId));
      notifyModeration();
      o().onModerationChanged?.();
      return true;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: messages.errors.unblockFailed }));
      return false;
    } finally {
      setBusyUnblockId(null);
      unblockGuard.leave();
    }
  };

  const addNgWord = (word?: string): boolean => {
    const candidate = (word ?? ngWordInput()).trim();
    if (!candidate) return false;
    const normalized = candidate.normalize("NFKC").toLowerCase();
    if (ngWords().some((w) => w.normalize("NFKC").toLowerCase() === normalized)) {
      if (word === undefined) setNgWordInput("");
      return false;
    }
    setNgWords((prev) => [...prev, candidate]);
    if (word === undefined) setNgWordInput("");
    return true;
  };

  const removeNgWord = (word: string) => {
    setNgWords((prev) => prev.filter((w) => w !== word));
  };

  const saveNgWords = async (): Promise<boolean> => {
    if (!ngWordsGuard.enter()) return false;
    setIsSavingNgWords(true);
    setError(null);
    try {
      await client.updateSiteSettings({ ngWords: ngWords() });
      await refresh();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.ngWordsSaveFailed }),
      );
      return false;
    } finally {
      setIsSavingNgWords(false);
      ngWordsGuard.leave();
    }
  };

  return {
    get activeTab() {
      return activeTab();
    },
    setActiveTab: (tab) => setActiveTab(() => tab),
    get pending() {
      return pending();
    },
    get pendingCount() {
      return pendingCount();
    },
    get isLoadingPending() {
      return isLoadingPending();
    },
    get busyPendingId() {
      return busyPendingId();
    },
    reloadPending,
    approveReply,
    rejectReply,
    get statusFilter() {
      return statusFilter();
    },
    setStatusFilter: (filter) => setStatusFilter(() => filter),
    get reports() {
      return reports();
    },
    get openCount() {
      return openCount();
    },
    get isLoadingReports() {
      return isLoadingReports();
    },
    get busyReportId() {
      return busyReportId();
    },
    reloadReports,
    resolveReport,
    get blocks() {
      return blocks();
    },
    get isLoadingBlocks() {
      return isLoadingBlocks();
    },
    get busyUnblockId() {
      return busyUnblockId();
    },
    reloadBlocks,
    unblockUser,
    get ngWords() {
      return ngWords();
    },
    get ngWordInput() {
      return ngWordInput();
    },
    setNgWordInput: (value) => setNgWordInput(() => value),
    addNgWord,
    removeNgWord,
    get isSavingNgWords() {
      return isSavingNgWords();
    },
    saveNgWords,
    get error() {
      return error();
    },
  };
}
