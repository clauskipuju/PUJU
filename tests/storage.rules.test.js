import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import {
  deleteObject,
  getBytes,
  listAll,
  ref,
  updateMetadata,
  uploadBytes,
} from "firebase/storage";

const PROJECT_ID = "puju-tz";
const TENANT = "tenant-a";
const OWNER = "owner-a";
const AGENT = "agent-a";
const STRANGER = "stranger-a";
const TENANT_CONVERSATION = "house-1__owner-a__tenant-a";
const AGENT_CONVERSATION = "house-1__owner-a__agent__agent-a";
const OTHER_AGENT_CONVERSATION = "house-2__owner-a__agent__stranger-a";
const TENANT_IMAGE = `chat-images/${TENANT_CONVERSATION}/photo.jpg`;
const AGENT_IMAGE = `chat-images/${AGENT_CONVERSATION}/photo.jpg`;
const OTHER_AGENT_IMAGE = `chat-images/${OTHER_AGENT_CONVERSATION}/photo.jpg`;
const TEN_MB = 10 * 1024 * 1024;

function splitHost(raw) {
  const host = String(raw || "").replace(/^https?:\/\//i, "");
  const [hostname, port] = host.split(":");
  return { hostname, port: Number(port) };
}

function smallImage() {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x01]);
}

let testEnv;

function authedStorage(uid, claims = {}) {
  return testEnv.authenticatedContext(uid, {
    email_verified: true,
    ...claims,
  }).storage();
}

function guestStorage() {
  return testEnv.unauthenticatedContext().storage();
}

async function seedConversations() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "conversations", TENANT_CONVERSATION), {
      houseId: "house-1",
      ownerId: OWNER,
      tenantId: TENANT,
      agentId: "",
      participantType: "tenant",
    });
    await setDoc(doc(db, "conversations", AGENT_CONVERSATION), {
      houseId: "house-1",
      ownerId: OWNER,
      tenantId: "",
      agentId: AGENT,
      participantType: "agent",
    });
    await setDoc(doc(db, "conversations", OTHER_AGENT_CONVERSATION), {
      houseId: "house-2",
      ownerId: OWNER,
      tenantId: "",
      agentId: STRANGER,
      participantType: "agent",
    });
  });
}

async function uploadAllowed(uid, path, bytes = smallImage(), contentType = "image/jpeg") {
  return uploadBytes(ref(authedStorage(uid), path), bytes, { contentType });
}

beforeAll(async () => {
  const firestore = splitHost(process.env.FIRESTORE_EMULATOR_HOST);
  const storage = splitHost(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: firestore.hostname,
      port: firestore.port,
      rules: readFileSync(resolve("firestore.rules"), "utf8"),
    },
    storage: {
      host: storage.hostname,
      port: storage.port,
      rules: readFileSync(resolve("storage.rules"), "utf8"),
    },
  });
});

beforeEach(async () => {
  await seedConversations();
});

