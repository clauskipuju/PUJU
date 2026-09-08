import { describe, expect, it } from "vitest";
import { postAuthDestination } from "./emailVerification.js";
import { getRoleDashboardPath } from "./authState.js";
import { resolveAdminRouteAccess } from "./admin/userManagement.js";

describe("startup routing", () => {
  const verified = { uid: "u1", emailVerified: true };

  it("sends tenant, owner, and agent to Home after login", () => {
    expect(postAuthDestination({ user: verified, role: "Mpangaji" })).toBe("/");
    expect(
      postAuthDestination({ user: verified, role: "Mmiliki wa Nyumba" })
    ).toBe("/");
    expect(postAuthDestination({ user: verified, role: "Dalali" })).toBe("/");
  });

  it("keeps admin landing on Home while still allowing the Admin Dashboard", () => {
    expect(postAuthDestination({ user: verified, isAdmin: true })).toBe("/");
    expect(
      resolveAdminRouteAccess({
        loading: false,
        user: verified,
        isAdmin: true,
      }).status
    ).toBe("allow");
  });

  it("does not redirect Home to a role dashboard on refresh", () => {
    const currentPath = "/";
    const afterRestore = postAuthDestination({
      user: verified,
      role: "Mpangaji",
    });
    expect(afterRestore).toBe(currentPath);
    expect(afterRestore).not.toBe(getRoleDashboardPath("Mpangaji"));
    expect(afterRestore).not.toBe(getRoleDashboardPath("Mmiliki wa Nyumba"));
    expect(afterRestore).not.toBe(getRoleDashboardPath("Dalali"));
  });

  it("does not create a login-to-dashboard redirect loop", () => {
    const landing = postAuthDestination({ user: verified, role: "Dalali" });
    expect(landing).toBe("/");
    expect(landing).not.toBe(getRoleDashboardPath("Dalali"));
    expect(getRoleDashboardPath("Dalali")).toBe("/agent-dashboard");
  });
});
