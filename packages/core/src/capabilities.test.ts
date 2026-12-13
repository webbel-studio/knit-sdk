import { describe, expect, it } from "vitest";
import { knitCapabilitiesOf } from "./capabilities";

describe("knitCapabilitiesOf", () => {
  it("returns what the server sent", () => {
    expect(
      knitCapabilitiesOf({ role: "writer", canManageSite: false, capabilities: ["content"] }),
    ).toEqual(["content"]);
  });

  it("derives a set from role and canManageSite when an older server sends no capabilities", () => {
    const legacy = (role: "owner" | "editor" | "member", canManageSite: boolean) =>
      knitCapabilitiesOf({ role, canManageSite } as never);
    expect(legacy("owner", true)).toContain("site-security");
    expect(legacy("editor", true)).toContain("moderate");
    expect(legacy("editor", true)).not.toContain("schema");
    expect(legacy("member", false)).toEqual([]);
  });

  it("returns nothing for a signed-out visitor", () => {
    expect(knitCapabilitiesOf(null)).toEqual([]);
  });
});
