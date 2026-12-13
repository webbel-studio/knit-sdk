"use client";

import type { KnitSessionUser, KnitUserProfile } from "@webbel/knit-core";
import { useEffect, useId, useState } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { Profile, useProfileContext } from "../primitives/Profile";
import { cn } from "../utils/cn";
import { getInitials } from "../utils/format";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitProfileModalProps {
  userId: string;
  initialProfile?: KnitUserProfile | null;
  onClose: () => void;
  onProfileUpdated?: (user: KnitSessionUser) => void;
  onAccountDeleted?: () => void;
  onUserBlockChanged?: (userId: string, blocked: boolean) => void;
}

function ProfileModalBody({ onClose }: { onClose: () => void }) {
  const {
    profile,
    isSelf,
    canModerateUser,
    isLoading,
    loadError,
    isEditing,
    setIsEditing,
    name,
    avatarUrl,
    isUploadingAvatar,
    removeAvatar,
    resetForm,
    isSaving,
    isDeleting,
    deleteError,
    clearDeleteError,
    deleteAccount,
    isTargetBlocked,
    isTogglingBlock,
    blockError,
    toggleBlock,
  } = useProfileContext();

  const [toast, setToast] = useState<string | null>(null);
  const m = useKnitMessages();
  const [showDeleteSection, setShowDeleteSection] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const avatarInputId = useId();
  const nameInputId = useId();
  const handleInputId = useId();
  const bioInputId = useId();
  const websiteInputId = useId();

  const handleDeleteAccount = async () => {
    if (!deleteConfirmed) return;
    const deleted = await deleteAccount();
    if (deleted) {
      onClose();
    }
  };

  const handleToggleBlock = async () => {
    if (!profile) return;
    const nextBlocked = !isTargetBlocked;
    if (
      nextBlocked &&
      !window.confirm(
        `${m.profile.confirmBlock(profile.name)}\n\n${m.moderation.blockPendingNotice}`,
      )
    ) {
      return;
    }
    setToast(null);
    const result = await toggleBlock();
    if (result === true) {
      setToast(m.profile.toastBlocked(profile.name));
    } else if (result === false) {
      setToast(m.profile.toastUnblocked(profile.name));
    }
  };

  return (
    <div className="knit-modal-panel">
      <header className="knit-modal-header">
        <h3 className="knit-modal-title">{isEditing ? m.profile.editTitle : m.profile.title}</h3>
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
        {toast ? <output className="knit-toast">{toast}</output> : null}
        {loadError ? <p className="knit-error">{loadError}</p> : null}

        {isLoading && !profile ? (
          <p className="knit-muted">{m.common.loading}</p>
        ) : profile ? (
          isEditing && isSelf ? (
            <Profile.Form
              className="knit-profile-form"
              onSaved={() => setToast(m.profile.toastUpdated)}
            >
              <div className="knit-profile-avatar-editor">
                <div className="knit-avatar knit-avatar-lg">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={name || "avatar"} />
                  ) : (
                    <span>{getInitials(name || profile.name)}</span>
                  )}
                </div>
                <div className="knit-profile-avatar-actions">
                  <Profile.AvatarInput id={avatarInputId} hidden />
                  <label
                    htmlFor={avatarInputId}
                    className="knit-btn knit-btn-secondary knit-btn-xs"
                  >
                    {isUploadingAvatar ? m.profile.uploadingAvatar : m.profile.changeAvatar}
                  </label>
                  {avatarUrl ? (
                    <button
                      type="button"
                      className="knit-btn knit-btn-ghost knit-btn-xs"
                      disabled={isUploadingAvatar || isSaving}
                      onClick={removeAvatar}
                    >
                      {m.profile.removeAvatar}
                    </button>
                  ) : null}
                </div>
              </div>

              <label htmlFor={nameInputId} className="knit-form-field">
                <span className="knit-field-label">{m.profile.displayNameLabel}</span>
                <Profile.NameInput id={nameInputId} className="knit-input" required />
              </label>

              <label htmlFor={handleInputId} className="knit-form-field">
                <span className="knit-field-label">{m.profile.handleLabel}</span>
                <Profile.HandleInput
                  id={handleInputId}
                  className="knit-input"
                  placeholder={m.profile.handlePlaceholder}
                />
              </label>

              <label htmlFor={bioInputId} className="knit-form-field">
                <span className="knit-field-label">{m.profile.bioLabel}</span>
                <Profile.BioInput
                  id={bioInputId}
                  className="knit-textarea"
                  rows={3}
                  placeholder={m.profile.bioPlaceholder}
                />
              </label>

              <label htmlFor={websiteInputId} className="knit-form-field">
                <span className="knit-field-label">{m.profile.websiteLabel}</span>
                <Profile.WebsiteInput
                  id={websiteInputId}
                  className="knit-input"
                  placeholder="https://example.com"
                />
              </label>

              <Profile.Error className="knit-error" />

              <div className="knit-editor-actions">
                <button
                  type="button"
                  className="knit-btn knit-btn-ghost"
                  disabled={isSaving}
                  onClick={() => {
                    setIsEditing(false);
                    resetForm();
                  }}
                >
                  {m.common.cancel}
                </button>
                <Profile.Submit className="knit-btn knit-btn-primary">
                  {({ isSaving: busy }) => (busy ? m.common.saving : m.profile.saveProfile)}
                </Profile.Submit>
              </div>
            </Profile.Form>
          ) : (
            <div className="knit-profile-view">
              <div className="knit-profile-hero">
                <div className="knit-avatar knit-avatar-lg">
                  {profile.image ? (
                    <img src={profile.image} alt={profile.name} />
                  ) : (
                    <span>{getInitials(profile.name)}</span>
                  )}
                </div>
                <div className="knit-profile-identity">
                  <div className="knit-profile-name-row">
                    <strong className="knit-profile-name">
                      {profile.isDeleted ? m.comments.deletedUser : profile.name}
                    </strong>
                    {profile.isDeleted ? (
                      <span className="knit-badge-muted">{m.profile.deletedBadge}</span>
                    ) : null}
                  </div>
                  {profile.handle ? (
                    <span className="knit-post-handle">@{profile.handle}</span>
                  ) : null}
                </div>
              </div>

              {profile.bio ? (
                <p className="knit-profile-bio">{profile.bio}</p>
              ) : (
                <p className="knit-muted">{m.profile.emptyBio}</p>
              )}

              {profile.websiteUrl && /^https?:\/\//i.test(profile.websiteUrl) ? (
                <p className="knit-profile-website">
                  <a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">
                    {profile.websiteUrl}
                  </a>
                </p>
              ) : null}

              {canModerateUser && !profile.isDeleted ? (
                <div className="knit-profile-self-actions">
                  <div className="knit-moderation-meta">
                    {isTargetBlocked ? (
                      <span className="knit-badge-muted">{m.profile.blockedBadge}</span>
                    ) : null}
                  </div>
                  {blockError ? <p className="knit-error">{blockError}</p> : null}
                  <div>
                    <button
                      type="button"
                      className={cn(
                        "knit-btn knit-btn-sm",
                        isTargetBlocked ? "knit-btn-secondary" : "knit-btn-danger-ghost",
                      )}
                      disabled={isTogglingBlock}
                      onClick={() => void handleToggleBlock()}
                    >
                      {isTogglingBlock
                        ? m.common.processing
                        : isTargetBlocked
                          ? m.profile.unblock
                          : m.profile.blockOnSite}
                    </button>
                  </div>
                </div>
              ) : null}

              {isSelf && !profile.isDeleted ? (
                <div className="knit-profile-self-actions">
                  <button
                    type="button"
                    className="knit-btn knit-btn-secondary knit-btn-sm"
                    onClick={() => {
                      setIsEditing(true);
                      setToast(null);
                    }}
                  >
                    {m.profile.editProfile}
                  </button>

                  <div className="knit-danger-zone">
                    {!showDeleteSection ? (
                      <button
                        type="button"
                        className="knit-btn knit-btn-danger-ghost knit-btn-xs"
                        onClick={() => {
                          setShowDeleteSection(true);
                          clearDeleteError();
                        }}
                      >
                        {m.profile.deleteAccountTrigger}
                      </button>
                    ) : (
                      <div className="knit-danger-box">
                        <p className="knit-danger-title">{m.profile.deleteAccountTitle}</p>
                        <p className="knit-muted">{m.profile.deleteAccountWarning}</p>
                        <label className="knit-checkbox-row">
                          <input
                            type="checkbox"
                            checked={deleteConfirmed}
                            onChange={(e) => setDeleteConfirmed(e.target.checked)}
                            disabled={isDeleting}
                          />
                          <span>{m.profile.deleteAccountConfirmCheck}</span>
                        </label>
                        {deleteError ? <p className="knit-error">{deleteError}</p> : null}
                        <div className="knit-danger-actions">
                          <button
                            type="button"
                            className="knit-btn knit-btn-ghost knit-btn-xs"
                            disabled={isDeleting}
                            onClick={() => {
                              setShowDeleteSection(false);
                              setDeleteConfirmed(false);
                              clearDeleteError();
                            }}
                          >
                            {m.common.cancel}
                          </button>
                          <button
                            type="button"
                            className={cn("knit-btn knit-btn-danger knit-btn-xs")}
                            disabled={!deleteConfirmed || isDeleting}
                            onClick={() => void handleDeleteAccount()}
                          >
                            {isDeleting ? m.profile.deletingAccount : m.profile.deleteAccountSubmit}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}

export function KnitProfileModal({
  userId,
  initialProfile,
  onClose,
  onProfileUpdated,
  onAccountDeleted,
  onUserBlockChanged,
}: KnitProfileModalProps) {
  const m = useKnitMessages();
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
      <dialog open className="knit-modal-backdrop" aria-label={m.profile.dialogAriaLabel}>
        <button
          type="button"
          className="knit-modal-dismiss"
          onClick={onClose}
          aria-label={m.profile.closeBackdropAriaLabel}
        />
        <Profile.Root
          userId={userId}
          initialProfile={initialProfile}
          onProfileUpdated={onProfileUpdated}
          onAccountDeleted={onAccountDeleted}
          onUserBlockChanged={onUserBlockChanged}
        >
          <ProfileModalBody onClose={onClose} />
        </Profile.Root>
      </dialog>
    </>
  );
}
