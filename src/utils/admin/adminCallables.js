import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase";
import { logFirebaseError } from "../firebaseError";
import { sendInAppAdminBroadcast } from "./inAppBroadcast.js";

function callableError(error, fallback = "Could not complete this admin action.") {
  logFirebaseError("admin.callable", error);
  const code = String(error?.code || "");
  if (code.includes("unauthenticated")) {
    return "Sign in required.";
  }
  if (code.includes("not-found")) {
    return "Admin broadcast function is not deployed. Deploy Cloud Functions or start the Functions emulator.";
  }
  if (code.includes("permission-denied")) {
    return "Admin access required.";
  }
  if (code.includes("resource-exhausted")) {
    return "Please wait before trying this action again.";
  }
  if (code.includes("failed-precondition")) {
    return error?.message || "This action is not allowed.";
  }
  if (code.includes("invalid-argument")) {
    return error?.message || "Invalid request.";
  }
  if (code.includes("failed-precondition") || code.includes("app-check")) {
    return "App Check verification failed.";
  }
  return error?.message || fallback;
}

async function callAdminFunction(name, payload) {
  const fn = httpsCallable(functions, name);
  const result = await fn(payload);
  return result.data;
}

export async function callAdminBroadcast({ title, message, type, recipient }) {
  return sendInAppAdminBroadcast({
    title,
    message,
    type,
    recipient,
  });
}

export async function callAdminSuspendUser({ targetUid, reason }) {
  try {
    return {
      ok: true,
      data: await callAdminFunction("adminSuspendUser", { targetUid, reason }),
    };
  } catch (error) {
    return { ok: false, error: callableError(error, "Could not suspend this account.") };
  }
}

export async function callAdminRestoreUser({ targetUid, reason }) {
  try {
    return {
      ok: true,
      data: await callAdminFunction("adminRestoreUser", { targetUid, reason }),
    };
  } catch (error) {
    return { ok: false, error: callableError(error, "Could not restore this account.") };
  }
}

export async function callAdminRemoveUser({ targetUid, reason }) {
  try {
    return {
      ok: true,
      data: await callAdminFunction("adminRemoveUser", { targetUid, reason }),
    };
  } catch (error) {
    return { ok: false, error: callableError(error, "Could not remove this account.") };
  }
}
