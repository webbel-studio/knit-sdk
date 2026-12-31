import { type JSX, createContext, useContext } from "solid-js";
import {
  type UseKnitModerationOptions,
  type UseKnitModerationResult,
  useKnitModeration,
} from "../hooks/useKnitModeration";
import { ErrorPart } from "./internal";

export type ModerationContextValue = UseKnitModerationResult;

const ModerationContext = createContext<ModerationContextValue | null>(null);

/** The moderation state. A getter object: do not destructure it. */
export function useModerationContext(): ModerationContextValue {
  const ctx = useContext(ModerationContext);
  if (!ctx) {
    throw new Error("Moderation.* components must be used within <Moderation.Root>.");
  }
  return ctx;
}

export interface ModerationRootProps extends UseKnitModerationOptions {
  children: JSX.Element;
}

function ModerationRoot(props: ModerationRootProps) {
  const state = useKnitModeration(() => ({
    initialTab: props.initialTab,
    onOpenCountChange: props.onOpenCountChange,
    onPendingCountChange: props.onPendingCountChange,
    onModerationChanged: props.onModerationChanged,
  }));

  return <ModerationContext.Provider value={state}>{props.children}</ModerationContext.Provider>;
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
 * The state is a getter object: do not destructure it.
 * Build your own approval screen from this part and `Moderation.Root`
 */
function ModerationPendingList(props: {
  children: (state: ModerationPendingListState) => JSX.Element;
}) {
  const ctx = useModerationContext();
  const state: ModerationPendingListState = {
    get items() {
      return ctx.pending;
    },
    get pendingCount() {
      return ctx.pendingCount;
    },
    get isLoading() {
      return ctx.isLoadingPending;
    },
    get busyId() {
      return ctx.busyPendingId;
    },
    approve: ctx.approveReply,
    reject: ctx.rejectReply,
  };
  return <>{props.children(state)}</>;
}

function ModerationError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = useModerationContext();
  return (
    <ErrorPart
      error={ctx.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
  );
}

export const Moderation = {
  Root: ModerationRoot,
  PendingList: ModerationPendingList,
  Error: ModerationError,
};
