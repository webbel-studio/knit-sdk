import { cn } from "@webbel/knit-ui-shared";
import { type JSX, Show } from "solid-js";

/**
 * Calls a Solid event handler prop, which is either a function or a `[handler, data]` tuple.
 * Primitives use this to run the caller's handler before their own logic.
 */
export function callEventHandler<T, E extends Event>(
  handler: JSX.EventHandlerUnion<T, E> | undefined,
  event: E & { currentTarget: T; target: Element },
): void {
  if (!handler) return;
  if (typeof handler === "function") {
    (handler as JSX.EventHandler<T, E>)(event);
  } else {
    handler[0](handler[1], event);
  }
}

/** Merges `class` and `className` (accepted for copy-paste parity with React). `undefined` when empty. */
export function mergeClass(
  value: { class?: string | undefined; className?: string | undefined },
  extra?: string,
): string | undefined {
  return cn(value.class, value.className, extra) || undefined;
}

/**
 * Renders a child that is either plain content or a render function receiving `state`.
 * Call it inside JSX (`{renderChild(props.children, state)}`) so reads in the function are tracked.
 */
export function renderChild<S>(
  child: JSX.Element | ((state: S) => JSX.Element),
  state: S,
): JSX.Element {
  return typeof child === "function" ? (child as (state: S) => JSX.Element)(state) : child;
}

export interface ErrorPartProps {
  /** The message to show (nothing renders while it is empty) */
  error: string | null;
  class?: string;
  className?: string;
  render?: (error: string) => JSX.Element;
}

/** Shared body of the `*.Error` parts: a custom render function, or `<p role="alert">`. */
export function ErrorPart(props: ErrorPartProps): JSX.Element {
  return (
    <Show when={props.error}>
      {(error) => {
        const render = props.render;
        return render ? (
          render(error())
        ) : (
          <p role="alert" class={mergeClass(props)}>
            {error()}
          </p>
        );
      }}
    </Show>
  );
}
