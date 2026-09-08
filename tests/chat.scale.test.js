import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { CHAT_WRITE_BATCH_LIMIT, commitChunkedDocUpdates } from "../src/utils/chatBatches.js";
import { mergeMessagePages, retainAgedOutLiveMessages } from "../src/utils/chatGuards.js";
import {
  highVolumeConversations,
} from "../src/utils/chatIsolation.js";
import {
  CHAT_MESSAGE_PAGE_SIZE,
  CONVERSATION_LIST_PAGE_SIZE,
  shouldShowConversationInList,
} from "../src/utils/conversationId.js";

const PROJECT_ID = "puju-tz";
const HOUSE_ID = "HVH1";
const OWNER_ID = "HVO1";
const STRANGER = "stranger-a";
const TENANT_A = "HV_T1";
const TENANT_B = "HV_T2";
const OWNER_CONTACT = "HV_O1";
const AGENT_A = "HV_A1";

function emulatorHost() {
  const host = String(process.env.FIRESTORE_EMULATOR_HOST || "").replace(
    /^https?:\/\//i,
    ""
  );
  const allowed = new Set([
    "127.0.0.1:8080",
    "localhost:8080",
    "127.0.0.1:18080",
    "localhost:18080",
  ]);
  if (!allowed.has(host)) {
    throw new Error(
      `Scale tests may only use the local Firestore emulator. Got: ${
        process.env.FIRESTORE_EMULATOR_HOST || "(missing)"
      }`
    );
  }
  const [hostname, port] = host.split(":");
  return { hostname, port: Number(port) };
}

let testEnv;

function authedDb(uid) {
  return testEnv.authenticatedContext(uid, { email_verified: true }).firestore();
}

async function seed(writer) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await writer(context.firestore());
  });
}

async function commitInChunks(db, items, apply, size = 400) {
  for (let index = 0; index < items.length; index += size) {
    const batch = writeBatch(db);
    const chunk = items.slice(index, index + size);
    chunk.forEach((item, offset) => {
      apply(batch, item, index + offset);
    });
    await batch.commit();
  }
}

async function seedHighVolume(threads) {
  await seed(async (db) => {
    await setDoc(doc(db, "users", OWNER_ID), {
      uid: OWNER_ID,
      role: "Mmiliki wa Nyumba",
      accountStatus: "active",
    });
    for (const uid of [TENANT_A, TENANT_B, OWNER_CONTACT, AGENT_A, STRANGER]) {
      await setDoc(doc(db, "users", uid), {
        uid,
        role: uid === AGENT_A ? "Dalali" : uid === OWNER_CONTACT || uid === OWNER_ID
          ? "Mmiliki wa Nyumba"
          : "Mpangaji",
        accountStatus: "active",
      });
    }
    await setDoc(doc(db, "houses", HOUSE_ID), {
      ownerId: OWNER_ID,
      title: "High volume house",
      moderationStatus: "approved",
    });

    await commitInChunks(db, threads, (batch, thread, index) => {
      batch.set(doc(db, "conversations", thread.conversationId), {
        houseId: thread.houseId,
        ownerId: thread.ownerId,
        tenantId: thread.tenantId,
        agentId: thread.agentId,
        participantType: thread.participantType,
        createdAt: index + 1,
        lastMessageTime: threads.length - index,
        lastMessage: thread.uniqueMessage,
      });
    });
  });
}

function pageIds(snapshot) {
  return snapshot.docs.map((item) => item.id);
}

let testEnvReady = false;

beforeAll(async () => {
  const { hostname, port } = emulatorHost();
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: hostname,
      port,
      rules: readFileSync(resolve("firestore.rules"), "utf8"),
    },
  });
  testEnvReady = true;
});

