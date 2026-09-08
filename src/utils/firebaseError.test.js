import { describe, expect, it } from "vitest";
import {
  describeFirestoreFailure,
  formatFirestoreFailure,
  getFirebaseUserMessage,
  logFirebaseError,
} from "./firebaseError.js";

describe("getFirebaseUserMessage", () => {
  it("maps known auth errors", () => {
    expect(
      getFirebaseUserMessage({
        code: "auth/user-disabled",
      })
    ).toBe("This account has been suspended.");
  });

  it("falls back for unknown errors", () => {
    expect(
      getFirebaseUserMessage(
        { code: "unknown/code" },
        "Custom fallback"
      )
    ).toBe("Custom fallback");
  });
});

describe("logFirebaseError", () => {
  it("returns normalized error details", () => {
    const result = logFirebaseError("Test.context", {
      code: "permission-denied",
      message: "Denied",
    });

    expect(result).toEqual({
      code: "permission-denied",
      message: "Denied",
    });
  });
});

describe("describeFirestoreFailure", () => {
  it("classifies failed-precondition separately from empty data", () => {
    expect(
      describeFirestoreFailure({
        code: "failed-precondition",
        message: "index required",
      }).kind
    ).toBe("failed_precondition");
  });

  it("classifies Storage unauthorized as a permission failure", () => {
    const failure = describeFirestoreFailure(
      {
        code: "storage/unauthorized",
        message: "User does not have permission to access 'chat-images/x.jpg'",
        pujuOperation: "uploadBytes.chat-images",
      },
      "addDoc.messages"
    );

    expect(failure.kind).toBe("permission_denied");
    expect(failure.operation).toBe("uploadBytes.chat-images");
  });

  it("classifies a failed conversation create", () => {
    const error = {
      code: "unavailable",
      message: "offline",
      pujuOperation: "setDoc.conversations",
    };

    expect(describeFirestoreFailure(error).kind).toBe("network");
    expect(describeFirestoreFailure(error).operation).toBe(
      "setDoc.conversations"
    );
  });

  it("formats the operation, code, and message for the UI", () => {
    const text = formatFirestoreFailure({
      kind: "permission_denied",
      operation: "setDoc.conversations",
      code: "permission-denied",
      message: "Missing or insufficient permissions.",
      payload: {
        conversationId: "house1__ownerA__tenantC",
        houseId: "house1",
        ownerId: "ownerA",
        tenantId: "tenantC",
      },
    });

    expect(text).toContain("Operation: setDoc.conversations");
    expect(text).toContain("Firebase error: permission-denied");
    expect(text).toContain("house1__ownerA__tenantC");
  });
});
