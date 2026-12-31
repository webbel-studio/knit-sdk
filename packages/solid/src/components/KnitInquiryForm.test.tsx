import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import {
  KnitClient,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
} from "@webbel/knit-core";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitInquiryForm } from "./KnitInquiryForm";

const USER: KnitSessionUser = {
  id: "usr_alice",
  name: "Alice",
  email: "alice@example.com",
  handle: null,
  image: null,
  bio: "",
  websiteUrl: null,
  isDeleted: false,
  role: "member",
  canManageSite: false,
  capabilities: [],
  isBlocked: false,
  isAudience: false,
  termsAcceptedAt: "2026-01-01T00:00:00.000Z",
};

function makeBootstrap(user: KnitSessionUser | null): KnitSiteBootstrapResponse {
  return {
    site: {
      id: "site_test",
      name: "Test Site",
      iconUrl: null,
      branding: { required: false },
      notifications: { inApp: true },
      spaces: { nonPublic: true },
      approvalReplyPolicy: true,
    },
    session: { user, role: user?.role ?? "guest" },
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("KnitInquiryForm (Solid)", () => {
  it("renders guest inputs and enables submit only when required fields are filled", () => {
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.test",
      tokenStorage: null,
      fetchImpl: (async () => new Response("{}")) as typeof fetch,
    });
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        client={client}
        initialData={makeBootstrap(null)}
      >
        <KnitInquiryForm space="contact" />
      </KnitProvider>
    ));

    const submit = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.input(screen.getByLabelText("Name"), { target: { value: "Guest" } });
    fireEvent.input(screen.getByLabelText("Email"), { target: { value: "guest@example.com" } });
    fireEvent.input(screen.getByLabelText("Message"), { target: { value: "Hello" } });
    expect(submit.disabled).toBe(false);
  });

  it("submits as signed-in user, shows receipt, and calls onSubmitted once", async () => {
    const onSubmitted = vi.fn();
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.test",
      tokenStorage: null,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            post: { id: "pst_ab12cd34ef56", space: "contact", body: "Hi", status: "published" },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch,
    });
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        client={client}
        initialData={makeBootstrap(USER)}
      >
        <KnitInquiryForm space="contact" onSubmitted={onSubmitted} />
      </KnitProvider>
    ));

    expect(screen.getByText("Sending as alice@example.com")).toBeTruthy();
    const submit = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.input(screen.getByLabelText("Message"), { target: { value: "Question" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => expect(screen.getByText("Your message was sent")).toBeTruthy());
    expect(screen.getByText("#AB12CD34")).toBeTruthy();
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(onSubmitted).toHaveBeenCalledWith({ postId: "pst_ab12cd34ef56", receipt: "#AB12CD34" });
  });

  it("translates API error codes instead of showing raw err.message", async () => {
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.test",
      tokenStorage: null,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ code: "PLAN_LIMIT_SPACES", message: "RAW INTERNAL MESSAGE" }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch,
    });
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        client={client}
        initialData={makeBootstrap(USER)}
      >
        <KnitInquiryForm space="contact" />
      </KnitProvider>
    ));

    fireEvent.input(screen.getByLabelText("Message"), { target: { value: "Question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("RAW INTERNAL MESSAGE");
    expect(alert.textContent?.length).toBeGreaterThan(0);
  });

  it("follows a runtime change of the provider messages", () => {
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.test",
      tokenStorage: null,
      fetchImpl: (async () => new Response("{}")) as typeof fetch,
    });
    const [label, setLabel] = createSignal("title-a");
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={client}
        messages={{ inquiry: { titleLabel: label() } }}
      >
        <KnitInquiryForm space="inbox" />
      </KnitProvider>
    ));
    expect(screen.getByText("title-a")).toBeTruthy();
    setLabel("title-b");
    expect(screen.getByText("title-b")).toBeTruthy();
  });
});
