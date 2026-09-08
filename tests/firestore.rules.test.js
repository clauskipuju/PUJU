import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  GOLD_HOUSE_ID,
  GOLD_OWNER_ID,
  goldContactList,
  goldConversations,
} from "../src/utils/chatIsolation.js";
import {
  broadcastNotificationDocId,
  buildBroadcastNotificationFields,
} from "../functions/lib/policy.js";
import { buildInAppBroadcastHistoryFields } from "../src/utils/admin/inAppBroadcast.js";
import { handleChatMessageCreated } from "../functions/lib/chatNotifications.js";
import { buildChatOutgoingMessage } from "../src/utils/chatSend.js";

const PROJECT_ID = "puju-tz";
const TENANT = "tenant-a";
const TENANT_B = "tenant-b";
const OWNER = "owner-a";
const OWNER_B = "owner-b";
const AGENT = "agent-a";
const ADMIN = "admin-a";
const STRANGER = "stranger-a";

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
      `Rules tests may only use the local Firestore emulator. Got: ${
        process.env.FIRESTORE_EMULATOR_HOST || "(missing)"
      }`
    );
  }
  const [hostname, port] = host.split(":");
  return { hostname, port: Number(port) };
}

const pendingHouse = {
  ownerId: OWNER,
  title: "Pending room",
  description: "Quiet room",
  type: "Single Room",
  street: "A",
  ward: "B",
  district: "C",
  region: "Dar es Salaam",
  landmarks: "",
  images: ["https://example.com/a.jpg"],
  price: 100000,
  rooms: "1",
  bathrooms: "1",
  moderationStatus: "pending",
};

const approvedHouse = {
  ...pendingHouse,
  ownerId: OWNER,
  title: "Approved room",
  moderationStatus: "approved",
};

const legacyHouse = {
  ownerId: OWNER,
  title: "Legacy room",
  description: "No status",
  type: "House",
  street: "A",
  ward: "B",
  district: "C",
  region: "Dar es Salaam",
  landmarks: "",
  images: ["https://example.com/l.jpg"],
  price: 200000,
  rooms: "2",
  bathrooms: "1",
};

let testEnv;

function authedDb(uid, claims = {}) {
  return testEnv.authenticatedContext(uid, {
    email_verified: true,
    ...claims,
  }).firestore();
}

function guestDb() {
  return testEnv.unauthenticatedContext().firestore();
}

function adminDb() {
  return authedDb(ADMIN, { admin: true });
}

async function seed(writer) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await writer(db);
  });
}

function activeEntitlement(userId) {
  return {
    tenantId: userId,
    plan: "tenant_monthly",
    status: "ACTIVE",
    expiresAt: Timestamp.fromDate(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)),
    paymentId: `pay-${userId}`,
  };
}

async function seedUsers() {
  await seed(async (db) => {
    const users = {
      [TENANT]: { uid: TENANT, role: "Mpangaji", accountStatus: "active" },
      [TENANT_B]: { uid: TENANT_B, role: "Mpangaji", accountStatus: "active" },
      [OWNER]: {
        uid: OWNER,
        role: "Mmiliki wa Nyumba",
        accountStatus: "active",
      },
      [OWNER_B]: {
        uid: OWNER_B,
        role: "Mmiliki wa Nyumba",
        accountStatus: "active",
      },
      [AGENT]: { uid: AGENT, role: "Dalali", accountStatus: "active" },
      [ADMIN]: { uid: ADMIN, role: "Mpangaji", accountStatus: "active" },
      [STRANGER]: { uid: STRANGER, role: "Mpangaji", accountStatus: "active" },
    };
    for (const [id, data] of Object.entries(users)) {
      await setDoc(doc(db, "users", id), data);
    }
  });
}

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
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

describe("unauthenticated access", () => {
  it("cannot create, update, or delete requests, houses, reviews, favorites, or notifications", async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      });
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
      await setDoc(doc(db, "reviews", "r1"), { userId: TENANT, text: "ok" });
      await setDoc(doc(db, "favorites", "f1"), { userId: TENANT, houseId: "h1" });
      await setDoc(doc(db, "notifications", "n1"), {
        userId: TENANT,
        title: "Hi",
        message: "There",
        read: false,
      });
    });

    const db = guestDb();
    await assertFails(
      setDoc(doc(db, "requests", "req2"), { tenantId: TENANT })
    );
    await assertFails(updateDoc(doc(db, "requests", "req1"), { region: "Arusha" }));
    await assertFails(deleteDoc(doc(db, "requests", "req1")));
    await assertFails(setDoc(doc(db, "houses", "h2"), pendingHouse));
    await assertFails(updateDoc(doc(db, "houses", "h1"), { price: 1 }));
    await assertFails(deleteDoc(doc(db, "houses", "h1")));
    await assertFails(setDoc(doc(db, "reviews", "r2"), { userId: TENANT }));
    await assertFails(updateDoc(doc(db, "reviews", "r1"), { text: "x" }));
    await assertFails(deleteDoc(doc(db, "reviews", "r1")));
    await assertFails(
      setDoc(doc(db, "favorites", "f2"), { userId: TENANT, houseId: "h1" })
    );
    await assertFails(deleteDoc(doc(db, "favorites", "f1")));
    await assertFails(
      setDoc(doc(db, "notifications", "n2"), { userId: TENANT, title: "x" })
    );
    await assertFails(updateDoc(doc(db, "notifications", "n1"), { read: true }));
    await assertFails(deleteDoc(doc(db, "notifications", "n1")));
  });

  it("can get approved and legacy houses but not pending houses", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "approved"), approvedHouse);
      await setDoc(doc(db, "houses", "legacy"), legacyHouse);
      await setDoc(doc(db, "houses", "pending"), pendingHouse);
    });
    const db = guestDb();
    await assertSucceeds(getDoc(doc(db, "houses", "approved")));
    await assertSucceeds(getDoc(doc(db, "houses", "legacy")));
    await assertFails(getDoc(doc(db, "houses", "pending")));
  });

  it("can read reviews and cannot list another user's notifications or favorites", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "reviews", "r1"), { userId: TENANT, text: "ok" });
      await setDoc(doc(db, "notifications", "n1"), { userId: TENANT, title: "Hi" });
      await setDoc(doc(db, "favorites", "f1"), { userId: TENANT, houseId: "h1" });
    });
    const db = guestDb();
    await assertSucceeds(getDoc(doc(db, "reviews", "r1")));
    await assertFails(getDocs(collection(db, "notifications")));
    await assertFails(getDocs(collection(db, "favorites")));
  });
});

describe("requests ownership", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("lets a tenant create a request with their own tenantId", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      })
    );
  });

  it("denies creating a request that includes tenantEmail or tenantPhone", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "requests", "req-email"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
        tenantEmail: "tenant@example.com",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "requests", "req-phone"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
        tenantPhone: "0712000000",
      })
    );
  });

  it("denies creating a request with another tenantId", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "requests", "req1"), {
        tenantId: TENANT_B,
        region: "Dar es Salaam",
      })
    );
  });

  it("lets a tenant update their request without changing tenantId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      });
    });
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "requests", "req1"), {
        region: "Arusha",
        tenantId: TENANT,
      })
    );
  });

  it("denies changing tenantId on update", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      });
    });
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "requests", "req1"), {
        tenantId: TENANT_B,
      })
    );
  });

  it("denies updating someone else's request", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      });
    });
    await assertFails(
      updateDoc(doc(authedDb(TENANT_B), "requests", "req1"), {
        region: "Arusha",
        tenantId: TENANT,
      })
    );
  });

  it("lets the tenant delete their own request and denies others", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), { tenantId: TENANT });
      await setDoc(doc(db, "requests", "req2"), { tenantId: TENANT });
    });
    await assertSucceeds(deleteDoc(doc(authedDb(TENANT), "requests", "req1")));
    await assertFails(deleteDoc(doc(authedDb(TENANT_B), "requests", "req2")));
  });

  it("lets an owner without listing coverage fail to read tenant requests and denies a tenant creating a house", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req1"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER), "requests", "req1")));
    await assertFails(setDoc(doc(authedDb(TENANT), "houses", "h1"), pendingHouse));
    await assertFails(getDocs(collection(authedDb(TENANT), "adminActivity")));
    await assertFails(getDocs(collection(authedDb(TENANT), "moderationReviews")));
  });
});

