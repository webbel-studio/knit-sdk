"use client";

import { type ReactNode, createContext, useContext } from "react";
import {
  type UseKnitModerationOptions,
  type UseKnitModerationResult,
  useKnitModeration,
} from "../hooks/useKnitModeration";

export type ModerationContextValue = UseKnitModerationResult;

const ModerationContext = createContext<ModerationContextValue | null>(null);

export function useModerationContext(): ModerationContextValue {
  const ctx = useContext(ModerationContext);
  if (!ctx) {
    throw new Error("Moderation.* components must be used within <Moderation.Root>.");
  }
  return ctx;
}

export interface ModerationRootProps extends UseKnitModerationOptions {
  children: ReactNode;
}

function ModerationRoot({
  initialTab,
  onOpenCountChange,
  onPendingCountChange,
  onModerationChanged,
  children,
}: ModerationRootProps) {
  const state = useKnitModeration({
    initialTab,
    onOpenCountChange,
    onPendingCountChange,
    onModerationChanged,
  });

  return <ModerationContext.Provider value={state}>{children}</ModerationContext.Provider>;
}

export interface ModerationPendingListState {
  items: UseKnitModerationResult["pending"];
  pendingCount: number;
  isLoading: boolean;
  /** ID of the reply being approved or rejected */
  busyId: string | null;
  approve: UseKnitModerationResult["approveReply"];
  reject: UseKnitModerationResult["rejectReply"];
}

/**
 * List of pending replies (for site admins). Rendering is left to children, which only get the approve and reject actions.
 * Build your own approval screen from this part and `Moderation.Root`
 */
function ModerationPendingList({
  children,
}: {
  children: (state: ModerationPendingListState) => ReactNode;
}) {
  const { pending, pendingCount, isLoadingPending, busyPendingId, approveReply, rejectReply } =
    useModerationContext();
  return (
    <>
      {children({
        items: pending,
        pendingCount,
        isLoading: isLoadingPending,
        busyId: busyPendingId,
        approve: approveReply,
        reject: rejectReply,
      })}
    </>
  );
}

function ModerationError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = useModerationContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

export const Moderation = {
  Root: ModerationRoot,
  PendingList: ModerationPendingList,
  Error: ModerationError,
};
