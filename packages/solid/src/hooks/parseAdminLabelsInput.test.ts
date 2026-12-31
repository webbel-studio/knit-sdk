import { describe, expect, it } from "vitest";
import { parseAdminLabelsInput } from "./useKnitComposer";

describe("parseAdminLabelsInput", () => {
  it("splits on commas and Japanese commas, trims, and drops empty items", () => {
    expect(parseAdminLabelsInput("open, replied、 vip ,, ")).toEqual(["open", "replied", "vip"]);
    expect(parseAdminLabelsInput("   ")).toEqual([]);
    expect(parseAdminLabelsInput("")).toEqual([]);
    expect(parseAdminLabelsInput("未対応，対応済み")).toEqual(["未対応，対応済み"]);
  });
});
