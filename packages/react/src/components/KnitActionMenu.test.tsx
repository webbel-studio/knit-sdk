import { cleanup, fireEvent, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitActionMenu } from "./KnitActionMenu";

afterEach(cleanup);

function setup() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(
    <div>
      <KnitActionMenu
        items={[
          { key: "edit", label: "Edit", onSelect: onEdit },
          { key: "delete", label: "Delete", onSelect: onDelete, danger: true },
        ]}
      />
      <button type="button">outside</button>
    </div>,
  );
  const trigger = screen.getByRole("button", { name: "More actions" });
  return { trigger, onEdit, onDelete };
}

describe("KnitActionMenu", () => {
  it("renders nothing without items", () => {
    render(<KnitActionMenu items={[]} />);
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it("focuses the first item when it opens and reflects the state on the trigger", () => {
    const { trigger } = setup();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Edit" }));
  });

  it("moves between items with the arrow keys, wrapping, and with Home / End", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    const edit = screen.getByRole("menuitem", { name: "Edit" });
    const del = screen.getByRole("menuitem", { name: "Delete" });
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(del);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(edit);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(del);
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(edit);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(del);
  });

  it("closes on Escape and returns focus to the trigger", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Tab", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on a click outside, but not on a click inside the menu area", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByRole("menu"));
    expect(screen.queryByRole("menu")).not.toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("runs the handler and closes when an item is chosen", () => {
    const { trigger, onEdit, onDelete } = setup();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
