"use client";

import { KNIT_MEDIA_ALLOWED_TYPES } from "@webbel/knit-core";
import {
  type ButtonHTMLAttributes,
  type FormEvent,
  type FormHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  createContext,
  useContext,
} from "react";
import {
  type UseKnitProfileOptions,
  type UseKnitProfileResult,
  useKnitProfile,
} from "../hooks/useKnitProfile";

export type ProfileContextValue = UseKnitProfileResult;

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function useProfileContext(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) {
    throw new Error("Profile.* components must be used within <Profile.Root>.");
  }
  return ctx;
}

export interface ProfileRootProps extends UseKnitProfileOptions {
  children: ReactNode;
}

function ProfileRoot({
  userId,
  initialProfile,
  onProfileUpdated,
  onAccountDeleted,
  onUserBlockChanged,
  children,
}: ProfileRootProps) {
  const state = useKnitProfile({
    userId,
    initialProfile,
    onProfileUpdated,
    onAccountDeleted,
    onUserBlockChanged,
  });

  return <ProfileContext.Provider value={state}>{children}</ProfileContext.Provider>;
}

export interface ProfileFormProps extends Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> {
  onSaved?: () => void;
  children: ReactNode;
}

function ProfileForm({ onSaved, children, ...rest }: ProfileFormProps) {
  const { saveProfile } = useProfileContext();
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const updated = await saveProfile();
    if (updated) onSaved?.();
  };
  return (
    <form {...rest} onSubmit={(e) => void handleSubmit(e)}>
      {children}
    </form>
  );
}

export type ProfileAvatarInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "onChange"
>;

function ProfileAvatarInput({ accept, disabled, ...rest }: ProfileAvatarInputProps) {
  const { uploadAvatar, isUploadingAvatar, isSaving } = useProfileContext();
  return (
    <input
      {...rest}
      type="file"
      accept={accept ?? KNIT_MEDIA_ALLOWED_TYPES.join(",")}
      disabled={disabled ?? (isUploadingAvatar || isSaving)}
      onChange={(e) => {
        const input = e.currentTarget;
        void uploadAvatar(input.files?.[0] ?? null).finally(() => {
          input.value = "";
        });
      }}
    />
  );
}

export type ProfileNameInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ProfileNameInput({ disabled, maxLength = 80, ...rest }: ProfileNameInputProps) {
  const { name, setName, isSaving } = useProfileContext();
  return (
    <input
      type="text"
      {...rest}
      maxLength={maxLength}
      value={name}
      onChange={(e) => setName(e.target.value)}
      disabled={disabled ?? isSaving}
    />
  );
}

export type ProfileHandleInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ProfileHandleInput({ disabled, maxLength = 30, ...rest }: ProfileHandleInputProps) {
  const { handle, setHandle, isSaving } = useProfileContext();
  return (
    <input
      type="text"
      {...rest}
      maxLength={maxLength}
      value={handle}
      onChange={(e) => setHandle(e.target.value)}
      disabled={disabled ?? isSaving}
    />
  );
}

export type ProfileBioInputProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>;

function ProfileBioInput({ disabled, maxLength = 500, ...rest }: ProfileBioInputProps) {
  const { bio, setBio, isSaving } = useProfileContext();
  return (
    <textarea
      {...rest}
      maxLength={maxLength}
      value={bio}
      onChange={(e) => setBio(e.target.value)}
      disabled={disabled ?? isSaving}
    />
  );
}

export type ProfileWebsiteInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ProfileWebsiteInput({ disabled, maxLength = 500, ...rest }: ProfileWebsiteInputProps) {
  const { websiteUrl, setWebsiteUrl, isSaving } = useProfileContext();
  return (
    <input
      type="url"
      {...rest}
      maxLength={maxLength}
      value={websiteUrl}
      onChange={(e) => setWebsiteUrl(e.target.value)}
      disabled={disabled ?? isSaving}
    />
  );
}

export interface ProfileSubmitProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: ReactNode | ((state: { isSaving: boolean; isUploadingAvatar: boolean }) => ReactNode);
}

function ProfileSubmit({ disabled, children, ...rest }: ProfileSubmitProps) {
  const { isSaving, isUploadingAvatar } = useProfileContext();
  const content =
    typeof children === "function" ? children({ isSaving, isUploadingAvatar }) : children;

  return (
    <button type="submit" {...rest} disabled={disabled ?? (isSaving || isUploadingAvatar)}>
      {content}
    </button>
  );
}

function ProfileError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { formError } = useProfileContext();
  if (!formError) return null;
  if (children) return <>{children(formError)}</>;
  return (
    <p role="alert" className={className}>
      {formError}
    </p>
  );
}

export const Profile = {
  Root: ProfileRoot,
  Form: ProfileForm,
  AvatarInput: ProfileAvatarInput,
  NameInput: ProfileNameInput,
  HandleInput: ProfileHandleInput,
  BioInput: ProfileBioInput,
  WebsiteInput: ProfileWebsiteInput,
  Submit: ProfileSubmit,
  Error: ProfileError,
};
