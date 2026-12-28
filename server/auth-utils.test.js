import test from "node:test";
import assert from "node:assert/strict";
import {
  hashToken,
  hasPermission,
  hasValidGstinCheckCharacter,
  newOpaqueToken,
  normalizeEmail,
  preparePassword,
  validateCompanyDetails,
  validatePassword,
  validateRolePermissions,
} from "./auth-utils.js";
import { HttpError } from "./errors.js";

test("normalizes valid email addresses and rejects malformed addresses", () => {
  assert.equal(normalizeEmail("  Owner@Example.com "), "owner@example.com");
  assert.throws(() => normalizeEmail("missing-at-sign"), HttpError);
});

test("validates required GSTIN and PAN including the GSTIN check character", () => {
  assert.deepEqual(validateCompanyDetails({ gstin: "27aapfu0939f1zv", pan: "aapfu0939f" }), {
    gstin: "27AAPFU0939F1ZV",
    pan: "AAPFU0939F",
  });
  assert.equal(hasValidGstinCheckCharacter("27AAPFU0939F1ZV"), true);
  assert.equal(hasValidGstinCheckCharacter("27AAPFU0939F1ZX"), false);
  assert.throws(() => validateCompanyDetails({}), /GSTIN is required/);
  assert.throws(
    () => validateCompanyDetails({ gstin: "27AAPFU0939F1Z", pan: "AAPFU0939F" }),
    /GSTIN format is invalid/,
  );
  assert.throws(
    () => validateCompanyDetails({ gstin: "27AAPFU0939F1ZX", pan: "AAPFU0939F" }),
    /GSTIN check character is invalid/,
  );
  assert.throws(
    () => validateCompanyDetails({ gstin: "27AAPFU0939F1ZV" }),
    /PAN is required/,
  );
  assert.throws(
    () => validateCompanyDetails({ gstin: "27AAPFU0939F1ZV", pan: "BBBBB1111B" }),
    /PAN must match/,
  );
});

test("enforces the documented password length bounds", () => {
  assert.equal(validatePassword("long-enough-password").length, 20);
  assert.equal(preparePassword("x".repeat(128)).length, 64);
  assert.throws(() => validatePassword("short"), /12 and 128/);
  assert.throws(() => validatePassword("x".repeat(129)), /12 and 128/);
});

test("creates opaque reset tokens and stores only deterministic hashes", () => {
  const token = newOpaqueToken();
  assert.equal(token.length, 43);
  assert.equal(hashToken(token), hashToken(token));
  assert.notEqual(hashToken(token), token);
});

test("supports exact and wildcard permission grants", () => {
  assert.equal(hasPermission(["users:read"], "users:read"), true);
  assert.equal(hasPermission(["users:read"], "users:invite"), false);
  assert.equal(hasPermission(["*"], "users:invite"), true);
});

test("accepts only unique permissions supported by the C1 role model", () => {
  assert.deepEqual(validateRolePermissions(["users:read", "users:invite"]), [
    "users:read",
    "users:invite",
  ]);
  assert.throws(() => validateRolePermissions(["*"]), /unsupported/);
  assert.throws(() => validateRolePermissions(["users:read", "users:read"]), /duplicate/);
});
