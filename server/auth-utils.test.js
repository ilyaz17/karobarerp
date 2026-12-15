import test from "node:test";
import assert from "node:assert/strict";
import {
  hashToken,
  hasPermission,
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

test("validates optional GSTIN and PAN and enforces their relationship", () => {
  assert.deepEqual(validateCompanyDetails({ gstin: "22aaaaa0000a1z5", pan: "aaaaa0000a" }), {
    gstin: "22AAAAA0000A1Z5",
    pan: "AAAAA0000A",
  });
  assert.deepEqual(validateCompanyDetails({}), { gstin: null, pan: null });
  assert.throws(
    () => validateCompanyDetails({ gstin: "22AAAAA0000A1Z5", pan: "BBBBB1111B" }),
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
