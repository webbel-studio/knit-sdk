// @vitest-environment happy-dom
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, renderHook } from "@testing-library/react";
import {
  KNIT_TRANSLATED_ERROR_CODES,
  KnitError,
  KnitRequestError,
  type KnitSiteBootstrapResponse,
} from "@webbel/knit-core";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitReport } from "../hooks/useKnitReport";
import { DEFAULT_KNIT_MESSAGES, type KnitMessagesOverride, mergeKnitMessages } from "../messages";
import { resolveKnitErrorMessage } from "./errors";

afterEach(() => {
  vi.restoreAllMocks();
});

const fallback = "Operation failed.";

describe("resolveKnitErrorMessage", () => {
  it("uses the translated text for known codes and never the server message", () => {
    const err = new KnitRequestError(403, { code: "USER_BLOCKED", message: "Server message" });
    expect(resolveKnitErrorMessage(err, DEFAULT_KNIT_MESSAGES, { fallback })).toBe(
      DEFAULT_KNIT_MESSAGES.errorCodes.USER_BLOCKED,
    );
  });

  it("falls back to the operation message for unknown codes and non-Knit errors", () => {
    const unknown = new KnitRequestError(400, {
      code: "VALIDATION_ERROR",
      message: "internal detail",
    });
    expect(resolveKnitErrorMessage(unknown, DEFAULT_KNIT_MESSAGES, { fallback })).toBe(fallback);
    expect(
      resolveKnitErrorMessage(new Error("network down"), DEFAULT_KNIT_MESSAGES, { fallback }),
    ).toBe(fallback);
    expect(resolveKnitErrorMessage("boom", DEFAULT_KNIT_MESSAGES, { fallback })).toBe(fallback);
  });

  it("translates SDK errors that are not HTTP errors (login)", () => {
    const err = new KnitError("LOGIN_CANCELLED", "Login was cancelled.");
    expect(resolveKnitErrorMessage(err, DEFAULT_KNIT_MESSAGES, { fallback })).toBe(
      DEFAULT_KNIT_MESSAGES.errorCodes.LOGIN_CANCELLED,
    );
  });

  it("formats rate limits with seconds, by code or by HTTP 429, preferring the caller's text", () => {
    const byCode = new KnitRequestError(429, { code: "RATE_LIMIT_EXCEEDED", message: "x" }, 30);
    expect(resolveKnitErrorMessage(byCode, DEFAULT_KNIT_MESSAGES, { fallback })).toBe(
      DEFAULT_KNIT_MESSAGES.errors.rateLimited(30),
    );

    // 429 without an error code (e.g. from a BFF)
    const byStatus = new KnitRequestError(429, { code: "UNKNOWN", message: "x" });
    expect(
      resolveKnitErrorMessage(byStatus, DEFAULT_KNIT_MESSAGES, {
        fallback,
        rateLimited: (s) => `custom ${s}`,
      }),
    ).toBe("custom null");
  });

  it("shows the monthly limit codes with their own text, not as a rate limit", () => {
    for (const code of ["SITE_WRITE_LIMIT_EXCEEDED", "SITE_REQUEST_LIMIT_EXCEEDED"] as const) {
      const err = new KnitRequestError(429, { code, message: "x" }, 86_400);
      expect(resolveKnitErrorMessage(err, DEFAULT_KNIT_MESSAGES, { fallback })).toBe(
        DEFAULT_KNIT_MESSAGES.errorCodes[code],
      );
    }
  });

  it("applies partial errorCodes overrides on top of the English defaults", () => {
    const messages = mergeKnitMessages({ errorCodes: { USER_BLOCKED: "ブロックされています" } });
    const blocked = new KnitRequestError(403, { code: "USER_BLOCKED", message: "x" });
    const forbidden = new KnitRequestError(403, { code: "FORBIDDEN", message: "x" });
    expect(resolveKnitErrorMessage(blocked, messages, { fallback })).toBe("ブロックされています");
    expect(resolveKnitErrorMessage(forbidden, messages, { fallback })).toBe(
      DEFAULT_KNIT_MESSAGES.errorCodes.FORBIDDEN,
    );
  });

  it("has a non-empty default text for every translated code", () => {
    for (const code of KNIT_TRANSLATED_ERROR_CODES) {
      expect(DEFAULT_KNIT_MESSAGES.errorCodes[code].length).toBeGreaterThan(0);
    }
  });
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
