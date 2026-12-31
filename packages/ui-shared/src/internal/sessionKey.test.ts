import { describe, expect, it } from "vitest";
import { sessionKeyOf } from "./sessionKey";

describe("sessionKeyOf", () => {
  it("changes when the viewer becomes a member (audience)", () => {
    const plain = sessionKeyOf({ id: "u" }, false);
    const member = sessionKeyOf({ id: "u", isAudience: true }, false);
    expect(member).not.toBe(plain);
  });

  it("is the same for the same viewer", () => {
    expect(sessionKeyOf({ id: "u", isAudience: true }, false)).toBe(
      sessionKeyOf({ id: "u", isAudience: true }, false),
    );
  });
});
