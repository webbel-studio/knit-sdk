import type { KnitBlockedUser, KnitPendingReply, KnitReport } from "@webbel/knit-core";
import { cn, formatDate, resolvePostHref } from "@webbel/knit-ui-shared";
import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";
import {
  useKnitCustomization,
  useKnitLocale,
  useKnitMessages,
  useKnitSession,
} from "../context/KnitProvider";
import {
  type KnitModerationTab,
  type KnitOwnerReportAction,
  type KnitReportStatusFilter,
  useKnitModeration,
} from "../hooks/useKnitModeration";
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
export function KnitOwnerModeration(props: KnitOwnerModerationProps) {
  const session = useKnitSession();
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const mod = useKnitModeration(() => ({
    initialTab: props.initialTab ?? "pending",
    onOpenCountChange: props.onOpenCountChange,
    onPendingCountChange: props.onPendingCountChange,
    onModerationChanged: props.onModerationChanged,
  }));

  const [toast, setToast] = createSignal<string | null>(null);
  const [lightbox, setLightbox] = createSignal<{ src: string; alt?: string } | null>(null);
  const customization = useKnitCustomization();

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (toastTimer) clearTimeout(toastTimer);
  });
  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  const handleResolveReport = async (report: KnitReport, action: KnitOwnerReportAction) => {
    if (action === "delete_comment" && !window.confirm(m.moderation.confirmDeleteComment)) return;
    if (
      action === "block_user" &&
      !window.confirm(
        `${m.moderation.confirmBlockUser(report.commentAuthor?.name ?? m.comments.fallbackUserName)}\n\n${m.moderation.blockPendingNotice}`,
      )
    ) {
      return;
    }
    const ok = await mod.resolveReport(report.id, action);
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
    const ok = await mod.approveReply(item);
    if (ok) showToast(m.moderation.toastApproved);
  };

  const handleReject = async (item: KnitPendingReply) => {
    if (!window.confirm(m.moderation.confirmReject)) return;
    const ok = await mod.rejectReply(item);
    if (ok) showToast(m.moderation.toastRejected);
  };

  const handleUnblock = async (block: KnitBlockedUser) => {
    const ok = await mod.unblockUser(block.userId);
    if (ok) showToast(m.moderation.toastUnblocked(block.user.name));
  };

  const handleAddNgWord = (e: SubmitEvent) => {
    e.preventDefault();
    mod.addNgWord();
  };

  const handleSaveNgWords = async () => {
    const ok = await mod.saveNgWords();
    if (ok) showToast(m.moderation.toastSavedNgWords);
  };

  const postLink = (slug: string, title: string | null | undefined) => {
    const href = resolvePostHref(slug, {
      postBasePath: props.postBasePath,
      getPostHref: props.getPostHref,
    });
    const label = title || slug;
    return href ? (
      <a href={href} class="knit-post-permalink">
        {label}
      </a>
    ) : (
      label
    );
  };

  const tabButton = (tab: KnitModerationTab, label: () => string) => (
    <button
      type="button"
      class={cn("knit-drawer-tab", mod.activeTab === tab && "knit-drawer-tab-active")}
      aria-current={mod.activeTab === tab ? "page" : undefined}
      onClick={() => mod.setActiveTab(tab)}
    >
      {label()}
    </button>
  );

  return (
    <>
      <KnitDefaultStyles />
      <div class="knit-owner-moderation">
        <nav class="knit-drawer-tabs" aria-label={m.moderation.navAriaLabel}>
          {tabButton("pending", () => m.moderation.tabPending(mod.pendingCount))}
          <button
            type="button"
            class={cn("knit-drawer-tab", mod.activeTab === "reports" && "knit-drawer-tab-active")}
            aria-current={mod.activeTab === "reports" ? "page" : undefined}
            onClick={() => mod.setActiveTab("reports")}
          >
            {m.moderation.tabReports}
            <Show when={mod.openCount > 0}>
              <span class="knit-tab-count">{mod.openCount}</span>
            </Show>
          </button>
          {tabButton("blocks", () => m.moderation.tabBlocks)}
          {tabButton("ngWords", () => m.moderation.tabNgWords(mod.ngWords.length))}
        </nav>

        <div class="knit-owner-panel-body">
          <Show when={toast()}>
            <output class="knit-toast">{toast()}</output>
          </Show>
          <Show when={mod.error}>
            <p class="knit-error">{mod.error}</p>
          </Show>

          <Switch>
            <Match when={mod.activeTab === "pending"}>
              <div class="knit-moderation-section">
                <p class="knit-muted">{m.moderation.pendingHint}</p>
                <Switch>
                  <Match when={mod.isLoadingPending}>
                    <p class="knit-muted">{m.moderation.loadingPending}</p>
                  </Match>
                  <Match when={mod.pending.length === 0}>
                    <p class="knit-muted">{m.moderation.emptyPending}</p>
                  </Match>
                  <Match when={true}>
                    <div class="knit-moderation-list">
                      <For each={mod.pending}>
                        {(item) => {
                          const isBusy = () => mod.busyPendingId === item.id;
                          return (
                            <article class="knit-moderation-card">
                              <div class="knit-moderation-card-head">
                                <span class="knit-badge-pending">{m.comments.pendingBadge}</span>
                                <span class="knit-comment-time">
                                  {formatDate(item.createdAt, locale())}
                                </span>
                              </div>
                              <Show when={item.postSlug}>
                                {(slug) => (
                                  <p class="knit-moderation-meta">
                                    {m.moderation.postLabel} {postLink(slug(), item.postTitle)}
                                  </p>
                                )}
                              </Show>
                              {/* Show exactly what becomes public on approval (including images and attachments in the body) */}
                              <div class="knit-moderation-quote">
                                <KnitMarkdown
                                  content={item.body}
                                  components={customization.markdownComponents}
                                  onImageClick={(src, alt) => setLightbox({ src, alt })}
                                />
                                <Show when={item.attachments.length > 0}>
                                  <div class="knit-attachments-grid">
                                    <For each={item.attachments}>
                                      {(att) => (
                                        <button
                                          type="button"
                                          class="knit-attachment-item"
                                          onClick={() =>
                                            setLightbox({ src: att.url, alt: att.alt })
                                          }
                                        >
                                          <img src={att.url} alt={att.alt ?? ""} loading="lazy" />
                                        </button>
                                      )}
                                    </For>
                                  </div>
                                </Show>
                              </div>
                              <Show when={item.parentState !== "published"}>
                                <p class="knit-moderation-detail">
                                  {item.parentState === "pending"
                                    ? m.moderation.parentPendingHint
                                    : m.moderation.parentDeletedHint}
                                </p>
                              </Show>
                              <div class="knit-moderation-meta">
                                <span>
                                  {m.moderation.authorLabel} <strong>{item.author.name}</strong>
                                  {item.author.handle ? ` (@${item.author.handle})` : ""}
                                </span>
                                <Show when={item.isAuthorBlocked}>
                                  <span class="knit-badge-muted">{m.moderation.blockedBadge}</span>
                                </Show>
                              </div>
                              <div class="knit-moderation-actions">
                                <button
                                  type="button"
                                  class="knit-btn knit-btn-primary knit-btn-xs"
                                  disabled={
                                    isBusy() ||
                                    item.isAuthorBlocked ||
                                    item.author.isDeleted ||
                                    item.parentState !== "published"
                                  }
                                  onClick={() => void handleApprove(item)}
                                >
                                  {isBusy() ? m.moderation.approving : m.moderation.approve}
                                </button>
                                <button
                                  type="button"
                                  class="knit-btn knit-btn-danger-ghost knit-btn-xs"
                                  disabled={isBusy()}
                                  onClick={() => void handleReject(item)}
                                >
                                  {m.moderation.reject}
                                </button>
                              </div>
                            </article>
                          );
                        }}
                      </For>
                    </div>
                  </Match>
                </Switch>
              </div>
            </Match>

            <Match when={mod.activeTab === "reports"}>
              <div class="knit-moderation-section">
                <div class="knit-filter-group">
                  <For
                    each={
                      [
                        { value: "open", label: () => m.moderation.filterOpen },
                        { value: "resolved", label: () => m.moderation.filterResolved },
                        { value: "dismissed", label: () => m.moderation.filterDismissed },
                        { value: "all", label: () => m.moderation.filterAll },
                      ] as { value: KnitReportStatusFilter; label: () => string }[]
                    }
                  >
                    {(item) => (
                      <button
                        type="button"
                        class={cn(
                          "knit-filter-pill",
                          mod.statusFilter === item.value && "knit-filter-pill-active",
                        )}
                        onClick={() => mod.setStatusFilter(item.value)}
                      >
                        {item.label()}
                      </button>
                    )}
                  </For>
                </div>

                <Switch>
                  <Match when={mod.isLoadingReports}>
                    <p class="knit-muted">{m.moderation.loadingReports}</p>
                  </Match>
                  <Match when={mod.reports.length === 0}>
                    <p class="knit-muted">{m.moderation.emptyReports}</p>
                  </Match>
                  <Match when={true}>
                    <div class="knit-moderation-list">
                      <For each={mod.reports}>
                        {(report) => {
                          const isBusy = () => mod.busyReportId === report.id;
                          return (
                            <article class="knit-moderation-card">
                              <div class="knit-moderation-card-head">
                                <span class="knit-badge-reason">
                                  {m.report.reasons[report.reason]?.label ?? report.reason}
                                </span>
                                <span class="knit-comment-time">
                                  {formatDate(report.createdAt, locale())}
                                </span>
                              </div>

                              <Show when={report.postSlug}>
                                {(slug) => (
                                  <p class="knit-moderation-meta">
                                    {m.moderation.postLabel} {postLink(slug(), report.postTitle)}
                                  </p>
                                )}
                              </Show>

                              <div class="knit-moderation-quote">
                                <Show
                                  when={report.commentBody}
                                  fallback={
                                    <p class="knit-muted">{m.moderation.emptyCommentBody}</p>
                                  }
                                >
                                  <p>{report.commentBody}</p>
                                </Show>
                                <Show when={report.commentDeleted}>
                                  <span class="knit-badge-muted">{m.common.deleted}</span>
                                </Show>
                              </div>

                              <div class="knit-moderation-meta">
                                <span>
                                  {m.moderation.authorLabel}{" "}
                                  <strong>
                                    {report.commentAuthor?.name ?? m.moderation.unknownAuthor}
                                  </strong>
                                  {report.commentAuthor?.handle
                                    ? ` (@${report.commentAuthor.handle})`
                                    : ""}
                                </span>
                                <Show when={report.isAuthorBlocked}>
                                  <span class="knit-badge-muted">{m.moderation.blockedBadge}</span>
                                </Show>
                              </div>

                              <p class="knit-moderation-meta">
                                {m.moderation.reporterLabel}{" "}
                                {report.reporter
                                  ? report.reporter.name
                                  : m.moderation.guestReporter}
                              </p>

                              <Show when={report.detail}>
                                <p class="knit-moderation-detail">
                                  {m.moderation.detailLabel} {report.detail}
                                </p>
                              </Show>

                              <Show
                                when={report.status === "open"}
                                fallback={
                                  <div class="knit-moderation-meta">
                                    <span class="knit-badge-muted">
                                      {m.moderation.resolvedLabel}{" "}
                                      {report.resolutionAction
                                        ? (m.moderation.actionLabels[report.resolutionAction] ??
                                          report.resolutionAction)
                                        : report.status}
                                    </span>
                                    <Show when={report.resolvedAt}>
                                      {(resolvedAt) => (
                                        <span class="knit-comment-time">
                                          {formatDate(resolvedAt(), locale())}
                                        </span>
                                      )}
                                    </Show>
                                  </div>
                                }
                              >
                                <div class="knit-moderation-actions">
                                  <button
                                    type="button"
                                    class="knit-btn knit-btn-ghost knit-btn-xs"
                                    disabled={isBusy()}
                                    onClick={() => void handleResolveReport(report, "dismiss")}
                                  >
                                    {m.moderation.actionLabels.dismiss}
                                  </button>
                                  <button
                                    type="button"
                                    class="knit-btn knit-btn-danger-ghost knit-btn-xs"
                                    disabled={isBusy()}
                                    onClick={() =>
                                      void handleResolveReport(report, "delete_comment")
                                    }
                                  >
                                    {m.moderation.actionLabels.delete_comment}
                                  </button>
                                  <Show
                                    when={
                                      report.commentId &&
                                      report.commentAuthor &&
                                      report.commentAuthor.id !== session.user?.id &&
                                      !report.commentAuthor.isDeleted &&
                                      !report.isAuthorBlocked
                                    }
                                  >
                                    <button
                                      type="button"
                                      class="knit-btn knit-btn-danger knit-btn-xs"
                                      disabled={isBusy()}
                                      onClick={() => void handleResolveReport(report, "block_user")}
                                    >
                                      {m.moderation.actionLabels.block_user}
                                    </button>
                                  </Show>
                                </div>
                              </Show>
                            </article>
                          );
                        }}
                      </For>
                    </div>
                  </Match>
                </Switch>
              </div>
            </Match>

            <Match when={mod.activeTab === "blocks"}>
              <div class="knit-moderation-section">
                <Switch>
                  <Match when={mod.isLoadingBlocks}>
                    <p class="knit-muted">{m.moderation.loadingBlocks}</p>
                  </Match>
                  <Match when={mod.blocks.length === 0}>
                    <p class="knit-muted">{m.moderation.emptyBlocks}</p>
                  </Match>
                  <Match when={true}>
                    <div class="knit-moderation-list">
                      <For each={mod.blocks}>
                        {(item) => (
                          <div class="knit-moderation-card knit-block-row">
                            <div>
                              <div class="knit-moderation-meta">
                                <strong>
                                  {item.user.isDeleted ? m.comments.deletedUser : item.user.name}
                                </strong>
                                <Show when={item.user.handle}>
                                  <span class="knit-post-handle">@{item.user.handle}</span>
                                </Show>
                              </div>
                              <Show when={item.reason}>
                                <p class="knit-moderation-detail">{item.reason}</p>
                              </Show>
                              <span class="knit-comment-time">
                                {formatDate(item.createdAt, locale())}
                              </span>
                            </div>
                            <button
                              type="button"
                              class="knit-btn knit-btn-secondary knit-btn-xs"
                              disabled={mod.busyUnblockId === item.userId}
                              onClick={() => void handleUnblock(item)}
                            >
                              {mod.busyUnblockId === item.userId
                                ? m.moderation.unblocking
                                : m.moderation.unblock}
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </Match>
                </Switch>
              </div>
            </Match>

            <Match when={true}>
              <div class="knit-moderation-section">
                <p class="knit-muted">{m.moderation.ngWordsHint}</p>

                <form class="knit-ngword-form" onSubmit={handleAddNgWord}>
                  <input
                    type="text"
                    class="knit-input"
                    placeholder={m.moderation.ngWordsPlaceholder}
                    value={mod.ngWordInput}
                    maxLength={100}
                    onInput={(e) => mod.setNgWordInput(e.currentTarget.value)}
                    disabled={mod.isSavingNgWords}
                  />
                  <button
                    type="submit"
                    class="knit-btn knit-btn-secondary knit-btn-sm"
                    disabled={mod.isSavingNgWords || !mod.ngWordInput.trim()}
                  >
                    {m.common.add}
                  </button>
                </form>

                <Show
                  when={mod.ngWords.length > 0}
                  fallback={<p class="knit-muted">{m.moderation.emptyNgWords}</p>}
                >
                  <div class="knit-tag-list">
                    <For each={mod.ngWords}>
                      {(word) => (
                        <span class="knit-tag-badge knit-tag-badge-manual">
                          <span>{word}</span>
                          <button
                            type="button"
                            class="knit-chip-remove"
                            aria-label={m.moderation.removeNgWordAriaLabel(word)}
                            onClick={() => mod.removeNgWord(word)}
                          >
                            ×
                          </button>
                        </span>
                      )}
                    </For>
                  </div>
                </Show>

                <div class="knit-editor-actions">
                  <button
                    type="button"
                    class="knit-btn knit-btn-primary knit-btn-sm"
                    disabled={mod.isSavingNgWords}
                    onClick={() => void handleSaveNgWords()}
                  >
                    {mod.isSavingNgWords ? m.common.saving : m.moderation.saveNgWords}
                  </button>
                </div>
              </div>
            </Match>
          </Switch>
        </div>
      </div>

      <Show when={lightbox()}>
        {(image) => (
          <KnitImageLightbox
            src={image().src}
            alt={image().alt}
            onClose={() => setLightbox(null)}
          />
        )}
      </Show>
    </>
  );
}
