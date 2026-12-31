import type { ReportReason } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { createSignal } from "solid-js";
import { useKnitClient, useKnitMessages } from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";

export interface UseKnitReportOptions {
  commentId: string;
  onReported?: () => void;
}

export interface UseKnitReportResult {
  reason: ReportReason;
  setReason: (reason: ReportReason) => void;
  detail: string;
  setDetail: (detail: string) => void;
  isSubmitting: boolean;
  submitted: boolean;
  error: string | null;
  submit: () => Promise<boolean>;
}

/**
 * Report form state. Returns a getter object: read the fields inside JSX, effects or memos,
 * and do not destructure it. `options` may be an accessor.
 */
export function useKnitReport(options: MaybeAccessor<UseKnitReportOptions>): UseKnitReportResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const [reason, setReason] = createSignal<ReportReason>("spam");
  const [detail, setDetail] = createSignal("");
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [submitted, setSubmitted] = createSignal(false);

  const submit = async (): Promise<boolean> => {
    if (isSubmitting() || submitted()) return false;
    const { commentId, onReported } = resolveAccessor(options);
    setIsSubmitting(true);
    setError(null);
    try {
      await client.createReport(commentId, {
        reason: reason(),
        detail: detail().trim() || null,
      });
      setSubmitted(true);
      onReported?.();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.reportSubmitFailed,
          rateLimited: messages.errors.reportRateLimited,
        }),
      );
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    get reason() {
      return reason();
    },
    setReason: (value) => setReason(() => value),
    get detail() {
      return detail();
    },
    setDetail: (value) => setDetail(() => value),
    get isSubmitting() {
      return isSubmitting();
    },
    get submitted() {
      return submitted();
    },
    get error() {
      return error();
    },
    submit,
  };
}
