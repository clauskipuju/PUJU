import { describe, expect, it } from "vitest";
import {
  PARTICIPANT_TYPES,
  buildConversationId,
  buildConversationCreateData,
  buildConversationIdentityData,
  buildOutgoingMessage,
  createConversationDocument,
  ensureConversationDocument,
  isCanonicalConversationId,
  isConversationParticipant,
  isLegacyConversationId,
  isPlausibleAuthUid,
  isReceivedUnreadForMarkRead,
  isUserInParsedConversation,
  openExistingConversation,
  parseConversationId,
  participantTypeFromRole,
  resolveConversationDocument,
  resolveMessageReceiver,
  shouldCountUnreadMessage,
  shouldShowConversationInList,
  startParticipantConversation,
  validateConversationStart,
} from "./conversationId.js";

describe("buildConversationId", () => {
  it("builds a deterministic composite id", () => {
    expect(
      buildConversationId("house1", "ownerA", "tenantC")
    ).toBe("house1__ownerA__tenantC");
  });

  it("throws when required parts are missing", () => {
    expect(() =>
      buildConversationId("", "ownerA", "tenantC")
    ).toThrow();
  });
});

describe("parseConversationId", () => {
  it("parses composite ids", () => {
    expect(
      parseConversationId("house1__ownerA__tenantC")
    ).toEqual({
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
      agentId: "",
      participantType: "tenant",
      counterpartyId: "tenantC",
      isLegacy: false,
      invalid: false,
    });
  });

  it("treats ids without separators as legacy", () => {
    expect(parseConversationId("legacyHouseId")).toEqual({
      houseId: "legacyHouseId",
      ownerId: null,
      tenantId: null,
      agentId: null,
      participantType: null,
      counterpartyId: null,
      isLegacy: true,
      invalid: false,
    });
  });

  it("marks malformed composite ids as invalid", () => {
    expect(parseConversationId("bad__id")).toMatchObject({
      invalid: true,
    });
  });

  it("rejects the non-canonical tenant marker format", () => {
    expect(parseConversationId("H1__O1__tenant__T1")).toMatchObject({
      invalid: true,
    });
    expect(
      isCanonicalConversationId("H1__O1__tenant__T1", {
        houseId: "H1",
        ownerId: "O1",
        tenantId: "T1",
        participantType: "tenant",
      })
    ).toBe(false);
  });
});

describe("isLegacyConversationId", () => {
  it("detects legacy and composite ids", () => {
    expect(isLegacyConversationId("house123")).toBe(true);
    expect(isLegacyConversationId("house1__owner__tenant")).toBe(
      false
    );
  });
});

describe("isConversationParticipant", () => {
  it("accepts owner, tenant, and agent participants only", () => {
    const tenantChat = {
      ownerId: "ownerA",
      tenantId: "tenantC",
    };
    const agentChat = {
      ownerId: "ownerA",
      agentId: "agentD",
      tenantId: "",
    };

    expect(isConversationParticipant("ownerA", tenantChat)).toBe(true);
    expect(isConversationParticipant("tenantC", tenantChat)).toBe(true);
    expect(isConversationParticipant("agentD", tenantChat)).toBe(false);
    expect(isConversationParticipant("agentD", agentChat)).toBe(true);
    expect(isConversationParticipant("tenantC", agentChat)).toBe(false);
    expect(isConversationParticipant("ownerB", tenantChat)).toBe(false);
  });
});

describe("isUserInParsedConversation", () => {
  it("matches participants from parsed composite ids", () => {
    const parsed = parseConversationId(
      "house1__ownerA__tenantC"
    );

    expect(isUserInParsedConversation("ownerA", parsed)).toBe(true);
    expect(isUserInParsedConversation("ownerB", parsed)).toBe(false);
  });

  it("rejects legacy parsed ids", () => {
    const parsed = parseConversationId("legacyHouse");

    expect(isUserInParsedConversation("ownerA", parsed)).toBe(false);
  });
});

