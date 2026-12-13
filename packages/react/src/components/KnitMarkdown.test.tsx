// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KnitMarkdown } from "./KnitMarkdown";

afterEach(() => {
  cleanup();
});

describe("KnitMarkdown", () => {
  it("renders single line breaks inside paragraphs as <br> elements", () => {
    const { container } = render(<KnitMarkdown content={"line 1\nline 2\nline 3"} />);
    const p = container.querySelector("p");
    expect(p).not.toBeNull();
    expect(p?.querySelectorAll("br")).toHaveLength(2);
    expect(p?.innerHTML).toBe("line 1<br>\nline 2<br>\nline 3");
  });

  it("does not duplicate <br> for explicit markdown hard breaks", () => {
    const { container } = render(<KnitMarkdown content={"line 1  \nline 2"} />);
    const p = container.querySelector("p");
    expect(p?.querySelectorAll("br")).toHaveLength(1);
  });

  it("preserves multiline breaks in blockquotes without affecting fenced code blocks", () => {
    const md = ["> quote 1", "> quote 2", "", "```ts", "const a = 1;", "const b = 2;", "```"].join(
      "\n",
    );
    const { container } = render(<KnitMarkdown content={md} />);
    const blockquote = container.querySelector("blockquote");
    expect(blockquote?.querySelectorAll("br")).toHaveLength(1);

    const code = container.querySelector("pre code");
    expect(code?.querySelectorAll("br")).toHaveLength(0);
    expect(code?.textContent).toBe("const a = 1;\nconst b = 2;\n");
  });

  it("keeps same-origin relative image URLs and strips data: URLs", () => {
    const { container } = render(
      <KnitMarkdown content={"![ok](/knit-demo-media/abc)\n\n![ng](data:image/png;base64,AAAA)"} />,
    );
    const images = container.querySelectorAll("img");
    const srcs = Array.from(images).map((img) => img.getAttribute("src"));
    expect(srcs).toContain("/knit-demo-media/abc");
    expect(srcs.some((src) => src?.startsWith("data:"))).toBe(false);
  });
});
