import { KnitError, KnitRequestError } from "@webbel/knit-core";
import { cn, resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { type JSX, Show, createEffect, createUniqueId } from "solid-js";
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
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export function KnitInquiryForm(props: KnitInquiryFormProps) {
  const messages = useKnitMessages();
  const t = () => messages.inquiry;
  const session = useKnitSession();
  const inquiry = useKnitInquiry(() => ({
    space: props.space,
    type: props.type,
    threadUrlTemplate: props.threadUrlTemplate,
    applyNameToProfile: props.applyNameToProfile,
  }));

  const nameId = createUniqueId();
  const emailId = createUniqueId();
  const titleId = createUniqueId();
  const bodyId = createUniqueId();

  let notifiedPostId: string | null = null;

  createEffect(() => {
    if (inquiry.step === "done" && inquiry.result) {
      if (notifiedPostId !== inquiry.result.postId) {
        notifiedPostId = inquiry.result.postId;
        props.onSubmitted?.({ postId: inquiry.result.postId, receipt: inquiry.result.receipt });
      }
    }
    if (inquiry.step === "form") {
      notifiedPostId = null;
    }
  });

  const handleFormSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault();
    void inquiry.submit();
  };

  const errorMessage = () => {
    const err = inquiry.error;
    if (!err) return null;
    return resolveKnitErrorMessage(
      err.status !== undefined
        ? new KnitRequestError(err.status, { code: err.code, message: "" }, err.retryAfterSeconds)
        : new KnitError(err.code, ""),
      messages,
      { fallback: t().submitFailed },
    );
  };

  const canSubmit = () =>
    inquiry.mode === "signedIn"
      ? inquiry.draft.body.trim().length > 0
      : inquiry.draft.name.trim().length > 0 &&
        inquiry.draft.email.trim().length > 0 &&
        inquiry.draft.body.trim().length > 0;

  return (
    <>
      <KnitDefaultStyles />
      <Show
        when={inquiry.step === "done" && inquiry.result}
        fallback={
          <form
            onSubmit={handleFormSubmit}
            class={cn("knit-root knit-inquiry", props.class, props.className)}
          >
            <Show
              when={inquiry.mode === "signedIn" && session.user}
              fallback={
                <div class="knit-inquiry-row">
                  <div class="knit-inquiry-field">
                    <label for={nameId} class="knit-inquiry-label">
                      {t().nameLabel}
                    </label>
                    <input
                      id={nameId}
                      type="text"
                      required
                      maxLength={50}
                      value={inquiry.draft.name}
                      onInput={(e) => inquiry.setDraft({ name: e.currentTarget.value })}
                      disabled={inquiry.busy}
                      class="knit-input"
                    />
                  </div>
                  <div class="knit-inquiry-field">
                    <label for={emailId} class="knit-inquiry-label">
                      {t().emailLabel}
                    </label>
                    <input
                      id={emailId}
                      type="email"
                      required
                      maxLength={254}
                      value={inquiry.draft.email}
                      onInput={(e) => inquiry.setDraft({ email: e.currentTarget.value })}
                      disabled={inquiry.busy}
                      class="knit-input"
                    />
                  </div>
                </div>
              }
            >
              {(user) => (
                <div class="knit-inquiry-identity">
                  <span>{t().sendingAs(user().email)}</span>
                </div>
              )}
            </Show>

            <div class="knit-inquiry-field">
              <label for={titleId} class="knit-inquiry-label">
                {t().titleLabel}
              </label>
              <input
                id={titleId}
                type="text"
                maxLength={120}
                value={inquiry.draft.title}
                onInput={(e) => inquiry.setDraft({ title: e.currentTarget.value })}
                disabled={inquiry.busy}
                class="knit-input"
              />
            </div>

            <div class="knit-inquiry-field">
              <label for={bodyId} class="knit-inquiry-label">
                {t().bodyLabel}
              </label>
              <textarea
                id={bodyId}
                required
                rows={5}
                maxLength={10_000}
                value={inquiry.draft.body}
                onInput={(e) => inquiry.setDraft({ body: e.currentTarget.value })}
                disabled={inquiry.busy}
                class="knit-textarea knit-inquiry-textarea"
              />
            </div>

            <Show when={inquiry.mode === "guest"}>
              <div class="knit-inquiry-disclosure">
                <p>
                  {t().disclosure}{" "}
                  <a
                    href={props.termsHref ?? DEFAULT_KNIT_TERMS_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t().termsLinkLabel}
                  </a>
                  {" · "}
                  <a
                    href={props.privacyPolicyHref ?? DEFAULT_KNIT_PRIVACY_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t().privacyLinkLabel}
                  </a>
                  {" · "}
                  <Show when={props.deletionHref} fallback={<span>{t().deletionFallback}</span>}>
                    {(href) => <a href={href()}>{t().deleteLinkLabel}</a>}
                  </Show>
                </p>
              </div>
            </Show>

            <Show when={errorMessage()}>
              {(msg) => (
                <div role="alert" class="knit-inquiry-alert">
                  {msg()}
                </div>
              )}
            </Show>

            <div class="knit-inquiry-actions">
              <button
                type="submit"
                disabled={inquiry.busy || !canSubmit()}
                class="knit-btn knit-btn-primary"
              >
                {inquiry.mode === "signedIn" ? t().submitSignedIn : t().submitGuest}
              </button>
              <button
                type="button"
                onClick={() => inquiry.clearDraft()}
                disabled={inquiry.busy}
                class="knit-link-btn knit-inquiry-clear"
              >
                {t().clearDraft}
              </button>
            </div>
          </form>
        }
      >
        {(res) => (
          <div class={cn("knit-root knit-inquiry", props.class, props.className)}>
            <h2 class="knit-inquiry-done-title">{t().doneHeading}</h2>
            <div class="knit-inquiry-receipt-box">
              <div class="knit-inquiry-receipt-label">{t().receiptLabel}</div>
              <div class="knit-inquiry-receipt-code">{res().receipt}</div>
            </div>
            <Show when={res().email}>
              <p class="knit-inquiry-reply-notice">{t().replyNotice(res().email)}</p>
            </Show>
            <Show when={res().threadUrl}>
              {(url) => (
                <div>
                  <a href={url()} class="knit-inquiry-thread-link">
                    {t().openThread}
                  </a>
                </div>
              )}
            </Show>
            <div class="knit-inquiry-done-actions">
              <button
                type="button"
                onClick={() => inquiry.startAnother()}
                class="knit-btn knit-btn-secondary knit-btn-sm"
              >
                {t().sendAnother}
              </button>
            </div>
          </div>
        )}
      </Show>
    </>
  );
}
