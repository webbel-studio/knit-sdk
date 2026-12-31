import { type Accessor, For, type JSX, createComputed, untrack } from "solid-js";
import { createStore, reconcile } from "solid-js/store";

/**
 * Renders a list keyed by `id`, like React's `key={item.id}`.
 *
 * Plain `<For>` keys rows by object reference, so a refetch that replaces
 * every item object (the hooks do this on reload) remounts every row and
 * loses row-local state such as an open reply or edit form. Here the items
 * live in a store reconciled by `id`: rows keep their identity across
 * refetches, and the item handed to `children` is a store proxy whose fields
 * update in place when read inside JSX, effects or memos.
 */
export function KeyedById<T extends { id: string }>(props: {
  each: readonly T[];
  children: (item: T, index: Accessor<number>) => JSX.Element;
}): JSX.Element {
  const [store, setStore] = createStore<{ rows: T[] }>({
    rows: untrack(() => [...props.each]),
  });
  createComputed(() => {
    setStore("rows", reconcile([...props.each], { key: "id" }));
  });
  return <For each={store.rows}>{(item, index) => props.children(item, index)}</For>;
}