describe("shouldShowConversationInList", () => {
  const deletedAt = {
    toDate: () => new Date("2026-01-01T10:00:00Z"),
  };

  const lastMessageTime = {
    toDate: () => new Date("2026-01-01T11:00:00Z"),
  };

  it("shows conversations that were never deleted", () => {
    expect(
      shouldShowConversationInList(
        { deletedFor: [] },
        "userA"
      )
    ).toBe(true);
  });

  it("hides deleted conversations without new activity", () => {
    expect(
      shouldShowConversationInList(
        {
          deletedFor: ["userA"],
          deletedAt: { userA: deletedAt },
        },
        "userA"
      )
    ).toBe(false);
  });

  it("shows deleted conversations after new activity", () => {
    expect(
      shouldShowConversationInList(
        {
          deletedFor: ["userA"],
          deletedAt: { userA: deletedAt },
          lastMessageTime,
        },
        "userA"
      )
    ).toBe(true);
  });
});

describe("shouldCountUnreadMessage", () => {
  const deletedAt = {
    toDate: () => new Date("2026-01-01T10:00:00Z"),
  };

  const oldMessage = {
    deletedFor: [],
    createdAt: {
      toDate: () => new Date("2026-01-01T09:00:00Z"),
    },
  };

  const newMessage = {
    deletedFor: [],
    createdAt: {
      toDate: () => new Date("2026-01-01T11:00:00Z"),
    },
  };

  const deletedConversation = {
    deletedFor: ["userA"],
    deletedAt: { userA: deletedAt },
  };

  it("ignores messages hidden for the user", () => {
    expect(
      shouldCountUnreadMessage(
        { deletedFor: ["userA"] },
        {},
        "userA"
      )
    ).toBe(false);
  });

  it("ignores old messages after delete-for-me", () => {
    expect(
      shouldCountUnreadMessage(
        oldMessage,
        deletedConversation,
        "userA"
      )
    ).toBe(false);
  });

  it("counts new messages after delete-for-me", () => {
    expect(
      shouldCountUnreadMessage(
        newMessage,
        deletedConversation,
        "userA"
      )
    ).toBe(true);
  });
});

function fakeDoc(_db, collectionName, id) {
  return { id, collectionName };
}

function existingSnap(id, data) {
  return {
    exists: () => true,
    data: () => data,
    id,
  };
}

describe("canonical conversation ID", () => {
  it("is the same whether the tenant or owner starts the chat", () => {
    const houseId = "house1";
    const ownerId = "ownerA";
    const tenantId = "tenantC";

    const tenantStarts = buildConversationId(houseId, ownerId, tenantId);
    const ownerOpensSame = buildConversationId(houseId, ownerId, tenantId);

    expect(tenantStarts).toBe("house1__ownerA__tenantC");
    expect(ownerOpensSame).toBe(tenantStarts);
  });

  it("does not put names in the id", () => {
    const id = buildConversationId(
      "abc123House",
      "uidOwnerX9",
      "uidTenantY2"
    );

    expect(id).toBe("abc123House__uidOwnerX9__uidTenantY2");
    expect(id).not.toContain("Asha");
    expect(id).not.toContain("Mwinyi");
  });
});

describe("isPlausibleAuthUid", () => {
  it("rejects names, emails, and phone numbers", () => {
    expect(isPlausibleAuthUid("Asha Mwinyi")).toBe(false);
    expect(isPlausibleAuthUid("owner@example.com")).toBe(false);
    expect(isPlausibleAuthUid("0712345678")).toBe(false);
    expect(isPlausibleAuthUid("uidOwnerX9abcdefghijklmn")).toBe(true);
  });
});

describe("validateConversationStart", () => {
  it("authorizes the tenant and owner for a canonical chat", () => {
    const base = {
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
    };

    expect(
      validateConversationStart({ ...base, currentUserId: "tenantC" })
    ).toMatchObject({
      ok: true,
      conversationId: "house1__ownerA__tenantC",
    });
    expect(
      validateConversationStart({ ...base, currentUserId: "ownerA" })
    ).toMatchObject({ ok: true });
  });

  it("rejects an unrelated user", () => {
    expect(
      validateConversationStart({
        currentUserId: "strangerZ",
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      })
    ).toEqual({
      ok: false,
      reason: "not_participant",
    });
  });

  it("stops when the house has no registered owner uid", () => {
    expect(
      validateConversationStart({
        currentUserId: "tenantC",
        houseId: "house1",
        ownerId: "",
        tenantId: "tenantC",
      }).reason
    ).toBe("missing_owner");
  });
});

