"use client";

import type { KnitBlockedUser, KnitPendingReply, KnitReport } from "@webbel/knit-core";
import { type FormEvent, useCallback, useState } from "react";
import {
  useKnitCustomization,
  useKnitLocale,
  useKnitMessages,
  useKnitSession,
} from "../context/KnitProvider";
import {
  type KnitModerationTab,
  type KnitOwnerReportAction,
  useKnitModeration,
} from "../hooks/useKnitModeration";
import { cn } from "../utils/cn";
import { formatDate, resolvePostHref } from "../utils/format";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitMarkdown } from "./KnitMarkdown";

export type { KnitModerationTab };

export interface KnitOwnerModerationProps {
  /** Tab to open first. Defaults to pending */
  initialTab?: KnitModerationTab;
  postBasePath?: string;
  getPostHref?: (slug: string) => string;
  onOpenCountChange?: (count: number) => void;
  onPendingCountChange?: (count: number) => void;
  onModerationChanged?: () => void;
}

/**
 * Contents of the owner panel's "Moderation" tab (pending replies, reports, blocks, NG words).
 * Can also be placed in your own modal or page (`KnitOwnerPanel` just uses this)
 */
export function KnitOwnerModeration({
  initialTab = "pending",
  postBasePath,
  getPostHref,
  onOpenCountChange,
  onPendingCountChange,
  onModerationChanged,
}: KnitOwnerModerationProps) {
  const { user: currentUser } = useKnitSession();
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const {
    activeTab,
    setActiveTab,
    pending,
    pendingCount,
    isLoadingPending,
    busyPendingId,
    approveReply,
    rejectReply,
    statusFilter,
    setStatusFilter,
    reports,
    openCount,
    isLoadingReports,
    busyReportId,
    resolveReport,
    blocks,
    isLoadingBlocks,
    busyUnblockId,
    unblockUser,
    ngWords,
    ngWordInput,
    setNgWordInput,
    addNgWord,
    removeNgWord,
    isSavingNgWords,
    saveNgWords,
    error,
  } = useKnitModeration({
    initialTab,
    onOpenCountChange,
    onPendingCountChange,
    onModerationChanged,
  });

  const [toast, setToast] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);
  const { markdownComponents } = useKnitCustomization();

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const handleResolveReport = async (report: KnitReport, action: KnitOwnerReportAction) => {
    if (action === "delete_comment" && !window.confirm(m.moderation.confirmDeleteComment)) {
      return;
    }
    if (
      action === "block_user" &&
      !window.confirm(
        `${m.moderation.confirmBlockUser(report.commentAuthor?.name ?? m.comments.fallbackUserName)}\n\n${m.moderation.blockPendingNotice}`,
      )
    ) {
      return;
    }
    const ok = await resolveReport(report.id, action);
    if (ok) {
      showToast(
        action === "dismiss"
          ? m.moderation.toastDismissed
          : action === "delete_comment"
            ? m.moderation.toastDeletedComment
            : m.moderation.toastBlockedUser,
      );
    }
  };

  const handleApprove = async (item: KnitPendingReply) => {
    const ok = await approveReply(item);
    if (ok) showToast(m.moderation.toastApproved);
  };

  const handleReject = async (item: KnitPendingReply) => {
    if (!window.confirm(m.moderation.confirmReject)) return;
    const ok = await rejectReply(item);
    if (ok) showToast(m.moderation.toastRejected);
  };

  const handleUnblock = async (block: KnitBlockedUser) => {
    const ok = await unblockUser(block.userId);
    if (ok) {
      showToast(m.moderation.toastUnblocked(block.user.name));
    }
  };

  const handleAddNgWord = (e: FormEvent) => {
    e.preventDefault();
    addNgWord();
  };

  const handleSaveNgWords = async () => {
    const ok = await saveNgWords();
    if (ok) {
      showToast(m.moderation.toastSavedNgWords);
    }
  };

  return (
    <>
      <KnitDefaultStyles />
      <div className="knit-owner-moderation">
        <nav className="knit-drawer-tabs" aria-label={m.moderation.navAriaLabel}>
          <button
            type="button"
            className={cn("knit-drawer-tab", activeTab === "pending" && "knit-drawer-tab-active")}
            aria-current={activeTab === "pending" ? "page" : undefined}
            onClick={() => setActiveTab("pending")}
          >
            {m.moderation.tabPending(pendingCount)}
          </button>
          <button
            type="button"
            className={cn("knit-drawer-tab", activeTab === "reports" && "knit-drawer-tab-active")}
            aria-current={activeTab === "reports" ? "page" : undefined}
            onClick={() => setActiveTab("reports")}
          >
            {m.moderation.tabReports}
            {openCount > 0 ? <span className="knit-tab-count">{openCount}</span> : null}
          </button>
          <button
            type="button"
            className={cn("knit-drawer-tab", activeTab === "blocks" && "knit-drawer-tab-active")}
            aria-current={activeTab === "blocks" ? "page" : undefined}
            onClick={() => setActiveTab("blocks")}
          >
            {m.moderation.tabBlocks}
          </button>
          <button
            type="button"
            className={cn("knit-drawer-tab", activeTab === "ngWords" && "knit-drawer-tab-active")}
            aria-current={activeTab === "ngWords" ? "page" : undefined}
            onClick={() => setActiveTab("ngWords")}
          >
            {m.moderation.tabNgWords(ngWords.length)}
          </button>
        </nav>

        <div className="knit-owner-panel-body">
          {toast ? <output className="knit-toast">{toast}</output> : null}
          {error ? <p className="knit-error">{error}</p> : null}

          {activeTab === "pending" ? (
            <div className="knit-moderation-section">
              <p className="knit-muted">{m.moderation.pendingHint}</p>
              {isLoadingPending ? (
                <p className="knit-muted">{m.moderation.loadingPending}</p>
              ) : pending.length === 0 ? (
                <p className="knit-muted">{m.moderation.emptyPending}</p>
              ) : (
                <div className="knit-moderation-list">
                  {pending.map((item) => {
                    const isBusy = busyPendingId === item.id;
                    return (
                      <article key={item.id} className="knit-moderation-card">
                        <div className="knit-moderation-card-head">
                          <span className="knit-badge-pending">{m.comments.pendingBadge}</span>
                          <span className="knit-comment-time">
                            {formatDate(item.createdAt, locale)}
                          </span>
                        </div>
                        {item.postSlug ? (
                          <p className="knit-moderation-meta">
                            {m.moderation.postLabel} {(() => {
                              const href = resolvePostHref(item.postSlug, {
                                postBasePath,
                                getPostHref,
                              });
                              const label = item.postTitle || item.postSlug;
                              return href ? (
                                <a href={href} className="knit-post-permalink">
                                  {label}
                                </a>
                              ) : (
                                label
                              );
                            })()}
                          </p>
                        ) : null}
                        {/* Show exactly what becomes public on approval (including images and attachments in the body) */}
                        <div className="knit-moderation-quote">
                          <KnitMarkdown
                            content={item.body}
                            components={markdownComponents}
                            onImageClick={(src, alt) => setLightbox({ src, alt })}
                          />
                          {item.attachments.length > 0 ? (
                            <div className="knit-attachments-grid">
                              {item.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  className="knit-attachment-item"
                                  onClick={() => setLightbox({ src: att.url, alt: att.alt })}
                                >
                                  <img src={att.url} alt={att.alt ?? ""} loading="lazy" />
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        {item.parentState !== "published" ? (
                          <p className="knit-moderation-detail">
                            {item.parentState === "pending"
                              ? m.moderation.parentPendingHint
                              : m.moderation.parentDeletedHint}
                          </p>
                        ) : null}
                        <div className="knit-moderation-meta">
                          <span>
                            {m.moderation.authorLabel} <strong>{item.author.name}</strong>
                            {item.author.handle ? ` (@${item.author.handle})` : ""}
                          </span>
                          {item.isAuthorBlocked ? (
                            <span className="knit-badge-muted">{m.moderation.blockedBadge}</span>
                          ) : null}
                        </div>
                        <div className="knit-moderation-actions">
                          <button
                            type="button"
                            className="knit-btn knit-btn-primary knit-btn-xs"
                            disabled={
                              isBusy ||
                              item.isAuthorBlocked ||
                              item.author.isDeleted ||
                              item.parentState !== "published"
                            }
                            onClick={() => void handleApprove(item)}
                          >
                            {isBusy ? m.moderation.approving : m.moderation.approve}
                          </button>
                          <button
                            type="button"
                            className="knit-btn knit-btn-danger-ghost knit-btn-xs"
                            disabled={isBusy}
                            onClick={() => void handleReject(item)}
                          >
                            {m.moderation.reject}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === "reports" ? (
            <div className="knit-moderation-section">
              <div className="knit-filter-group">
                {(
                  [
                    { value: "open", label: m.moderation.filterOpen },
                    { value: "resolved", label: m.moderation.filterResolved },
                    { value: "dismissed", label: m.moderation.filterDismissed },
                    { value: "all", label: m.moderation.filterAll },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={cn(
                      "knit-filter-pill",
                      statusFilter === item.value && "knit-filter-pill-active",
                    )}
                    onClick={() => setStatusFilter(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {isLoadingReports ? (
                <p className="knit-muted">{m.moderation.loadingReports}</p>
              ) : reports.length === 0 ? (
                <p className="knit-muted">{m.moderation.emptyReports}</p>
              ) : (
                <div className="knit-moderation-list">
                  {reports.map((report) => {
                    const isBusy = busyReportId === report.id;
                    return (
                      <article key={report.id} className="knit-moderation-card">
                        <div className="knit-moderation-card-head">
                          <span className="knit-badge-reason">
                            {m.report.reasons[report.reason]?.label ?? report.reason}
                          </span>
                          <span className="knit-comment-time">
                            {formatDate(report.createdAt, locale)}
                          </span>
                        </div>

                        {report.postSlug ? (
                          <p className="knit-moderation-meta">
                            {m.moderation.postLabel} {(() => {
                              const href = resolvePostHref(report.postSlug, {
                                postBasePath,
                                getPostHref,
                              });
                              const label = report.postTitle || report.postSlug;
                              return href ? (
                                <a href={href} className="knit-post-permalink">
                                  {label}
                                </a>
                              ) : (
                                label
                              );
                            })()}
                          </p>
                        ) : null}

                        <div className="knit-moderation-quote">
                          {report.commentBody ? (
                            <p>{report.commentBody}</p>
                          ) : (
                            <p className="knit-muted">{m.moderation.emptyCommentBody}</p>
                          )}
                          {report.commentDeleted ? (
                            <span className="knit-badge-muted">{m.common.deleted}</span>
                          ) : null}
                        </div>

                        <div className="knit-moderation-meta">
                          <span>
                            {m.moderation.authorLabel}{" "}
                            <strong>
                              {report.commentAuthor?.name ?? m.moderation.unknownAuthor}
                            </strong>
                            {report.commentAuthor?.handle
                              ? ` (@${report.commentAuthor.handle})`
                              : ""}
                          </span>
                          {report.isAuthorBlocked ? (
                            <span className="knit-badge-muted">{m.moderation.blockedBadge}</span>
                          ) : null}
                        </div>

                        <p className="knit-moderation-meta">
                          {m.moderation.reporterLabel}{" "}
                          {report.reporter ? report.reporter.name : m.moderation.guestReporter}
                        </p>

                        {report.detail ? (
                          <p className="knit-moderation-detail">
                            {m.moderation.detailLabel} {report.detail}
                          </p>
                        ) : null}

                        {report.status === "open" ? (
                          <div className="knit-moderation-actions">
                            <button
                              type="button"
                              className="knit-btn knit-btn-ghost knit-btn-xs"
                              disabled={isBusy}
                              onClick={() => void handleResolveReport(report, "dismiss")}
                            >
                              {m.moderation.actionLabels.dismiss}
                            </button>
                            <button
                              type="button"
                              className="knit-btn knit-btn-danger-ghost knit-btn-xs"
                              disabled={isBusy}
                              onClick={() => void handleResolveReport(report, "delete_comment")}
                            >
                              {m.moderation.actionLabels.delete_comment}
                            </button>
                            {report.commentId &&
                            report.commentAuthor &&
                            report.commentAuthor.id !== currentUser?.id &&
                            !report.commentAuthor.isDeleted &&
                            !report.isAuthorBlocked ? (
                              <button
                                type="button"
                                className="knit-btn knit-btn-danger knit-btn-xs"
                                disabled={isBusy}
                                onClick={() => void handleResolveReport(report, "block_user")}
                              >
                                {m.moderation.actionLabels.block_user}
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <div className="knit-moderation-meta">
                            <span className="knit-badge-muted">
                              {m.moderation.resolvedLabel}{" "}
                              {report.resolutionAction
                                ? (m.moderation.actionLabels[report.resolutionAction] ??
                                  report.resolutionAction)
                                : report.status}
                            </span>
                            {report.resolvedAt ? (
                              <span className="knit-comment-time">
                                {formatDate(report.resolvedAt, locale)}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === "blocks" ? (
            <div className="knit-moderation-section">
              {isLoadingBlocks ? (
                <p className="knit-muted">{m.moderation.loadingBlocks}</p>
              ) : blocks.length === 0 ? (
                <p className="knit-muted">{m.moderation.emptyBlocks}</p>
              ) : (
                <div className="knit-moderation-list">
                  {blocks.map((item) => (
                    <div key={item.id} className="knit-moderation-card knit-block-row">
                      <div>
                        <div className="knit-moderation-meta">
                          <strong>
                            {item.user.isDeleted ? m.comments.deletedUser : item.user.name}
                          </strong>
                          {item.user.handle ? (
                            <span className="knit-post-handle">@{item.user.handle}</span>
                          ) : null}
                        </div>
                        {item.reason ? (
                          <p className="knit-moderation-detail">{item.reason}</p>
                        ) : null}
                        <span className="knit-comment-time">
                          {formatDate(item.createdAt, locale)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="knit-btn knit-btn-secondary knit-btn-xs"
                        disabled={busyUnblockId === item.userId}
                        onClick={() => void handleUnblock(item)}
                      >
                        {busyUnblockId === item.userId
                          ? m.moderation.unblocking
                          : m.moderation.unblock}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="knit-moderation-section">
              <p className="knit-muted">{m.moderation.ngWordsHint}</p>

              <form className="knit-ngword-form" onSubmit={handleAddNgWord}>
                <input
                  type="text"
                  className="knit-input"
                  placeholder={m.moderation.ngWordsPlaceholder}
                  value={ngWordInput}
                  maxLength={100}
                  onChange={(e) => setNgWordInput(e.target.value)}
                  disabled={isSavingNgWords}
                />
                <button
                  type="submit"
                  className="knit-btn knit-btn-secondary knit-btn-sm"
                  disabled={isSavingNgWords || !ngWordInput.trim()}
                >
                  {m.common.add}
                </button>
              </form>

              {ngWords.length === 0 ? (
                <p className="knit-muted">{m.moderation.emptyNgWords}</p>
              ) : (
                <div className="knit-tag-list">
                  {ngWords.map((word) => (
                    <span key={word} className="knit-tag-badge knit-tag-badge-manual">
                      <span>{word}</span>
                      <button
                        type="button"
                        className="knit-chip-remove"
                        aria-label={m.moderation.removeNgWordAriaLabel(word)}
                        onClick={() => removeNgWord(word)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="knit-editor-actions">
                <button
                  type="button"
                  className="knit-btn knit-btn-primary knit-btn-sm"
                  disabled={isSavingNgWords}
                  onClick={() => void handleSaveNgWords()}
                >
                  {isSavingNgWords ? m.common.saving : m.moderation.saveNgWords}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {lightbox ? (
        <KnitImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          onClose={() => setLightbox(null)}
        />
      ) : null}
    </>
  );
}
