/**
 * Conversations have two participants. Client account-delete must not
 * delete a thread the other person still needs.
 *
 * Safe cleanup requires a trusted backend (Admin SDK / callable) that can:
 * 1. Query conversations where ownerId, tenantId, or agentId == uid
 * 2. For each thread, apply delete-for-me for that uid (deletedFor / deletedAt)
 * 3. Only hard-delete the conversation + messages when every remaining
 *    participant has also deleted-for-me, or the other participant's account
 *    is already gone
 *
 * Do not add conversations to OWNED_DATA_DELETE_QUERIES.
 */
export const CONVERSATION_ACCOUNT_DELETE_STRATEGY = "backend_callable";

export function planConversationAccountCleanup(uid) {
  if (!uid) {
    return {
      ok: false,
      requiresBackend: true,
      reason: "unauthenticated",
      collections: ["conversations"],
    };
  }

  return {
    ok: true,
    requiresBackend: true,
    reason: "shared_participant_documents",
    strategy: CONVERSATION_ACCOUNT_DELETE_STRATEGY,
    collections: ["conversations"],
    steps: [
      "query conversations by ownerId, tenantId, and agentId",
      "write delete-for-me for the departing uid only",
      "hard-delete only when no other participant still needs the thread",
    ],
  };
}
