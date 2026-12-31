import { cleanup, fireEvent, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitMarkdown } from "./KnitMarkdown";

afterEach(() => {
  cleanup();
});

describe("KnitMarkdown", () => {
  it("renders single line breaks inside paragraphs as <br> elements", () => {
    const { container } = render(() => <KnitMarkdown content={"line 1\nline 2\nline 3"} />);
    const p = container.querySelector("p");
    expect(p).not.toBeNull();
    expect(p?.querySelectorAll("br")).toHaveLength(2);
    expect(p?.innerHTML).toBe("line 1<br>\nline 2<br>\nline 3");
  });

  it("does not duplicate <br> for explicit markdown hard breaks", () => {
    const { container } = render(() => <KnitMarkdown content={"line 1  \nline 2"} />);
    const p = container.querySelector("p");
    expect(p?.querySelectorAll("br")).toHaveLength(1);
  });

  it("preserves multiline breaks in blockquotes without affecting fenced code blocks", () => {
    const md = ["> quote 1", "> quote 2", "", "```ts", "const a = 1;", "const b = 2;", "```"].join(
      "\n",
    );
    const { container } = render(() => <KnitMarkdown content={md} />);
    const blockquote = container.querySelector("blockquote");
    expect(blockquote?.querySelectorAll("br")).toHaveLength(1);

    const code = container.querySelector("pre code");
    expect(code?.querySelectorAll("br")).toHaveLength(0);
    expect(code?.textContent).toBe("const a = 1;\nconst b = 2;\n");
  });

  it("keeps same-origin relative image URLs and strips data: URLs", () => {
    const { container } = render(() => (
      <KnitMarkdown content={"![ok](/knit-demo-media/abc)\n\n![ng](data:image/png;base64,AAAA)"} />
    ));
    const images = container.querySelectorAll("img");
    const srcs = Array.from(images).map((img) => img.getAttribute("src"));
    expect(srcs).toContain("/knit-demo-media/abc");
    expect(srcs.some((src) => src?.startsWith("data:"))).toBe(false);
  });

  it("merges class and className onto the wrapper", () => {
    const { container } = render(() => <KnitMarkdown content="x" class="a" className="b" />);
    expect(container.firstElementChild?.className).toBe("knit-markdown a b");
  });

  it("keeps language classes on code blocks", () => {
    const { container } = render(() => <KnitMarkdown content={"```ts\nlet a;\n```"} />);
    expect(container.querySelector("pre code")?.getAttribute("class")).toBe("language-ts");
  });

  it("renders GFM tables, task lists and strikethrough", () => {
    const md = [
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "- [x] done",
      "- [ ] todo",
      "",
      "~~gone~~",
    ].join("\n");
    const { container } = render(() => <KnitMarkdown content={md} />);
    expect(container.querySelectorAll("table th")).toHaveLength(2);
    const boxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.checked).toBe(true);
    expect(boxes[1]?.checked).toBe(false);
    expect(boxes[0]?.disabled).toBe(true);
    expect(container.querySelector("del")?.textContent).toBe("gone");
  });

  it("updates when content changes", () => {
    const [content, setContent] = createSignal("# one");
    const { container } = render(() => <KnitMarkdown content={content()} />);
    expect(container.querySelector("h1")?.textContent).toBe("one");
    setContent("# two");
    expect(container.querySelector("h1")?.textContent).toBe("two");
  });
});

describe("KnitMarkdown links", () => {
  it("opens absolute links in a new tab with noopener and leaves relative links alone", () => {
    const { container } = render(() => (
      <KnitMarkdown content={"[ext](https://example.com) [rel](/posts/1) [mail](mailto:a@b.c)"} />
    ));
    const [ext, rel, mail] = Array.from(container.querySelectorAll("a"));
    expect(ext?.getAttribute("target")).toBe("_blank");
    expect(ext?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(rel?.hasAttribute("target")).toBe(false);
    expect(mail?.hasAttribute("target")).toBe(false);
  });
});

describe("KnitMarkdown XSS safety", () => {
  const cases: [string, string][] = [
    ["javascript: links", "[x](javascript:alert(1))"],
    ["raw script tag", "<script>window.__xss = 1</script>"],
    ["raw img onerror", '<img src="x" onerror="window.__xss = 1">'],
    ["raw iframe", '<iframe src="https://evil.example"></iframe>'],
    ["raw html comment", "<!-- hidden -->text"],
    ["data: image", "![x](data:text/html;base64,PHNjcmlwdD4=)"],
    ["style attribute", '<p style="background:url(javascript:alert(1))">x</p>'],
    ["inline event handler", '<a href="https://a.example" onclick="window.__xss = 1">x</a>'],
  ];

  it.each(cases)("neutralizes %s", (_name, markdown) => {
    const { container } = render(() => <KnitMarkdown content={markdown} />);
    const html = container.innerHTML;
    expect(container.querySelector("script, iframe, style")).toBeNull();
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toMatch(/style=/i);
    expect(html).not.toMatch(/src="data:/i);
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
  });

  it("drops raw html instead of rendering it as text or markup", () => {
    const { container } = render(() => <KnitMarkdown content={"<b>bold</b> after"} />);
    expect(container.querySelector("b")).toBeNull();
  });
});

describe("KnitMarkdown images", () => {
  it("renders a plain image without a button when onImageClick is not set", () => {
    const { container } = render(() => <KnitMarkdown content="![alt](https://e.example/a.png)" />);
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("alt");
  });

  it("wraps the image in a button and reports src and alt on click", () => {
    const onImageClick = vi.fn();
    const { container } = render(() => (
      <KnitMarkdown content="![alt](https://e.example/a.png)" onImageClick={onImageClick} />
    ));
    const button = container.querySelector("button.knit-md-img-btn");
    expect(button).not.toBeNull();
    if (button) fireEvent.click(button);
    expect(onImageClick).toHaveBeenCalledWith("https://e.example/a.png", "alt");
  });

  it("passes undefined alt when the image has no alt text", () => {
    const onImageClick = vi.fn();
    const { container } = render(() => (
      <KnitMarkdown content="![](https://e.example/a.png)" onImageClick={onImageClick} />
    ));
    const button = container.querySelector("button");
    if (button) fireEvent.click(button);
    expect(onImageClick).toHaveBeenCalledWith("https://e.example/a.png", "");
  });
});

describe("KnitMarkdown components", () => {
  it("replaces elements by tag name and passes children", () => {
    const { container } = render(() => (
      <KnitMarkdown
        content="# Title"
        components={{ h1: (props) => <h2 data-custom="1">{props.children}</h2> }}
      />
    ));
    expect(container.querySelector("h1")).toBeNull();
    expect(container.querySelector("h2[data-custom]")?.textContent).toBe("Title");
  });

  it("lets a replacement for a replace the default link behavior", () => {
    const { container } = render(() => (
      <KnitMarkdown
        content="[x](https://example.com)"
        components={{
          a: (props) => (
            <a href={props.href} data-mine="1">
              {props.children}
            </a>
          ),
        }}
      />
    ));
    const a = container.querySelector("a");
    expect(a?.hasAttribute("data-mine")).toBe(true);
    expect(a?.hasAttribute("target")).toBe(false);
  });
});
