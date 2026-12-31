import type { KnitPost, ReportReason } from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import { For, Show, createUniqueId, onCleanup, onMount } from "solid-js";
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
  const ctx = useReportContext();
  const m = useKnitMessages();
  const baseId = createUniqueId();
  return (
    <div class="knit-report-options">
      <For each={REPORT_REASON_ORDER}>
        {(value) => {
          const optionId = `${baseId}-${value}`;
          return (
            <label
              for={optionId}
              class={cn(
                "knit-report-option",
                ctx.reason === value && "knit-report-option-selected",
              )}
            >
              <Report.ReasonRadio id={optionId} value={value} />
              <span class="knit-report-option-text">
                <strong>{m.report.reasons[value].label}</strong>
                <span class="knit-muted">{m.report.reasons[value].description}</span>
              </span>
            </label>
          );
        }}
      </For>
    </div>
  );
}

function ReportCancelButton(props: { onClose: () => void }) {
  const ctx = useReportContext();
  const m = useKnitMessages();
  return (
    <button
      type="button"
      class="knit-btn knit-btn-ghost"
      disabled={ctx.isSubmitting}
      onClick={() => props.onClose()}
    >
      {m.common.cancel}
    </button>
  );
}

export function KnitReportModal(props: KnitReportModalProps) {
  const m = useKnitMessages();
  const detailInputId = createUniqueId();
  onMount(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <>
      <KnitDefaultStyles />
      <dialog open class="knit-modal-backdrop" aria-label={m.report.dialogAriaLabel}>
        <button
          type="button"
          class="knit-modal-dismiss"
          onClick={() => props.onClose()}
          aria-label={m.report.closeBackdropAriaLabel}
        />
        <div class="knit-modal-panel">
          <header class="knit-modal-header">
            <h3 class="knit-modal-title">{m.report.title}</h3>
            <button
              type="button"
              class="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={m.common.close}
              onClick={() => props.onClose()}
            >
              ✕
            </button>
          </header>

          <div class="knit-modal-body">
            <Report.Root commentId={props.comment.id} onReported={props.onReported}>
              <Report.Success>
                <div class="knit-report-done">
                  <p class="knit-report-done-title">{m.report.doneTitle}</p>
                  <p class="knit-muted">{m.report.doneDescription}</p>
                  <div class="knit-editor-actions">
                    <button
                      type="button"
                      class="knit-btn knit-btn-primary"
                      onClick={() => props.onClose()}
                    >
                      {m.common.close}
                    </button>
                  </div>
                </div>
              </Report.Success>

              <Report.Form class="knit-profile-form">
                <Show when={props.comment.body}>
                  {(body) => (
                    <div class="knit-report-target-preview">
                      <span class="knit-field-label">{m.report.targetCommentLabel}</span>
                      <p class="knit-report-target-body">
                        {body().length > 160 ? `${body().slice(0, 160)}…` : body()}
                      </p>
                    </div>
                  )}
                </Show>

                <fieldset class="knit-report-fieldset">
                  <legend class="knit-field-label">{m.report.reasonLegend}</legend>
                  <ReportReasonOptions />
                </fieldset>

                <label for={detailInputId} class="knit-form-field">
                  <span class="knit-field-label">{m.report.detailLabel}</span>
                  <Report.DetailInput
                    id={detailInputId}
                    class="knit-textarea"
                    rows={3}
                    placeholder={m.report.detailPlaceholder}
                  />
                </label>

                <p class="knit-muted knit-report-notice">{m.report.operatorNotice}</p>

                <Report.Error class="knit-error" />

                <div class="knit-editor-actions">
                  <ReportCancelButton onClose={props.onClose} />
                  <Report.Submit class="knit-btn knit-btn-danger">
                    {(state) => (state.isSubmitting ? m.common.submitting : m.report.submit)}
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