describe("resolveConversationDocument", () => {
  const conversationId = "house1__ownerA__tenantC";

  it("does not read Firestore before creating a composite conversation", async () => {
    let getDocCalls = 0;
    const getDoc = async () => {
      getDocCalls += 1;
      throw new Error("should not read first");
    };

    const result = await resolveConversationDocument(
      {},
      getDoc,
      fakeDoc,
      conversationId,
      "tenantC"
    );

    expect(getDocCalls).toBe(0);
    expect(result.authorized).toBe(true);
    expect(result.isNew).toBe(true);
    expect(result.houseId).toBe("house1");
    expect(result.ownerId).toBe("ownerA");
    expect(result.tenantId).toBe("tenantC");
    expect(result.ref.id).toBe(conversationId);
  });

  it("authorizes the owner from the composite URL", async () => {
    const result = await resolveConversationDocument(
      {},
      async () => {
        throw new Error("should not read first");
      },
      fakeDoc,
      conversationId,
      "ownerA"
    );

    expect(result.authorized).toBe(true);
    expect(result.ownerId).toBe("ownerA");
  });

  it("rejects an unrelated authenticated user from the URL", async () => {
    const result = await resolveConversationDocument(
      {},
      async () => existingSnap(conversationId, {}),
      fakeDoc,
      conversationId,
      "strangerZ"
    );

    expect(result.authorized).toBe(false);
    expect(result.reason).toBe("not_participant");
  });
});

describe("startParticipantConversation", () => {
  it("creates a new conversation without a prior getDoc", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };
    const updateDoc = async () => {
      const error = new Error("missing");
      error.code = "not-found";
      throw error;
    };

    const started = await startParticipantConversation({
      setDoc,
      updateDoc,
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
      currentUserId: "tenantC",
    });

    expect(started.conversationId).toBe("house1__ownerA__tenantC");
    expect(writes).toHaveLength(1);
    expect(writes[0].options).toEqual({ merge: true });
    expect(writes[0].data).toEqual(
      buildConversationCreateData({
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
        createdAt: "TIMESTAMP",
        updatedAt: "TIMESTAMP",
      })
    );
  });

  it("stores a display-only counterpartyKind without changing the conversation id", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };
    const updateDoc = async () => {
      const error = new Error("missing");
      error.code = "not-found";
      throw error;
    };

    const started = await startParticipantConversation({
      setDoc,
      updateDoc,
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "ownerB",
      currentUserId: "ownerB",
      extraCreateFields: { counterpartyKind: "owner" },
    });

    expect(started.conversationId).toBe("house1__ownerA__ownerB");
    expect(writes[0].data.counterpartyKind).toBe("owner");
    expect(writes[0].data.tenantId).toBe("ownerB");
    expect(writes[0].data.participantType).toBe("tenant");
  });

  it("reuses the same conversation id on a second upsert", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };
    const updateDoc = async () => {
      const error = new Error("missing");
      error.code = "not-found";
      throw error;
    };

    const first = await startParticipantConversation({
      setDoc,
      updateDoc,
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
      currentUserId: "tenantC",
    });

    const second = await startParticipantConversation({
      setDoc,
      updateDoc,
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
      currentUserId: "ownerA",
    });

    expect(second.conversationId).toBe(first.conversationId);
    expect(writes).toHaveLength(2);
    expect(writes[1].ref.id).toBe(first.conversationId);
    expect(writes[1].options).toEqual({ merge: true });
  });

  it("does not write timestamps when opening an existing conversation", async () => {
    const creates = [];
    const updates = [];
    const originalTimestamps = {
      createdAt: "CREATED",
      updatedAt: "UPDATED",
      lastMessageTime: "LAST",
    };

    const started = await startParticipantConversation({
      setDoc: async (ref, data) => {
        creates.push(data);
      },
      updateDoc: async (ref, data) => {
        updates.push(data);
      },
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "NEW_TIMESTAMP",
      houseId: "house1",
      ownerId: "ownerA",
      tenantId: "tenantC",
      currentUserId: "tenantC",
    });

    expect(started.conversationId).toBe("house1__ownerA__tenantC");
    expect(creates).toHaveLength(0);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual(
      buildConversationIdentityData({
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      })
    );
    expect(updates[0]).not.toHaveProperty("createdAt");
    expect(updates[0]).not.toHaveProperty("lastMessageTime");
    expect(originalTimestamps.lastMessageTime).toBe("LAST");
  });

  it("does not write when an unrelated user tries to create a chat", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };

    await expect(
      startParticipantConversation({
        setDoc,
        updateDoc: async () => {},
        doc: fakeDoc,
        db: {},
        serverTimestamp: () => "TIMESTAMP",
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
        currentUserId: "strangerZ",
      })
    ).rejects.toMatchObject({
      pujuReason: "not_participant",
    });

    expect(writes).toHaveLength(0);
  });
});

