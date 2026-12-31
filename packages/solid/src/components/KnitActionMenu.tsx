import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";

export interface KnitActionMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  /** Styles the item as destructive (delete, block) */
  danger?: boolean;
}

/** A "⋯" button that opens a small menu. Closes on selection, outside click and Escape. */
export function KnitActionMenu(props: { items: KnitActionMenuItem[] }) {
  const m = useKnitMessages();
  const [open, setOpen] = createSignal(false);
  let rootRef: HTMLDivElement | undefined;
  let triggerRef: HTMLButtonElement | undefined;

  const menuItems = () =>
    Array.from(rootRef?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  // Moves focus into the menu when it opens
  createEffect(() => {
    if (!open()) return;
    rootRef?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  });

  const onMenuKeyDown = (e: KeyboardEvent) => {
    const list = menuItems();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") list[(i + 1) % list.length]?.focus();
    else if (e.key === "ArrowUp") list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === "Home") list[0]?.focus();
    else if (e.key === "End") list[list.length - 1]?.focus();
    else if (e.key === "Tab") setOpen(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  };

  createEffect(() => {
    if (!open()) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  return (
    <Show when={props.items.length > 0}>
      <div
        class="knit-post-menu"
        ref={(el) => {
          rootRef = el;
        }}
      >
        <button
          ref={(el) => {
            triggerRef = el;
          }}
          type="button"
          class="knit-btn knit-btn-xs knit-btn-ghost knit-post-menu-trigger"
          aria-label={m.postList.moreActions}
          aria-haspopup="menu"
          aria-expanded={open()}
          onClick={() => setOpen((v) => !v)}
        >
          <span aria-hidden="true">⋯</span>
        </button>
        <Show when={open()}>
          <div class="knit-post-menu-list" role="menu" tabIndex={-1} onKeyDown={onMenuKeyDown}>
            <For each={props.items}>
              {(item) => (
                <button
                  type="button"
                  role="menuitem"
                  class={`knit-post-menu-item${item.danger ? " knit-post-menu-item-danger" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.label}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
