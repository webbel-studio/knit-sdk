import { describe, expect, it } from "vitest";
import {
  applyBlockFormat,
  applyInlineFormat,
  applySlashCommand,
  createHistoryState,
  detectSlashQuery,
  extractBlockImageInfo,
  extractBlockRangeMarkdown,
  filterSlashCommands,
  getBlockStyleInfo,
  getMarkdownStats,
  handleIndent,
  handleSmartEnter,
  insertCodeBlock,
  insertHorizontalRule,
  insertMarkdownLink,
  insertTableTemplate,
  insertTextAtCursor,
  joinMarkdownBlocks,
  mapRenderedOffsetToRawOffset,
  moveBlockRange,
  parseMarkdownBlocks,
  pushHistoryEntry,
  redoHistory,
  removeBlockRange,
  tokenizeInlineMarkdown,
  undoHistory,
} from "./index";

describe("@webbel/knit-editor/core blocks", () => {
  it("parses mixed markdown blocks losslessly", () => {
    const md = [
      "# Title",
      "",
      "Paragraph line 1",
      "Paragraph line 2",
      "",
      "```ts",
      "const x = 1;",
      "",
      "const y = 2;",
      "```",
      "",
      "- item 1",
      "- item 2",
      "",
      "| A | B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "> quote line",
      "",
      "![alt](https://example.com/a.png)",
      "",
      "---",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "code",
      "list",
      "table",
      "blockquote",
      "image",
      "hr",
    ]);
    expect(joinMarkdownBlocks(blocks)).toBe(md);
  });

  it("preserves leading and trailing newlines losslessly across edge cases", () => {
    const samples = [
      "",
      "\n",
      "\n\n",
      "Hello\n",
      "Hello\n\n",
      "Hello\n\n\n",
      "\nHello",
      "\n\nHello",
      "# Title\n",
      "# Title\n\n",
      "# Title\n\n\nPara 2",
      "Para 1\n\n\nPara 2\n",
      "```\ncode\n```\n",
      "```ts\nconst unclosed = 1;\n",
    ];
    for (const sample of samples) {
      const blocks = parseMarkdownBlocks(sample);
      expect(joinMarkdownBlocks(blocks), `failed round-trip for ${JSON.stringify(sample)}`).toBe(
        sample,
      );
    }

    // Trailing single newline and multiple blank lines in plain text stay in the same paragraph block
    const paraWithNewline = parseMarkdownBlocks("Hello\n");
    expect(paraWithNewline).toHaveLength(1);
    expect(paraWithNewline[0]?.raw).toBe("Hello\n");

    const paraWithBlankLine = parseMarkdownBlocks("Hello\n\n");
    expect(paraWithBlankLine).toHaveLength(1);
    expect(paraWithBlankLine[0]?.type).toBe("paragraph");
    expect(paraWithBlankLine[0]?.raw).toBe("Hello\n\n");

    // Consecutive plain-text paragraphs stay grouped in one paragraph block even across blank lines
    const multiPara = parseMarkdownBlocks("A\n\n\n\nB");
    expect(multiPara.map((b) => b.type)).toEqual(["paragraph"]);
    expect(multiPara[0]?.raw).toBe("A\n\n\n\nB");
    expect(joinMarkdownBlocks(multiPara)).toBe("A\n\n\n\nB");

    const multiTrailing = parseMarkdownBlocks("A\n\n\n");
    expect(multiTrailing.map((b) => b.type)).toEqual(["paragraph"]);
    expect(multiTrailing[0]?.raw).toBe("A\n\n\n");
    expect(joinMarkdownBlocks(multiTrailing)).toBe("A\n\n\n");

    const multiLeading = parseMarkdownBlocks("\n\nA");
    expect(multiLeading.map((b) => b.type)).toEqual(["paragraph"]);
    expect(multiLeading[0]?.raw).toBe("\n\nA");
    expect(joinMarkdownBlocks(multiLeading)).toBe("\n\nA");

    // A newline right after a heading creates a new empty block
    const headingWithNewline = parseMarkdownBlocks("# Title\n");
    expect(headingWithNewline).toHaveLength(2);
    expect(headingWithNewline[0]?.raw).toBe("# Title");
    expect(headingWithNewline[1]?.type).toBe("empty");

    // Multiple blank lines between structural blocks collapse into a single empty block
    const betweenHeadings = parseMarkdownBlocks("# H1\n\n\n\n## H2");
    expect(betweenHeadings.map((b) => b.type)).toEqual(["heading", "empty", "heading"]);
    expect(joinMarkdownBlocks(betweenHeadings)).toBe("# H1\n\n\n\n## H2");

    // Leading blank lines before a structural block collapse into a single empty block
    const leadingBeforeHeading = parseMarkdownBlocks("\n\n# H1");
    expect(leadingBeforeHeading.map((b) => b.type)).toEqual(["empty", "heading"]);
    expect(joinMarkdownBlocks(leadingBeforeHeading)).toBe("\n\n# H1");
  });

  it("extracts and removes a multi-block range cleanly", () => {
    const md = "# H1\n\nPara 1\n\n> Quote 2\n\n- List 3";
    const blocks = parseMarkdownBlocks(md);
    expect(extractBlockRangeMarkdown(blocks, 1, 2)).toBe("Para 1\n\n> Quote 2");

    const removed = removeBlockRange(blocks, 1, 2);
    expect(removed.markdown).toBe("# H1\n\n- List 3");
    expect(removed.nextActiveIndex).toBe(1);
  });

  it("moves a single block or multi-block range to a target slot cleanly", () => {
    const md = "# H1\n\nPara 1\n\n> Quote 2\n\n- List 3";
    const blocks = parseMarkdownBlocks(md);

    // Move a single block to the end
    const movedDown = moveBlockRange(blocks, 0, 0, 4);
    expect(movedDown.moved).toBe(true);
    expect(movedDown.markdown).toBe("Para 1\n\n> Quote 2\n\n- List 3\n\n# H1");
    expect(movedDown.nextRange).toEqual({ start: 3, end: 3 });

    // Move multiple blocks to the beginning
    const movedUp = moveBlockRange(blocks, 2, 3, 0);
    expect(movedUp.moved).toBe(true);
    expect(movedUp.markdown).toBe("> Quote 2\n\n- List 3\n\n# H1\n\nPara 1");
    expect(movedUp.nextRange).toEqual({ start: 0, end: 1 });

    // Moving to the same position is a no-op
    const noOp = moveBlockRange(blocks, 1, 2, 2);
    expect(noOp.moved).toBe(false);
    expect(noOp.markdown).toBe(md);
    expect(noOp.nextRange).toEqual({ start: 1, end: 2 });

    // Reversed range and out-of-bounds targetIndex are normalized safely
    const reversed = moveBlockRange(blocks, 2, 1, 99);
    expect(reversed.moved).toBe(true);
    expect(reversed.markdown).toBe("# H1\n\n- List 3\n\nPara 1\n\n> Quote 2");
    expect(reversed.nextRange).toEqual({ start: 2, end: 3 });

    // Moving a structural block separated by a single newline (\n) to the end keeps adjacent structural blocks properly separated
    const tightBlocks = parseMarkdownBlocks("# H1\n> Quote\n\n- List");
    const movedTight = moveBlockRange(tightBlocks, 1, 1, 3);
    expect(movedTight.markdown).toBe("# H1\n\n- List\n\n> Quote");
    expect(parseMarkdownBlocks(movedTight.markdown)).toHaveLength(3);

    // Moving a paragraph with a trailing single newline in raw to the start before a structural block does not spawn extra empty blocks
    const trailingNlBlocks = parseMarkdownBlocks("# H1\n\nPara 2\n");
    const movedTrailing = moveBlockRange(trailingNlBlocks, 1, 1, 0);
    expect(movedTrailing.markdown).toBe("Para 2\n\n# H1");
    expect(parseMarkdownBlocks(movedTrailing.markdown)).toHaveLength(2);
  });
});

