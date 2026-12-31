"use client";

import { KnitError, KnitRequestError } from "@webbel/knit-core";
import { cn, resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { type FormEvent, useEffect, useId, useRef } from "react";
import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { useKnitInquiry } from "../hooks/useKnitInquiry";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

const DEFAULT_KNIT_TERMS_URL = "https://knit.webbel.net/terms";
const DEFAULT_KNIT_PRIVACY_URL = "https://knit.webbel.net/privacy";

export interface KnitInquiryFormProps {
  space: string;
  type?: string;
  /** Thread URL containing `{id}`. Relative paths are resolved against `window.location.origin`. Omitted if not set. */
  threadUrlTemplate?: string;
  /** Terms URL shown in the disclosure. Defaults to Knit's Terms URL. */
  termsHref?: string;
  /** Privacy policy URL shown in the disclosure. Defaults to Knit's Privacy Policy URL. */
  privacyPolicyHref?: string;
  /** Account/data deletion guide URL. Shows `messages.inquiry.deletionFallback` when omitted. */
  deletionHref?: string;
  /**
   * When true, apply the entered form name to the user's display name after a fresh email OTP sign-in
   * if the account still has its default email-derived display name. Never overwrites a customized name.
   * Defaults to false.
   */
  applyNameToProfile?: boolean;
  onSubmitted?: (result: { postId: string; receipt: string }) => void;
  className?: string;
}

export function KnitInquiryForm({
  space,
  type,
  threadUrlTemplate,
  termsHref = DEFAULT_KNIT_TERMS_URL,
  privacyPolicyHref = DEFAULT_KNIT_PRIVACY_URL,
  deletionHref,
  applyNameToProfile,
  onSubmitted,
  className,
}: KnitInquiryFormProps) {
  const messages = useKnitMessages();
  const t = messages.inquiry;
  const { user } = useKnitSession();
  const inquiry = useKnitInquiry({ space, type, threadUrlTemplate, applyNameToProfile });

  const nameId = useId();
  const emailId = useId();
  const titleId = useId();
  const bodyId = useId();

  const notifiedPostRef = useRef<string | null>(null);

  useEffect(() => {
    if (inquiry.step === "done" && inquiry.result) {
      if (notifiedPostRef.current !== inquiry.result.postId) {
        notifiedPostRef.current = inquiry.result.postId;
        onSubmitted?.({ postId: inquiry.result.postId, receipt: inquiry.result.receipt });
      }
    }
    if (inquiry.step === "form") {
      notifiedPostRef.current = null;
    }
  }, [inquiry.step, inquiry.result, onSubmitted]);

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void inquiry.submit();
  };

  if (inquiry.step === "done" && inquiry.result) {
    return (
      <>
        <KnitDefaultStyles />
        <div className={cn("knit-root knit-inquiry", className)}>
          <h2 className="knit-inquiry-done-title">{t.doneHeading}</h2>
          <div className="knit-inquiry-receipt-box">
            <div className="knit-inquiry-receipt-label">{t.receiptLabel}</div>
            <div className="knit-inquiry-receipt-code">{inquiry.result.receipt}</div>
          </div>
          {inquiry.result.email && (
            <p className="knit-inquiry-reply-notice">{t.replyNotice(inquiry.result.email)}</p>
          )}
          {inquiry.result.threadUrl && (
            <div>
              <a href={inquiry.result.threadUrl} className="knit-inquiry-thread-link">
                {t.openThread}
              </a>
            </div>
          )}
          <div className="knit-inquiry-done-actions">
            <button
              type="button"
              onClick={inquiry.startAnother}
              className="knit-btn knit-btn-secondary knit-btn-sm"
            >
              {t.sendAnother}
            </button>
          </div>
        </div>
      </>
    );
  }

  const errorMessage = inquiry.error
    ? resolveKnitErrorMessage(
        inquiry.error.status !== undefined
          ? new KnitRequestError(
              inquiry.error.status,
              { code: inquiry.error.code, message: "" },
              inquiry.error.retryAfterSeconds,
            )
          : new KnitError(inquiry.error.code, ""),
        messages,
        {
          fallback: t.submitFailed,
        },
      )
    : null;
  const canSubmit =
    inquiry.mode === "signedIn"
      ? inquiry.draft.body.trim().length > 0
      : inquiry.draft.name.trim().length > 0 &&
        inquiry.draft.email.trim().length > 0 &&
        inquiry.draft.body.trim().length > 0;

  return (
    <>
      <KnitDefaultStyles />
      <form onSubmit={handleFormSubmit} className={cn("knit-root knit-inquiry", className)}>
        {inquiry.mode === "signedIn" && user ? (
          <div className="knit-inquiry-identity">
            <span>{t.sendingAs(user.email)}</span>
          </div>
        ) : (
          <div className="knit-inquiry-row">
            <div className="knit-inquiry-field">
              <label htmlFor={nameId} className="knit-inquiry-label">
                {t.nameLabel}
              </label>
              <input
                id={nameId}
                type="text"
                required
                maxLength={50}
                value={inquiry.draft.name}
                onChange={(e) => inquiry.setDraft({ name: e.target.value })}
                disabled={inquiry.busy}
                className="knit-input"
              />
            </div>
            <div className="knit-inquiry-field">
              <label htmlFor={emailId} className="knit-inquiry-label">
                {t.emailLabel}
              </label>
              <input
                id={emailId}
                type="email"
                required
                maxLength={254}
                value={inquiry.draft.email}
                onChange={(e) => inquiry.setDraft({ email: e.target.value })}
                disabled={inquiry.busy}
                className="knit-input"
              />
            </div>
          </div>
        )}

        <div className="knit-inquiry-field">
          <label htmlFor={titleId} className="knit-inquiry-label">
            {t.titleLabel}
          </label>
          <input
            id={titleId}
            type="text"
            maxLength={120}
            value={inquiry.draft.title}
            onChange={(e) => inquiry.setDraft({ title: e.target.value })}
            disabled={inquiry.busy}
            className="knit-input"
          />
        </div>

        <div className="knit-inquiry-field">
          <label htmlFor={bodyId} className="knit-inquiry-label">
            {t.bodyLabel}
          </label>
          <textarea
            id={bodyId}
            required
            rows={5}
            maxLength={10_000}
            value={inquiry.draft.body}
            onChange={(e) => inquiry.setDraft({ body: e.target.value })}
            disabled={inquiry.busy}
            className="knit-textarea knit-inquiry-textarea"
          />
        </div>

        {inquiry.mode === "guest" && (
          <div className="knit-inquiry-disclosure">
            <p>
              {t.disclosure}{" "}
              <a href={termsHref} target="_blank" rel="noreferrer">
                {t.termsLinkLabel}
              </a>
              {" · "}
              <a href={privacyPolicyHref} target="_blank" rel="noreferrer">
                {t.privacyLinkLabel}
              </a>
              {" · "}
              {deletionHref ? (
                <a href={deletionHref}>{t.deleteLinkLabel}</a>
              ) : (
                <span>{t.deletionFallback}</span>
              )}
            </p>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="knit-inquiry-alert">
            {errorMessage}
          </div>
        )}

        <div className="knit-inquiry-actions">
          <button
            type="submit"
            disabled={inquiry.busy || !canSubmit}
            className="knit-btn knit-btn-primary"
          >
            {inquiry.mode === "signedIn" ? t.submitSignedIn : t.submitGuest}
          </button>
          <button
            type="button"
            onClick={inquiry.clearDraft}
            disabled={inquiry.busy}
            className="knit-link-btn knit-inquiry-clear"
          >
            {t.clearDraft}
          </button>
        </div>
      </form>
    </>
  );
}