describe("ensureConversationDocument", () => {
  it("writes identity fields without activity timestamps", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };

    await ensureConversationDocument(
      setDoc,
      { id: "house1__ownerA__tenantC" },
      {
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      },
      () => "TIMESTAMP"
    );

    expect(writes).toHaveLength(1);
    expect(writes[0].options).toEqual({ merge: true });
    expect(writes[0].data).toEqual(
      buildConversationIdentityData({
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      })
    );
    expect(writes[0].data).not.toHaveProperty("lastMessageTime");
  });
});

describe("open vs send timestamps", () => {
  it("keeps delete-for-me hidden when a conversation is only re-opened", async () => {
    const deletedAt = {
      toDate: () => new Date("2026-01-01T10:00:00Z"),
    };
    const lastMessageTime = {
      toDate: () => new Date("2026-01-01T09:00:00Z"),
    };
    const conversation = {
      deletedFor: ["userA"],
      deletedAt: { userA: deletedAt },
      lastMessageTime,
    };

    const updates = [];
    await openExistingConversation(
      async (_ref, data) => {
        updates.push(data);
      },
      { id: "house1__ownerA__tenantC" },
      {
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      }
    );

    expect(updates[0]).not.toHaveProperty("lastMessageTime");
    expect(
      shouldShowConversationInList(conversation, "userA")
    ).toBe(false);

    const afterMessage = {
      ...conversation,
      lastMessageTime: {
        toDate: () => new Date("2026-01-01T11:00:00Z"),
      },
    };
    expect(shouldShowConversationInList(afterMessage, "userA")).toBe(true);
  });

  it("initializes timestamps only on createConversationDocument", async () => {
    const writes = [];
    await createConversationDocument(
      async (_ref, data) => {
        writes.push(data);
      },
      { id: "house1__ownerA__tenantC" },
      {
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      },
      () => "TIMESTAMP"
    );

    expect(writes[0].createdAt).toBe("TIMESTAMP");
    expect(writes[0].lastMessageTime).toBe("TIMESTAMP");
  });
});

describe("resolveMessageReceiver", () => {
  it("sends tenant → owner and owner → tenant", () => {
    expect(resolveMessageReceiver("tenantC", "ownerA", "tenantC")).toBe(
      "ownerA"
    );
    expect(resolveMessageReceiver("ownerA", "ownerA", "tenantC")).toBe(
      "tenantC"
    );
  });

  it("never makes the sender the receiver", () => {
    expect(resolveMessageReceiver("tenantC", "ownerA", "tenantC")).not.toBe(
      "tenantC"
    );
    expect(resolveMessageReceiver("ownerA", "ownerA", "tenantC")).not.toBe(
      "ownerA"
    );
    expect(resolveMessageReceiver("ownerA", "ownerA", "ownerA")).toBeNull();
  });
});

describe("buildOutgoingMessage", () => {
  it("includes unread fields for tenant → owner", () => {
    expect(
      buildOutgoingMessage({
        text: "Habari",
        senderId: "tenantC",
        receiverId: "ownerA",
        houseId: "house1",
        createdAt: "now",
      })
    ).toEqual({
      text: "Habari",
      imageUrl: "",
      senderId: "tenantC",
      receiverId: "ownerA",
      houseId: "house1",
      createdAt: "now",
      deletedFor: [],
      read: false,
    });
  });
});

describe("isReceivedUnreadForMarkRead", () => {
  it("marks received unread messages when a chat is opened", () => {
    expect(
      isReceivedUnreadForMarkRead(
        { receiverId: "ownerA", senderId: "tenantC", read: false },
        "ownerA"
      )
    ).toBe(true);
  });

  it("does not mark the sender's own messages as read-for-self", () => {
    expect(
      isReceivedUnreadForMarkRead(
        { receiverId: "ownerA", senderId: "tenantC", read: false },
        "tenantC"
      )
    ).toBe(false);
  });
});