afterEach(async () => {
  await testEnv.clearStorage();
  await testEnv.clearFirestore();
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

describe("storage chat-image rules", () => {
  it("lets a verified conversation participant create an image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, `chat-images/${TENANT_CONVERSATION}/owner.webp`, smallImage(), "image/webp"));
    await assertSucceeds(uploadAllowed(TENANT, `chat-images/${TENANT_CONVERSATION}/photo.png`, smallImage(), "image/png"));
    await assertSucceeds(uploadAllowed(AGENT, `chat-images/${AGENT_CONVERSATION}/loop.gif`, smallImage(), "image/gif"));
    await assertSucceeds(uploadAllowed(TENANT, TENANT_IMAGE));
    await assertSucceeds(uploadAllowed(AGENT, AGENT_IMAGE));
  });

  it("denies a verified non-participant from creating an image", async () => {
    await assertFails(uploadAllowed(STRANGER, TENANT_IMAGE));
    await assertFails(uploadAllowed(AGENT, TENANT_IMAGE));
    await assertFails(uploadAllowed(TENANT, AGENT_IMAGE));
  });

  it("denies an unverified participant from creating an image", async () => {
    await assertFails(
      uploadBytes(
        ref(authedStorage(TENANT, { email_verified: false }), TENANT_IMAGE),
        smallImage(),
        { contentType: "image/jpeg" }
      )
    );
    await assertFails(
      uploadBytes(
        ref(authedStorage(AGENT, { email_verified: false }), AGENT_IMAGE),
        smallImage(),
        { contentType: "image/jpeg" }
      )
    );
    await assertFails(
      uploadBytes(
        ref(authedStorage(OWNER, { email_verified: false }), TENANT_IMAGE),
        smallImage(),
        { contentType: "image/jpeg" }
      )
    );
  });

  it("denies creating an empty file", async () => {
    await assertFails(
      uploadAllowed(TENANT, TENANT_IMAGE, new Uint8Array(0), "image/jpeg")
    );
    await assertFails(
      uploadAllowed(OWNER, TENANT_IMAGE, new Uint8Array(0), "image/png")
    );
  });

  it("denies creating a file that is 10 MiB or larger", async () => {
    await assertFails(
      uploadAllowed(TENANT, TENANT_IMAGE, new Uint8Array(TEN_MB), "image/jpeg")
    );
    await assertFails(
      uploadAllowed(AGENT, AGENT_IMAGE, new Uint8Array(TEN_MB + 1), "image/jpeg")
    );
  });

  it("denies the production failure of a missing or octet-stream content type", async () => {
    await assertFails(uploadAllowed(TENANT, TENANT_IMAGE, smallImage(), "application/octet-stream"));
    await assertFails(
      uploadBytes(ref(authedStorage(TENANT), TENANT_IMAGE), smallImage())
    );
  });

  it("denies creating invalid content types", async () => {
    await assertFails(
      uploadAllowed(OWNER, TENANT_IMAGE, smallImage(), "application/pdf")
    );
    await assertFails(
      uploadAllowed(TENANT, `chat-images/${TENANT_CONVERSATION}/note.txt`, smallImage(), "text/plain")
    );
    await assertFails(
      uploadAllowed(AGENT, `chat-images/${AGENT_CONVERSATION}/icon.svg`, smallImage(), "image/svg+xml")
    );
    await assertFails(
      uploadAllowed(TENANT, `chat-images/${TENANT_CONVERSATION}/photo.bmp`, smallImage(), "image/bmp")
    );
  });

  it("lets a verified participant get a chat image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertSucceeds(getBytes(ref(authedStorage(OWNER), TENANT_IMAGE)));
    await assertSucceeds(getBytes(ref(authedStorage(TENANT), TENANT_IMAGE)));

    await assertSucceeds(uploadAllowed(AGENT, AGENT_IMAGE));
    await assertSucceeds(getBytes(ref(authedStorage(AGENT), AGENT_IMAGE)));
    await assertSucceeds(getBytes(ref(authedStorage(OWNER), AGENT_IMAGE)));
  });

  it("denies a verified non-participant from getting a chat image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertFails(getBytes(ref(authedStorage(STRANGER), TENANT_IMAGE)));
    await assertFails(getBytes(ref(authedStorage(AGENT), TENANT_IMAGE)));

    await assertSucceeds(uploadAllowed(AGENT, AGENT_IMAGE));
    await assertFails(getBytes(ref(authedStorage(TENANT), AGENT_IMAGE)));
    await assertFails(getBytes(ref(authedStorage(STRANGER), AGENT_IMAGE)));
  });

  it("denies an unverified participant from getting a chat image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertFails(
      getBytes(ref(authedStorage(TENANT, { email_verified: false }), TENANT_IMAGE))
    );
    await assertFails(
      getBytes(ref(authedStorage(OWNER, { email_verified: false }), TENANT_IMAGE))
    );
  });

  it("denies a participant from updating an existing chat image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertFails(
      updateMetadata(ref(authedStorage(OWNER), TENANT_IMAGE), {
        contentType: "image/png",
      })
    );
    await assertFails(
      updateMetadata(ref(authedStorage(TENANT), TENANT_IMAGE), {
        contentType: "image/jpeg",
      })
    );

    await assertSucceeds(uploadAllowed(AGENT, AGENT_IMAGE));
    await assertFails(
      updateMetadata(ref(authedStorage(AGENT), AGENT_IMAGE), {
        cacheControl: "private",
      })
    );
  });

  it("denies a participant from deleting a chat image", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertFails(deleteObject(ref(authedStorage(OWNER), TENANT_IMAGE)));
    await assertFails(deleteObject(ref(authedStorage(TENANT), TENANT_IMAGE)));

    await assertSucceeds(uploadAllowed(AGENT, AGENT_IMAGE));
    await assertFails(deleteObject(ref(authedStorage(AGENT), AGENT_IMAGE)));
    await assertFails(deleteObject(ref(authedStorage(OWNER), AGENT_IMAGE)));
  });

  it("denies the users/{uid}/avatar.jpg path", async () => {
    await assertFails(
      uploadAllowed(OWNER, `users/${OWNER}/avatar.jpg`, smallImage(), "image/jpeg")
    );
    await assertFails(getBytes(ref(authedStorage(OWNER), `users/${OWNER}/avatar.jpg`)));
    await assertFails(deleteObject(ref(authedStorage(OWNER), `users/${OWNER}/avatar.jpg`)));
  });

  it("denies the houses/house-1/photo.jpg path", async () => {
    await assertFails(
      uploadAllowed(TENANT, "houses/house-1/photo.jpg", smallImage(), "image/jpeg")
    );
    await assertFails(getBytes(ref(authedStorage(TENANT), "houses/house-1/photo.jpg")));
  });

  it("denies other unknown Storage paths", async () => {
    await assertFails(
      uploadAllowed(AGENT, `chat-images/${AGENT_CONVERSATION}`, smallImage(), "image/jpeg")
    );
    await assertFails(
      uploadAllowed(OWNER, "tmp/random.jpg", smallImage(), "image/jpeg")
    );
    await assertFails(
      uploadAllowed(TENANT, "documents/id.pdf", smallImage(), "application/pdf")
    );
    await assertFails(getBytes(ref(authedStorage(OWNER), "tmp/random.jpg")));
    await assertFails(
      listAll(ref(authedStorage(OWNER), `chat-images/${TENANT_CONVERSATION}`))
    );
  });

  it("denies unauthenticated create and get", async () => {
    await assertSucceeds(uploadAllowed(OWNER, TENANT_IMAGE));
    await assertFails(
      uploadBytes(ref(guestStorage(), `chat-images/${TENANT_CONVERSATION}/anon.jpg`), smallImage(), {
        contentType: "image/jpeg",
      })
    );
    await assertFails(getBytes(ref(guestStorage(), TENANT_IMAGE)));
    await assertFails(deleteObject(ref(guestStorage(), TENANT_IMAGE)));
  });

  it("denies an agent from another conversation", async () => {
    await assertSucceeds(uploadAllowed(STRANGER, OTHER_AGENT_IMAGE));
    await assertFails(uploadAllowed(AGENT, OTHER_AGENT_IMAGE));
    await assertFails(getBytes(ref(authedStorage(AGENT), OTHER_AGENT_IMAGE)));
  });
});
