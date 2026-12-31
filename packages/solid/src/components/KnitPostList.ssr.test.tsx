import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// SSR runs through the precompiled server build (dist/esm/server), in a plain Node
// subprocess so `solid-js` / `solid-js/web` resolve to their server builds (the vitest
// project forces the browser builds for the DOM tests). `npm run check` builds the
// packages before running tests; run `npm run build --workspace=@webbel/knit-solid`
// first when running this file on its own.
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const serverEntry = (rel: string) => join(packageRoot, "dist", "esm", "server", rel);

describe("KnitPostList SSR (server build)", () => {
  it("renders provider + list with initialData to a string with hydration markers", () => {
    const providerPath = serverEntry("context/KnitProvider.js");
    const listPath = serverEntry("components/KnitPostList.js");
    if (!existsSync(providerPath) || !existsSync(listPath)) {
      throw new Error(
        "dist/esm/server is missing: run `npm run build --workspace=@webbel/knit-solid` first",
      );
    }
    const post = {
      id: "pst_1",
      siteId: "s",
      space: "club",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "u1",
      author: {
        id: "u1",
        name: "Alice",
        handle: null,
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: "Hello SSR",
      slug: "hello",
      body: "body text",
      collection: "default",
      tags: [],
      attachments: [],
      status: "published",
      replyPolicy: "open",
      replyCount: 0,
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-12-01T00:00:00.000Z",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const script = `
      import { createComponent } from "solid-js";
      import { getAssets, renderToString } from "solid-js/web";
      import { KnitProvider } from ${JSON.stringify(providerPath)};
      import { KnitPostList } from ${JSON.stringify(listPath)};
      const post = ${JSON.stringify(post)};
      const html = renderToString(() =>
        createComponent(KnitProvider, {
          publishableKey: "pk_test",
          apiUrl: "https://api.example.com",
          tokenStorage: null,
          initialData: {
            site: { id: "s", name: "My Site", iconUrl: null },
            session: { user: null, role: "guest" },
          },
          get children() {
            return createComponent(KnitPostList, {
              space: "club",
              initialPosts: { items: [post], nextCursor: null, hasMore: false },
            });
          },
        }),
      );
      process.stdout.write(html + getAssets());
    `;
    const html = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      cwd: packageRoot,
    });
    expect(html).toContain("Hello SSR");
    expect(html).toContain("body text");
    expect(html).toContain("My Site");
    // Hydration markers (data-hk) must be present so the client can hydrate this HTML
    expect(html).toContain("data-hk");
    // Default styles are emitted as server assets (useAssets) for the head
    expect(html).toContain("data-knit-styles");
  });
});
