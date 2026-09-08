import { describe, expect, it } from "vitest";
import {
  resolveBroadcastEmailTargets,
  sendBroadcastEmails,
} from "./broadcastEmail.js";

describe("broadcast email targets", () => {
  it("uses Auth emails and does not skip unverified users", () => {
    expect(
      resolveBroadcastEmailTargets({
        users: [
          { uid: "u1", role: "Mpangaji", accountStatus: "active" },
          { uid: "u2", role: "Mpangaji", accountStatus: "suspended" },
        ],
        authUsers: [
          { uid: "u1", email: "U1@Example.com", emailVerified: false },
          { uid: "u2", email: "u2@example.com", emailVerified: true },
        ],
        recipient: "all",
      })
    ).toEqual([
      { uid: "u1", email: "u1@example.com", emailVerified: false },
    ]);
  });
});

describe("broadcast email sending", () => {
  it("reports provider acceptance separately from invalid recipients", async () => {
    const result = await sendBroadcastEmails({
      config: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      title: "Hello",
      message: "Test",
      targets: [
        { uid: "u1", email: "ok@example.com" },
        { uid: "u2", email: "bad" },
      ],
      sendImpl: async ({ to }) => {
        if (to === "ok@example.com") {
          return { ok: true, email: to, providerId: "msg_1" };
        }
        return { ok: false, email: to, reason: "invalid_recipient" };
      },
    });

    expect(result.acceptedCount).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.failures).toEqual([
      { email: "bad", reason: "invalid_recipient" },
    ]);
  });

  it("marks missing configuration without treating it as provider acceptance", async () => {
    const result = await sendBroadcastEmails({
      config: { provider: "none", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      title: "Hello",
      message: "Test",
      targets: [{ uid: "u1", email: "ok@example.com" }],
    });

    expect(result.acceptedCount).toBe(0);
    expect(result.failedCount).toBe(1);
    expect(result.failures[0].reason).toBe("not_configured");
  });
});