describe("@webbel/knit-editor/core commands", () => {
  it("toggles inline bold format on selection and unwraps when already wrapped", () => {
    const first = applyInlineFormat("hello world", { start: 6, end: 11 }, "bold");
    expect(first.value).toBe("hello **world**");
    expect(first.selection).toEqual({ start: 8, end: 13 });

    const second = applyInlineFormat(first.value, first.selection, "bold");
    expect(second.value).toBe("hello world");
    expect(second.selection).toEqual({ start: 6, end: 11 });

    // Unwraps even when the selected text itself includes the markers
    const unwrappedInner = applyInlineFormat("hello **world**", { start: 6, end: 15 }, "bold");
    expect(unwrappedInner.value).toBe("hello world");
    expect(unwrappedInner.selection).toEqual({ start: 6, end: 11 });

    // Apply/unwrap italic, strike, and code; insert placeholder on empty caret; handle reversed selection
    for (const [format, prefix, suffix, placeholder] of [
      ["italic", "*", "*", "italic text"],
      ["strike", "~~", "~~", "strikethrough"],
      ["code", "`", "`", "code"],
    ] as const) {
      const emptyRes = applyInlineFormat("", { start: 0, end: 0 }, format);
      expect(emptyRes.value).toBe(`${prefix}${placeholder}${suffix}`);
      expect(emptyRes.selection).toEqual({
        start: prefix.length,
        end: prefix.length + placeholder.length,
      });

      const reversed = applyInlineFormat("abc", { start: 3, end: 0 }, format);
      expect(reversed.value).toBe(`${prefix}abc${suffix}`);
      const toggled = applyInlineFormat(reversed.value, reversed.selection, format);
      expect(toggled.value).toBe("abc");
      expect(toggled.selection).toEqual({ start: 0, end: 3 });
    }

    // Applying italic to **bold** produces ***bold***, and toggling italic again restores **bold**
    const boldAndItalic = applyInlineFormat("**bold**", { start: 2, end: 6 }, "italic");
    expect(boldAndItalic.value).toBe("***bold***");
    expect(boldAndItalic.selection).toEqual({ start: 3, end: 7 });
    const unwrapItalicOnly = applyInlineFormat(
      boldAndItalic.value,
      boldAndItalic.selection,
      "italic",
    );
    expect(unwrapItalicOnly.value).toBe("**bold**");
    expect(unwrapItalicOnly.selection).toEqual({ start: 2, end: 6 });

    // Applying italic when **bold** itself is selected also produces ***bold***
    const selectedBoldItalic = applyInlineFormat("**bold**", { start: 0, end: 8 }, "italic");
    expect(selectedBoldItalic.value).toBe("***bold***");
  });

  it("toggles block formats cleanly", () => {
    const h2 = applyBlockFormat("Title", { start: 2, end: 2 }, "h2");
    expect(h2.value).toBe("## Title");

    const toggledOff = applyBlockFormat(h2.value, h2.selection, "h2");
    expect(toggledOff.value).toBe("Title");

    // Convert between existing block formats and toggle off
    const h1ToQuote = applyBlockFormat("# Title", { start: 3, end: 3 }, "quote");
    expect(h1ToQuote.value).toBe("> Title");
    const quoteToTask = applyBlockFormat(h1ToQuote.value, h1ToQuote.selection, "task");
    expect(quoteToTask.value).toBe("- [ ] Title");
    const taskToUl = applyBlockFormat(quoteToTask.value, quoteToTask.selection, "ul");
    expect(taskToUl.value).toBe("- Title");
    const ulOff = applyBlockFormat(taskToUl.value, taskToUl.selection, "ul");
    expect(ulOff.value).toBe("Title");

    const h3 = applyBlockFormat("Sub", { start: 0, end: 0 }, "h3");
    expect(h3.value).toBe("### Sub");

    const ol = applyBlockFormat("one\ntwo", { start: 0, end: 7 }, "ol");
    expect(ol.value).toBe("1. one\n2. two");
    const olOff = applyBlockFormat(ol.value, ol.selection, "ol");
    expect(olOff.value).toBe("one\ntwo");

    // When the first line is empty with another line below (start=0, value[0]="\n"), no extra leading blank line is added
    const leadingEmpty = applyBlockFormat("\n\nL2", { start: 0, end: 0 }, "h1");
    expect(leadingEmpty.value).toBe("# \n\nL2");
    expect(leadingEmpty.selection).toEqual({ start: 2, end: 2 });

    // A multi-line selection ending right after a newline does not affect the next line
    const trailingNlSel = applyBlockFormat("line1\nline2", { start: 0, end: 6 }, "h2");
    expect(trailingNlSel.value).toBe("## line1\nline2");
  });

  it("continues and exits lists with smart Enter", () => {
    const next = handleSmartEnter("- first", { start: 7, end: 7 });
    expect(next?.value).toBe("- first\n- ");

    const exit = handleSmartEnter("- first\n- ", { start: 10, end: 10 });
    expect(exit?.value).toBe("- first\n");

    const numbered = handleSmartEnter("2. second", { start: 9, end: 9 });
    expect(numbered?.value).toBe("2. second\n3. ");

    // Continuing task lists (unchecked/checked) and exiting on an empty item
    const taskNext = handleSmartEnter("- [x] done", { start: 10, end: 10 });
    expect(taskNext?.value).toBe("- [x] done\n- [ ] ");
    const taskExit = handleSmartEnter("- [x] done\n- [ ] ", { start: 17, end: 17 });
    expect(taskExit?.value).toBe("- [x] done\n");

    // Continuing an indented list
    const nested = handleSmartEnter("  - nested", { start: 10, end: 10 });
    expect(nested?.value).toBe("  - nested\n  - ");

    // Continuing a blockquote line and exiting on an empty quote line
    const quoteNext = handleSmartEnter("> quote", { start: 7, end: 7 });
    expect(quoteNext?.value).toBe("> quote\n> ");
    const quoteExit = handleSmartEnter("> quote\n> ", { start: 10, end: 10 });
    expect(quoteExit?.value).toBe("> quote\n");

    // Returns null for non-collapsed selections or plain text (delegates to default browser newline)
    expect(handleSmartEnter("- first", { start: 2, end: 5 })).toBeNull();
    expect(handleSmartEnter("plain text", { start: 10, end: 10 })).toBeNull();
  });

  it("indents and outdents lines", () => {
    const indented = handleIndent("- a\n- b", { start: 0, end: 7 }, false);
    expect(indented.value).toBe("  - a\n  - b");

    const outdented = handleIndent(indented.value, indented.selection, true);
    expect(outdented.value).toBe("- a\n- b");

    // Shift+Tab when the first line is empty does not duplicate newlines
    const outdentLeadingEmpty = handleIndent("\n\nL2", { start: 0, end: 0 }, true);
    expect(outdentLeadingEmpty.value).toBe("\n\nL2");
    expect(outdentLeadingEmpty.selection).toEqual({ start: 0, end: 0 });
  });

  it("inserts horizontal rule without duplicating trailing newlines", () => {
    const atEnd = insertHorizontalRule("", { start: 0, end: 0 });
    expect(atEnd.value).toBe("---\n");
    expect(atEnd.selection).toEqual({ start: 4, end: 4 });

    const beforeBlankAndLine = insertHorizontalRule("\n\nL2", { start: 0, end: 0 });
    expect(beforeBlankAndLine.value).toBe("---\n\nL2");
    expect(beforeBlankAndLine.selection).toEqual({ start: 4, end: 4 });

    const beforeNextLine = insertHorizontalRule("\nL2", { start: 0, end: 0 });
    expect(beforeNextLine.value).toBe("---\nL2");
    expect(beforeNextLine.selection).toEqual({ start: 4, end: 4 });

    const inlineText = insertHorizontalRule("abc\nL2", { start: 0, end: 0 });
    expect(inlineText.value).toBe("---\n\nabc\nL2");
  });

  it("inserts code blocks, tables, links, text at cursor, and calculates stats", () => {
    const code = insertCodeBlock("const a = 1;", { start: 0, end: 12 });
    expect(code.value).toBe("```\nconst a = 1;\n```");

    const emptyTable = insertTableTemplate("", { start: 0, end: 0 });
    expect(emptyTable.value).toBe("| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |");
    expect(emptyTable.value.slice(emptyTable.selection.start, emptyTable.selection.end)).toBe(
      "Header 1",
    );

    const inlineTable = insertTableTemplate("beforeafter", { start: 6, end: 6 });
    expect(inlineTable.value).toBe(
      "before\n\n| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n\nafter",
    );

    const link = insertMarkdownLink("see docs", { start: 4, end: 8 }, "https://example.com");
    expect(link.value).toBe("see [docs](https://example.com)");

    const defaultLabelLink = insertMarkdownLink("", { start: 0, end: 0 }, "https://example.com");
    expect(defaultLabelLink.value).toBe("[link text](https://example.com)");

    const replaced = insertTextAtCursor("hello world", { start: 6, end: 11 }, "knit");
    expect(replaced.value).toBe("hello knit");
    expect(replaced.selection).toEqual({ start: 10, end: 10 });

    expect(getMarkdownStats("")).toEqual({ characters: 0, lines: 1 });
    expect(getMarkdownStats("a\nb")).toEqual({ characters: 3, lines: 2 });
    expect(getMarkdownStats("a\r\nb\r\nc")).toEqual({ characters: 7, lines: 3 });
  });
});

