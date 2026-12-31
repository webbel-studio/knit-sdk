"use client";

import { Component, type ReactNode } from "react";

export interface LazyErrorBoundaryProps {
  /** Shown instead of the children after they threw */
  fallback: ReactNode;
  children: ReactNode;
}

/**
 * Keeps a failure of lazily loaded UI (a chunk that is gone after a deploy, a dropped connection)
 * from reaching the host app. It also catches render errors of that UI, so wrap only the lazy part.
 * There is no retry: `React.lazy` keeps a rejected import, so only reloading the page recovers.
 * Unstyled, so both layers can use it. Keep it statically imported (it has to be there when a chunk
 * is not).
 */
export class LazyErrorBoundary extends Component<LazyErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
