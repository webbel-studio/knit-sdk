import type { KnitSessionUser } from "@webbel/knit-core";
import { type JSX, Show, mergeProps, splitProps } from "solid-js";
import { useKnitAuth, useKnitSession } from "../context/KnitProvider";
import { callEventHandler, mergeClass, renderChild } from "./internal";

export interface AuthTriggerRenderState {
  isAuthenticated: boolean;
  isAuthenticating: boolean;
  isOwner: boolean;
  user: KnitSessionUser | null;
}

export interface AuthTriggerProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Set to fix the behavior (toggles automatically by auth state if omitted) */
  mode?: "toggle" | "login" | "logout";
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /** Content, or a function receiving the session state (a getter object: do not destructure it) */
  children: JSX.Element | ((state: AuthTriggerRenderState) => JSX.Element);
}

function AuthTrigger(props: AuthTriggerProps) {
  const merged = mergeProps({ mode: "toggle" as const }, props);
  const [local, rest] = splitProps(merged, [
    "mode",
    "disabled",
    "onClick",
    "children",
    "class",
    "className",
  ]);
  const session = useKnitSession();
  const { login, logout } = useKnitAuth();

  const state: AuthTriggerRenderState = {
    get isAuthenticated() {
      return session.isAuthenticated;
    },
    get isAuthenticating() {
      return session.isAuthenticating;
    },
    get isOwner() {
      return session.isOwner;
    },
    get user() {
      return session.user;
    },
  };

  const visible = () =>
    !(local.mode === "login" && session.isAuthenticated) &&
    !(local.mode === "logout" && !session.isAuthenticated);

  const handleClick: JSX.EventHandler<HTMLButtonElement, MouseEvent> = (e) => {
    callEventHandler(local.onClick, e);
    if (e.defaultPrevented) return;
    if (local.mode === "logout" || (local.mode === "toggle" && session.isAuthenticated)) {
      void logout().catch(() => undefined);
    } else {
      void login().catch(() => undefined);
    }
  };

  return (
    <Show when={visible()}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        disabled={local.disabled ?? (!session.isAuthenticated && session.isAuthenticating)}
        onClick={handleClick}
      >
        {renderChild(local.children, state)}
      </button>
    </Show>
  );
}

function AuthSignedIn(props: { children: JSX.Element }) {
  const session = useKnitSession();
  return <Show when={session.isAuthenticated}>{props.children}</Show>;
}

function AuthSignedOut(props: { children: JSX.Element }) {
  const session = useKnitSession();
  return <Show when={!session.isAuthenticated}>{props.children}</Show>;
}

function AuthOwnerOnly(props: { children: JSX.Element }) {
  const session = useKnitSession();
  return <Show when={session.isOwner}>{props.children}</Show>;
}

export const Auth = {
  Trigger: AuthTrigger,
  SignedIn: AuthSignedIn,
  SignedOut: AuthSignedOut,
  OwnerOnly: AuthOwnerOnly,
};
