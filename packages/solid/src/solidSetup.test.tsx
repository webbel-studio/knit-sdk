import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it } from "vitest";

function Counter() {
  const [count, setCount] = createSignal(0);
  return (
    <button type="button" onClick={() => setCount((value) => value + 1)}>
      count: {count()}
    </button>
  );
}

describe("solid test setup", () => {
  it("compiles Solid JSX and updates the DOM reactively", () => {
    render(() => <Counter />);
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("count: 0");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button.textContent).toBe("count: 2");
  });
});
