export function buildUserPublicRecord(user = {}) {
  return {
    uid: user.uid || "",
    fullName: String(user.fullName || "").trim(),
    role: String(user.role || "").trim(),
    photo: String(user.photo || "").trim(),
  };
}
