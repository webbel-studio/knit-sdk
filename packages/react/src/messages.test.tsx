// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitLocale, useKnitMessages } from "./context/KnitProvider";
import { useKnitPosts } from "./hooks/useKnitPosts";
import { DEFAULT_KNIT_LOCALE, DEFAULT_KNIT_MESSAGES, mergeKnitMessages } from "./messages";
import { Composer } from "./primitives/Composer";
import { formatDate } from "./utils/format";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function MessagesProbe() {
  const m = useKnitMessages();
  const locale = useKnitLocale();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="login">{m.common.login}</span>
      <span data-testid="cancel">{m.common.cancel}</span>
      <span data-testid="editor-placeholder">{m.editor.placeholder}</span>
      <span data-testid="editor-bold">{m.editor.toolbar.bold}</span>
      <span data-testid="report-spam">{m.report.reasons.spam.label}</span>
    </div>
  );
}

describe("KnitMessages & KnitProvider localization", () => {
  it("falls back to English defaults outside KnitProvider", () => {
    render(<MessagesProbe />);
    expect(screen.getByTestId("locale").textContent).toBe(DEFAULT_KNIT_LOCALE);
    expect(screen.getByTestId("login").textContent).toBe(DEFAULT_KNIT_MESSAGES.common.login);
    expect(screen.getByTestId("editor-placeholder").textContent).toBe(
      DEFAULT_KNIT_MESSAGES.editor.placeholder,
    );
  });

  it("deeply merges partial messages overrides via KnitProvider", () => {
    render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={{
          site: {
            id: "site_test",
            name: "Test Site",
            iconUrl: null,
            ngWords: [],
          },
          session: { user: null, role: "guest" },
        }}
        locale="ja-JP"
        messages={{
          common: { login: "ログイン" },
          editor: {
            placeholder: "入力してください...",
            toolbar: { bold: "太字" },
          },
          report: {
            reasons: {
              spam: { label: "スパム" },
            },
          },
        }}
      >
        <MessagesProbe />
      </KnitProvider>,
    );

    expect(screen.getByTestId("locale").textContent).toBe("ja-JP");
    expect(screen.getByTestId("login").textContent).toBe("ログイン");
    // Unspecified keys fall back to English defaults
    expect(screen.getByTestId("cancel").textContent).toBe("Cancel");
    expect(screen.getByTestId("editor-placeholder").textContent).toBe("入力してください...");
    expect(screen.getByTestId("editor-bold").textContent).toBe("太字");
    expect(screen.getByTestId("report-spam").textContent).toBe("スパム");
  });

  it("preserves unspecified nested fields in mergeKnitMessages and formats dates by locale", () => {
    const merged = mergeKnitMessages({
      moderation: { actionLabels: { dismiss: "却下" } },
    });
    expect(merged.moderation.actionLabels.dismiss).toBe("却下");
    expect(merged.moderation.actionLabels.delete_comment).toBe("Delete comment");

    const enDate = formatDate("2026-05-01T12:34:00Z", "en-US");
    const jaDate = formatDate("2026-05-01T12:34:00Z", "ja-JP");
    expect(enDate).not.toBe(jaDate);

    // Partial overrides containing undefined values do not overwrite defaults
    const safeMerged = mergeKnitMessages({
      common: { login: undefined },
      comments: { title: undefined },
      editor: { stats: undefined, toolbar: { bold: undefined } },
    });
    expect(safeMerged.common.login).toBe("Sign in");
    expect(safeMerged.comments.title(3)).toBe("Comments (3)");
    expect(safeMerged.editor.stats(2, 1)).toBe("2 chars · 1 line");
    expect(safeMerged.editor.toolbar.bold).toBe("Bold");
  });

  it("merges Composer.Editor local messages on top of KnitProvider messages.editor", () => {
    render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={{
          site: {
            id: "site_test",
            name: "Test Site",
            iconUrl: null,
            ngWords: [],
          },
          session: { user: null, role: "guest" },
        }}
        messages={{
          editor: {
            toolbar: { bold: "太字プロバイダ" },
            stats: (c, l) => `${c}文字・${l}行`,
          },
        }}
      >
        <Composer.Root onSubmit={async () => undefined}>
          <Composer.Editor messages={{ placeholder: "ローカルプレースホルダー" }} />
        </Composer.Root>
      </KnitProvider>,
    );

    expect(screen.getByText("ローカルプレースホルダー")).toBeTruthy();
    expect(screen.getByRole("button", { name: "太字プロバイダ" })).toBeTruthy();
    expect(screen.getByText("0文字・1行")).toBeTruthy();
  });

  it("does not refetch posts when parent rerenders with inline messages object", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/v1/collections")) {
        return new Response(JSON.stringify({ collections: [], tags: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ items: [], page: 1, hasMore: false, total: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    function PostsProbe() {
      const { posts } = useKnitPosts({ space: "default" });
      return <span data-testid="count">{posts.length}</span>;
    }

    const bootstrap = {
      site: {
        id: "site_test",
        name: "Test Site",
        iconUrl: null,
        ngWords: [],
      },
      session: { user: null, role: "guest" as const },
    };

    const { rerender } = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={bootstrap}
        messages={{ common: { login: "Sign in 1" } }}
      >
        <PostsProbe />
      </KnitProvider>,
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    // Rerendering with a new inline messages object does not trigger a refetch
    rerender(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={bootstrap}
        messages={{ common: { login: "Sign in 2" } }}
      >
        <PostsProbe />
      </KnitProvider>,
    );

    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
