// @vitest-environment happy-dom
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, renderHook } from "@testing-library/react";
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import type { KnitMessagesOverride } from "@webbel/knit-ui-shared";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitReport } from "../hooks/useKnitReport";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("hooks show client messages instead of server messages", () => {
  const bootstrap: KnitSiteBootstrapResponse = {
    site: { id: "site_1", name: "Test", iconUrl: null },
    session: { user: null, role: "guest" },
  };

  function wrapper(messages: KnitMessagesOverride) {
    return function Wrapper({ children }: { children: ReactNode }) {
      return (
        <KnitProvider
          publishableKey="pk_test"
          apiUrl="https://api.example.com"
          initialData={bootstrap}
          messages={messages}
        >
          {children}
        </KnitProvider>
      );
    };
  }

  function respond(status: number, body: unknown) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("uses the overridden translation for a known code", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respond(400, {
        code: "CANNOT_REPORT_OWN_COMMENT",
        message: "You cannot report your own comment.",
      }),
    );
    const { result } = renderHook(() => useKnitReport({ commentId: "c_1" }), {
      wrapper: wrapper({
        errorCodes: { CANNOT_REPORT_OWN_COMMENT: "自分のコメントは通報できません。" },
      }),
    });
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.error).toBe("自分のコメントは通報できません。");
  });

  it("uses the operation fallback instead of an unknown code's server message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respond(400, { code: "VALIDATION_ERROR", message: "internal: reason must be an enum" }),
    );
    const { result } = renderHook(() => useKnitReport({ commentId: "c_1" }), {
      wrapper: wrapper({ errors: { reportSubmitFailed: "通報の送信に失敗しました。" } }),
    });
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.error).toBe("通報の送信に失敗しました。");
  });
});

describe("default UI never displays raw error messages", () => {
  it("does not read `.message` in hooks or components (use resolveKnitErrorMessage)", () => {
    const srcDir = join(dirname(fileURLToPath(import.meta.url)), "..");
    const offenders = ["hooks", "components"].flatMap((dir) =>
      readdirSync(join(srcDir, dir))
        .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.") && !f.includes(".stories."))
        .filter((f) => /\b\w+\.message\b/.test(readFileSync(join(srcDir, dir, f), "utf8")))
        .map((f) => `${dir}/${f}`),
    );
    expect(offenders).toEqual([]);
  });
});
