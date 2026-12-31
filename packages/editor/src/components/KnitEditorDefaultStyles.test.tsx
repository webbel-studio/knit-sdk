// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { KnitEditorDefaultStyles } from "./KnitEditorDefaultStyles";

afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
});

it("injects the nonce <style> before the site's stylesheets", () => {
  document.head.innerHTML = "<style id='site'></style>";
  render(<KnitEditorDefaultStyles styleNonce="n" />);
  expect(document.head.firstElementChild?.hasAttribute("data-knit-editor-styles")).toBe(true);
});