describe("request board privacy", () => {
  const DAR = "Dar es Salaam";
  const ARUSHA = "Arusha";
  const OWNER_HOUSE = "owner-dar-house";
  const AGENT_HOUSE = "agent-dar-house";
  const OWNER_B_HOUSE = "owner-b-arusha-house";

  async function seedCoverage(db, { uid, houseId, region, extraHouse = {} }) {
    await setDoc(doc(db, "houses", houseId), {
      ...approvedHouse,
      ownerId: uid,
      region,
      ...extraHouse,
    });
    await setDoc(doc(db, "listingCoverage", `${uid}__${region}`), {
      ownerId: uid,
      region,
      houseId,
    });
  }

  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await seedCoverage(db, { uid: OWNER, houseId: OWNER_HOUSE, region: DAR });
      await seedCoverage(db, { uid: AGENT, houseId: AGENT_HOUSE, region: DAR });
      await seedCoverage(db, {
        uid: OWNER_B,
        houseId: OWNER_B_HOUSE,
        region: ARUSHA,
      });
      await setDoc(doc(db, "requests", "req-dar"), {
        tenantId: TENANT,
        tenantName: "Amina",
        region: DAR,
        tenantEmail: "amina@example.com",
        tenantPhone: "0712000000",
      });
      await setDoc(doc(db, "requests", "req-arusha"), {
        tenantId: TENANT_B,
        tenantName: "John",
        region: ARUSHA,
        tenantEmail: "john@example.com",
        tenantPhone: "0755000000",
      });
    });
  });

  it("lets a tenant read their own request", async () => {
    const snap = await assertSucceeds(
      getDoc(doc(authedDb(TENANT), "requests", "req-dar"))
    );
    expect(snap.data().tenantId).toBe(TENANT);
  });

  it("denies an unrelated tenant from reading another tenant request", async () => {
    await assertFails(getDoc(doc(authedDb(TENANT_B), "requests", "req-dar")));
  });

  it("lets a verified active owner read only requests in their listing regions", async () => {
    await assertSucceeds(getDoc(doc(authedDb(OWNER), "requests", "req-dar")));
    await assertFails(getDoc(doc(authedDb(OWNER), "requests", "req-arusha")));
    const listed = await assertSucceeds(
      getDocs(
        query(
          collection(authedDb(OWNER), "requests"),
          where("region", "==", DAR)
        )
      )
    );
    expect(listed.docs.map((item) => item.id)).toEqual(["req-dar"]);
  });

  it("denies an unrelated owner from reading the request", async () => {
    await assertFails(getDoc(doc(authedDb(OWNER_B), "requests", "req-dar")));
  });

  it("lets a verified active agent read only requests in their listing regions", async () => {
    await assertSucceeds(getDoc(doc(authedDb(AGENT), "requests", "req-dar")));
    await assertFails(getDoc(doc(authedDb(AGENT), "requests", "req-arusha")));
  });

  it("denies an unverified owner", async () => {
    await assertFails(
      getDoc(doc(authedDb(OWNER, { email_verified: false }), "requests", "req-dar"))
    );
  });

  it("denies an unverified agent", async () => {
    await assertFails(
      getDoc(doc(authedDb(AGENT, { email_verified: false }), "requests", "req-dar"))
    );
  });

  it("denies a suspended owner", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", OWNER), {
        uid: OWNER,
        role: "Mmiliki wa Nyumba",
        accountStatus: "suspended",
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER), "requests", "req-dar")));
  });

  it("denies a suspended agent", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", AGENT), {
        uid: AGENT,
        role: "Dalali",
        accountStatus: "suspended",
      });
    });
    await assertFails(getDoc(doc(authedDb(AGENT), "requests", "req-dar")));
  });

  it("denies a removed user", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", OWNER), {
        uid: OWNER,
        role: "Mmiliki wa Nyumba",
        accountStatus: "removed",
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER), "requests", "req-dar")));
  });

  it("does not let a collection list dump unrelated requests", async () => {
    await assertFails(getDocs(collection(authedDb(OWNER), "requests")));
    await assertFails(
      getDocs(
        query(
          collection(authedDb(OWNER), "requests"),
          where("region", "==", ARUSHA)
        )
      )
    );
    const listed = await assertSucceeds(
      getDocs(
        query(
          collection(authedDb(OWNER), "requests"),
          where("region", "==", DAR)
        )
      )
    );
    expect(listed.docs.map((item) => item.id)).toEqual(["req-dar"]);
    expect(listed.docs.map((item) => item.id)).not.toContain("req-arusha");
  });

  it("does not grant request visibility from a pending dummy listing", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "pending-dummy"), {
        ...pendingHouse,
        ownerId: OWNER,
        region: "Mbeya",
      });
      await setDoc(doc(db, "requests", "req-mbeya"), {
        tenantId: TENANT,
        region: "Mbeya",
      });
      await setDoc(doc(db, "listingCoverage", `${OWNER}__Mbeya`), {
        ownerId: OWNER,
        region: "Mbeya",
        houseId: "pending-dummy",
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER), "requests", "req-mbeya")));
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "pending-dummy-2"), {
        ...pendingHouse,
        ownerId: OWNER,
        region: "Songwe",
      });
    });
    await assertFails(
      setDoc(doc(authedDb(OWNER), "listingCoverage", `${OWNER}__Songwe`), {
        ownerId: OWNER,
        region: "Songwe",
        houseId: "pending-dummy-2",
      })
    );
  });
});

