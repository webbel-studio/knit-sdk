import { KNIT_TRANSLATED_ERROR_CODES, KnitError, KnitRequestError } from "@webbel/knit-core";
import { describe, expect, it } from "vitest";
import { resolveKnitErrorMessage } from "./errors";
import { DEFAULT_KNIT_MESSAGES, mergeKnitMessages } from "./messages";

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
