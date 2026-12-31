// The implementation lives in core (framework-free) so non-React SDKs can use it
// through `@webbel/knit-editor/core`. This shim keeps the old internal path working.
export * from "../core/caretNavigation";