describe("offer notification security", () => {
  const DAR = "Dar es Salaam";
  const HOUSE = "offer-house";
  const AGENT_HOUSE = "offer-agent-house";
  const OTHER_HOUSE = "offer-other-house";
  const REQ = "offer-req";
  const REQ_B = "offer-req-b";

  function offerFields(overrides = {}) {
    return {
      userId: TENANT,
      requestId: REQ,
      houseId: HOUSE,
      type: "offer",
      title: "House Offer Mpya",
      message: "offer",
      read: false,
      ...overrides,
    };
  }

  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "houses", HOUSE), {
        ...approvedHouse,
        ownerId: OWNER,
        region: DAR,
      });
      await setDoc(doc(db, "houses", AGENT_HOUSE), {
        ...approvedHouse,
        ownerId: AGENT,
        region: DAR,
      });
      await setDoc(doc(db, "houses", OTHER_HOUSE), {
        ...approvedHouse,
        ownerId: OWNER_B,
        region: DAR,
      });
      await setDoc(doc(db, "requests", REQ), {
        tenantId: TENANT,
        region: DAR,
      });
      await setDoc(doc(db, "requests", REQ_B), {
        tenantId: TENANT_B,
        region: DAR,
      });
      await setDoc(doc(db, "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: HOUSE,
      });
      await setDoc(doc(db, "requestResponses", `${REQ}_${AGENT}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: AGENT,
        houseId: AGENT_HOUSE,
      });
    });
  });

  it("lets a legitimate owner offer notify the request tenant", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(OWNER), "notifications", "offer-owner"), offerFields())
    );
  });

  it("lets a legitimate agent offer notify the request tenant", async () => {
    await assertSucceeds(
      setDoc(
        doc(authedDb(AGENT), "notifications", "offer-agent"),
        offerFields({ houseId: AGENT_HOUSE })
      )
    );
  });

  it("denies an owner targeting an unrelated tenant", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-wrong-tenant"),
        offerFields({ userId: TENANT_B })
      )
    );
  });

  it("denies an owner using an unrelated requestId", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-wrong-req"),
        offerFields({ requestId: REQ_B, userId: TENANT_B })
      )
    );
  });

  it("denies an owner using an unrelated houseId", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-wrong-house"),
        offerFields({ houseId: OTHER_HOUSE })
      )
    );
  });

  it("denies writing listing contact fields onto a requestResponse", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER), "requestResponses", `${REQ_B}_${OWNER}`), {
        requestId: REQ_B,
        tenantId: TENANT_B,
        ownerId: OWNER,
        houseId: HOUSE,
        housePhone: "0712000000",
        houseWhatsApp: "0755000000",
      })
    );
  });

  it("denies adding listing contact fields to an existing requestResponse", async () => {
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "requestResponses", `${REQ}_${OWNER}`), {
        housePhone: "0712000000",
        houseWhatsApp: "0755000000",
      })
    );
    await assertSucceeds(
      updateDoc(doc(authedDb(OWNER), "requestResponses", `${REQ}_${OWNER}`), {
        status: "Viewed",
      })
    );
  });

  it("allows a status update on a historical offer that already has contact fields", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: HOUSE,
        housePhone: "0712000000",
        houseWhatsApp: "0755000000",
      });
    });
    await assertSucceeds(
      updateDoc(doc(authedDb(OWNER), "requestResponses", `${REQ}_${OWNER}`), {
        status: "Viewed",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "requestResponses", `${REQ}_${OWNER}`), {
        housePhone: "0712999999",
      })
    );
  });

  it("denies strangers reading a historical offer that still has listing contact fields", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: HOUSE,
        housePhone: "0712000000",
        houseWhatsApp: "0755000000",
        phone: "0712000000",
        whatsapp: "0755000000",
      });
    });
    await assertFails(
      getDoc(doc(authedDb(STRANGER), "requestResponses", `${REQ}_${OWNER}`))
    );
    await assertFails(
      getDoc(doc(authedDb(TENANT_B), "requestResponses", `${REQ}_${OWNER}`))
    );
    const tenantSnap = await assertSucceeds(
      getDoc(doc(authedDb(TENANT), "requestResponses", `${REQ}_${OWNER}`))
    );
    expect(tenantSnap.data().housePhone).toBe("0712000000");
  });

  it("denies an owner forging tenantId", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-forged-tenant"),
        offerFields({ userId: TENANT_B, requestId: REQ })
      )
    );
  });

  it("denies an agent using an unrelated house", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(AGENT), "notifications", "offer-agent-wrong-house"),
        offerFields({ houseId: HOUSE })
      )
    );
  });

  it("denies an agent forging ownerId on the offer", async () => {
    await assertFails(
      setDoc(doc(authedDb(AGENT), "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: HOUSE,
      })
    );
    await assertFails(
      setDoc(
        doc(authedDb(AGENT), "notifications", "offer-forged-owner"),
        offerFields({ houseId: HOUSE })
      )
    );
  });

  it("denies a tenant creating an offer notification as if they were the owner", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(TENANT), "notifications", "offer-as-owner"),
        offerFields()
      )
    );
  });

  it("denies targeting an arbitrary user", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-stranger"),
        offerFields({ userId: STRANGER })
      )
    );
  });

  it("denies a fake requestResponse", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requests", "req-no-offer"), {
        tenantId: TENANT,
        region: DAR,
      });
    });
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-fake-response"),
        offerFields({ requestId: "req-no-offer" })
      )
    );
  });

  it("denies a fake requestId", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-fake-req"),
        offerFields({ requestId: "does-not-exist" })
      )
    );
    await assertFails(
      setDoc(doc(authedDb(OWNER), "requestResponses", "does-not-exist_owner-a"), {
        requestId: "does-not-exist",
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: HOUSE,
      })
    );
  });

  it("denies a requestResponse bound to another house", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER,
        houseId: OTHER_HOUSE,
      });
    });
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-other-house-response"),
        offerFields()
      )
    );
  });

  it("denies a requestResponse belonging to another owner", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "requestResponses", `${REQ}_${OWNER}`), {
        requestId: REQ,
        tenantId: TENANT,
        ownerId: OWNER_B,
        houseId: HOUSE,
      });
    });
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-other-owner-response"),
        offerFields()
      )
    );
  });

  it("denies a suspended sender", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", OWNER), {
        uid: OWNER,
        role: "Mmiliki wa Nyumba",
        accountStatus: "suspended",
      });
    });
    await assertFails(
      setDoc(
        doc(authedDb(OWNER), "notifications", "offer-suspended"),
        offerFields()
      )
    );
  });

  it("denies an unverified sender", async () => {
    await assertFails(
      setDoc(
        doc(authedDb(OWNER, { email_verified: false }), "notifications", "offer-unverified"),
        offerFields()
      )
    );
  });
});

describe("houses ownerId protection", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("lets an agent create a pending house for themselves", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(AGENT), "houses", "h-agent"), {
        ...pendingHouse,
        ownerId: AGENT,
      })
    );
  });

  it("lets an owner create a pending house for themselves", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(OWNER), "houses", "h1"), pendingHouse)
    );
  });

  it("denies creating a house with public phone or WhatsApp", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h-phone"), {
        ...pendingHouse,
        phone: "0712000000",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h-whatsapp"), {
        ...pendingHouse,
        whatsapp: "0755000000",
      })
    );
  });

  it("denies creating a house with ownerEmail", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h-email"), {
        ...pendingHouse,
        ownerEmail: "owner@example.com",
      })
    );
  });

  it("does not expose ownerEmail on a newly created public listing", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h-public-new"), {
        ...approvedHouse,
      });
    });
    const snap = await assertSucceeds(
      getDoc(doc(guestDb(), "houses", "h-public-new"))
    );
    expect(snap.data().ownerEmail).toBeUndefined();
    expect("ownerEmail" in (snap.data() || {})).toBe(false);
    expect(snap.data().phone).toBeUndefined();
    expect(snap.data().whatsapp).toBeUndefined();
  });

  it("denies public get of an approved house that still has phone or WhatsApp", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h-legacy-phone"), {
        ...approvedHouse,
        phone: "0712000000",
        whatsapp: "0755000000",
      });
    });
    await assertFails(getDoc(doc(guestDb(), "houses", "h-legacy-phone")));
    await assertFails(getDoc(doc(authedDb(TENANT), "houses", "h-legacy-phone")));
    await assertFails(getDoc(doc(authedDb(OWNER_B), "houses", "h-legacy-phone")));
    const ownerSnap = await assertSucceeds(
      getDoc(doc(authedDb(OWNER), "houses", "h-legacy-phone"))
    );
    expect(ownerSnap.data().phone).toBe("0712000000");
    await assertSucceeds(getDoc(doc(adminDb(), "houses", "h-legacy-phone")));
  });

  it("denies creating a house with phoneNumber or contact aliases", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h-phone-number"), {
        ...pendingHouse,
        phoneNumber: "0712000000",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h-contact"), {
        ...pendingHouse,
        contact: "0712000000",
      })
    );
  });

  it("denies adding ownerEmail to an existing house", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        ownerEmail: "owner@example.com",
        ownerId: OWNER,
        moderationStatus: "pending",
      })
    );
  });

  it("denies creating an approved house", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER), "houses", "h1"), approvedHouse)
    );
  });

  it("denies adding phone or WhatsApp to an existing house", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        phone: "0712000000",
        ownerId: OWNER,
        moderationStatus: "pending",
      })
    );
    await assertSucceeds(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        price: 160000,
        ownerId: OWNER,
        moderationStatus: "pending",
      })
    );
  });

  it("lets an owner update their house when ownerId is unchanged", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertSucceeds(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        price: 150000,
        ownerId: OWNER,
        moderationStatus: "pending",
      })
    );
  });

  it("denies changing ownerId on update", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        ownerId: OWNER_B,
        moderationStatus: "pending",
      })
    );
  });

  it("denies another owner updating the house", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(authedDb(OWNER_B), "houses", "h1"), {
        price: 1,
        ownerId: OWNER,
        moderationStatus: "pending",
      })
    );
  });

  it("lets an admin change moderation fields without changing ownerId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertSucceeds(
      updateDoc(doc(adminDb(), "houses", "h1"), {
        ownerId: OWNER,
        moderationStatus: "approved",
      })
    );
  });

  it("denies an admin changing ownerId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(adminDb(), "houses", "h1"), {
        ownerId: ADMIN,
        moderationStatus: "approved",
      })
    );
  });

  it("denies a non-admin writing admin-only moderation review fields", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
    });
    await assertFails(
      updateDoc(doc(authedDb(OWNER), "houses", "h1"), {
        ownerId: OWNER,
        moderationStatus: "pending",
        moderationAdminNote: "secret",
      })
    );
  });

  it("lets the owner delete their house and denies others", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "h1"), pendingHouse);
      await setDoc(doc(db, "houses", "h2"), { ...pendingHouse, ownerId: OWNER });
    });
    await assertSucceeds(deleteDoc(doc(authedDb(OWNER), "houses", "h1")));
    await assertFails(deleteDoc(doc(authedDb(OWNER_B), "houses", "h2")));
  });
});

describe("reviews userId protection", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("lets a user create a review with their own userId", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "reviews", "r1"), {
        userId: TENANT,
        text: "Nice",
      })
    );
  });

  it("lets the author update their review without changing userId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "reviews", "r1"), { userId: TENANT, text: "Nice" });
    });
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "reviews", "r1"), {
        text: "Updated",
        userId: TENANT,
      })
    );
  });

  it("denies changing userId on update", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "reviews", "r1"), { userId: TENANT, text: "Nice" });
    });
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "reviews", "r1"), {
        userId: TENANT_B,
      })
    );
  });

  it("lets the author delete their review and denies others", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "reviews", "r1"), { userId: TENANT, text: "Nice" });
      await setDoc(doc(db, "reviews", "r2"), { userId: TENANT, text: "Nice" });
    });
    await assertSucceeds(deleteDoc(doc(authedDb(TENANT), "reviews", "r1")));
    await assertFails(deleteDoc(doc(authedDb(TENANT_B), "reviews", "r2")));
    await assertFails(
      updateDoc(doc(authedDb(TENANT_B), "reviews", "r2"), {
        text: "hack",
        userId: TENANT,
      })
    );
  });
});

describe("favorites and notifications", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("scopes favorites to the signed-in user", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "favorites", "f1"), {
        userId: TENANT,
        houseId: "h1",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "favorites", "f2"), {
        userId: TENANT_B,
        houseId: "h1",
      })
    );
    await seed(async (db) => {
      await setDoc(doc(db, "favorites", "f3"), { userId: TENANT, houseId: "h1" });
    });
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "favorites", "f3")));
    await assertFails(getDoc(doc(authedDb(TENANT_B), "favorites", "f3")));
    await assertFails(updateDoc(doc(authedDb(TENANT), "favorites", "f3"), { houseId: "h2" }));
    await assertSucceeds(deleteDoc(doc(authedDb(TENANT), "favorites", "f3")));
  });

  it("scopes notifications to the owner and keeps userId immutable", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "notifications", "n1"), {
        userId: TENANT,
        title: "Hi",
        message: "There",
        read: false,
      });
    });
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "notifications", "n1")));
    await assertFails(getDoc(doc(authedDb(TENANT_B), "notifications", "n1")));
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "notifications", "n1"), {
        read: true,
        userId: TENANT,
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "notifications", "n1"), {
        userId: TENANT_B,
      })
    );
    await assertSucceeds(deleteDoc(doc(authedDb(TENANT), "notifications", "n1")));
  });

  it("lets an owner read a userId-scoped broadcast that has no houseId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "notifications", "broadcast-owner"), {
        userId: OWNER,
        title: "PUJU announcement",
        message: "Hello owners",
        type: "info",
        read: false,
        source: "admin_broadcast",
        broadcastId: "b1",
      });
    });
    await assertSucceeds(
      getDoc(doc(authedDb(OWNER), "notifications", "broadcast-owner"))
    );
    const snap = await getDocs(
      query(
        collection(authedDb(OWNER), "notifications"),
        where("userId", "==", OWNER)
      )
    );
    expect(snap.docs.map((item) => item.id)).toContain("broadcast-owner");
    expect(
      snap.docs.find((item) => item.id === "broadcast-owner")?.data()?.houseId
    ).toBeUndefined();
    await assertFails(
      getDoc(doc(authedDb(TENANT), "notifications", "broadcast-owner"))
    );
    await assertFails(
      setDoc(doc(authedDb(OWNER), "notifications", "forged-broadcast"), {
        userId: TENANT,
        title: "fake",
        message: "no",
        source: "admin_broadcast",
      })
    );
  });

  it("lets a verified admin create a tenant in-app broadcast notification", async () => {
    const broadcastId = "b-tenant-test";
    const notificationId = broadcastNotificationDocId(broadcastId, TENANT);
    await assertSucceeds(
      setDoc(doc(adminDb(), "notifications", notificationId), {
        ...buildBroadcastNotificationFields({
          userId: TENANT,
          title: "Kipuju beta test notification — please ignore.",
          message: "Closed beta in-app broadcast check.",
          type: "important",
          broadcastId,
        }),
        createdAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      getDoc(doc(authedDb(TENANT), "notifications", notificationId))
    );
    await assertFails(
      getDoc(doc(authedDb(OWNER), "notifications", notificationId))
    );
    await assertFails(
      setDoc(
        doc(
          authedDb(TENANT),
          "notifications",
          broadcastNotificationDocId(broadcastId, OWNER)
        ),
        {
          ...buildBroadcastNotificationFields({
            userId: OWNER,
            title: "fake",
            message: "no",
            type: "important",
            broadcastId,
          }),
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "notifications", notificationId), {
        title: "Hacked title",
      })
    );
    await assertSucceeds(
      updateDoc(doc(adminDb(), "notifications", notificationId), {
        title: "Updated beta notice title",
        message: "Closed beta in-app broadcast check.",
        type: "warning",
      })
    );
    await assertFails(
      deleteDoc(doc(authedDb(OWNER), "notifications", notificationId))
    );
    await assertSucceeds(
      deleteDoc(doc(adminDb(), "notifications", notificationId))
    );
  });

  it("lets a verified admin read admin_broadcast notifications for cleanup without reading other users' private notifications", async () => {
    const broadcastId = "b-admin-read";
    const notificationId = broadcastNotificationDocId(broadcastId, TENANT);
    await seed(async (db) => {
      await setDoc(doc(db, "notifications", notificationId), {
        ...buildBroadcastNotificationFields({
          userId: TENANT,
          title: "Kipuju beta test notification — please ignore.",
          message: "Closed beta in-app broadcast check.",
          type: "important",
          broadcastId,
        }),
        createdAt: new Date(),
      });
      await setDoc(doc(db, "notifications", "n-private"), {
        userId: TENANT,
        title: "private",
        message: "not a broadcast",
      });
    });
    await assertSucceeds(getDoc(doc(adminDb(), "notifications", notificationId)));
    await assertFails(getDoc(doc(adminDb(), "notifications", "n-private")));
    await assertFails(getDocs(collection(adminDb(), "notifications")));
    const snap = await getDocs(
      query(
        collection(adminDb(), "notifications"),
        where("source", "==", "admin_broadcast"),
        where("broadcastId", "==", broadcastId)
      )
    );
    expect(snap.docs.map((item) => item.id)).toEqual([notificationId]);
    await assertFails(
      getDoc(doc(authedDb(OWNER), "notifications", notificationId))
    );
  });
});

describe("users, reports, conversations, cms", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("lets a user read their own user doc and denies reading another", async () => {
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "users", TENANT)));
    await assertFails(getDoc(doc(authedDb(TENANT), "users", TENANT_B)));
    await assertSucceeds(getDoc(doc(adminDb(), "users", TENANT)));
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), { role: "Dalali" })
    );
  });

  it("lets a user create their own report and denies listing all reports", async () => {
    const reportId = `house-1__${TENANT}`;
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "reports", reportId), {
        reporterId: TENANT,
        propertyId: "house-1",
        reason: "spam",
        status: "open",
      })
    );
    await assertFails(getDocs(collection(authedDb(TENANT), "reports")));
    await assertSucceeds(getDocs(collection(adminDb(), "reports")));
  });

  it("limits conversation and message access to participants", async () => {
    const conversationId = "house-1__owner-a__tenant-a";
    await seed(async (db) => {
      await setDoc(doc(db, "conversations", conversationId), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
      });
    });
    await assertSucceeds(
      getDoc(doc(authedDb(TENANT), "conversations", conversationId))
    );
    await assertFails(
      getDoc(doc(authedDb(STRANGER), "conversations", conversationId))
    );
    await assertFails(
      getDoc(doc(guestDb(), "conversations", conversationId))
    );
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "conversations", conversationId, "messages", "m1"), {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "Hello",
      })
    );
    await assertFails(
      updateDoc(
        doc(authedDb(TENANT), "conversations", conversationId, "messages", "m1"),
        {
          senderId: OWNER,
          receiverId: OWNER,
          houseId: "house-1",
        }
      )
    );
  });

  it("keeps owner-tenant and owner-agent chats separate for the same houseId", async () => {
    const tenantChat = "house-1__owner-a__tenant-a";
    const agentChat = "house-1__owner-a__agent__agent-a";
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "house-1"), {
        ...approvedHouse,
        ownerId: OWNER,
      });
      await setDoc(doc(db, "subscriptions", AGENT), activeEntitlement(AGENT));
    });
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "conversations", tenantChat), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertSucceeds(
      setDoc(doc(authedDb(AGENT), "conversations", agentChat), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
      })
    );
    await assertSucceeds(getDoc(doc(authedDb(OWNER), "conversations", agentChat)));
    await assertSucceeds(getDoc(doc(authedDb(AGENT), "conversations", agentChat)));
    await assertFails(getDoc(doc(authedDb(TENANT), "conversations", agentChat)));
    await assertFails(getDoc(doc(authedDb(AGENT), "conversations", tenantChat)));
    await assertFails(
      getDoc(doc(authedDb(STRANGER), "conversations", agentChat))
    );
    await assertSucceeds(
      setDoc(doc(authedDb(AGENT), "conversations", agentChat, "messages", "m-agent"), {
        senderId: AGENT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "Habari mwenye nyumba",
      })
    );
    await assertFails(
      getDoc(
        doc(authedDb(TENANT), "conversations", agentChat, "messages", "m-agent")
      )
    );
    await assertFails(getDoc(doc(authedDb(STRANGER), "conversations", tenantChat)));
    await assertFails(
      setDoc(doc(authedDb(STRANGER), "conversations", agentChat), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(AGENT), "conversations", tenantChat), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
  });

  it("allows public CMS reads and blocks draft/config writes for non-admins", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "home"), {
        heroEnabled: true,
        heroTitleEn: "Home",
        heroTitleSw: "Nyumbani",
        heroSubtitleEn: "Find a house",
        heroSubtitleSw: "Tafuta nyumba",
        featuredEnabled: true,
        latestEnabled: true,
        announcementEnabled: false,
        updatedAt: "2026-08-20",
        updatedBy: ADMIN,
      });
      await setDoc(doc(db, "appConfig", "homeDraft"), {
        heroEnabled: false,
        heroTitleEn: "Draft",
        heroTitleSw: "Rasimu",
        heroSubtitleEn: "x",
        heroSubtitleSw: "x",
        featuredEnabled: false,
        latestEnabled: false,
        announcementEnabled: false,
        updatedAt: "2026-08-20",
        updatedBy: ADMIN,
      });
      await setDoc(doc(db, "advertisements", "ad1"), {
        titleEn: "Ad",
        titleSw: "Tangazo",
        descriptionEn: "Hello",
        descriptionSw: "Habari",
        imageUrl: "https://example.com/ad.jpg",
        buttonTextEn: "Go",
        buttonTextSw: "Nenda",
        targetUrl: "https://example.com",
        enabled: true,
        priority: 1,
        placement: "home_banner",
        createdBy: ADMIN,
      });
    });
    await assertSucceeds(getDoc(doc(guestDb(), "appConfig", "home")));
    await assertFails(getDoc(doc(guestDb(), "appConfig", "homeDraft")));
    await assertSucceeds(getDoc(doc(guestDb(), "advertisements", "ad1")));
    await assertFails(
      setDoc(doc(authedDb(TENANT), "appConfig", "home"), {
        heroEnabled: true,
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "advertisements", "ad1"), { enabled: false })
    );
  });
});

describe("page appearance", () => {
  const validAppearance = (updatedBy = ADMIN) => ({
    enabled: true,
    imageUrl: "https://res.cloudinary.com/demo/image/upload/hero.jpg",
    overlay: 60,
    title: "Find Your Perfect Home",
    subtitle: "Discover trusted properties on PUJU",
    updatedAt: new Date(),
    updatedBy,
  });

  beforeEach(async () => {
    await seedUsers();
  });

  it("lets an admin read appearance settings", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "home"), validAppearance());
    const snap = await getDoc(doc(adminDb(), "pageAppearance", "home"));
    expect(snap.exists()).toBe(true);
    expect(snap.data().imageUrl).toContain("cloudinary");
  });

  it("lets an admin update appearance settings", async () => {
    await assertSucceeds(
      setDoc(doc(adminDb(), "pageAppearance", "home"), validAppearance())
    );
    await assertSucceeds(
      updateDoc(doc(adminDb(), "pageAppearance", "home"), {
        overlay: 40,
        updatedAt: new Date(),
        updatedBy: ADMIN,
      })
    );
  });

  it("lets guests read public appearance documents", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "login"), validAppearance());
    const snap = await getDoc(doc(guestDb(), "pageAppearance", "login"));
    expect(snap.exists()).toBe(true);
  });

  it("rejects appearance updates from a signed-in user without the admin claim", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "home"), validAppearance());
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "pageAppearance", "home"), {
        overlay: 10,
        updatedAt: new Date(),
        updatedBy: TENANT,
      })
    );
  });

  it("rejects appearance updates from a tenant", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "browse"), validAppearance());
    await assertFails(
      setDoc(doc(authedDb(TENANT), "pageAppearance", "browse"), validAppearance(TENANT))
    );
  });

  it("rejects appearance updates from an owner", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "owner"), validAppearance());
    await assertFails(
      setDoc(doc(authedDb(OWNER), "pageAppearance", "owner"), validAppearance(OWNER))
    );
  });

  it("rejects appearance updates from an agent", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "agent"), validAppearance());
    await assertFails(
      setDoc(doc(authedDb(AGENT), "pageAppearance", "agent"), validAppearance(AGENT))
    );
  });

  it("rejects invalid image URLs", async () => {
    await assertFails(
      setDoc(doc(adminDb(), "pageAppearance", "home"), {
        ...validAppearance(),
        imageUrl: "javascript:alert(1)",
      })
    );
    await assertFails(
      setDoc(doc(adminDb(), "pageAppearance", "home"), {
        ...validAppearance(),
        imageUrl: "http://example.com/insecure.jpg",
      })
    );
  });

  it("rejects overlay values outside 0-100", async () => {
    await assertFails(
      setDoc(doc(adminDb(), "pageAppearance", "home"), {
        ...validAppearance(),
        overlay: 140,
      })
    );
  });

  it("does not treat a Firestore admin role as permission to write appearance", async () => {
    const fakeAdmin = "firestore-role-admin";
    await seed(async (db) => {
      await setDoc(doc(db, "users", fakeAdmin), {
        uid: fakeAdmin,
        role: "admin",
        accountStatus: "active",
      });
    });
    await setDoc(doc(adminDb(), "pageAppearance", "home"), validAppearance());
    await assertFails(
      setDoc(
        doc(authedDb(fakeAdmin), "pageAppearance", "home"),
        validAppearance(fakeAdmin)
      )
    );
  });

  it("rejects unknown page IDs", async () => {
    await assertFails(
      setDoc(doc(adminDb(), "pageAppearance", "hack"), validAppearance())
    );
  });

  it("rejects list from non-admins and delete of appearance docs", async () => {
    await setDoc(doc(adminDb(), "pageAppearance", "about"), validAppearance());
    await assertFails(getDocs(query(collection(authedDb(TENANT), "pageAppearance"))));
    await assertSucceeds(getDocs(query(collection(adminDb(), "pageAppearance"))));
    await assertFails(deleteDoc(doc(adminDb(), "pageAppearance", "about")));
  });
});

describe("privilege escalation, isolation, and backend-only admin writes", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("prevents a user from granting themselves admin or changing locked fields", async () => {
    const fresh = "fresh-user";
    await assertFails(
      setDoc(doc(authedDb(fresh), "users", fresh), {
        uid: fresh,
        role: "admin",
        accountStatus: "active",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(fresh), "users", fresh), {
        uid: fresh,
        role: "moderator",
        accountStatus: "active",
      })
    );
    await assertSucceeds(
      setDoc(doc(authedDb(fresh), "users", fresh), {
        uid: fresh,
        role: "Mpangaji",
        accountStatus: "active",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(fresh), "users", fresh), { role: "Dalali" })
    );
    await assertFails(
      setDoc(doc(authedDb(fresh), "userPublic", fresh), {
        uid: fresh,
        fullName: "Fresh",
        role: "admin",
        photo: "",
      })
    );
  });

  it("prevents a user from creating another user's profile", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "users", TENANT_B), {
        uid: TENANT_B,
        role: "Mpangaji",
        accountStatus: "active",
      })
    );
  });

  it("keeps accountStatus admin-claim client writes closed", async () => {
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        accountStatus: "suspended",
      })
    );
    await assertFails(
      updateDoc(doc(adminDb(), "users", TENANT), {
        accountStatus: "suspended",
        accountStatusReason: "spam",
        suspendedAt: new Date(),
        suspendedBy: ADMIN,
        statusUpdatedAt: new Date(),
      })
    );
  });

  it("blocks forged broadcasts, audit logs, and privileged activity from clients", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "broadcasts", "b1"), {
        title: "hack",
        message: "no",
        adminUid: TENANT,
      })
    );
    await assertFails(
      setDoc(doc(adminDb(), "broadcasts", "b1"), {
        title: "from client",
        message: "no",
        adminUid: ADMIN,
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb(), "broadcasts", "b-ok"), {
        ...buildInAppBroadcastHistoryFields({
          adminUid: ADMIN,
          title: "Kipuju beta test notification — please ignore.",
          message: "Closed beta in-app broadcast check.",
          type: "important",
          recipient: "tenant",
          inAppCount: 1,
        }),
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(adminDb(), "broadcasts", "b-ok"), { title: "changed" })
    );
    await assertSucceeds(
      updateDoc(doc(adminDb(), "broadcasts", "b-ok"), {
        title: "Updated beta notice title",
        message: "Closed beta in-app broadcast check.",
        type: "warning",
        updatedAt: serverTimestamp(),
        updatedBy: ADMIN,
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "broadcasts", "b-ok"), {
        title: "Hacked beta notice title",
        message: "Closed beta in-app broadcast check.",
        type: "warning",
        updatedAt: serverTimestamp(),
        updatedBy: TENANT,
      })
    );
    await assertFails(deleteDoc(doc(authedDb(TENANT), "broadcasts", "b-ok")));
    await assertSucceeds(deleteDoc(doc(adminDb(), "broadcasts", "b-ok")));
    await assertFails(
      setDoc(
        doc(authedDb(ADMIN, { admin: true, email_verified: false }), "broadcasts", "b-uv"),
        {
          ...buildInAppBroadcastHistoryFields({
            adminUid: ADMIN,
            title: "Kipuju beta test notification — please ignore.",
            message: "Closed beta in-app broadcast check.",
            type: "important",
            recipient: "tenant",
            inAppCount: 1,
          }),
          createdAt: serverTimestamp(),
        }
      )
    );
    await assertFails(
      setDoc(doc(adminDb(), "adminAudit", "a1"), {
        adminUid: ADMIN,
        action: "BROADCAST_SENT",
      })
    );
    await assertFails(
      setDoc(doc(adminDb(), "adminActivity", "act1"), {
        adminUid: ADMIN,
        action: "USER_SUSPENDED",
        targetUserId: TENANT,
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb(), "adminActivity", "act2"), {
        adminUid: ADMIN,
        action: "USER_VIEWED",
        targetUserId: TENANT,
      })
    );
    await assertFails(getDoc(doc(authedDb(TENANT), "adminAudit", "a1")));
    await assertFails(getDocs(collection(authedDb(TENANT), "broadcasts")));
    await seed(async (db) => {
      await setDoc(doc(db, "broadcasts", "seeded"), {
        title: "Hello",
        message: "There",
        adminUid: ADMIN,
      });
    });
    await assertSucceeds(getDoc(doc(adminDb(), "broadcasts", "seeded")));
  });

  it("prevents reading or writing another user's private data", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "notifications", "n-private"), {
        userId: TENANT,
        title: "Secret",
        message: "Private",
        read: false,
      });
      await setDoc(doc(db, "favorites", "f-private"), {
        userId: TENANT,
        houseId: "h1",
      });
    });
    await assertFails(getDoc(doc(authedDb(TENANT_B), "users", TENANT)));
    await assertFails(getDoc(doc(authedDb(TENANT_B), "notifications", "n-private")));
    await assertFails(getDoc(doc(authedDb(TENANT_B), "favorites", "f-private")));
    await assertFails(
      setDoc(doc(authedDb(TENANT_B), "notifications", "n-fake"), {
        userId: TENANT,
        title: "spoof",
        message: "no",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT_B), "users", TENANT), { fullName: "Hacked" })
    );
  });

  it("blocks a suspended user from protected writes", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", TENANT), {
        uid: TENANT,
        role: "Mpangaji",
        accountStatus: "suspended",
      });
    });
    await assertFails(
      setDoc(doc(authedDb(TENANT), "requests", "blocked-req"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "reviews", "blocked-review"), {
        userId: TENANT,
        text: "no",
      })
    );
  });

  it("lets an active user update allowed profile fields", async () => {
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        fullName: "Amina",
        phone: "0712000000",
        region: "Arusha",
        language: "sw",
        activeSessionId: "session-1",
      })
    );
  });

  it("blocks a suspended user from updating profile fields", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", TENANT), {
        uid: TENANT,
        role: "Mpangaji",
        accountStatus: "suspended",
        fullName: "Blocked",
      });
    });
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        fullName: "Still here",
        phone: "0712999999",
        language: "en",
        activeSessionId: "session-bypass",
      })
    );
  });

  it("blocks a suspended user from clearing accountStatus", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", TENANT), {
        uid: TENANT,
        role: "Mpangaji",
        accountStatus: "suspended",
        suspensionReason: "spam",
      });
    });
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        accountStatus: "active",
        suspensionReason: "",
        suspendedAt: null,
        suspendedBy: null,
      })
    );
  });

  it("lets the trusted backend change accountStatus while client admins cannot", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", TENANT), {
        uid: TENANT,
        role: "Mpangaji",
        accountStatus: "suspended",
        fullName: "Blocked",
        suspensionReason: "spam",
        suspendedBy: ADMIN,
      });
    });
    await assertFails(
      updateDoc(doc(adminDb(), "users", TENANT), {
        accountStatus: "active",
        fullName: "Blocked",
      })
    );
    await assertSucceeds(getDoc(doc(adminDb(), "users", TENANT)));
    await assertSucceeds(getDocs(collection(adminDb(), "users")));
    await seed(async (db) => {
      await setDoc(
        doc(db, "users", TENANT),
        {
          uid: TENANT,
          role: "Mpangaji",
          accountStatus: "active",
          fullName: "Blocked",
          suspensionReason: "",
          suspendedBy: null,
        },
        { merge: true }
      );
    });
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        fullName: "Restored",
      })
    );
  });

  it("prevents a user from modifying another user's profile", async () => {
    await assertFails(
      updateDoc(doc(authedDb(TENANT_B), "users", TENANT), {
        fullName: "Hacked",
        phone: "0700000000",
        region: "Mbeya",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT_B), {
        language: "sw",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "users", TENANT_B), {
        latestListingsSeenAt: new Date(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "users", TENANT), {
        latestListingsSeenAt: new Date(),
      })
    );
  });
});

describe("email verification rules", () => {
  beforeEach(async () => {
    await seedUsers();
  });

  it("lets an unverified user create a product-role profile but not application data", async () => {
    const uid = "unverified-user";
    const unverified = authedDb(uid, { email_verified: false });
    await assertSucceeds(
      setDoc(doc(unverified, "users", uid), {
        uid,
        role: "Mpangaji",
        accountStatus: "active",
      })
    );
    await assertFails(
      setDoc(doc(unverified, "requests", "uv-req"), {
        tenantId: uid,
        region: "Dar es Salaam",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(OWNER, { email_verified: false }), "houses", "uv-house"), {
        ...pendingHouse,
        ownerId: OWNER,
      })
    );
    await assertFails(
      setDoc(
        doc(
          authedDb(TENANT, { email_verified: false }),
          "conversations",
          "house-1__owner-a__tenant-a"
        ),
        {
          houseId: "house-1",
          ownerId: OWNER,
          tenantId: TENANT,
          agentId: "",
          participantType: "tenant",
        }
      )
    );
  });

  it("lets a verified tenant create a request", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "requests", "verified-req"), {
        tenantId: TENANT,
        region: "Dar es Salaam",
      })
    );
  });

  it("lets an unverified user update session fields but not identity fields", async () => {
    const unverifiedTenant = authedDb(TENANT, { email_verified: false });
    await assertSucceeds(
      updateDoc(doc(unverifiedTenant, "users", TENANT), {
        language: "en",
        activeSessionId: "s-uv",
        online: true,
        lastSeen: new Date(),
        latestListingsSeenAt: new Date(),
      })
    );
    await assertFails(
      updateDoc(doc(unverifiedTenant, "users", TENANT), {
        fullName: "Takeover",
      })
    );
  });

  it("blocks unverified admin claims from privileged writes", async () => {
    const unverifiedAdmin = authedDb(ADMIN, {
      admin: true,
      email_verified: false,
    });
    await assertFails(
      setDoc(doc(unverifiedAdmin, "adminActivity", "a-unverified"), {
        adminUid: ADMIN,
        action: "USER_VIEWED",
        targetUserId: TENANT,
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb(), "adminActivity", "a-verified"), {
        adminUid: ADMIN,
        action: "USER_VIEWED",
        targetUserId: TENANT,
      })
    );
  });
});

describe("conversation identity and message update rules", () => {
  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "house-1"), {
        ...approvedHouse,
        ownerId: OWNER,
      });
    });
  });

  it("allows canonical tenant and agent conversation ids", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "subscriptions", AGENT), activeEntitlement(AGENT));
    });
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "conversations", "house-1__owner-a__tenant-a"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
        createdAt: "t0",
        lastMessageTime: "t0",
      })
    );
    await assertSucceeds(
      setDoc(doc(authedDb(AGENT), "conversations", "house-1__owner-a__agent__agent-a"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
        createdAt: "t0",
        lastMessageTime: "t0",
      })
    );
  });

  it("denies random ids, tenant-marker ids, mismatched uids, mixed counterparties, and wrong house owners", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "random-id"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "house-1__owner-a__tenant__tenant-a"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "house-1__owner-a__tenant-b"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "house-1__owner-a__tenant-a"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: AGENT,
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "house-1__owner-b__tenant-a"), {
        houseId: "house-1",
        ownerId: OWNER_B,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
  });

  it("lets the receiver mark read and deletedFor but not change content or identity", async () => {
    const conversationId = "house-1__owner-a__tenant-a";
    await seed(async (db) => {
      await setDoc(doc(db, "conversations", conversationId), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      });
      await setDoc(doc(db, "conversations", conversationId, "messages", "m1"), {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "Hello",
        imageUrl: "https://example.com/a.jpg",
        createdAt: "t0",
        read: false,
        deletedFor: [],
      });
    });

    const messageRef = (uid) =>
      doc(authedDb(uid), "conversations", conversationId, "messages", "m1");

    await assertSucceeds(updateDoc(messageRef(OWNER), { read: true }));
    await assertSucceeds(updateDoc(messageRef(OWNER), { deletedFor: [OWNER] }));
    await assertFails(updateDoc(messageRef(OWNER), { text: "hacked" }));
    await assertFails(
      updateDoc(messageRef(OWNER), { imageUrl: "https://evil.example/x.jpg" })
    );
    await assertFails(updateDoc(messageRef(OWNER), { senderId: OWNER }));
    await assertFails(updateDoc(messageRef(OWNER), { receiverId: TENANT }));
    await assertFails(updateDoc(messageRef(OWNER), { houseId: "other" }));
  });

  it("does not let houseId alone grant conversation access", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "conversations", "house-1"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      });
    });

    await assertFails(getDoc(doc(authedDb(STRANGER), "conversations", "house-1")));
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "conversations", "house-1")));
    await assertSucceeds(getDoc(doc(authedDb(OWNER), "conversations", "house-1")));
    await assertFails(
      setDoc(doc(authedDb(STRANGER), "conversations", "house-1"), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: STRANGER,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", "new-legacy-house"), {
        houseId: "new-legacy-house",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      })
    );
  });
});

describe("29-conversation isolation gold", () => {
  it("keeps 29 independent conversations with no message cross-talk", async () => {
    const contacts = goldContactList();
    const threads = goldConversations();
    expect(threads).toHaveLength(29);
    expect(new Set(threads.map((item) => item.conversationId)).size).toBe(29);

    await seed(async (db) => {
      await setDoc(doc(db, "users", GOLD_OWNER_ID), {
        uid: GOLD_OWNER_ID,
        role: "Mmiliki wa Nyumba",
        accountStatus: "active",
      });
      for (const contact of contacts) {
        await setDoc(doc(db, "users", contact.uid), {
          uid: contact.uid,
          role: contact.role,
          accountStatus: "active",
        });
        if (contact.role === "Mmiliki wa Nyumba" || contact.role === "Dalali") {
          await setDoc(
            doc(db, "subscriptions", contact.uid),
            activeEntitlement(contact.uid)
          );
        }
      }
      await setDoc(doc(db, "houses", GOLD_HOUSE_ID), {
        ...approvedHouse,
        ownerId: GOLD_OWNER_ID,
      });
    });

    for (const thread of threads) {
      const counterpartyDb = authedDb(thread.tenantId || thread.agentId);
      await assertSucceeds(
        setDoc(doc(counterpartyDb, "conversations", thread.conversationId), {
          houseId: thread.houseId,
          ownerId: thread.ownerId,
          tenantId: thread.tenantId,
          agentId: thread.agentId,
          participantType: thread.participantType,
          createdAt: "t0",
          lastMessageTime: "t0",
        })
      );
      await assertSucceeds(
        setDoc(
          doc(
            counterpartyDb,
            "conversations",
            thread.conversationId,
            "messages",
            "gold"
          ),
          {
            senderId: thread.tenantId || thread.agentId,
            receiverId: GOLD_OWNER_ID,
            houseId: GOLD_HOUSE_ID,
            text: thread.uniqueMessage,
          }
        )
      );
    }

    const ownerDb = authedDb(GOLD_OWNER_ID);
    const stranger = authedDb(STRANGER);
    await seedUsers();

    for (const thread of threads) {
      const messageSnap = await getDoc(
        doc(ownerDb, "conversations", thread.conversationId, "messages", "gold")
      );
      expect(messageSnap.exists()).toBe(true);
      expect(messageSnap.data().text).toBe(thread.uniqueMessage);

      await assertFails(
        getDoc(doc(stranger, "conversations", thread.conversationId))
      );
      await assertFails(
        getDoc(
          doc(stranger, "conversations", thread.conversationId, "messages", "gold")
        )
      );
    }

    const tenantOne = threads.find((item) => item.tenantId === "T1");
    const tenantTwo = threads.find((item) => item.tenantId === "T2");
    const agentOne = threads.find((item) => item.agentId === "A1");

    await assertFails(
      getDoc(doc(authedDb("T2"), "conversations", tenantOne.conversationId))
    );
    await assertFails(
      getDoc(
        doc(authedDb("T2"), "conversations", tenantOne.conversationId, "messages", "gold")
      )
    );
    await assertFails(
      getDoc(doc(authedDb("T1"), "conversations", tenantTwo.conversationId, "messages", "gold"))
    );
    await assertFails(
      getDoc(doc(authedDb("T1"), "conversations", agentOne.conversationId))
    );
    await assertFails(getDoc(doc(authedDb("T1"), "conversations", GOLD_HOUSE_ID)));
  }, 60000);
});

describe("chat message notifications", () => {
  const conversationId = "house-1__owner-a__tenant-a";
  const agentConversationId = "house-1__owner-a__agent__agent-a";

  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "house-1"), {
        ...approvedHouse,
        ownerId: OWNER,
      });
      await setDoc(doc(db, "conversations", conversationId), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
        participantType: "tenant",
      });
      await setDoc(doc(db, "conversations", agentConversationId), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
      });
    });
  });

  async function writeNotificationFromHandler(params) {
    return handleChatMessageCreated({
      getUser: async () => ({ accountStatus: "active", fullName: "Sender" }),
      createNotification: async (id, fields) => {
        await seed(async (db) => {
          const existing = await getDoc(doc(db, "notifications", id));
          if (existing.exists()) {
            const error = new Error("already exists");
            error.code = 6;
            throw error;
          }
          await setDoc(doc(db, "notifications", id), fields);
        });
        return true;
      },
      serverTimestamp: () => new Date("2026-01-01T00:00:00.000Z"),
      ...params,
    });
  }

  it("notifies only the receiver when A sends to B and is idempotent", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(TENANT), "conversations", conversationId, "messages", "m-chat"), {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "Habari",
      })
    );

    const payload = {
      conversationId,
      messageId: "m-chat",
      message: {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "Habari",
      },
      getConversation: async () => ({
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
      }),
    };

    const first = await writeNotificationFromHandler(payload);
    const second = await writeNotificationFromHandler(payload);

    expect(first).toMatchObject({
      ok: true,
      duplicate: false,
      receiverId: OWNER,
    });
    expect(second).toMatchObject({
      ok: true,
      duplicate: true,
      notificationId: first.notificationId,
    });

    await assertSucceeds(
      getDoc(doc(authedDb(OWNER), "notifications", first.notificationId))
    );
    await assertFails(
      getDoc(doc(authedDb(TENANT), "notifications", first.notificationId))
    );
    await assertFails(
      getDoc(doc(authedDb(TENANT_B), "notifications", first.notificationId))
    );
    await assertFails(
      getDoc(doc(authedDb(STRANGER), "notifications", first.notificationId))
    );

    const ownerInbox = await getDocs(
      query(
        collection(authedDb(OWNER), "notifications"),
        where("userId", "==", OWNER)
      )
    );
    const chatNotes = ownerInbox.docs.filter(
      (item) => item.data().source === "chat_message"
    );
    expect(chatNotes).toHaveLength(1);
    expect(chatNotes[0].data()).toMatchObject({
      userId: OWNER,
      conversationId,
      houseId: "house-1",
      senderId: TENANT,
    });
  });

  it("does not let A create a chat notification for C", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "notifications", "chat_for_c"), {
        userId: TENANT_B,
        conversationId,
        houseId: "house-1",
        senderId: TENANT,
        source: "chat_message",
        type: "chat",
        title: "fake",
        message: "no",
        read: false,
      })
    );
  });

  it("does not let T1 create a notification pretending to be O1", async () => {
    await assertFails(
      setDoc(doc(authedDb(TENANT), "notifications", "chat_as_owner"), {
        userId: OWNER,
        conversationId,
        houseId: "house-1",
        senderId: TENANT,
        source: "chat_message",
        type: "chat",
        title: "fake",
        message: "no",
        read: false,
      })
    );
  });

  it("does not let an agent target an unrelated user", async () => {
    await assertFails(
      setDoc(doc(authedDb(AGENT), "notifications", "chat_agent_stranger"), {
        userId: TENANT_B,
        conversationId: agentConversationId,
        houseId: "house-1",
        senderId: AGENT,
        source: "chat_message",
        type: "chat",
        title: "fake",
        message: "no",
        read: false,
      })
    );

    const rejected = await writeNotificationFromHandler({
      conversationId: agentConversationId,
      messageId: "m-agent",
      message: {
        senderId: AGENT,
        receiverId: TENANT_B,
        houseId: "house-1",
        text: "hi",
      },
      getConversation: async () => ({
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
      }),
    });
    expect(rejected).toEqual({ ok: false, reason: "fake_receiver" });
  });

  it("requires the notification conversation and house to belong to the recipient", async () => {
    const otherHouse = await writeNotificationFromHandler({
      conversationId,
      messageId: "m-wrong-house",
      message: {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "other-house",
        text: "hi",
      },
      getConversation: async () => ({
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT,
        agentId: "",
      }),
    });
    expect(otherHouse).toEqual({ ok: false, reason: "house_mismatch" });

    const otherThread = await writeNotificationFromHandler({
      conversationId: agentConversationId,
      messageId: "m-wrong-thread",
      message: {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "hi",
      },
      getConversation: async () => ({
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
      }),
    });
    expect(otherThread).toEqual({ ok: false, reason: "sender_not_participant" });
  });

  it("follows existing account rules for unverified and suspended users", async () => {
    await assertFails(
      setDoc(
        doc(
          authedDb(TENANT, { email_verified: false }),
          "conversations",
          conversationId,
          "messages",
          "m-unverified"
        ),
        {
          senderId: TENANT,
          receiverId: OWNER,
          houseId: "house-1",
          text: "no",
        }
      )
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT, { email_verified: false }), "notifications", "n-uv"), {
        userId: OWNER,
        source: "chat_message",
        title: "no",
        message: "no",
      })
    );

    await seed(async (db) => {
      await setDoc(doc(db, "users", TENANT), {
        uid: TENANT,
        role: "Mpangaji",
        accountStatus: "suspended",
      });
    });
    await assertFails(
      setDoc(doc(authedDb(TENANT), "conversations", conversationId, "messages", "m-sus"), {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "house-1",
        text: "no",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "notifications", "n-sus"), {
        userId: OWNER,
        source: "chat_message",
        title: "no",
        message: "no",
      })
    );
  });
});

describe("chat message create shape from Chat.jsx", () => {
  const tenantConversationId = "house-1__owner-a__tenant-a";
  const agentConversationId = "house-1__owner-a__agent__agent-a";
  const otherTenantConversationId = "house-1__owner-a__tenant-b";
  const legacyConversationId = "house-1";

  function currentSchemaTenant() {
    return {
      houseId: "house-1",
      ownerId: OWNER,
      tenantId: TENANT,
      agentId: "",
      participantType: "tenant",
    };
  }

  function currentSchemaAgent() {
    return {
      houseId: "house-1",
      ownerId: OWNER,
      tenantId: "",
      agentId: AGENT,
      participantType: "agent",
    };
  }

  function olderSchemaTenant() {
    return {
      houseId: "house-1",
      ownerId: OWNER,
      tenantId: TENANT,
    };
  }

  function clientMessage({ senderId, receiverId, houseId = "house-1", text = "Habari", imageUrl = "" }) {
    return buildChatOutgoingMessage({
      text,
      imageUrl,
      senderId,
      receiverId,
      houseId,
      createdAt: serverTimestamp(),
    });
  }

  async function addClientMessage(uid, conversationId, fields) {
    return addDoc(
      collection(authedDb(uid), "conversations", conversationId, "messages"),
      clientMessage(fields)
    );
  }

  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "house-1"), {
        ...approvedHouse,
        ownerId: OWNER,
      });
      await setDoc(doc(db, "conversations", tenantConversationId), currentSchemaTenant());
      await setDoc(doc(db, "conversations", agentConversationId), currentSchemaAgent());
      await setDoc(doc(db, "conversations", otherTenantConversationId), {
        houseId: "house-1",
        ownerId: OWNER,
        tenantId: TENANT_B,
        agentId: "",
        participantType: "tenant",
      });
      await setDoc(doc(db, "conversations", legacyConversationId), olderSchemaTenant());
    });
  });

  it("A: lets a verified tenant send a text message to the owner", async () => {
    await assertSucceeds(
      addClientMessage(TENANT, tenantConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
      })
    );
  });

  it("B: lets a verified owner send a text message to the tenant", async () => {
    await assertSucceeds(
      addClientMessage(OWNER, tenantConversationId, {
        senderId: OWNER,
        receiverId: TENANT,
      })
    );
  });

  it("C: lets a verified agent and owner message each other", async () => {
    await assertSucceeds(
      addClientMessage(AGENT, agentConversationId, {
        senderId: AGENT,
        receiverId: OWNER,
      })
    );
    await assertSucceeds(
      addClientMessage(OWNER, agentConversationId, {
        senderId: OWNER,
        receiverId: AGENT,
        text: "",
        imageUrl: "https://example.com/chat.jpg",
      })
    );
  });

  it("D: lets a participant send on a current-schema conversation after the Chat.jsx merge", async () => {
    await assertSucceeds(
      setDoc(
        doc(authedDb(TENANT), "conversations", tenantConversationId),
        {
          ...currentSchemaTenant(),
          houseTitle: "House",
          ownerName: "Owner",
          tenantName: "Tenant",
          typingBy: "",
        },
        { merge: true }
      )
    );
    await assertSucceeds(
      addClientMessage(TENANT, tenantConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
      })
    );
    await assertSucceeds(
      updateDoc(doc(authedDb(TENANT), "conversations", tenantConversationId), {
        lastMessage: "Habari",
        lastMessageTime: serverTimestamp(),
      })
    );
  });

  it("E: lets a participant send on an older-schema conversation missing agentId and participantType", async () => {
    await assertSucceeds(
      addClientMessage(TENANT, legacyConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
      })
    );
    await assertSucceeds(
      addClientMessage(OWNER, legacyConversationId, {
        senderId: OWNER,
        receiverId: TENANT,
      })
    );
  });

  it("F: denies a stranger", async () => {
    await assertFails(
      addClientMessage(STRANGER, tenantConversationId, {
        senderId: STRANGER,
        receiverId: OWNER,
      })
    );
  });

  it("G: denies a non-participant from another thread", async () => {
    await assertFails(
      addClientMessage(TENANT_B, tenantConversationId, {
        senderId: TENANT_B,
        receiverId: OWNER,
      })
    );
    await assertFails(
      addClientMessage(TENANT, agentConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
      })
    );
  });

  it("H: denies an unverified user when email verification is required", async () => {
    await assertFails(
      addDoc(
        collection(
          authedDb(TENANT, { email_verified: false }),
          "conversations",
          tenantConversationId,
          "messages"
        ),
        clientMessage({ senderId: TENANT, receiverId: OWNER })
      )
    );
  });

  it("I: denies a forged senderId", async () => {
    await assertFails(
      addClientMessage(TENANT, tenantConversationId, {
        senderId: OWNER,
        receiverId: TENANT,
      })
    );
  });

  it("J: denies a forged receiverId", async () => {
    await assertFails(
      addClientMessage(TENANT, tenantConversationId, {
        senderId: TENANT,
        receiverId: STRANGER,
      })
    );
    await assertFails(
      addClientMessage(OWNER, tenantConversationId, {
        senderId: OWNER,
        receiverId: AGENT,
      })
    );
  });

  it("K: denies a forged conversationId path", async () => {
    await assertFails(
      addClientMessage(TENANT, otherTenantConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
      })
    );
    await assertFails(
      addClientMessage(OWNER, agentConversationId, {
        senderId: OWNER,
        receiverId: TENANT,
      })
    );
  });

  it("rejects a houseId that does not match the conversation document", async () => {
    await assertFails(
      addClientMessage(TENANT, tenantConversationId, {
        senderId: TENANT,
        receiverId: OWNER,
        houseId: "other-house",
      })
    );
  });
});

describe("payment foundation rules", () => {
  const paymentSettings = {
    systemEnabled: true,
    enforcementEnabled: false,
    acceptingPayments: false,
    monthlyPrice: 5000,
    currency: "TZS",
    periodDays: 30,
    provider: "none",
  };

  beforeEach(async () => {
    await seedUsers();
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "paymentSettings"), paymentSettings);
      await setDoc(doc(db, "houses", "pay-house"), {
        ...approvedHouse,
      });
      await setDoc(doc(db, "listingContacts", "pay-house"), {
        phone: "0712000000",
        whatsapp: "0712000000",
      });
      await setDoc(doc(db, "subscriptions", TENANT), {
        tenantId: TENANT,
        plan: "tenant_monthly",
        status: "ACTIVE",
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)),
        paymentId: "pay-own",
      });
      await setDoc(doc(db, "subscriptions", TENANT_B), {
        tenantId: TENANT_B,
        plan: "tenant_monthly",
        status: "EXPIRED",
        expiresAt: Timestamp.fromDate(new Date(Date.now() - 24 * 60 * 60 * 1000)),
      });
      await setDoc(doc(db, "payments", "pay-own"), {
        paymentId: "pay-own",
        tenantId: TENANT,
        amount: 5000,
        status: "PENDING",
      });
      await setDoc(doc(db, "payments", "pay-other"), {
        paymentId: "pay-other",
        tenantId: TENANT_B,
        amount: 5000,
        status: "SUCCESS",
      });
    });
  });

  it("lets anyone read payment settings and denies all client writes", async () => {
    await assertSucceeds(getDoc(doc(guestDb(), "appConfig", "paymentSettings")));
    await assertFails(
      setDoc(doc(authedDb(TENANT), "appConfig", "paymentSettings"), {
        ...paymentSettings,
        monthlyPrice: 1,
      })
    );
    await assertFails(
      updateDoc(doc(adminDb(), "appConfig", "paymentSettings"), {
        monthlyPrice: 1,
      })
    );
  });

  it("lets a tenant read only their own subscription and never write it", async () => {
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "subscriptions", TENANT)));
    await assertFails(getDoc(doc(authedDb(TENANT), "subscriptions", TENANT_B)));
    await assertSucceeds(getDoc(doc(adminDb(), "subscriptions", TENANT)));
    await assertFails(
      setDoc(doc(authedDb(TENANT), "subscriptions", TENANT), {
        tenantId: TENANT,
        status: "ACTIVE",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "subscriptions", TENANT), {
        status: "ACTIVE",
      })
    );
    await assertFails(deleteDoc(doc(authedDb(TENANT), "subscriptions", TENANT)));
  });

  it("lets a tenant read only their own payments and never create, update, or delete them", async () => {
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "payments", "pay-own")));
    await assertFails(getDoc(doc(authedDb(TENANT), "payments", "pay-other")));
    await assertSucceeds(getDoc(doc(adminDb(), "payments", "pay-other")));
    await assertFails(
      setDoc(doc(authedDb(TENANT), "payments", "pay-fake"), {
        paymentId: "pay-fake",
        tenantId: TENANT,
        amount: 1,
        status: "SUCCESS",
      })
    );
    await assertFails(
      updateDoc(doc(authedDb(TENANT), "payments", "pay-own"), {
        status: "SUCCESS",
      })
    );
    await assertFails(deleteDoc(doc(authedDb(TENANT), "payments", "pay-own")));
  });

  it("never allows listing listingContacts", async () => {
    await assertFails(getDocs(collection(guestDb(), "listingContacts")));
    await assertFails(getDocs(collection(authedDb(TENANT), "listingContacts")));
    await assertFails(getDocs(collection(adminDb(), "listingContacts")));
  });

  it("allows listingContacts get when enforcement is off", async () => {
    await assertSucceeds(getDoc(doc(guestDb(), "listingContacts", "pay-house")));
  });

  it("locks listingContacts get when enforcement is on without an active subscription", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "paymentSettings"), {
        ...paymentSettings,
        enforcementEnabled: true,
      });
    });
    await assertFails(getDoc(doc(authedDb(STRANGER), "listingContacts", "pay-house")));
    await assertFails(getDoc(doc(guestDb(), "listingContacts", "pay-house")));
  });

  it("allows listingContacts get for an ACTIVE future subscription, owner, and admin", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "paymentSettings"), {
        ...paymentSettings,
        enforcementEnabled: true,
      });
    });
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "listingContacts", "pay-house")));
    await assertSucceeds(getDoc(doc(authedDb(OWNER), "listingContacts", "pay-house")));
    await assertSucceeds(getDoc(doc(adminDb(), "listingContacts", "pay-house")));
  });

  it("denies listingContacts get for an ACTIVE but expired subscription", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "paymentSettings"), {
        ...paymentSettings,
        enforcementEnabled: true,
      });
      await setDoc(doc(db, "subscriptions", TENANT), {
        tenantId: TENANT,
        status: "ACTIVE",
        expiresAt: Timestamp.fromDate(new Date(Date.now() - 60 * 1000)),
      });
    });
    await assertFails(getDoc(doc(authedDb(TENANT), "listingContacts", "pay-house")));
  });

  it("denies listingContacts get for PENDING and REFUNDED subscriptions when enforcement is on", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "appConfig", "paymentSettings"), {
        ...paymentSettings,
        enforcementEnabled: true,
      });
      await setDoc(doc(db, "subscriptions", TENANT), {
        tenantId: TENANT,
        status: "PENDING",
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)),
      });
      await setDoc(doc(db, "subscriptions", TENANT_B), {
        tenantId: TENANT_B,
        status: "REFUNDED",
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)),
      });
    });
    await assertFails(getDoc(doc(authedDb(TENANT), "listingContacts", "pay-house")));
    await assertFails(getDoc(doc(authedDb(TENANT_B), "listingContacts", "pay-house")));
  });

  it("lets an owner write their own listingContacts and denies tenant writes", async () => {
    await assertSucceeds(
      setDoc(doc(authedDb(OWNER), "listingContacts", "pay-house"), {
        phone: "0712999999",
        whatsapp: "0712999999",
        updatedAt: new Date(),
      })
    );
    await assertFails(
      setDoc(doc(authedDb(TENANT), "listingContacts", "pay-house"), {
        phone: "0700000000",
        whatsapp: "0700000000",
        updatedAt: new Date(),
      })
    );
  });

  it("lets the listing owner and agent-owner read their own contacts without payment", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "houses", "agent-house"), {
        ...approvedHouse,
        ownerId: AGENT,
      });
      await setDoc(doc(db, "listingContacts", "agent-house"), {
        phone: "0744000000",
        whatsapp: "0744000000",
      });
    });
    await assertSucceeds(getDoc(doc(authedDb(OWNER), "listingContacts", "pay-house")));
    await assertSucceeds(getDoc(doc(authedDb(AGENT), "listingContacts", "agent-house")));
  });

  it("denies owners and agents reading another listing's contacts without entitlement", async () => {
    await assertFails(getDoc(doc(authedDb(OWNER_B), "listingContacts", "pay-house")));
    await assertFails(getDoc(doc(authedDb(AGENT), "listingContacts", "pay-house")));
  });

  it("allows owners and agents to read another listing's contacts with a valid entitlement", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "subscriptions", OWNER_B), activeEntitlement(OWNER_B));
      await setDoc(doc(db, "subscriptions", AGENT), activeEntitlement(AGENT));
    });
    await assertSucceeds(getDoc(doc(authedDb(OWNER_B), "listingContacts", "pay-house")));
    await assertSucceeds(getDoc(doc(authedDb(AGENT), "listingContacts", "pay-house")));
  });

  it("denies an ACTIVE subscription that has no paymentId", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "subscriptions", OWNER_B), {
        tenantId: OWNER_B,
        plan: "tenant_monthly",
        status: "ACTIVE",
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)),
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER_B), "listingContacts", "pay-house")));
  });

  it("denies expired or cancelled publisher entitlements for another listing", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "subscriptions", OWNER_B), {
        ...activeEntitlement(OWNER_B),
        expiresAt: Timestamp.fromDate(new Date(Date.now() - 60 * 1000)),
      });
      await setDoc(doc(db, "subscriptions", AGENT), {
        ...activeEntitlement(AGENT),
        status: "CANCELLED",
      });
    });
    await assertFails(getDoc(doc(authedDb(OWNER_B), "listingContacts", "pay-house")));
    await assertFails(getDoc(doc(authedDb(AGENT), "listingContacts", "pay-house")));
  });

  it("keeps tenant and guest listingContacts reads free when enforcement is off", async () => {
    await assertSucceeds(getDoc(doc(authedDb(TENANT), "listingContacts", "pay-house")));
    await assertSucceeds(getDoc(doc(guestDb(), "listingContacts", "pay-house")));
  });

  it("denies an owner or agent starting chat on another listing without entitlement", async () => {
    await assertFails(
      setDoc(doc(authedDb(OWNER_B), "conversations", "pay-house__owner-a__owner-b"), {
        houseId: "pay-house",
        ownerId: OWNER,
        tenantId: OWNER_B,
        agentId: "",
        participantType: "tenant",
      })
    );
    await assertFails(
      setDoc(doc(authedDb(AGENT), "conversations", "pay-house__owner-a__agent__agent-a"), {
        houseId: "pay-house",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
      })
    );
  });

  it("allows an entitled agent to start chat on another listing", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "subscriptions", AGENT), activeEntitlement(AGENT));
    });
    await assertSucceeds(
      setDoc(doc(authedDb(AGENT), "conversations", "pay-house__owner-a__agent__agent-a"), {
        houseId: "pay-house",
        ownerId: OWNER,
        tenantId: "",
        agentId: AGENT,
        participantType: "agent",
      })
    );
  });
});
