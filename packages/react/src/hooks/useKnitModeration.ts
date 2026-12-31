"use client";

import type { KnitBlockedUser, KnitPendingReply, KnitReport } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";
import { useExclusiveRun } from "./useExclusiveRun";
import { useOnSessionChange } from "./useOnSessionChange";

export type KnitModerationTab = "pending" | "reports" | "blocks" | "ngWords";
export type KnitReportStatusFilter = "open" | "resolved" | "dismissed" | "all";
export type KnitOwnerReportAction = "dismiss" | "delete_comment" | "block_user";

export interface UseKnitModerationOptions {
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

export function useKnitModeration({
  initialTab = "reports",
  onOpenCountChange,
  onPendingCountChange,
  onModerationChanged,
}: UseKnitModerationOptions = {}): UseKnitModerationResult {
  const client = useKnitClient();
  const { notify: notifyModeration } = useKnitModerationSignal();
  const site = useKnitSite();
  const { refresh } = useKnitAuth();
  const { canManageSite } = useKnitSession();
  const messages = useKnitMessages();
  const { errors } = messages;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [activeTab, setActiveTab] = useState<KnitModerationTab>(initialTab);
  const [statusFilter, setStatusFilter] = useState<KnitReportStatusFilter>("open");
  const [pending, setPending] = useState<KnitPendingReply[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoadingPending, setIsLoadingPending] = useState(initialTab === "pending");
  const [busyPendingId, setBusyPendingId] = useState<string | null>(null);
  const [reports, setReports] = useState<KnitReport[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [isLoadingReports, setIsLoadingReports] = useState(initialTab === "reports");
  const [busyReportId, setBusyReportId] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<KnitBlockedUser[]>([]);
  const [isLoadingBlocks, setIsLoadingBlocks] = useState(false);
  const [busyUnblockId, setBusyUnblockId] = useState<string | null>(null);

  const [ngWords, setNgWords] = useState<string[]>(site?.ngWords ?? []);
  const [ngWordInput, setNgWordInput] = useState("");
  const [isSavingNgWords, setIsSavingNgWords] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onOpenCountChangeRef = useRef(onOpenCountChange);
  onOpenCountChangeRef.current = onOpenCountChange;
  const onPendingCountChangeRef = useRef(onPendingCountChange);
  onPendingCountChangeRef.current = onPendingCountChange;
  const pendingSeqRef = useRef(0);
  const onModerationChangedRef = useRef(onModerationChanged);
  onModerationChangedRef.current = onModerationChanged;
  const reportsSeqRef = useRef(0);
  const blocksSeqRef = useRef(0);
  const pendingActionGuard = useExclusiveRun();
  const reportActionGuard = useExclusiveRun();
  const unblockGuard = useExclusiveRun();
  const ngWordsGuard = useExclusiveRun();

  useEffect(() => {
    if (site?.ngWords) {
      setNgWords(site.ngWords);
    }
  }, [site?.ngWords]);

  const reloadPending = useCallback(async () => {
    const seq = ++pendingSeqRef.current;
    setIsLoadingPending(true);
    setError(null);
    try {
      const res = await client.listPendingReplies({ pageSize: 50 });
      if (seq !== pendingSeqRef.current) return;
      setPending(res.items);
      setPendingCount(res.pendingCount);
      onPendingCountChangeRef.current?.(res.pendingCount);
    } catch (err) {
      if (seq !== pendingSeqRef.current) return;
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: errorsRef.current.pendingLoadFailed,
        }),
      );
    } finally {
      if (seq === pendingSeqRef.current) {
        setIsLoadingPending(false);
      }
    }
  }, [client]);

  const approveReply = useCallback(
    async (item: KnitPendingReply): Promise<boolean> => {
      if (!pendingActionGuard.enter()) return false;
      setBusyPendingId(item.id);
      setError(null);
      try {
        await client.approveReply(item.id, { expectedUpdatedAt: item.updatedAt });
        await reloadPending();
        notifyModeration();
        onModerationChangedRef.current?.();
        return true;
      } catch (err) {
        // Also refresh the latest list when the reply was edited or can no longer be approved.
        // Refetching the list clears the error display, so show the failure reason after it
        await reloadPending();
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.pendingApproveFailed }));
        return false;
      } finally {
        setBusyPendingId(null);
        pendingActionGuard.leave();
      }
    },
    [pendingActionGuard, client, errors, messages, notifyModeration, reloadPending],
  );

  const rejectReply = useCallback(
    async (item: KnitPendingReply): Promise<boolean> => {
      if (!pendingActionGuard.enter()) return false;
      setBusyPendingId(item.id);
      setError(null);
      try {
        await client.deletePost(item.id);
        await reloadPending();
        notifyModeration();
        onModerationChangedRef.current?.();
        return true;
      } catch (err) {
        await reloadPending();
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.commentDeleteFailed }));
        return false;
      } finally {
        setBusyPendingId(null);
        pendingActionGuard.leave();
      }
    },
    [pendingActionGuard, client, errors, messages, notifyModeration, reloadPending],
  );

  const reloadReports = useCallback(async () => {
    const seq = ++reportsSeqRef.current;
    setIsLoadingReports(true);
    setError(null);
    try {
      const res = await client.listReports({ status: statusFilter, pageSize: 50 });
      if (seq !== reportsSeqRef.current) return;
      setReports(res.items);
      setOpenCount(res.openCount);
      onOpenCountChangeRef.current?.(res.openCount);
    } catch (err) {
      if (seq !== reportsSeqRef.current) return;
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: errorsRef.current.reportsLoadFailed,
        }),
      );
    } finally {
      if (seq === reportsSeqRef.current) {
        setIsLoadingReports(false);
      }
    }
  }, [client, statusFilter]);

  const reloadBlocks = useCallback(async () => {
    const seq = ++blocksSeqRef.current;
    setIsLoadingBlocks(true);
    setError(null);
    try {
      const res = await client.listBlockedUsers();
      if (seq !== blocksSeqRef.current) return;
      setBlocks(res.items);
    } catch (err) {
      if (seq !== blocksSeqRef.current) return;
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: errorsRef.current.blocksLoadFailed,
        }),
      );
    } finally {
      if (seq === blocksSeqRef.current) {
        setIsLoadingBlocks(false);
      }
    }
  }, [client]);

  // Show counts for both tabs right after opening. For the tab not in view, fetch only the count without touching its list or filters
  const initialTabRef = useRef(initialTab);
  useEffect(() => {
    if (initialTabRef.current !== "reports") {
      const seq = reportsSeqRef.current;
      void client
        .listReports({ status: "open", pageSize: 1 })
        .then((res) => {
          if (seq !== reportsSeqRef.current) return;
          setOpenCount(res.openCount);
          onOpenCountChangeRef.current?.(res.openCount);
        })
        .catch(() => {
          // A count fetch failure is left to the load when the tab is opened
        });
    }
    if (initialTabRef.current !== "pending") {
      const seq = pendingSeqRef.current;
      void client
        .listPendingReplies({ pageSize: 1 })
        .then((res) => {
          if (seq !== pendingSeqRef.current) return;
          setPendingCount(res.pendingCount);
          onPendingCountChangeRef.current?.(res.pendingCount);
        })
        .catch(() => {});
    }
  }, [client]);

  useEffect(() => {
    if (activeTab === "pending") {
      void reloadPending();
    } else if (activeTab === "reports") {
      void reloadReports();
    } else if (activeTab === "blocks") {
      void reloadBlocks();
    }
  }, [activeTab, reloadPending, reloadReports, reloadBlocks]);

  // When the session changes, drop the pending replies, reports and blocks the previous admin could see. If still an admin, refetch the visible tab
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const canManageRef = useRef(canManageSite);
  canManageRef.current = canManageSite;
  useOnSessionChange(() => {
    pendingSeqRef.current++;
    reportsSeqRef.current++;
    blocksSeqRef.current++;
    setPending([]);
    setReports([]);
    setBlocks([]);
    setPendingCount(0);
    setOpenCount(0);
    setError(null);
    if (!canManageRef.current) return;
    if (activeTabRef.current === "pending") void reloadPending();
    else if (activeTabRef.current === "reports") void reloadReports();
    else if (activeTabRef.current === "blocks") void reloadBlocks();
  });

  const resolveReport = useCallback(
    async (reportId: string, action: KnitOwnerReportAction): Promise<boolean> => {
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
        onModerationChangedRef.current?.();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.reportResolveFailed }));
        return false;
      } finally {
        setBusyReportId(null);
        reportActionGuard.leave();
      }
    },
    [
      reportActionGuard,
      client,
      errors,
      messages,
      notifyModeration,
      reloadBlocks,
      reloadPending,
      reloadReports,
    ],
  );

  const unblockUser = useCallback(
    async (userId: string): Promise<boolean> => {
      if (!unblockGuard.enter()) return false;
      setBusyUnblockId(userId);
      setError(null);
      try {
        await client.unblockUser(userId);
        setBlocks((prev) => prev.filter((item) => item.userId !== userId));
        notifyModeration();
        onModerationChangedRef.current?.();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.unblockFailed }));
        return false;
      } finally {
        setBusyUnblockId(null);
        unblockGuard.leave();
      }
    },
    [unblockGuard, client, errors, messages, notifyModeration],
  );

  const addNgWord = useCallback(
    (word?: string): boolean => {
      const candidate = (word ?? ngWordInput).trim();
      if (!candidate) return false;
      const normalized = candidate.normalize("NFKC").toLowerCase();
      if (ngWords.some((w) => w.normalize("NFKC").toLowerCase() === normalized)) {
        if (word === undefined) setNgWordInput("");
        return false;
      }
      setNgWords((prev) => [...prev, candidate]);
      if (word === undefined) setNgWordInput("");
      return true;
    },
    [ngWordInput, ngWords],
  );

  const removeNgWord = useCallback((word: string) => {
    setNgWords((prev) => prev.filter((w) => w !== word));
  }, []);

  const saveNgWords = useCallback(async (): Promise<boolean> => {
    if (!ngWordsGuard.enter()) return false;
    setIsSavingNgWords(true);
    setError(null);
    try {
      await client.updateSiteSettings({ ngWords });
      await refresh();
      return true;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: errors.ngWordsSaveFailed }));
      return false;
    } finally {
      setIsSavingNgWords(false);
      ngWordsGuard.leave();
    }
  }, [client, errors, messages, ngWordsGuard, ngWords, refresh]);

  return {
    activeTab,
    setActiveTab,
    pending,
    pendingCount,
    isLoadingPending,
    busyPendingId,
    reloadPending,
    approveReply,
    rejectReply,
    statusFilter,
    setStatusFilter,
    reports,
    openCount,
    isLoadingReports,
    busyReportId,
    reloadReports,
    resolveReport,
    blocks,
    isLoadingBlocks,
    busyUnblockId,
    reloadBlocks,
    unblockUser,
    ngWords,
    ngWordInput,
    setNgWordInput,
    addNgWord,
    removeNgWord,
    isSavingNgWords,
    saveNgWords,
    error,
  };
}
