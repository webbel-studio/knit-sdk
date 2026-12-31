import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import type { KnitActivePost, KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitOwnerPanel } from "../context/KnitProvider";
import { Auth } from "./Auth";
import { Composer } from "./Composer";
import { OwnerPanel } from "./OwnerPanel";
import { Report } from "./Report";

const GUEST_BOOTSTRAP: KnitSiteBootstrapResponse = {
  site: { id: "site_1", name: "Test Site", iconUrl: null },
  session: { user: null, role: "guest" },
};

const MEMBER_USER = {
  id: "u_1",
  name: "Alice",
  email: "alice@example.com",
  handle: "alice",
  image: null,
  bio: "",
  websiteUrl: null,
  isDeleted: false,
  role: "member" as const,
  canManageSite: false,
  capabilities: [],
  isBlocked: false,
  termsAcceptedAt: "2026-01-01T00:00:00.000Z",
};

const MEMBER_BOOTSTRAP: KnitSiteBootstrapResponse = {
  site: { id: "site_1", name: "Test Site", iconUrl: null },
  session: {
    user: MEMBER_USER,
    role: "member",
  },
};

const BLOCKED_BOOTSTRAP: KnitSiteBootstrapResponse = {
  site: { id: "site_1", name: "Test Site", iconUrl: null },
  session: {
    user: {
      ...MEMBER_USER,
      isBlocked: true,
    },
    role: "member",
  },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("@webbel/knit-solid/primitives", () => {
  it("renders Composer without opinionated copy or default styles and allows full button customization", () => {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={GUEST_BOOTSTRAP}
      >
        <Composer.Root parentId="post_1">
          <Composer.Submit className="my-custom-btn">
            {({ isAuthenticated }) => (isAuthenticated ? "Send" : "Sign in to reply")}
          </Composer.Submit>
        </Composer.Root>
      </KnitProvider>
    ));

    const button = screen.getByRole("button", { name: "Sign in to reply" });
    expect(button.className).toBe("my-custom-btn");
    expect(screen.queryByText("Your draft will be preserved after signing in")).toBeNull();
    expect(document.querySelector('style[data-href="knit-default-styles"]')).toBeNull();
  });

  it("submits unified Composer with title and body in top-level mode", async () => {
    const onSubmit = vi.fn(async () => undefined);

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={MEMBER_BOOTSTRAP}
      >
        <Composer.Root
          availableCollections={[]}
          availableTags={[]}
          initialBody="Initial markdown body"
          onSubmit={onSubmit}
        >
          <Composer.TitleInput aria-label="Title" />
          <Composer.Submit status="draft">Save Draft</Composer.Submit>
        </Composer.Root>
      </KnitProvider>
    ));

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "My Title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await vi.waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: null,
          title: "My Title",
          body: "Initial markdown body",
          status: "draft",
        }),
      );
    });
  });

  it("submits via Composer.Submit even when Composer.Root uses asFragment", async () => {
    const onSubmit = vi.fn(async () => undefined);

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={MEMBER_BOOTSTRAP}
      >
        <Composer.Root
          asFragment
          parentId="post_1"
          initialBody="Fragment reply"
          defaultStatus="published"
          onSubmit={onSubmit}
        >
          <Composer.Submit>Send Reply</Composer.Submit>
        </Composer.Root>
      </KnitProvider>
    ));

    const btn = screen.getByRole("button", { name: "Send Reply" });
    expect(btn.getAttribute("type")).toBe("button");
    fireEvent.click(btn);

    await vi.waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: "post_1",
          body: "Fragment reply",
          status: "published",
        }),
      );
    });
  });

  it("infers reply mode when editing an existing reply via initialPost without explicit parentId", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const onSubmit = vi.fn(async () => undefined);
    const existingReply: KnitActivePost = {
      id: "reply_1",
      siteId: "site_1",
      space: "default",
      typeKey: "reply",
      fields: {},
      parentId: "post_1",
      rootId: "post_1",
      authorId: "u_1",
      author: {
        id: "u_1",
        name: "Alice",
        handle: "alice",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: null,
      slug: null,
      body: "Existing reply",
      status: "published",
      collection: "default",
      tags: [],
      replyPolicy: "open",
      attachments: [],
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={MEMBER_BOOTSTRAP}
      >
        <Composer.Root initialPost={existingReply} onSubmit={onSubmit}>
          <Composer.Submit>
            {({ isReplyMode, isEditMode }) => `${isReplyMode ? "reply" : "top"}:${isEditMode}`}
          </Composer.Submit>
        </Composer.Root>
      </KnitProvider>
    ));

    expect(screen.getByRole("button", { name: "reply:true" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "reply:true" }));
    await vi.waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: "post_1",
          body: "Existing reply",
        }),
      );
    });
  });

  it("disables submit and blocks submission when user is blocked", () => {
    const onSubmit = vi.fn(async () => undefined);

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={BLOCKED_BOOTSTRAP}
      >
        <Composer.Root parentId="post_1" initialBody="Blocked text" onSubmit={onSubmit}>
          <Composer.BlockedFallback>
            <p>Blocked notice</p>
          </Composer.BlockedFallback>
          <Composer.Submit>Submit</Composer.Submit>
        </Composer.Root>
      </KnitProvider>
    ));

    expect(screen.getByText("Blocked notice")).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Submit" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("assigns distinct radio group names across multiple Report.Root instances", () => {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={GUEST_BOOTSTRAP}
      >
        <Report.Root commentId="c_1">
          <Report.Form>
            <Report.ReasonRadio aria-label="Spam 1" value="spam" />
          </Report.Form>
        </Report.Root>
        <Report.Root commentId="c_2">
          <Report.Form>
            <Report.ReasonRadio aria-label="Spam 2" value="spam" />
          </Report.Form>
        </Report.Root>
      </KnitProvider>
    ));

    const radio1 = screen.getByLabelText("Spam 1") as HTMLInputElement;
    const radio2 = screen.getByLabelText("Spam 2") as HTMLInputElement;
    expect(radio1.name).toBeTruthy();
    expect(radio2.name).toBeTruthy();
    expect(radio1.name).not.toBe(radio2.name);
  });

  it("renders Auth.Trigger conditionally based on session state", () => {
    const { unmount } = render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={GUEST_BOOTSTRAP}
      >
        <Auth.Trigger mode="login">Custom Sign In</Auth.Trigger>
        <Auth.Trigger mode="logout">Custom Sign Out</Auth.Trigger>
      </KnitProvider>
    ));

    expect(screen.getByRole("button", { name: "Custom Sign In" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Custom Sign Out" })).toBeNull();

    unmount();

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={MEMBER_BOOTSTRAP}
      >
        <Auth.Trigger mode="login">Custom Sign In</Auth.Trigger>
        <Auth.Trigger mode="logout">Custom Sign Out</Auth.Trigger>
      </KnitProvider>
    ));

    expect(screen.queryByRole("button", { name: "Custom Sign In" })).toBeNull();
    expect(screen.getByRole("button", { name: "Custom Sign Out" })).toBeTruthy();
  });

  it("shows OwnerPanel.Trigger only to site managers and opens the shared panel state", () => {
    function PanelState() {
      const panel = useKnitOwnerPanel();
      return <output data-testid="panel">{panel.isOpen ? "open" : "closed"}</output>;
    }
    const managerBootstrap: KnitSiteBootstrapResponse = {
      ...MEMBER_BOOTSTRAP,
      session: {
        user: {
          ...MEMBER_USER,
          role: "member",
          canManageSite: true,
          capabilities: ["content", "content-others", "moderate"],
        },
        role: "member",
      },
    };

    const { unmount } = render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={MEMBER_BOOTSTRAP}
      >
        <OwnerPanel.Trigger>gear</OwnerPanel.Trigger>
      </KnitProvider>
    ));
    expect(screen.queryByRole("button", { name: "gear" })).toBeNull();
    unmount();

    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={managerBootstrap}
      >
        <OwnerPanel.Trigger>gear</OwnerPanel.Trigger>
        <PanelState />
      </KnitProvider>
    ));
    expect(screen.getByTestId("panel").textContent).toBe("closed");
    fireEvent.click(screen.getByRole("button", { name: "gear" }));
    expect(screen.getByTestId("panel").textContent).toBe("open");
  });
});
