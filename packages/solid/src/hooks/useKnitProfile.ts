import type { KnitSessionUser, KnitUserProfile } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from "solid-js";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { uploadMediaFile } from "./media";
import { useExclusiveRun } from "./useExclusiveRun";
import { useSessionKey } from "./useOnSessionChange";

export interface UseKnitProfileOptions {
  userId: string;
  initialProfile?: KnitUserProfile | null;
  onProfileUpdated?: (user: KnitSessionUser) => void;
  onAccountDeleted?: () => void;
  onUserBlockChanged?: (userId: string, blocked: boolean) => void;
}

export interface UseKnitProfileResult {
  profile: KnitUserProfile | null;
  isSelf: boolean;
  canModerateUser: boolean;
  isLoading: boolean;
  loadError: string | null;
  isEditing: boolean;
  setIsEditing: (editing: boolean) => void;
  name: string;
  setName: (value: string) => void;
  handle: string;
  setHandle: (value: string) => void;
  bio: string;
  setBio: (value: string) => void;
  websiteUrl: string;
  setWebsiteUrl: (value: string) => void;
  avatarUrl: string | null;
  isUploadingAvatar: boolean;
  uploadAvatar: (file: File | null) => Promise<void>;
  removeAvatar: () => void;
  resetForm: () => void;
  isSaving: boolean;
  formError: string | null;
  saveProfile: () => Promise<KnitSessionUser | null>;
  isDeleting: boolean;
  deleteError: string | null;
  clearDeleteError: () => void;
  deleteAccount: () => Promise<boolean>;
  isTargetBlocked: boolean | null;
  isTogglingBlock: boolean;
  blockError: string | null;
  toggleBlock: () => Promise<boolean | null>;
}

/**
 * State of a user profile page: loading, the edit form, avatar upload, account deletion and
 * blocking. Returns a getter object: read the fields inside JSX, effects or memos, and do not
 * destructure it. `options` may be an accessor (e.g. `() => ({ userId: params.id })`).
 */
