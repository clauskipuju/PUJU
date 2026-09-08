import { ACCOUNT_DELETE_BATCH_SIZE } from "./accountSecurity";

export const CHAT_WRITE_BATCH_LIMIT = ACCOUNT_DELETE_BATCH_SIZE;

export function chunkChatWrites(items, size = CHAT_WRITE_BATCH_LIMIT) {
  const list = Array.isArray(items) ? items : [];
  const chunkSize = Math.max(1, size);
  const chunks = [];

  for (let index = 0; index < list.length; index += chunkSize) {
    chunks.push(list.slice(index, index + chunkSize));
  }

  return chunks;
}

export async function commitChunkedDocUpdates({
  writeBatch,
  db,
  updates,
  chunkSize = CHAT_WRITE_BATCH_LIMIT,
}) {
  const chunks = chunkChatWrites(updates, chunkSize);
  let commits = 0;

  for (const chunk of chunks) {
    if (chunk.length === 0) {
      continue;
    }

    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.update(item.ref, item.data);
    }
    await batch.commit();
    commits += 1;
  }

  return { commits, writeCount: (updates || []).length };
}

export function buildDeleteChatMessageUpdates(messageDocs, userId) {
  if (!userId) {
    return [];
  }

  return (messageDocs || []).map((messageDoc) => {
    const data = typeof messageDoc.data === "function" ? messageDoc.data() : {};
    const updateData = {
      deletedFor: { arrayUnionUserId: userId },
    };

    if (data.receiverId === userId) {
      updateData.read = true;
    }

    return {
      ref: messageDoc.ref,
      data: updateData,
      raw: data,
    };
  });
}
