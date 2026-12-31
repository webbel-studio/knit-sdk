import type { KnitClient, KnitSpace } from "@webbel/knit-core";
import { describe, expect, it, vi } from "vitest";
import { SpacesCache } from "./spacesCache";

const SPACE = { key: "club", name: "Club" } as KnitSpace;

describe("SpacesCache.reset", () => {
  it("drops the previous user's spaces even when the refetch fails, and retries on the next ensureLoaded", async () => {
    const listSpaces = vi
      .fn()
      .mockResolvedValueOnce({ spaces: [SPACE] })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ spaces: [] });
    const cache = new SpacesCache({ listSpaces } as unknown as KnitClient);
    await cache.reload();
    expect(cache.getSnapshot()).toEqual([SPACE]);

    cache.reset();
    // Even if refetching fails, the previous user's spaces are not retained
    expect(cache.getSnapshot()).toBeNull();
    await vi.waitFor(() => expect(listSpaces).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(cache.getSnapshot()).toBeNull();

    // Retries on the next ensureLoaded call
    cache.ensureLoaded();
    await vi.waitFor(() => expect(cache.getSnapshot()).toEqual([]));
  });
});
