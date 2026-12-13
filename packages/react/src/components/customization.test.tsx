// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  type KnitEmptyStateProps,
  type KnitPostCardProps,
  type KnitThreadItemProps,
  KnitUIProvider,
  useKnitUIComponents,
} from "./customization";

function StubPostCard(_props: KnitPostCardProps) {
  return <div>post-card</div>;
}

function StubEmptyState(_props: KnitEmptyStateProps) {
  return <div>empty-state</div>;
}

function StubThreadItemA(_props: KnitThreadItemProps) {
  return <div>thread-item-a</div>;
}

function StubThreadItemB(_props: KnitThreadItemProps) {
  return <div>thread-item-b</div>;
}

function Probe({ overrides }: { overrides?: { ThreadItem?: typeof StubThreadItemB } }) {
  const resolved = useKnitUIComponents(overrides);
  return (
    <div
      data-post-card={resolved?.PostCard === StubPostCard ? "custom" : "none"}
      data-empty-state={resolved?.EmptyState === StubEmptyState ? "custom" : "none"}
      data-thread-item={
        resolved?.ThreadItem === StubThreadItemB
          ? "b"
          : resolved?.ThreadItem === StubThreadItemA
            ? "a"
            : "none"
      }
    />
  );
}

describe("KnitUIProvider / useKnitUIComponents", () => {
  it("merges nested KnitUIProvider overrides and lets direct component overrides win", () => {
    render(
      <KnitUIProvider components={{ PostCard: StubPostCard, ThreadItem: StubThreadItemA }}>
        <KnitUIProvider components={{ EmptyState: StubEmptyState }}>
          <div data-testid="from-context">
            <Probe />
          </div>
          <div data-testid="with-direct-override">
            <Probe overrides={{ ThreadItem: StubThreadItemB }} />
          </div>
          <div data-testid="with-undefined-override">
            <Probe overrides={{ ThreadItem: undefined }} />
          </div>
        </KnitUIProvider>
      </KnitUIProvider>,
    );

    const fromContext = screen.getByTestId("from-context").firstElementChild;
    expect(fromContext?.getAttribute("data-post-card")).toBe("custom");
    expect(fromContext?.getAttribute("data-empty-state")).toBe("custom");
    expect(fromContext?.getAttribute("data-thread-item")).toBe("a");

    const withOverride = screen.getByTestId("with-direct-override").firstElementChild;
    expect(withOverride?.getAttribute("data-post-card")).toBe("custom");
    expect(withOverride?.getAttribute("data-empty-state")).toBe("custom");
    expect(withOverride?.getAttribute("data-thread-item")).toBe("b");

    const withUndefined = screen.getByTestId("with-undefined-override").firstElementChild;
    expect(withUndefined?.getAttribute("data-post-card")).toBe("custom");
    expect(withUndefined?.getAttribute("data-empty-state")).toBe("custom");
    expect(withUndefined?.getAttribute("data-thread-item")).toBe("a");
  });
});