export function useKnitProfile(
  options: MaybeAccessor<UseKnitProfileOptions>,
): UseKnitProfileResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const { notify: notifyModeration } = useKnitModerationSignal();
  const session = useKnitSession();
  // What is visible depends on who can read (on logout or member changes, do not keep a profile the previous viewer could see)
  const sessionKey = useSessionKey();
  const { refresh, setSessionUser, deleteAccount: deleteMyAccount } = useKnitAuth();
  const messages = useKnitMessages();

  const userId = createMemo(() => o().userId);
  const isSelf = createMemo(() => Boolean(session.user && session.user.id === userId()));
  const canModerateUser = createMemo(() => Boolean(session.can("moderate") && !isSelf()));

  /** The profile to start from: the given one, or the viewer's own session user on their own page */
  const startingProfile = (): KnitUserProfile | null =>
    o().initialProfile ?? (isSelf() && session.user ? session.user : null);

  const initialProfile = untrack(startingProfile);
  const [profile, setProfile] = createSignal<KnitUserProfile | null>(initialProfile);
  const [isLoading, setIsLoading] = createSignal(!initialProfile);
  const [loadError, setLoadError] = createSignal<string | null>(null);

  const [isEditing, setIsEditing] = createSignal(false);
  const [name, setName] = createSignal(initialProfile?.name ?? "");
  const [handle, setHandle] = createSignal(initialProfile?.handle ?? "");
  const [bio, setBio] = createSignal(initialProfile?.bio ?? "");
  const [websiteUrl, setWebsiteUrl] = createSignal(initialProfile?.websiteUrl ?? "");
  const [avatarUrl, setAvatarUrl] = createSignal<string | null>(initialProfile?.image ?? null);
  const [avatarKey, setAvatarKey] = createSignal<string | null | undefined>(undefined);
  const [isUploadingAvatar, setIsUploadingAvatar] = createSignal(false);
  const [isSaving, setIsSaving] = createSignal(false);
  const [formError, setFormError] = createSignal<string | null>(null);

  const [isDeleting, setIsDeleting] = createSignal(false);
  const [deleteError, setDeleteError] = createSignal<string | null>(null);

  const [isTargetBlocked, setIsTargetBlocked] = createSignal<boolean | null>(null);
  const [isTogglingBlock, setIsTogglingBlock] = createSignal(false);
  const [blockError, setBlockError] = createSignal<string | null>(null);

  // When the page switches to another user, start from that user's profile and drop the form state
  createEffect(
    on(
      userId,
      () => {
        const nextProfile = startingProfile();
        batch(() => {
          setProfile(nextProfile);
          setIsEditing(false);
          setName(nextProfile?.name ?? "");
          setHandle(nextProfile?.handle ?? "");
          setBio(nextProfile?.bio ?? "");
          setWebsiteUrl(nextProfile?.websiteUrl ?? "");
          setAvatarUrl(nextProfile?.image ?? null);
          setAvatarKey(undefined);
          setFormError(null);
          setDeleteError(null);
          setBlockError(null);
          setIsTargetBlocked(null);
        });
      },
      { defer: true },
    ),
  );

  let previousSessionKey = untrack(sessionKey);
  let sessionChanged = false;
  // Refetch when the user or the session changes
  createEffect(
    on([userId, sessionKey], ([id, key]) => {
      if (previousSessionKey !== key) {
        previousSessionKey = key;
        sessionChanged = true;
      }
      let active = true;
      onCleanup(() => {
        active = false;
      });
      batch(() => {
        setIsLoading(true);
        setLoadError(null);
      });
      void client
        .getUserProfile(id)
        .then((res) => {
          if (!active) return;
          batch(() => {
            setProfile(res.user);
            if (!isEditing()) {
              setName(res.user.name);
              setHandle(res.user.handle ?? "");
              setBio(res.user.bio ?? "");
              setWebsiteUrl(res.user.websiteUrl ?? "");
              setAvatarUrl(res.user.image ?? null);
              setAvatarKey(undefined);
            }
          });
        })
        .catch((err) => {
          if (!active) return;
          batch(() => {
            // If the refetch after a session change fails, do not keep what the previous viewer could see (keep the user's own)
            if (sessionChanged && !isSelf()) setProfile(null);
            setLoadError(
              resolveKnitErrorMessage(err, messages, {
                fallback: messages.errors.profileLoadFailed,
              }),
            );
          });
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }),
  );

  createEffect(
    on([userId, canModerateUser], ([id, canModerate]) => {
      if (!canModerate) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      void client
        .listBlockedUsers()
        .then((res) => {
          if (!active) return;
          setIsTargetBlocked(res.items.some((item) => item.userId === id));
        })
        .catch(() => {
          if (active) setIsTargetBlocked(null);
        });
    }),
  );

  const uploadAvatar = async (file: File | null) => {
    if (!file) return;
    setFormError(null);
    setIsUploadingAvatar(true);
    try {
      const uploaded = await uploadMediaFile(client, file, "avatar", messages.errors);
      batch(() => {
        setAvatarUrl(uploaded.url);
        setAvatarKey(uploaded.key);
      });
    } catch (err) {
      setFormError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.avatarUploadFailed }),
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const removeAvatar = () => {
    batch(() => {
      setAvatarUrl(null);
      setAvatarKey(null);
    });
  };

  const resetForm = () => {
    setFormError(null);
    const current = profile();
    if (!current) return;
    batch(() => {
      setName(current.name);
      setHandle(current.handle ?? "");
      setBio(current.bio ?? "");
      setWebsiteUrl(current.websiteUrl ?? "");
      setAvatarUrl(current.image ?? null);
      setAvatarKey(undefined);
    });
  };

  const saveProfile = async (): Promise<KnitSessionUser | null> => {
    if (isSaving() || isUploadingAvatar()) return null;
    if (!name().trim()) {
      setFormError(messages.errors.displayNameRequired);
      return null;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const key = avatarKey();
      const res = await client.updateMyProfile({
        name: name().trim(),
        handle: handle().trim() || null,
        bio: bio().trim(),
        websiteUrl: websiteUrl().trim() || null,
        ...(key !== undefined ? { avatarKey: key } : {}),
      });
      batch(() => {
        setProfile(res.user);
        setSessionUser(res.user);
        setAvatarKey(undefined);
        setIsEditing(false);
      });
      o().onProfileUpdated?.(res.user);
      void refresh();
      return res.user;
    } catch (err) {
      setFormError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.profileUpdateFailed }),
      );
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const deleteGuard = useExclusiveRun();
  const blockGuard = useExclusiveRun();

  const deleteAccount = async (): Promise<boolean> => {
    if (!deleteGuard.enter()) return false;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      o().onAccountDeleted?.();
      return true;
    } catch (err) {
      setDeleteError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.deleteAccountFailed }),
      );
      return false;
    } finally {
      setIsDeleting(false);
      deleteGuard.leave();
    }
  };

  const toggleBlock = async (): Promise<boolean | null> => {
    const target = profile();
    if (!canModerateUser() || !target || target.isDeleted) return null;
    if (!blockGuard.enter()) return null;
    const nextBlocked = !isTargetBlocked();
    setIsTogglingBlock(true);
    setBlockError(null);
    try {
      if (nextBlocked) {
        await client.blockUser({ userId: target.id });
        // Blocking a user deletes their pending replies
        notifyModeration();
        setIsTargetBlocked(true);
        o().onUserBlockChanged?.(target.id, true);
        return true;
      }
      await client.unblockUser(target.id);
      setIsTargetBlocked(false);
      o().onUserBlockChanged?.(target.id, false);
      return false;
    } catch (err) {
      setBlockError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.blockUpdateFailed }),
      );
      return null;
    } finally {
      setIsTogglingBlock(false);
      blockGuard.leave();
    }
  };

  const clearDeleteError = () => setDeleteError(null);

  return {
    get profile() {
      return profile();
    },
    get isSelf() {
      return isSelf();
    },
    get canModerateUser() {
      return canModerateUser();
    },
    get isLoading() {
      return isLoading();
    },
    get loadError() {
      return loadError();
    },
    get isEditing() {
      return isEditing();
    },
    setIsEditing: (editing) => setIsEditing(() => editing),
    get name() {
      return name();
    },
    setName: (value) => setName(() => value),
    get handle() {
      return handle();
    },
    setHandle: (value) => setHandle(() => value),
    get bio() {
      return bio();
    },
    setBio: (value) => setBio(() => value),
    get websiteUrl() {
      return websiteUrl();
    },
    setWebsiteUrl: (value) => setWebsiteUrl(() => value),
    get avatarUrl() {
      return avatarUrl();
    },
    get isUploadingAvatar() {
      return isUploadingAvatar();
    },
    uploadAvatar,
    removeAvatar,
    resetForm,
    get isSaving() {
      return isSaving();
    },
    get formError() {
      return formError();
    },
    saveProfile,
    get isDeleting() {
      return isDeleting();
    },
    get deleteError() {
      return deleteError();
    },
    clearDeleteError,
    deleteAccount,
    get isTargetBlocked() {
      return isTargetBlocked();
    },
    get isTogglingBlock() {
      return isTogglingBlock();
    },
    get blockError() {
      return blockError();
    },
    toggleBlock,
  };
}
