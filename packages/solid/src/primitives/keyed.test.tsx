import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { KeyedById } from "./keyed";

afterEach(() => cleanup());

describe("KeyedById", () => {
  it("keeps row state when item objects are replaced and updates fields in place", () => {
    const [items, setItems] = createSignal([
      { id: "a", title: "Alpha", likes: 1 },
      { id: "b", title: "Beta", likes: 2 },
    ]);
    render(() => (
      <KeyedById each={items()}>
        {(item) => {
          const [draft, setDraft] = createSignal("");
          return (
            <div>
              <span>
                {item.title}:{item.likes}
              </span>
              <input
                aria-label={`draft-${item.id}`}
                value={draft()}
                onInput={(e) => setDraft(e.currentTarget.value)}
              />
            </div>
          );
        }}
      </KeyedById>
    ));

    const input = screen.getByLabelText("draft-a") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "unsent" } });

    // A refetch replaces every object; the row (and its draft) must survive,
    // and the new field values must show.
    setItems([
      { id: "a", title: "Alpha", likes: 5 },
      { id: "b", title: "Beta", likes: 2 },
    ]);

    expect(screen.getByText("Alpha:5")).toBeTruthy();
    expect((screen.getByLabelText("draft-a") as HTMLInputElement).value).toBe("unsent");
    expect(screen.getByLabelText("draft-a")).toBe(input);
  });

  it("removes and reorders rows by id", () => {
    const [items, setItems] = createSignal([
      { id: "a", title: "Alpha" },
      { id: "b", title: "Beta" },
      { id: "c", title: "Gamma" },
    ]);
    const { container } = render(() => (
      <KeyedById each={items()}>{(item) => <span>{item.title}</span>}</KeyedById>
    ));
    setItems([
      { id: "c", title: "Gamma" },
      { id: "a", title: "Alpha" },
    ]);
    expect(container.textContent).toBe("GammaAlpha");
  });
});
