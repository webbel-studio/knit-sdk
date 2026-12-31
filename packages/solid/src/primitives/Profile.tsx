import { KNIT_MEDIA_ALLOWED_TYPES } from "@webbel/knit-core";
import { type JSX, createContext, splitProps, useContext } from "solid-js";
import {
  type UseKnitProfileOptions,
  type UseKnitProfileResult,
  useKnitProfile,
} from "../hooks/useKnitProfile";
import { ErrorPart, mergeClass, renderChild } from "./internal";

export type ProfileContextValue = UseKnitProfileResult;

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** The profile editing state. A getter object: do not destructure it. */
export function useProfileContext(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) {
    throw new Error("Profile.* components must be used within <Profile.Root>.");
  }
  return ctx;
}

export interface ProfileRootProps extends UseKnitProfileOptions {
  children: JSX.Element;
}

function ProfileRoot(props: ProfileRootProps) {
  const state = useKnitProfile(() => ({
    userId: props.userId,
    initialProfile: props.initialProfile,
    onProfileUpdated: props.onProfileUpdated,
    onAccountDeleted: props.onAccountDeleted,
    onUserBlockChanged: props.onUserBlockChanged,
  }));

  return <ProfileContext.Provider value={state}>{props.children}</ProfileContext.Provider>;
}

interface ClassProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export interface ProfileFormProps
  extends Omit<JSX.FormHTMLAttributes<HTMLFormElement>, "onSubmit">,
    ClassProps {
  onSaved?: () => void;
  children: JSX.Element;
}

function ProfileForm(props: ProfileFormProps) {
  const [local, rest] = splitProps(props, ["onSaved", "children", "class", "className"]);
  const ctx = useProfileContext();
  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (e) => {
    e.preventDefault();
    void ctx.saveProfile().then((updated) => {
      if (updated) local.onSaved?.();
    });
  };
  return (
    <form {...rest} class={mergeClass(local)} onSubmit={handleSubmit}>
      {local.children}
    </form>
  );
}

export type ProfileAvatarInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "type" | "onChange" | "onInput"
> &
  ClassProps;

function ProfileAvatarInput(props: ProfileAvatarInputProps) {
  const [local, rest] = splitProps(props, ["accept", "disabled", "class", "className"]);
  const ctx = useProfileContext();
  return (
    <input
      {...rest}
      class={mergeClass(local)}
      type="file"
      accept={local.accept ?? KNIT_MEDIA_ALLOWED_TYPES.join(",")}
      disabled={local.disabled ?? (ctx.isUploadingAvatar || ctx.isSaving)}
      onChange={(e) => {
        const input = e.currentTarget;
        void ctx.uploadAvatar(input.files?.[0] ?? null).finally(() => {
          input.value = "";
        });
      }}
    />
  );
}

export type ProfileNameInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onInput"
> &
  ClassProps;

function ProfileNameInput(props: ProfileNameInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "maxLength", "class", "className"]);
  const ctx = useProfileContext();
  const update = (e: { currentTarget: HTMLInputElement }) => ctx.setName(e.currentTarget.value);
  return (
    <input
      type="text"
      {...rest}
      class={mergeClass(local)}
      maxLength={local.maxLength ?? 80}
      value={ctx.name}
      onInput={update}
      onChange={update}
      disabled={local.disabled ?? ctx.isSaving}
    />
  );
}

export type ProfileHandleInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onInput"
> &
  ClassProps;

function ProfileHandleInput(props: ProfileHandleInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "maxLength", "class", "className"]);
  const ctx = useProfileContext();
  const update = (e: { currentTarget: HTMLInputElement }) => ctx.setHandle(e.currentTarget.value);
  return (
    <input
      type="text"
      {...rest}
      class={mergeClass(local)}
      maxLength={local.maxLength ?? 30}
      value={ctx.handle}
      onInput={update}
      onChange={update}
      disabled={local.disabled ?? ctx.isSaving}
    />
  );
}

export type ProfileBioInputProps = Omit<
  JSX.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "onInput"
> &
  ClassProps;

function ProfileBioInput(props: ProfileBioInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "maxLength", "class", "className"]);
  const ctx = useProfileContext();
  const update = (e: { currentTarget: HTMLTextAreaElement }) => ctx.setBio(e.currentTarget.value);
  return (
    <textarea
      {...rest}
      class={mergeClass(local)}
      maxLength={local.maxLength ?? 500}
      value={ctx.bio}
      onInput={update}
      onChange={update}
      disabled={local.disabled ?? ctx.isSaving}
    />
  );
}

export type ProfileWebsiteInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onInput"
> &
  ClassProps;

function ProfileWebsiteInput(props: ProfileWebsiteInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "maxLength", "class", "className"]);
  const ctx = useProfileContext();
  const update = (e: { currentTarget: HTMLInputElement }) =>
    ctx.setWebsiteUrl(e.currentTarget.value);
  return (
    <input
      type="url"
      {...rest}
      class={mergeClass(local)}
      maxLength={local.maxLength ?? 500}
      value={ctx.websiteUrl}
      onInput={update}
      onChange={update}
      disabled={local.disabled ?? ctx.isSaving}
    />
  );
}

export interface ProfileSubmitProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    ClassProps {
  children:
    | JSX.Element
    | ((state: { isSaving: boolean; isUploadingAvatar: boolean }) => JSX.Element);
}

function ProfileSubmit(props: ProfileSubmitProps) {
  const [local, rest] = splitProps(props, ["disabled", "children", "class", "className"]);
  const ctx = useProfileContext();
  const state = {
    get isSaving() {
      return ctx.isSaving;
    },
    get isUploadingAvatar() {
      return ctx.isUploadingAvatar;
    },
  };
  return (
    <button
      type="submit"
      {...rest}
      class={mergeClass(local)}
      disabled={local.disabled ?? (ctx.isSaving || ctx.isUploadingAvatar)}
    >
      {renderChild(local.children, state)}
    </button>
  );
}

function ProfileError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = useProfileContext();
  return (
    <ErrorPart
      error={ctx.formError}
      class={props.class}
      className={props.className}
      render={props.children}
    />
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
