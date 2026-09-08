import { describe, expect, it } from "vitest";
import {
  CHAT_WRITE_BATCH_LIMIT,
  chunkChatWrites,
  commitChunkedDocUpdates,
} from "./chatBatches.js";

describe("chunkChatWrites", () => {
  it("chunks more than 500 writes into batches of 450", () => {
    const items = Array.from({ length: 500 }, (_, index) => index);
    const chunks = chunkChatWrites(items, CHAT_WRITE_BATCH_LIMIT);

    expect(CHAT_WRITE_BATCH_LIMIT).toBe(450);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(450);
    expect(chunks[1]).toHaveLength(50);
  });
});

describe("commitChunkedDocUpdates", () => {
  it("commits each chunk separately", async () => {
    const commits = [];
    const writeBatch = (db) => {
      const ops = [];
      return {
        update(ref, data) {
          ops.push({ ref, data });
        },
        async commit() {
          commits.push({ db, ops: [...ops] });
        },
      };
    };

    const updates = Array.from({ length: 451 }, (_, index) => ({
      ref: { id: `m${index}` },
      data: { read: true },
    }));

    const result = await commitChunkedDocUpdates({
      writeBatch,
      db: "db",
      updates,
      chunkSize: 450,
    });

    expect(result.commits).toBe(2);
    expect(commits[0].ops).toHaveLength(450);
    expect(commits[1].ops).toHaveLength(1);
  });
});
