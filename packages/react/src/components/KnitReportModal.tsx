"use client";

import type { KnitPost, ReportReason } from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import { useEffect, useId } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { Report, useReportContext } from "../primitives/Report";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitReportModalProps {
  comment: KnitPost;
  onClose: () => void;
  onReported?: () => void;
}

const REPORT_REASON_ORDER: readonly ReportReason[] = [
  "spam",
  "harassment",
  "inappropriate",
  "other",
];

function ReportReasonOptions() {
  const { reason } = useReportContext();
  const m = useKnitMessages();
  const baseId = useId();
  return (
    <div className="knit-report-options">
      {REPORT_REASON_ORDER.map((value) => {
        const opt = m.report.reasons[value];
        const optionId = `${baseId}-${value}`;
        return (
          <label
            key={value}
            htmlFor={optionId}
            className={cn("knit-report-option", reason === value && "knit-report-option-selected")}
          >
            <Report.ReasonRadio id={optionId} value={value} />
            <span className="knit-report-option-text">
              <strong>{opt.label}</strong>
              <span className="knit-muted">{opt.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

function ReportCancelButton({ onClose }: { onClose: () => void }) {
  const { isSubmitting } = useReportContext();
  const m = useKnitMessages();
  return (
    <button
      type="button"
      className="knit-btn knit-btn-ghost"
      disabled={isSubmitting}
      onClick={onClose}
    >
      {m.common.cancel}
    </button>
  );
}

export function KnitReportModal({ comment, onClose, onReported }: KnitReportModalProps) {
  const m = useKnitMessages();
  const detailInputId = useId();
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <KnitDefaultStyles />
      <dialog open className="knit-modal-backdrop" aria-label={m.report.dialogAriaLabel}>
        <button
          type="button"
          className="knit-modal-dismiss"
          onClick={onClose}
          aria-label={m.report.closeBackdropAriaLabel}
        />
        <div className="knit-modal-panel">
          <header className="knit-modal-header">
            <h3 className="knit-modal-title">{m.report.title}</h3>
            <button
              type="button"
              className="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={m.common.close}
              onClick={onClose}
            >
              ✕
            </button>
          </header>

          <div className="knit-modal-body">
            <Report.Root commentId={comment.id} onReported={onReported}>
              <Report.Success>
                <div className="knit-report-done">
                  <p className="knit-report-done-title">{m.report.doneTitle}</p>
                  <p className="knit-muted">{m.report.doneDescription}</p>
                  <div className="knit-editor-actions">
                    <button type="button" className="knit-btn knit-btn-primary" onClick={onClose}>
                      {m.common.close}
                    </button>
                  </div>
                </div>
              </Report.Success>

              <Report.Form className="knit-profile-form">
                {comment.body ? (
                  <div className="knit-report-target-preview">
                    <span className="knit-field-label">{m.report.targetCommentLabel}</span>
                    <p className="knit-report-target-body">
                      {comment.body.length > 160 ? `${comment.body.slice(0, 160)}…` : comment.body}
                    </p>
                  </div>
                ) : null}

                <fieldset className="knit-report-fieldset">
                  <legend className="knit-field-label">{m.report.reasonLegend}</legend>
                  <ReportReasonOptions />
                </fieldset>

                <label htmlFor={detailInputId} className="knit-form-field">
                  <span className="knit-field-label">{m.report.detailLabel}</span>
                  <Report.DetailInput
                    id={detailInputId}
                    className="knit-textarea"
                    rows={3}
                    placeholder={m.report.detailPlaceholder}
                  />
                </label>

                <p className="knit-muted knit-report-notice">{m.report.operatorNotice}</p>

                <Report.Error className="knit-error" />

                <div className="knit-editor-actions">
                  <ReportCancelButton onClose={onClose} />
                  <Report.Submit className="knit-btn knit-btn-danger">
                    {({ isSubmitting }) => (isSubmitting ? m.common.submitting : m.report.submit)}
                  </Report.Submit>
                </div>
              </Report.Form>
            </Report.Root>
          </div>
        </div>
      </dialog>
    </>
  );
}
