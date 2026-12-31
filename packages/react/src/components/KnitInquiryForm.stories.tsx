import type { Meta, StoryObj } from "@storybook/react-vite";
import { KnitClient, type KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { expect, userEvent, within } from "storybook/test";
import { KnitProvider } from "../context/KnitProvider";
import { KnitInquiryForm } from "./KnitInquiryForm";

const meta: Meta<typeof KnitInquiryForm> = {
  title: "UI/InquiryForm",
  component: KnitInquiryForm,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof KnitInquiryForm>;

function storyJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeBootstrap(
  overrides?: Partial<KnitSiteBootstrapResponse["session"]>,
): KnitSiteBootstrapResponse {
  return {
    site: {
      id: "site_story",
      name: "Story Site",
      iconUrl: null,
      branding: { required: false },
      notifications: { inApp: true },
      spaces: { nonPublic: true },
      approvalReplyPolicy: true,
    },
    session: {
      user: overrides?.user ?? null,
      role: overrides?.role ?? "guest",
    },
  };
}

function makeClient(): KnitClient {
  return new KnitClient({
    publishableKey: "pk_story",
    apiUrl: "https://api.example.com",
    tokenStorage: null,
    fetchImpl: async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "POST" && url.endsWith("/v1/posts")) {
        return storyJson(
          {
            post: {
              id: "pst_ab12cd34ef56",
              slug: "pst_ab12cd34ef56",
              space: "contact",
              typeKey: "inquiry",
              title: "Question",
              body: "Hello there!",
              status: "published",
              author: {
                id: "usr_member",
                name: "Member",
                handle: "member",
                image: null,
                bio: "",
                websiteUrl: null,
                isDeleted: false,
              },
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          },
          201,
        );
      }
      return storyJson({ code: "NOT_FOUND", message: "Not found" }, 404);
    },
  });
}

export const GuestForm: Story = {
  render: () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.clear();
    }
    return (
      <KnitProvider
        publishableKey="pk_story"
        apiUrl="https://api.example.com"
        tokenStorage={null}
        client={makeClient()}
        initialData={makeBootstrap()}
      >
        <div style={{ maxWidth: "36rem" }}>
          <KnitInquiryForm
            space="contact"
            threadUrlTemplate="http://localhost:4100/en/contact/{id}"
            privacyPolicyHref="/privacy"
          />
        </div>
      </KnitProvider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Name")).toBeVisible();
    await expect(canvas.getByLabelText("Email")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Send" })).toBeDisabled();
  },
};

export const SignedInSendAndDone: Story = {
  render: () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.clear();
    }
    return (
      <KnitProvider
        publishableKey="pk_story"
        apiUrl="https://api.example.com"
        tokenStorage={null}
        client={makeClient()}
        initialData={makeBootstrap({
          role: "member",
          user: {
            id: "usr_member",
            name: "Member",
            email: "member@example.com",
            handle: "member",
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
          },
        })}
      >
        <div style={{ maxWidth: "36rem" }}>
          <KnitInquiryForm
            space="contact"
            threadUrlTemplate="http://localhost:4100/en/contact/{id}"
          />
        </div>
      </KnitProvider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Sending as member@example.com")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Send" })).toBeDisabled();

    await userEvent.type(canvas.getByLabelText("Subject (optional)"), "Question");
    await userEvent.type(canvas.getByLabelText("Message"), "Hello there!");
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));

    await expect(await canvas.findByText("Your message was sent")).toBeVisible();
    await expect(canvas.getByText("#AB12CD34")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "View the conversation" })).toHaveAttribute(
      "href",
      "http://localhost:4100/en/contact/pst_ab12cd34ef56",
    );
  },
};