afterEach(async () => {
  if (testEnvReady) {
    await testEnv.clearFirestore();
  }
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

describe("high-volume owner conversations", () => {
  it("keeps 200 independent conversations isolated with working pagination and unread queries", async () => {
    const threads = highVolumeConversations({
      tenants: 100,
      owners: 50,
      agents: 50,
    });
    expect(threads).toHaveLength(200);
    expect(new Set(threads.map((item) => item.conversationId)).size).toBe(200);

    await seedHighVolume(threads);

    const ownerDb = authedDb(OWNER_ID);
    const firstPage = await getDocs(
      query(
        collection(ownerDb, "conversations"),
        where("ownerId", "==", OWNER_ID),
        orderBy("lastMessageTime", "desc"),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );
    expect(firstPage.size).toBe(CONVERSATION_LIST_PAGE_SIZE);

    const secondPage = await getDocs(
      query(
        collection(ownerDb, "conversations"),
        where("ownerId", "==", OWNER_ID),
        orderBy("lastMessageTime", "desc"),
        startAfter(firstPage.docs[firstPage.docs.length - 1]),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );
    expect(secondPage.size).toBe(100);

    const firstIds = pageIds(firstPage);
    const secondIds = pageIds(secondPage);
    expect(new Set([...firstIds, ...secondIds]).size).toBe(200);
    expect(firstIds.some((id) => secondIds.includes(id))).toBe(false);

    const loadMore = await getDocs(
      query(
        collection(ownerDb, "conversations"),
        where("ownerId", "==", OWNER_ID),
        orderBy("lastMessageTime", "desc"),
        limit(CONVERSATION_LIST_PAGE_SIZE * 2)
      )
    );
    expect(loadMore.size).toBe(200);
    expect(new Set(pageIds(loadMore)).size).toBe(200);

    const tenantThread = threads.find((item) => item.tenantId === TENANT_A);
    const otherTenant = threads.find((item) => item.tenantId === TENANT_B);
    const agentThread = threads.find((item) => item.agentId === AGENT_A);
    const ownerContact = threads.find((item) => item.tenantId === OWNER_CONTACT);

    await assertSucceeds(
      getDoc(doc(ownerDb, "conversations", tenantThread.conversationId))
    );
    await assertFails(
      getDoc(doc(authedDb(TENANT_A), "conversations", otherTenant.conversationId))
    );
    await assertFails(
      getDoc(doc(authedDb(TENANT_A), "conversations", agentThread.conversationId))
    );
    await assertFails(
      getDoc(doc(authedDb(AGENT_A), "conversations", tenantThread.conversationId))
    );
    await assertFails(
      getDoc(doc(authedDb(STRANGER), "conversations", tenantThread.conversationId))
    );

    const tenantList = await getDocs(
      query(
        collection(authedDb(TENANT_A), "conversations"),
        where("tenantId", "==", TENANT_A),
        orderBy("lastMessageTime", "desc"),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );
    expect(tenantList.docs.map((item) => item.id)).toEqual([
      tenantThread.conversationId,
    ]);

    const agentList = await getDocs(
      query(
        collection(authedDb(AGENT_A), "conversations"),
        where("agentId", "==", AGENT_A),
        orderBy("lastMessageTime", "desc"),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );
    expect(agentList.docs.map((item) => item.id)).toEqual([
      agentThread.conversationId,
    ]);

    expect(ownerContact.conversationId).not.toBe(tenantThread.conversationId);
    expect(ownerContact.conversationId).not.toBe(agentThread.conversationId);

    await seed(async (db) => {
      await setDoc(
        doc(db, "conversations", tenantThread.conversationId, "messages", "unread-1"),
        {
          senderId: TENANT_A,
          receiverId: OWNER_ID,
          houseId: HOUSE_ID,
          text: "unread from T1",
          read: false,
        }
      );
      await setDoc(
        doc(db, "conversations", otherTenant.conversationId, "messages", "unread-2"),
        {
          senderId: TENANT_B,
          receiverId: OWNER_ID,
          houseId: HOUSE_ID,
          text: "unread from T2",
          read: false,
        }
      );
    });

    const unreadT1 = await getDocs(
      query(
        collection(
          ownerDb,
          "conversations",
          tenantThread.conversationId,
          "messages"
        ),
        where("receiverId", "==", OWNER_ID),
        where("read", "==", false)
      )
    );
    const unreadT2 = await getDocs(
      query(
        collection(
          ownerDb,
          "conversations",
          otherTenant.conversationId,
          "messages"
        ),
        where("receiverId", "==", OWNER_ID),
        where("read", "==", false)
      )
    );
    expect(unreadT1.size).toBe(1);
    expect(unreadT2.size).toBe(1);
    await assertFails(
      getDoc(
        doc(
          authedDb(TENANT_A),
          "conversations",
          otherTenant.conversationId,
          "messages",
          "unread-2"
        )
      )
    );
  }, 180000);

  it("keeps 500 independent conversations unique, isolated, and pageable", async () => {
    const threads = highVolumeConversations({
      tenants: 300,
      owners: 100,
      agents: 100,
    });
    expect(threads).toHaveLength(500);
    expect(new Set(threads.map((item) => item.conversationId)).size).toBe(500);

    await seedHighVolume(threads);

    const ownerDb = authedDb(OWNER_ID);
    const firstPage = await getDocs(
      query(
        collection(ownerDb, "conversations"),
        where("ownerId", "==", OWNER_ID),
        orderBy("lastMessageTime", "desc"),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );
    const secondPage = await getDocs(
      query(
        collection(ownerDb, "conversations"),
        where("ownerId", "==", OWNER_ID),
        orderBy("lastMessageTime", "desc"),
        startAfter(firstPage.docs[firstPage.docs.length - 1]),
        limit(CONVERSATION_LIST_PAGE_SIZE)
      )
    );

    expect(firstPage.size).toBe(100);
    expect(secondPage.size).toBe(100);
    expect(
      pageIds(firstPage).some((id) => pageIds(secondPage).includes(id))
    ).toBe(false);

    const tenantThread = threads.find((item) => item.tenantId === TENANT_A);
    const otherTenant = threads.find((item) => item.tenantId === TENANT_B);
    await assertFails(
      getDoc(doc(authedDb(TENANT_A), "conversations", otherTenant.conversationId))
    );
    await assertSucceeds(
      getDoc(doc(ownerDb, "conversations", tenantThread.conversationId))
    );
  }, 180000);
});

describe("message pagination and delete-for-me", () => {
  const conversationId = `${HOUSE_ID}__${OWNER_ID}__${TENANT_A}`;

  async function seedConversation() {
    await seed(async (db) => {
      await setDoc(doc(db, "users", OWNER_ID), {
        uid: OWNER_ID,
        role: "Mmiliki wa Nyumba",
        accountStatus: "active",
      });
      await setDoc(doc(db, "users", TENANT_A), {
        uid: TENANT_A,
        role: "Mpangaji",
        accountStatus: "active",
      });
      await setDoc(doc(db, "houses", HOUSE_ID), {
        ownerId: OWNER_ID,
        title: "High volume house",
        moderationStatus: "approved",
      });
      await setDoc(doc(db, "conversations", conversationId), {
        houseId: HOUSE_ID,
        ownerId: OWNER_ID,
        tenantId: TENANT_A,
        agentId: "",
        participantType: "tenant",
        createdAt: 1,
        lastMessageTime: 1,
      });
    });
  }

  it("pages 100+ messages without duplicates or missing live messages", async () => {
    await seedConversation();
    const total = 120;
    await seed(async (db) => {
      const messages = Array.from({ length: total }, (_, index) => ({
        id: `msg-${String(index).padStart(3, "0")}`,
        createdAt: index + 1,
        text: `m${index + 1}`,
      }));
      await commitInChunks(db, messages, (batch, item) => {
        batch.set(
          doc(db, "conversations", conversationId, "messages", item.id),
          {
            senderId: indexFor(item.id) % 2 === 0 ? TENANT_A : OWNER_ID,
            receiverId: indexFor(item.id) % 2 === 0 ? OWNER_ID : TENANT_A,
            houseId: HOUSE_ID,
            text: item.text,
            createdAt: item.createdAt,
            read: true,
          }
        );
      });
    });

    function indexFor(id) {
      return Number(id.replace("msg-", ""));
    }

    const tenantDb = authedDb(TENANT_A);
    const liveSnap = await getDocs(
      query(
        collection(tenantDb, "conversations", conversationId, "messages"),
        orderBy("createdAt", "desc"),
        limit(CHAT_MESSAGE_PAGE_SIZE)
      )
    );
    expect(liveSnap.size).toBe(CHAT_MESSAGE_PAGE_SIZE);

    const olderSnap = await getDocs(
      query(
        collection(tenantDb, "conversations", conversationId, "messages"),
        orderBy("createdAt", "desc"),
        startAfter(liveSnap.docs[liveSnap.docs.length - 1]),
        limit(CHAT_MESSAGE_PAGE_SIZE)
      )
    );
    expect(olderSnap.size).toBe(CHAT_MESSAGE_PAGE_SIZE);

    const live = liveSnap.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));
    const older = olderSnap.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));
    const merged = mergeMessagePages(live, older);
    expect(merged).toHaveLength(100);
    expect(new Set(merged.map((item) => item.id)).size).toBe(100);
    expect(merged[0].id).toBe("msg-020");
    expect(merged[99].id).toBe("msg-119");

    await seed(async (db) => {
      await setDoc(
        doc(db, "conversations", conversationId, "messages", "msg-120"),
        {
          senderId: OWNER_ID,
          receiverId: TENANT_A,
          houseId: HOUSE_ID,
          text: "new live",
          createdAt: 121,
          read: false,
        }
      );
    });

    const liveAfter = await getDocs(
      query(
        collection(tenantDb, "conversations", conversationId, "messages"),
        orderBy("createdAt", "desc"),
        limit(CHAT_MESSAGE_PAGE_SIZE)
      )
    );
    const nextLive = liveAfter.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));
    const retainedOlder = retainAgedOutLiveMessages(live, nextLive, older);
    const mergedAfter = mergeMessagePages(nextLive, retainedOlder);
    expect(mergedAfter.map((item) => item.id)).toContain("msg-120");
    expect(mergedAfter.map((item) => item.id)).toContain("msg-070");
    expect(mergedAfter.map((item) => item.id)).toContain("msg-020");
    expect(new Set(mergedAfter.map((item) => item.id)).size).toBe(mergedAfter.length);
    expect(mergedAfter[mergedAfter.length - 1].id).toBe("msg-120");
    expect(mergedAfter).toHaveLength(101);
  }, 180000);

  it("chunks delete-for-me for 500+ messages without resurrecting or deleting the other copy", async () => {
    await seedConversation();
    const total = 520;
    await seed(async (db) => {
      const messages = Array.from({ length: total }, (_, index) => ({
        id: `del-${index}`,
        createdAt: index + 1,
      }));
      await commitInChunks(db, messages, (batch, item, index) => {
        batch.set(
          doc(db, "conversations", conversationId, "messages", item.id),
          {
            senderId: TENANT_A,
            receiverId: OWNER_ID,
            houseId: HOUSE_ID,
            text: `d${index}`,
            createdAt: item.createdAt,
            read: false,
            deletedFor: [],
          }
        );
      });
    });

    const tenantDb = authedDb(TENANT_A);
    const allMessages = await getDocs(
      collection(tenantDb, "conversations", conversationId, "messages")
    );
    expect(allMessages.size).toBe(total);

    const updates = allMessages.docs.map((messageDoc) => ({
      ref: messageDoc.ref,
      data: {
        deletedFor: arrayUnion(TENANT_A),
      },
    }));
    expect(Math.ceil(updates.length / CHAT_WRITE_BATCH_LIMIT)).toBe(2);

    const result = await commitChunkedDocUpdates({
      writeBatch,
      db: tenantDb,
      updates,
    });
    expect(result.commits).toBe(2);
    expect(result.writeCount).toBe(total);

    await assertSucceeds(
      updateDoc(doc(tenantDb, "conversations", conversationId), {
        deletedFor: arrayUnion(TENANT_A),
        [`deletedAt.${TENANT_A}`]: 9999,
      })
    );

    const afterDelete = await getDoc(
      doc(tenantDb, "conversations", conversationId, "messages", "del-0")
    );
    expect(afterDelete.data().deletedFor).toContain(TENANT_A);

    const ownerCopy = await getDoc(
      doc(authedDb(OWNER_ID), "conversations", conversationId, "messages", "del-0")
    );
    expect(ownerCopy.data().deletedFor).toContain(TENANT_A);
    expect(ownerCopy.data().deletedFor).not.toContain(OWNER_ID);
    expect(ownerCopy.data().text).toBe("d0");

    const ownerOther = ownerCopy.data();
    expect(ownerOther.senderId).toBe(TENANT_A);

    await assertSucceeds(
      updateDoc(doc(authedDb(OWNER_ID), "conversations", conversationId), {
        houseId: HOUSE_ID,
        ownerId: OWNER_ID,
        tenantId: TENANT_A,
        agentId: "",
        participantType: "tenant",
      })
    );

    const opened = await getDoc(
      doc(authedDb(OWNER_ID), "conversations", conversationId)
    );
    expect(opened.data().deletedFor).toContain(TENANT_A);
    expect(opened.data().lastMessageTime).toBe(1);
    expect(
      shouldShowConversationInList(
        {
          ...opened.data(),
          deletedFor: opened.data().deletedFor,
          deletedAt: { [TENANT_A]: { toDate: () => new Date(9999) } },
          lastMessageTime: { toDate: () => new Date(1) },
        },
        TENANT_A
      )
    ).toBe(false);
  }, 180000);
});