describe("@webbel/knit-editor/core slash & history", () => {
  it("detects and applies slash commands", () => {
    const match = detectSlashQuery("hello\n/h2", { start: 9, end: 9 });
    expect(match).toEqual({ query: "h2", startOffset: 6, endOffset: 9 });

    const filtered = filterSlashCommands("tab");
    expect(filtered.map((item) => item.id)).toEqual(["table"]);

    if (!match) throw new Error("expected match");
    const applied = applySlashCommand("hello\n/h2", match, "h2");
    expect(applied.value).toBe("hello\n## ");

    // When /cmd on the first line is followed by a blank line and another line, no extra leading blank line is inserted and the caret stays accurate
    for (const [action, expectedPrefix] of [
      ["h1", "# "],
      ["h2", "## "],
      ["h3", "### "],
      ["ul", "- "],
      ["ol", "1. "],
      ["task", "- [ ] "],
      ["quote", "> "],
    ] as const) {
      const input = `/${action}\n\nLine 2`;
      const m = detectSlashQuery(input, { start: action.length + 1, end: action.length + 1 });
      if (!m) throw new Error(`expected slash match for ${action}`);
      const res = applySlashCommand(input, m, action);
      expect(res.value).toBe(`${expectedPrefix}\n\nLine 2`);
      expect(res.selection).toEqual({
        start: expectedPrefix.length,
        end: expectedPrefix.length,
      });
    }

    // /hr does not duplicate trailing blank lines either
    const hrInput = "/hr\n\nLine 2";
    const hrMatch = detectSlashQuery(hrInput, { start: 3, end: 3 });
    if (!hrMatch) throw new Error("expected hr slash match");
    const hrRes = applySlashCommand(hrInput, hrMatch, "hr");
    expect(hrRes.value).toBe("---\n\nLine 2");

    // Does not detect slashes outside line start or when text is selected
    expect(detectSlashQuery("hello /h2", { start: 9, end: 9 })).toBeNull();
    expect(detectSlashQuery("/h2", { start: 0, end: 3 })).toBeNull();

    // Detects /cmd at the start of an indented line
    expect(detectSlashQuery("  /code", { start: 7, end: 7 })).toEqual({
      query: "code",
      startOffset: 2,
      endOffset: 7,
    });

    // Excludes the image command when allowImage is false
    const withoutImage = filterSlashCommands("", { allowImage: false });
    expect(withoutImage.some((item) => item.id === "image")).toBe(false);
    expect(filterSlashCommands("image", { allowImage: false })).toEqual([]);

    // Application results for /code, /table, /link, and /image
    const codeMatch = detectSlashQuery("/code", { start: 5, end: 5 });
    if (!codeMatch) throw new Error("expected code match");
    expect(applySlashCommand("/code", codeMatch, "code").value).toBe("```\n// code\n```");

    const tableMatch = detectSlashQuery("/table", { start: 6, end: 6 });
    if (!tableMatch) throw new Error("expected table match");
    expect(applySlashCommand("/table", tableMatch, "table").value).toContain("| Header 1 |");

    const linkMatch = detectSlashQuery("/link", { start: 5, end: 5 });
    if (!linkMatch) throw new Error("expected link match");
    expect(applySlashCommand("/link", linkMatch, "link")).toEqual({
      value: "",
      selection: { start: 0, end: 0 },
    });

    const imageMatch = detectSlashQuery("/image", { start: 6, end: 6 });
    if (!imageMatch) throw new Error("expected image match");
    expect(applySlashCommand("/image", imageMatch, "image")).toEqual({
      value: "",
      selection: { start: 0, end: 0 },
    });
  });

  it("supports undo and redo history with branching and maxEntries bounds", () => {
    let state = createHistoryState("a");
    // Undo/redo on the initial state is a no-op
    expect(undoHistory(state)).toBe(state);
    expect(redoHistory(state)).toBe(state);

    // Pushing an identical value does not grow the past stack
    state = pushHistoryEntry(state, { value: "a", selection: { start: 1, end: 1 } });
    expect(state.past).toHaveLength(0);

    state = pushHistoryEntry(state, { value: "ab", selection: { start: 2, end: 2 } });
    state = pushHistoryEntry(state, { value: "abc", selection: { start: 3, end: 3 } });

    state = undoHistory(state);
    expect(state.present.value).toBe("ab");

    state = undoHistory(state);
    expect(state.present.value).toBe("a");

    state = redoHistory(state);
    expect(state.present.value).toBe("ab");

    // Making a new edit after Undo clears the future stack
    state = pushHistoryEntry(state, { value: "abX", selection: { start: 3, end: 3 } });
    expect(state.future).toHaveLength(0);
    expect(redoHistory(state)).toBe(state);

    // Oldest entries are evicted once maxEntries is exceeded
    let bounded = createHistoryState("v0");
    for (let i = 1; i <= 5; i++) {
      bounded = pushHistoryEntry(bounded, { value: `v${i}`, selection: { start: 2, end: 2 } }, 3);
    }
    expect(bounded.past.map((e) => e.value)).toEqual(["v2", "v3", "v4"]);
    expect(bounded.present.value).toBe("v5");
  });
});

