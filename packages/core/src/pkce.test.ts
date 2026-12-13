import { describe, expect, it } from "vitest";
import { createPkceChallenge, generatePkcePair } from "./pkce";

describe("@webbel/knit-core pkce", () => {
  it("generates RFC 7636 compliant PKCE S256 pair", async () => {
    const pair = await generatePkcePair();
    expect(pair.codeChallengeMethod).toBe("S256");
    expect(pair.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(pair.codeVerifier.length).toBeLessThanOrEqual(128);
    expect(pair.codeChallenge).toBe(await createPkceChallenge(pair.codeVerifier));
    expect(pair.codeChallenge).not.toContain("+");
    expect(pair.codeChallenge).not.toContain("/");
    expect(pair.codeChallenge).not.toContain("=");
  });
});
