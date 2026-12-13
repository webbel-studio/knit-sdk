"use client";

import type { KnitSessionUser } from "@webbel/knit-core";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useKnitAuth, useKnitSession } from "../context/KnitProvider";

export interface AuthTriggerRenderState {
  isAuthenticated: boolean;
  isAuthenticating: boolean;
  isOwner: boolean;
  user: KnitSessionUser | null;
}

export interface AuthTriggerProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Set to fix the behavior (toggles automatically by auth state if omitted) */
  mode?: "toggle" | "login" | "logout";
  children: ReactNode | ((state: AuthTriggerRenderState) => ReactNode);
}

function AuthTrigger({ mode = "toggle", disabled, onClick, children, ...rest }: AuthTriggerProps) {
  const { user, isAuthenticated, isAuthenticating, isOwner } = useKnitSession();
  const { login, logout } = useKnitAuth();

  if (mode === "login" && isAuthenticated) return null;
  if (mode === "logout" && !isAuthenticated) return null;

  const isDisabled = disabled ?? (!isAuthenticated && isAuthenticating);

  const handleClick: ButtonHTMLAttributes<HTMLButtonElement>["onClick"] = (e) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (mode === "logout" || (mode === "toggle" && isAuthenticated)) {
      void logout().catch(() => undefined);
    } else {
      void login().catch(() => undefined);
    }
  };

  const content =
    typeof children === "function"
      ? children({ isAuthenticated, isAuthenticating, isOwner, user })
      : children;

  return (
    <button type="button" {...rest} disabled={isDisabled} onClick={handleClick}>
      {content}
    </button>
  );
}

function AuthSignedIn({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useKnitSession();
  if (!isAuthenticated) return null;
  return <>{children}</>;
}

function AuthSignedOut({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useKnitSession();
  if (isAuthenticated) return null;
  return <>{children}</>;
}

function AuthOwnerOnly({ children }: { children: ReactNode }) {
  const { isOwner } = useKnitSession();
  if (!isOwner) return null;
  return <>{children}</>;
}

export const Auth = {
  Trigger: AuthTrigger,
  SignedIn: AuthSignedIn,
  SignedOut: AuthSignedOut,
  OwnerOnly: AuthOwnerOnly,
};
