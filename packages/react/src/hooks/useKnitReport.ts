"use client";

import type { ReportReason } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useState } from "react";
import { useKnitClient, useKnitMessages } from "../context/KnitProvider";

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

export function useKnitReport({
  commentId,
  onReported,
}: UseKnitReportOptions): UseKnitReportResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const { errors } = messages;
  const [reason, setReason] = useState<ReportReason>("spam");
  const [detail, setDetail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const submit = useCallback(async (): Promise<boolean> => {
    if (isSubmitting || submitted) return false;
    setIsSubmitting(true);
    setError(null);
    try {
      await client.createReport(commentId, {
        reason,
        detail: detail.trim() || null,
      });
      setSubmitted(true);
      onReported?.();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: errors.reportSubmitFailed,
          rateLimited: errors.reportRateLimited,
        }),
      );
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [client, commentId, detail, errors, messages, isSubmitting, onReported, reason, submitted]);

  return {
    reason,
    setReason,
    detail,
    setDetail,
    isSubmitting,
    submitted,
    error,
    submit,
  };
}
