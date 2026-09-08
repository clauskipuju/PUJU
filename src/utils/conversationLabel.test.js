import { describe, expect, it } from "vitest";
import {
  conversationOtherPartyFallback,
  conversationOtherPartyName,
  counterpartyKindFromRole,
} from "./conversationLabel.js";

const t = (key) =>
  ({
    "messages.owner": "Owner",
    "messages.tenant": "Tenant",
    "messages.agent": "Agent",
  })[key] || key;

describe("counterpartyKindFromRole", () => {
  it("labels owners, tenants, and agents without changing conversation identity", () => {
    expect(counterpartyKindFromRole("Mmiliki wa Nyumba")).toBe("owner");
    expect(counterpartyKindFromRole("Mpangaji")).toBe("tenant");
    expect(counterpartyKindFromRole("Dalali")).toBe("agent");
    expect(counterpartyKindFromRole("Mpangaji", { isAgent: true })).toBe("agent");
  });
});

describe("conversationOtherPartyName", () => {
  it("does not show an owner contact as Tenant when stored in tenantId", () => {
    const conversation = {
      ownerId: "O1",
      tenantId: "O2",
      participantType: "tenant",
      counterpartyKind: "owner",
    };

    expect(
      conversationOtherPartyFallback({ conversation, viewerUid: "O1", t })
    ).toBe("Owner");
    expect(
      conversationOtherPartyName({ conversation, viewerUid: "O1", t })
    ).toBe("Owner");
    expect(
      conversationOtherPartyName({
        conversation: { ...conversation, tenantName: "Asha" },
        viewerUid: "O1",
        t,
      })
    ).toBe("Asha");
  });

  it("still labels tenants and agents correctly", () => {
    expect(
      conversationOtherPartyName({
        conversation: {
          ownerId: "O1",
          tenantId: "T1",
          participantType: "tenant",
          counterpartyKind: "tenant",
        },
        viewerUid: "O1",
        t,
      })
    ).toBe("Tenant");
    expect(
      conversationOtherPartyName({
        conversation: {
          ownerId: "O1",
          agentId: "A1",
          participantType: "agent",
        },
        viewerUid: "O1",
        t,
      })
    ).toBe("Agent");
    expect(
      conversationOtherPartyName({
        conversation: { ownerId: "O1", tenantId: "T1", ownerName: "O1 Name" },
        viewerUid: "T1",
        t,
      })
    ).toBe("O1 Name");
  });
});
