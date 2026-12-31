"use client";

import type { KnitSessionUser, KnitUserProfile } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitAuth,
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
} from "../context/KnitProvider";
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

export function useKnitProfile({
  userId,
  initialProfile,
  onProfileUpdated,
  onAccountDeleted,
  onUserBlockChanged,
}: UseKnitProfileOptions): UseKnitProfileResult {
  const client = useKnitClient();
  const { notify: notifyModeration } = useKnitModerationSignal();
  const { user: currentUser, can } = useKnitSession();
  // What is visible depends on who can read (on logout or member changes, do not keep a profile the previous viewer could see)
  const sessionKey = useSessionKey();
  const sessionChangedRef = useRef(false);
  const previousSessionKeyRef = useRef(sessionKey);
  if (previousSessionKeyRef.current !== sessionKey) {
    previousSessionKeyRef.current = sessionKey;
    sessionChangedRef.current = true;
  }
  const { refresh, setSessionUser, deleteAccount: deleteMyAccount } = useKnitAuth();
  const messages = useKnitMessages();
  const { errors } = messages;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const isSelf = Boolean(currentUser && currentUser.id === userId);
  const isSelfRef = useRef(isSelf);
  isSelfRef.current = isSelf;
  const canModerateUser = Boolean(can("moderate") && !isSelf);

  const [profile, setProfile] = useState<KnitUserProfile | null>(
    initialProfile ?? (isSelf && currentUser ? currentUser : null),
  );
  const [isLoading, setIsLoading] = useState(!profile);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(profile?.name ?? "");
  const [handle, setHandle] = useState(profile?.handle ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(profile?.websiteUrl ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.image ?? null);
  const [avatarKey, setAvatarKey] = useState<string | null | undefined>(undefined);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isTargetBlocked, setIsTargetBlocked] = useState<boolean | null>(null);
  const [isTogglingBlock, setIsTogglingBlock] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const prevUserIdRef = useRef(userId);
  useEffect(() => {
    if (prevUserIdRef.current === userId) return;
    prevUserIdRef.current = userId;
    const nextProfile = initialProfile ?? (isSelf && currentUser ? currentUser : null);
    setProfile(nextProfile);
    setIsEditing(false);
    isEditingRef.current = false;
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
  }, [currentUser, initialProfile, isSelf, userId]);

  useEffect(() => {
    void sessionKey; // Refetch when the session changes
    let active = true;
    setIsLoading(true);
    setLoadError(null);
    void client
      .getUserProfile(userId)
      .then((res) => {
        if (!active) return;
        setProfile(res.user);
        if (!isEditingRef.current) {
          setName(res.user.name);
          setHandle(res.user.handle ?? "");
          setBio(res.user.bio ?? "");
          setWebsiteUrl(res.user.websiteUrl ?? "");
          setAvatarUrl(res.user.image ?? null);
          setAvatarKey(undefined);
        }
      })
      .catch((err) => {
        if (!active) return;
        // If the refetch after a session change fails, do not keep what the previous viewer could see (keep the user's own)
        if (sessionChangedRef.current && !isSelfRef.current) setProfile(null);
        setLoadError(
          resolveKnitErrorMessage(err, messagesRef.current, {
            fallback: errorsRef.current.profileLoadFailed,
          }),
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client, userId, sessionKey]);

  useEffect(() => {
    if (!canModerateUser) return;
    let active = true;
    void client
      .listBlockedUsers()
      .then((res) => {
        if (!active) return;
        setIsTargetBlocked(res.items.some((item) => item.userId === userId));
      })
      .catch(() => {
        if (active) setIsTargetBlocked(null);
      });
    return () => {
      active = false;
    };
  }, [client, userId, canModerateUser]);

  const uploadAvatar = useCallback(
    async (file: File | null) => {
      if (!file) return;
      setFormError(null);
      setIsUploadingAvatar(true);
      try {
        const uploaded = await uploadMediaFile(client, file, "avatar", errors);
        setAvatarUrl(uploaded.url);
        setAvatarKey(uploaded.key);
      } catch (err) {
        setFormError(
          resolveKnitErrorMessage(err, messages, { fallback: errors.avatarUploadFailed }),
        );
      } finally {
        setIsUploadingAvatar(false);
      }
    },
    [client, errors, messages],
  );

  const removeAvatar = useCallback(() => {
    setAvatarUrl(null);
    setAvatarKey(null);
  }, []);

  const resetForm = useCallback(() => {
    setFormError(null);
    if (!profile) return;
    setName(profile.name);
    setHandle(profile.handle ?? "");
    setBio(profile.bio ?? "");
    setWebsiteUrl(profile.websiteUrl ?? "");
    setAvatarUrl(profile.image ?? null);
    setAvatarKey(undefined);
  }, [profile]);

  const saveProfile = useCallback(async (): Promise<KnitSessionUser | null> => {
    if (isSaving || isUploadingAvatar) return null;
    if (!name.trim()) {
      setFormError(errors.displayNameRequired);
      return null;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const res = await client.updateMyProfile({
        name: name.trim(),
        handle: handle.trim() || null,
        bio: bio.trim(),
        websiteUrl: websiteUrl.trim() || null,
        ...(avatarKey !== undefined ? { avatarKey } : {}),
      });
      setProfile(res.user);
      setSessionUser(res.user);
      setAvatarKey(undefined);
      setIsEditing(false);
      onProfileUpdated?.(res.user);
      void refresh();
      return res.user;
    } catch (err) {
      setFormError(
        resolveKnitErrorMessage(err, messages, { fallback: errors.profileUpdateFailed }),
      );
      return null;
    } finally {
      setIsSaving(false);
    }
  }, [
    avatarKey,
    bio,
    client,
    errors,
    messages,
    handle,
    isSaving,
    isUploadingAvatar,
    name,
    onProfileUpdated,
    refresh,
    setSessionUser,
    websiteUrl,
  ]);

  const deleteGuard = useExclusiveRun();
  const blockGuard = useExclusiveRun();

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    if (!deleteGuard.enter()) return false;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      onAccountDeleted?.();
      return true;
    } catch (err) {
      setDeleteError(
        resolveKnitErrorMessage(err, messages, { fallback: errors.deleteAccountFailed }),
      );
      return false;
    } finally {
      setIsDeleting(false);
      deleteGuard.leave();
    }
  }, [deleteMyAccount, errors, messages, deleteGuard, onAccountDeleted]);

  const toggleBlock = useCallback(async (): Promise<boolean | null> => {
    if (!canModerateUser || !profile || profile.isDeleted) return null;
    if (!blockGuard.enter()) return null;
    const nextBlocked = !isTargetBlocked;
    setIsTogglingBlock(true);
    setBlockError(null);
    try {
      if (nextBlocked) {
        await client.blockUser({ userId: profile.id });
        // Blocking a user deletes their pending replies
        notifyModeration();
        setIsTargetBlocked(true);
        onUserBlockChanged?.(profile.id, true);
        return true;
      }
      await client.unblockUser(profile.id);
      setIsTargetBlocked(false);
      onUserBlockChanged?.(profile.id, false);
      return false;
    } catch (err) {
      setBlockError(resolveKnitErrorMessage(err, messages, { fallback: errors.blockUpdateFailed }));
      return null;
    } finally {
      setIsTogglingBlock(false);
      blockGuard.leave();
    }
  }, [
    canModerateUser,
    client,
    errors,
    messages,
    isTargetBlocked,
    blockGuard,
    notifyModeration,
    onUserBlockChanged,
    profile,
  ]);

  const clearDeleteError = useCallback(() => setDeleteError(null), []);

  return {
    profile,
    isSelf,
    canModerateUser,
    isLoading,
    loadError,
    isEditing,
    setIsEditing,
    name,
    setName,
    handle,
    setHandle,
    bio,
    setBio,
    websiteUrl,
    setWebsiteUrl,
    avatarUrl,
    isUploadingAvatar,
    uploadAvatar,
    removeAvatar,
    resetForm,
    isSaving,
    formError,
    saveProfile,
    isDeleting,
    deleteError,
    clearDeleteError,
    deleteAccount,
    isTargetBlocked,
    isTogglingBlock,
    blockError,
    toggleBlock,
  };
}
