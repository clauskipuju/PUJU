import { describe, expect, it } from "vitest";
import {
  buildBroadcastEmailContent,
  isDeliverableEmail,
  resolveMailerConfig,
  sendTransactionalEmail,
  summarizeMailResults,
} from "./mailer.js";

describe("mailer configuration", () => {
  it("does not treat missing secrets as a configured provider", () => {
    expect(resolveMailerConfig({}).provider).toBe("none");
  });

  it("reports not_configured when no provider is set", async () => {
    const result = await sendTransactionalEmail({
      config: { provider: "none", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
      fetchImpl: async () => {
        throw new Error("should not be called");
      },
    });
    expect(result).toEqual({
      ok: false,
      email: "user@example.com",
      reason: "not_configured",
    });
  });

  it("prefers Resend when an API key is present", () => {
    expect(
      resolveMailerConfig({
        RESEND_API_KEY: "re_test",
        MAIL_FROM: "KIPUJU <no-reply@kipuju.co.tz>",
      }).provider
    ).toBe("resend");
  });
});

describe("transactional send results", () => {
  it("rejects invalid recipients before calling the provider", async () => {
    const result = await sendTransactionalEmail({
      config: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      to: "not-an-email",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
      fetchImpl: async () => {
        throw new Error("should not be called");
      },
    });
    expect(result).toEqual({
      ok: false,
      email: "not-an-email",
      reason: "invalid_recipient",
    });
  });

  it("reports success only when the provider accepts the message", async () => {
    const accepted = await sendTransactionalEmail({
      config: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: "msg_1" }),
      }),
    });
    expect(accepted).toEqual({
      ok: true,
      email: "user@example.com",
      providerId: "msg_1",
    });

    const rejected = await sendTransactionalEmail({
      config: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
      fetchImpl: async () => ({
        ok: false,
        status: 422,
        json: async () => ({ message: "Invalid to" }),
      }),
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.reason).toBe("Invalid to");
  });

  it("summarizes accepted and failed sends", () => {
    expect(
      summarizeMailResults([
        { ok: true, email: "a@b.com" },
        { ok: false, email: "bad", reason: "invalid_recipient" },
      ])
    ).toEqual({
      acceptedCount: 1,
      failedCount: 1,
      failures: [{ email: "bad", reason: "invalid_recipient" }],
    });
  });

  it("keeps broadcast copy on the KIPUJU domain", () => {
    const content = buildBroadcastEmailContent({
      title: "Notice",
      message: "Please check PUJU.",
    });
    expect(content.subject).toBe("Notice");
    expect(content.text).toContain("https://kipuju.co.tz");
    expect(isDeliverableEmail("owner@example.com")).toBe(true);
  });
});