describe("@webbel/knit-editor/core editing preview helpers", () => {
  it("detects block style kind in real time as heading syntax is typed", () => {
    expect(getBlockStyleInfo("# ", "heading").kind).toBe("h1");
    expect(getBlockStyleInfo("## ", "heading").kind).toBe("h2");
    expect(getBlockStyleInfo("## Title", "heading").kind).toBe("h2");
    expect(getBlockStyleInfo("### Sub", "heading").kind).toBe("h3");
    expect(getBlockStyleInfo("#### Deep", "heading").kind).toBe("h4");
    expect(getBlockStyleInfo("#tag", "paragraph").kind).toBe("paragraph");
    expect(getBlockStyleInfo("```\nhoge\n```", "code").kind).toBe("code");
    expect(getBlockStyleInfo("> quote", "blockquote").kind).toBe("blockquote");

    const imgInfo = getBlockStyleInfo("![alt](https://cdn.example.com/a.png)", "image");
    expect(imgInfo.kind).toBe("image");
    expect(imgInfo.image).toEqual({ alt: "alt", url: "https://cdn.example.com/a.png" });

    // Allows relative image paths and rejects javascript: / data: URLs
    expect(extractBlockImageInfo("![rel](/images/a.png)")).toEqual({
      alt: "rel",
      url: "/images/a.png",
    });
    expect(extractBlockImageInfo("![data](data:image/png;base64,AAA)")).toBeNull();
    expect(extractBlockImageInfo("not an image")).toBeNull();

    // javascript: URLs are excluded from image previews
    const unsafeImg = getBlockStyleInfo("![xss](javascript:alert(1))", "image");
    expect(unsafeImg.image).toBeNull();
  });

  it("tokenizes inline markdown losslessly without dropping any syntax characters", () => {
    const samples = [
      "## Heading **bold** *italic* ~~strike~~ `code` [link](https://example.com)",
      "- [x] Task item",
      "> Blockquote **important**",
      "![alt](https://example.com/a.png)",
      "Plain text",
      "**unclosed bold and *unclosed italic and `unclosed code",
      "絵文字 😀 **太字🔥** __アンダースコア__",
    ];
    for (const line of samples) {
      const tokens = tokenizeInlineMarkdown(line);
      expect(tokens.map((t) => t.text).join("")).toBe(line);
    }
  });

  it("maps rendered preview text offset back to raw markdown offset", () => {
    expect(mapRenderedOffsetToRawOffset("## Heading", "Heading", 1)).toBe(4);
    expect(mapRenderedOffsetToRawOffset("Hello **world**!", "Hello world!", 8)).toBe(10);
    expect(mapRenderedOffsetToRawOffset("", "", 0)).toBe(0);
    expect(mapRenderedOffsetToRawOffset("plain", "plain", 99)).toBe(5);
    expect(mapRenderedOffsetToRawOffset("plain", "plain", -5)).toBe(0);
  });
});
