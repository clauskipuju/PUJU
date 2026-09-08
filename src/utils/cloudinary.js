function requireCloudinaryEnv(name) {
  const value = import.meta.env[name];

  if (!value) {
    throw new Error(
      `Missing ${name}. Copy .env.example to .env and set your Cloudinary values.`
    );
  }

  return value;
}

export const CLOUDINARY_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const CLOUDINARY_ALLOWED_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
];

export const CLOUDINARY_DASHBOARD_REQUIREMENTS = {
  unsignedPresets: ["VITE_CLOUDINARY_UPLOAD_PRESET", "VITE_CLOUDINARY_PROFILE_UPLOAD_PRESET"],
  neverInFrontend: ["CLOUDINARY_API_SECRET", "API Secret", "VITE_CLOUDINARY_API_SECRET"],
  confirmInDashboard: [
    "unsigned upload enabled only on the listing and profile presets",
    "allowed resource type: image",
    "allowed formats: jpg, jpeg, png, webp, gif",
    "maximum file size matching or below 10 MB",
    "upload folder restricted per preset",
    "eager/incoming transformations locked if used",
  ],
};

export function getCloudinaryUploadUrl() {
  const cloudName = requireCloudinaryEnv(
    "VITE_CLOUDINARY_CLOUD_NAME"
  );

  return `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
}

export function getHouseUploadPreset() {
  return requireCloudinaryEnv(
    "VITE_CLOUDINARY_UPLOAD_PRESET"
  );
}

export function getProfileUploadPreset() {
  return (
    import.meta.env.VITE_CLOUDINARY_PROFILE_UPLOAD_PRESET ||
    "puju_profile"
  );
}

export function getUnsignedUploadPresets() {
  return {
    listing: getHouseUploadPreset(),
    profile: getProfileUploadPreset(),
  };
}

export function assertSafeCloudinaryFile(file) {
  if (!file) {
    return { ok: false, reason: "missing_file" };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, reason: "invalid_size" };
  }
  if (size > CLOUDINARY_MAX_FILE_BYTES) {
    return { ok: false, reason: "file_too_large" };
  }

  const type = String(file.type || "").trim().toLowerCase();
  if (!CLOUDINARY_ALLOWED_TYPES.includes(type)) {
    return { ok: false, reason: "invalid_type" };
  }

  return { ok: true, reason: null };
}

export async function uploadUnsignedImage(file, { preset } = {}) {
  const check = assertSafeCloudinaryFile(file);
  if (!check.ok) {
    throw new Error(`Cloudinary upload rejected: ${check.reason}`);
  }

  const data = new FormData();
  data.append("file", file);
  data.append("upload_preset", preset || getHouseUploadPreset());

  const response = await fetch(getCloudinaryUploadUrl(), {
    method: "POST",
    body: data,
  });
  const result = await response.json();
  const url = String(result?.secure_url || "").trim();
  if (!url) {
    throw new Error("Cloudinary upload did not return a secure URL.");
  }
  return {
    url,
    publicId: String(result.public_id || ""),
  };
}
