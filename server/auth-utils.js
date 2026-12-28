import { createHash, randomBytes } from "node:crypto";
import { HttpError } from "./errors.js";

const gstinCharacters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const panPattern = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function normalizeEmail(email) {
  if (typeof email !== "string") {
    throw new HttpError(400, "A valid email address is required");
  }
  const normalized = email.trim().toLowerCase();
  if (
    normalized.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  ) {
    throw new HttpError(400, "A valid email address is required");
  }
  return normalized;
}

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    throw new HttpError(400, "Password must be between 12 and 128 characters");
  }
  return password;
}

export function preparePassword(password) {
  // Pre-hashing keeps bcrypt's 72-byte input limit from truncating long passwords.
  return createHash("sha256").update(password, "utf8").digest("hex");
}

/** True when the 15th character of a formatted GSTIN is its correct check character. */
export function hasValidGstinCheckCharacter(gstin) {
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const value = gstinCharacters.indexOf(gstin[index]);
    const product = value * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const expected = gstinCharacters[(36 - (sum % 36)) % 36];
  return gstin[14] === expected;
}

export function validateCompanyDetails({ gstin, pan }) {
  const normalizedGstin = typeof gstin === "string" ? gstin.trim().toUpperCase() : "";
  const normalizedPan = typeof pan === "string" ? pan.trim().toUpperCase() : "";

  if (!normalizedGstin) {
    throw new HttpError(400, "GSTIN is required");
  }
  if (!gstinPattern.test(normalizedGstin)) {
    throw new HttpError(400, "GSTIN format is invalid");
  }
  if (!hasValidGstinCheckCharacter(normalizedGstin)) {
    throw new HttpError(400, "GSTIN check character is invalid");
  }
  if (!normalizedPan) {
    throw new HttpError(400, "PAN is required");
  }
  if (!panPattern.test(normalizedPan)) {
    throw new HttpError(400, "PAN format is invalid");
  }
  if (normalizedGstin.slice(2, 12) !== normalizedPan) {
    throw new HttpError(400, "PAN must match the PAN embedded in the GSTIN");
  }

  return { gstin: normalizedGstin, pan: normalizedPan };
}

export function newOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function hasPermission(permissions, requiredPermission) {
  return Array.isArray(permissions) &&
    (permissions.includes("*") || permissions.includes(requiredPermission));
}

const availablePermissions = new Set([
  "organization:read",
  "organization:update",
  "users:read",
  "users:invite",
]);

export function validateRolePermissions(permissions) {
  if (!Array.isArray(permissions) || permissions.length > availablePermissions.size) {
    throw new HttpError(400, "Permissions must be an array of supported permissions");
  }
  const uniquePermissions = [...new Set(permissions)];
  if (
    uniquePermissions.length !== permissions.length ||
    uniquePermissions.some((permission) => !availablePermissions.has(permission))
  ) {
    throw new HttpError(400, "Permissions contain an unsupported or duplicate permission");
  }
  return uniquePermissions;
}