describe("owner/tenant vs owner/agent conversation identity", () => {
  const houseId = "H1";
  const ownerId = "O1";
  const tenantId = "T1";
  const agentId = "A1";
  const otherAgentId = "A2";

  it("creates different conversation IDs for tenant and agent on the same house", () => {
    const conversationA = buildConversationId(houseId, ownerId, tenantId);
    const conversationB = buildConversationId(
      houseId,
      ownerId,
      agentId,
      PARTICIPANT_TYPES.AGENT
    );

    expect(conversationA).toBe("H1__O1__T1");
    expect(conversationB).toBe("H1__O1__agent__A1");
    expect(conversationA).not.toBe(conversationB);
    expect(conversationA).toContain(houseId);
    expect(conversationB).toContain(houseId);
  });

  it("reuses the same agent/owner conversation and isolates a different agent", () => {
    const first = buildConversationId(
      houseId,
      ownerId,
      agentId,
      PARTICIPANT_TYPES.AGENT
    );
    const again = buildConversationId(
      houseId,
      ownerId,
      agentId,
      PARTICIPANT_TYPES.AGENT
    );
    const otherAgent = buildConversationId(
      houseId,
      ownerId,
      otherAgentId,
      PARTICIPANT_TYPES.AGENT
    );

    expect(again).toBe(first);
    expect(otherAgent).not.toBe(first);
  });

  it("does not grant access from houseId alone", () => {
    const conversationB = {
      houseId,
      ownerId,
      tenantId: "",
      agentId,
      participantType: PARTICIPANT_TYPES.AGENT,
    };

    expect(isConversationParticipant(ownerId, conversationB)).toBe(true);
    expect(isConversationParticipant(agentId, conversationB)).toBe(true);
    expect(isConversationParticipant(tenantId, conversationB)).toBe(false);
    expect(isConversationParticipant("stranger", { houseId })).toBe(false);
    expect(
      isUserInParsedConversation(
        "stranger",
        parseConversationId("H1__O1__agent__A1")
      )
    ).toBe(false);
  });

  it("routes agent messages to the owner in the agent conversation only", () => {
    expect(
      resolveMessageReceiver(agentId, ownerId, "", agentId)
    ).toBe(ownerId);
    expect(
      resolveMessageReceiver(ownerId, ownerId, "", agentId)
    ).toBe(agentId);
    expect(
      resolveMessageReceiver(tenantId, ownerId, tenantId)
    ).toBe(ownerId);
    expect(
      resolveMessageReceiver(agentId, ownerId, tenantId)
    ).toBeNull();
  });

  it("maps Dalali to the agent participant type", () => {
    expect(participantTypeFromRole("Dalali")).toBe(PARTICIPANT_TYPES.AGENT);
    expect(participantTypeFromRole("Mpangaji")).toBe(PARTICIPANT_TYPES.TENANT);
    expect(participantTypeFromRole("Mmiliki wa Nyumba")).toBe(
      PARTICIPANT_TYPES.TENANT
    );
  });
});

describe("startParticipantConversation for agents", () => {
  it("writes agentId rather than stuffing the agent into tenantId", async () => {
    const writes = [];
    const setDoc = async (ref, data, options) => {
      writes.push({ ref, data, options });
    };

    const started = await startParticipantConversation({
      setDoc,
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "H1",
      ownerId: "O1",
      agentId: "A1",
      participantType: PARTICIPANT_TYPES.AGENT,
      currentUserId: "A1",
    });

    expect(started.conversationId).toBe("H1__O1__agent__A1");
    expect(started.tenantId).toBe("");
    expect(started.agentId).toBe("A1");
    expect(writes[0].data.agentId).toBe("A1");
    expect(writes[0].data.tenantId).toBe("");
    expect(writes[0].data.participantType).toBe("agent");
    expect(writes[0].data.lastMessageTime).toBe("TIMESTAMP");
  });

  it("keeps tenant chats on the existing 3-part id", async () => {
    const tenantChat = await startParticipantConversation({
      setDoc: async () => {},
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "H1",
      ownerId: "O1",
      tenantId: "T1",
      currentUserId: "T1",
    });
    const agentChat = await startParticipantConversation({
      setDoc: async () => {},
      doc: fakeDoc,
      db: {},
      serverTimestamp: () => "TIMESTAMP",
      houseId: "H1",
      ownerId: "O1",
      agentId: "A1",
      participantType: PARTICIPANT_TYPES.AGENT,
      currentUserId: "A1",
    });

    expect(tenantChat.conversationId).toBe("H1__O1__T1");
    expect(agentChat.conversationId).not.toBe(tenantChat.conversationId);
  });
});
