import type { KnitSessionUser, KnitUserProfile } from "@webbel/knit-core";
import { cn, getInitials } from "@webbel/knit-ui-shared";
import { Match, Show, Switch, createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import { Profile, useProfileContext } from "../primitives/Profile";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitProfileModalProps {
  userId: string;
  initialProfile?: KnitUserProfile | null;
  onClose: () => void;
  onProfileUpdated?: (user: KnitSessionUser) => void;
  onAccountDeleted?: () => void;
  onUserBlockChanged?: (userId: string, blocked: boolean) => void;
}

function ProfileModalBody(props: { onClose: () => void }) {
  const ctx = useProfileContext();
  const [toast, setToast] = createSignal<string | null>(null);
  const m = useKnitMessages();
  const [showDeleteSection, setShowDeleteSection] = createSignal(false);
  const [deleteConfirmed, setDeleteConfirmed] = createSignal(false);
  const avatarInputId = createUniqueId();
  const nameInputId = createUniqueId();
  const handleInputId = createUniqueId();
  const bioInputId = createUniqueId();
  const websiteInputId = createUniqueId();

  const handleDeleteAccount = async () => {
    if (!deleteConfirmed()) return;
    const deleted = await ctx.deleteAccount();
    if (deleted) props.onClose();
  };

  const handleToggleBlock = async () => {
    const profile = ctx.profile;
    if (!profile) return;
    const nextBlocked = !ctx.isTargetBlocked;
    if (
      nextBlocked &&
      !window.confirm(
        `${m.profile.confirmBlock(profile.name)}\n\n${m.moderation.blockPendingNotice}`,
      )
    ) {
      return;
    }
    setToast(null);
    const result = await ctx.toggleBlock();
    if (result === true) setToast(m.profile.toastBlocked(profile.name));
    else if (result === false) setToast(m.profile.toastUnblocked(profile.name));
  };

  return (
    <div class="knit-modal-panel">
      <header class="knit-modal-header">
        <h3 class="knit-modal-title">{ctx.isEditing ? m.profile.editTitle : m.profile.title}</h3>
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
        <Show when={toast()}>
          <output class="knit-toast">{toast()}</output>
        </Show>
        <Show when={ctx.loadError}>
          <p class="knit-error">{ctx.loadError}</p>
        </Show>

        <Switch>
          <Match when={ctx.isLoading && !ctx.profile}>
            <p class="knit-muted">{m.common.loading}</p>
          </Match>
          <Match when={ctx.profile}>
            {(profile) => (
              <Show
                when={ctx.isEditing && ctx.isSelf}
                fallback={
                  <div class="knit-profile-view">
                    <div class="knit-profile-hero">
                      <div class="knit-avatar knit-avatar-lg">
                        <Show
                          when={profile().image}
                          fallback={<span>{getInitials(profile().name)}</span>}
                        >
                          {(image) => <img src={image()} alt={profile().name} />}
                        </Show>
                      </div>
                      <div class="knit-profile-identity">
                        <div class="knit-profile-name-row">
                          <strong class="knit-profile-name">
                            {profile().isDeleted ? m.comments.deletedUser : profile().name}
                          </strong>
                          <Show when={profile().isDeleted}>
                            <span class="knit-badge-muted">{m.profile.deletedBadge}</span>
                          </Show>
                        </div>
                        <Show when={profile().handle}>
                          <span class="knit-post-handle">@{profile().handle}</span>
                        </Show>
                      </div>
                    </div>

                    <Show
                      when={profile().bio}
                      fallback={<p class="knit-muted">{m.profile.emptyBio}</p>}
                    >
                      <p class="knit-profile-bio">{profile().bio}</p>
                    </Show>

                    <Show
                      when={
                        profile().websiteUrl && /^https?:\/\//i.test(profile().websiteUrl ?? "")
                          ? profile().websiteUrl
                          : undefined
                      }
                    >
                      {(websiteUrl) => (
                        <p class="knit-profile-website">
                          <a href={websiteUrl()} target="_blank" rel="noopener noreferrer">
                            {websiteUrl()}
                          </a>
                        </p>
                      )}
                    </Show>

                    <Show when={ctx.canModerateUser && !profile().isDeleted}>
                      <div class="knit-profile-self-actions">
                        <div class="knit-moderation-meta">
                          <Show when={ctx.isTargetBlocked}>
                            <span class="knit-badge-muted">{m.profile.blockedBadge}</span>
                          </Show>
                        </div>
                        <Show when={ctx.blockError}>
                          <p class="knit-error">{ctx.blockError}</p>
                        </Show>
                        <div>
                          <button
                            type="button"
                            class={cn(
                              "knit-btn knit-btn-sm",
                              ctx.isTargetBlocked ? "knit-btn-secondary" : "knit-btn-danger-ghost",
                            )}
                            disabled={ctx.isTogglingBlock}
                            onClick={() => void handleToggleBlock()}
                          >
                            {ctx.isTogglingBlock
                              ? m.common.processing
                              : ctx.isTargetBlocked
                                ? m.profile.unblock
                                : m.profile.blockOnSite}
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={ctx.isSelf && !profile().isDeleted}>
                      <div class="knit-profile-self-actions">
                        <button
                          type="button"
                          class="knit-btn knit-btn-secondary knit-btn-sm"
                          onClick={() => {
                            ctx.setIsEditing(true);
                            setToast(null);
                          }}
                        >
                          {m.profile.editProfile}
                        </button>

                        <div class="knit-danger-zone">
                          <Show
                            when={showDeleteSection()}
                            fallback={
                              <button
                                type="button"
                                class="knit-btn knit-btn-danger-ghost knit-btn-xs"
                                onClick={() => {
                                  setShowDeleteSection(true);
                                  ctx.clearDeleteError();
                                }}
                              >
                                {m.profile.deleteAccountTrigger}
                              </button>
                            }
                          >
                            <div class="knit-danger-box">
                              <p class="knit-danger-title">{m.profile.deleteAccountTitle}</p>
                              <p class="knit-muted">{m.profile.deleteAccountWarning}</p>
                              <label class="knit-checkbox-row">
                                <input
                                  type="checkbox"
                                  checked={deleteConfirmed()}
                                  onChange={(e) => setDeleteConfirmed(e.currentTarget.checked)}
                                  disabled={ctx.isDeleting}
                                />
                                <span>{m.profile.deleteAccountConfirmCheck}</span>
                              </label>
                              <Show when={ctx.deleteError}>
                                <p class="knit-error">{ctx.deleteError}</p>
                              </Show>
                              <div class="knit-danger-actions">
                                <button
                                  type="button"
                                  class="knit-btn knit-btn-ghost knit-btn-xs"
                                  disabled={ctx.isDeleting}
                                  onClick={() => {
                                    setShowDeleteSection(false);
                                    setDeleteConfirmed(false);
                                    ctx.clearDeleteError();
                                  }}
                                >
                                  {m.common.cancel}
                                </button>
                                <button
                                  type="button"
                                  class={cn("knit-btn knit-btn-danger knit-btn-xs")}
                                  disabled={!deleteConfirmed() || ctx.isDeleting}
                                  onClick={() => void handleDeleteAccount()}
                                >
                                  {ctx.isDeleting
                                    ? m.profile.deletingAccount
                                    : m.profile.deleteAccountSubmit}
                                </button>
                              </div>
                            </div>
                          </Show>
                        </div>
                      </div>
                    </Show>
                  </div>
                }
              >
                <Profile.Form
                  class="knit-profile-form"
                  onSaved={() => setToast(m.profile.toastUpdated)}
                >
                  <div class="knit-profile-avatar-editor">
                    <div class="knit-avatar knit-avatar-lg">
                      <Show
                        when={ctx.avatarUrl}
                        fallback={<span>{getInitials(ctx.name || profile().name)}</span>}
                      >
                        {(avatarUrl) => <img src={avatarUrl()} alt={ctx.name || "avatar"} />}
                      </Show>
                    </div>
                    <div class="knit-profile-avatar-actions">
                      <Profile.AvatarInput id={avatarInputId} hidden />
                      <label for={avatarInputId} class="knit-btn knit-btn-secondary knit-btn-xs">
                        {ctx.isUploadingAvatar ? m.profile.uploadingAvatar : m.profile.changeAvatar}
                      </label>
                      <Show when={ctx.avatarUrl}>
                        <button
                          type="button"
                          class="knit-btn knit-btn-ghost knit-btn-xs"
                          disabled={ctx.isUploadingAvatar || ctx.isSaving}
                          onClick={() => ctx.removeAvatar()}
                        >
                          {m.profile.removeAvatar}
                        </button>
                      </Show>
                    </div>
                  </div>

                  <label for={nameInputId} class="knit-form-field">
                    <span class="knit-field-label">{m.profile.displayNameLabel}</span>
                    <Profile.NameInput id={nameInputId} class="knit-input" required />
                  </label>

                  <label for={handleInputId} class="knit-form-field">
                    <span class="knit-field-label">{m.profile.handleLabel}</span>
                    <Profile.HandleInput
                      id={handleInputId}
                      class="knit-input"
                      placeholder={m.profile.handlePlaceholder}
                    />
                  </label>

                  <label for={bioInputId} class="knit-form-field">
                    <span class="knit-field-label">{m.profile.bioLabel}</span>
                    <Profile.BioInput
                      id={bioInputId}
                      class="knit-textarea"
                      rows={3}
                      placeholder={m.profile.bioPlaceholder}
                    />
                  </label>

                  <label for={websiteInputId} class="knit-form-field">
                    <span class="knit-field-label">{m.profile.websiteLabel}</span>
                    <Profile.WebsiteInput
                      id={websiteInputId}
                      class="knit-input"
                      placeholder="https://example.com"
                    />
                  </label>

                  <Profile.Error class="knit-error" />

                  <div class="knit-editor-actions">
                    <button
                      type="button"
                      class="knit-btn knit-btn-ghost"
                      disabled={ctx.isSaving}
                      onClick={() => {
                        ctx.setIsEditing(false);
                        ctx.resetForm();
                      }}
                    >
                      {m.common.cancel}
                    </button>
                    <Profile.Submit class="knit-btn knit-btn-primary">
                      {(state) => (state.isSaving ? m.common.saving : m.profile.saveProfile)}
                    </Profile.Submit>
                  </div>
                </Profile.Form>
              </Show>
            )}
          </Match>
        </Switch>
      </div>
    </div>
  );
}

export function KnitProfileModal(props: KnitProfileModalProps) {
  const m = useKnitMessages();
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
      <dialog open class="knit-modal-backdrop" aria-label={m.profile.dialogAriaLabel}>
        <button
          type="button"
          class="knit-modal-dismiss"
          onClick={() => props.onClose()}
          aria-label={m.profile.closeBackdropAriaLabel}
        />
        <Profile.Root
          userId={props.userId}
          initialProfile={props.initialProfile}
          onProfileUpdated={props.onProfileUpdated}
          onAccountDeleted={props.onAccountDeleted}
          onUserBlockChanged={props.onUserBlockChanged}
        >
          <ProfileModalBody onClose={props.onClose} />
        </Profile.Root>
      </dialog>
    </>
  );
}
