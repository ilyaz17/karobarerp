import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { app } from "./app.js";
import { closeDatabase, query } from "./db.js";
import { hasValidGstinCheckCharacter, preparePassword } from "./auth-utils.js";

// Signup and login need JWT secrets; tests supply their own when the environment has none.
if (!process.env.JWT_ACCESS_SECRET || process.env.JWT_ACCESS_SECRET.length < 32) {
  process.env.JWT_ACCESS_SECRET = "test-access-secret-for-organization-tests";
}
if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32) {
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret-for-organization-tests";
}

const skip = !process.env.DATABASE_URL ? "DATABASE_URL is not configured" : false;
const gstinCharacters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randomLetters(count) {
  let out = "";
  for (let i = 0; i < count; i += 1) {
    out += String.fromCharCode(65 + Math.floor(Math.random() * 26));
  }
  return out;
}

function uniquePan() {
  return `${randomLetters(3)}${randomLetters(2)}${String(Date.now()).slice(-4)}${randomLetters(1)}`;
}

function gstinForPan(pan) {
  const prefix = `27${pan}1Z`;
  const check = [...gstinCharacters].find((character) =>
    hasValidGstinCheckCharacter(prefix + character),
  );
  assert.ok(check, `no valid check character for ${pan}`);
  return prefix + check;
}

function newTaxDetails() {
  const pan = uniquePan();
  return { pan, gstin: gstinForPan(pan) };
}

async function startServer() {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    close: () =>
      new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

async function request(baseUrl, path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, body: data };
}

async function signup(baseUrl, { gstin, pan, email }) {
  const response = await request(baseUrl, "/api/auth/signup", {
    method: "POST",
    body: {
      companyName: `Test Co ${randomUUID().slice(0, 8)}`,
      gstin,
      pan,
      name: "Owner User",
      email,
      password: "correct horse battery staple",
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
}

async function addUserWithRole(organizationId, roleName, email) {
  const { rows: roleRows } = await query(
    `SELECT id FROM roles WHERE organization_id = $1 AND name = $2 LIMIT 1`,
    [organizationId, roleName],
  );
  assert.ok(roleRows[0], `role ${roleName} should exist`);
  const passwordHash = await bcrypt.hash(preparePassword("correct horse battery staple"), 12);
  await query(
    `INSERT INTO users (id, organization_id, role_id, name, email, password_hash, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)`,
    [randomUUID(), organizationId, roleRows[0].id, `${roleName} User`, email, passwordHash, new Date()],
  );
  return email;
}

async function login(baseUrl, email) {
  const response = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email, password: "correct horse battery staple" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.accessToken;
}

test("company tax details can be edited by admins only and every change is audited", { skip }, async () => {
  const server = await startServer();
  const createdOrganizations = [];
  try {
    const ownerEmail = `owner-${randomUUID()}@example.com`;
    const ownerSignup = await signup(server.baseUrl, {
      ...newTaxDetails(),
      email: ownerEmail,
    });
    const organizationId = ownerSignup.user.organizationId;
    createdOrganizations.push(organizationId);
    const ownerToken = ownerSignup.accessToken;

    const memberEmail = await addUserWithRole(organizationId, "Member", `member-${randomUUID()}@example.com`);
    const adminEmail = await addUserWithRole(organizationId, "Admin", `admin-${randomUUID()}@example.com`);
    const memberToken = await login(server.baseUrl, memberEmail);
    const adminToken = await login(server.baseUrl, adminEmail);

    // Non-admin cannot read the edit flag or change tax details.
    const memberView = await request(server.baseUrl, "/api/organization", { token: memberToken });
    assert.equal(memberView.status, 200);
    assert.equal(memberView.body.canEditTaxDetails, false);

    const memberPatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: memberToken,
      body: newTaxDetails(),
    });
    assert.equal(memberPatch.status, 403);
    const { rows: memberAudit } = await query(
      `SELECT 1 FROM audit_log WHERE organization_id = $1`,
      [organizationId],
    );
    assert.equal(memberAudit.length, 0);

    // Owner is an admin and can edit both fields; both changes are logged.
    const ownerView = await request(server.baseUrl, "/api/organization", { token: ownerToken });
    assert.equal(ownerView.body.canEditTaxDetails, true);
    const firstEdit = newTaxDetails();
    const ownerPatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: ownerToken,
      body: firstEdit,
    });
    assert.equal(ownerPatch.status, 200, JSON.stringify(ownerPatch.body));
    assert.equal(ownerPatch.body.organization.gstin, firstEdit.gstin);
    assert.equal(ownerPatch.body.organization.pan, firstEdit.pan);

    const { rows: firstAudit } = await query(
      `SELECT user_id AS "userId", field, old_value AS "oldValue", new_value AS "newValue", changed_at AS "changedAt"
         FROM audit_log
        WHERE organization_id = $1
        ORDER BY field`,
      [organizationId],
    );
    assert.equal(firstAudit.length, 2);
    assert.deepEqual(
      firstAudit.map((row) => [row.field, row.oldValue, row.newValue]),
      [
        ["gstin", ownerView.body.organization.gstin, firstEdit.gstin],
        ["pan", ownerView.body.organization.pan, firstEdit.pan],
      ],
    );
    assert.ok(firstAudit.every((row) => row.userId === ownerSignup.user.id && row.changedAt));

    // A PAN that does not match the GSTIN is rejected.
    const secondEdit = newTaxDetails();
    const mismatchedPatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: adminToken,
      body: { gstin: firstEdit.gstin, pan: secondEdit.pan },
    });
    assert.equal(mismatchedPatch.status, 400);

    // Admin can edit; only the changed field is logged.
    const consistentEdit = { gstin: secondEdit.gstin, pan: secondEdit.pan };
    const adminPatchOk = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: adminToken,
      body: consistentEdit,
    });
    assert.equal(adminPatchOk.status, 200, JSON.stringify(adminPatchOk.body));
    const { rows: secondAudit } = await query(
      `SELECT field, old_value AS "oldValue", new_value AS "newValue"
         FROM audit_log
        WHERE organization_id = $1 AND new_value = $2`,
      [organizationId, consistentEdit.pan],
    );
    assert.equal(secondAudit.length, 1);
    assert.equal(secondAudit[0].field, "pan");
    assert.equal(secondAudit[0].oldValue, firstEdit.pan);

    // Same values again: no change, no new audit rows.
    const noopPatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: adminToken,
      body: consistentEdit,
    });
    assert.equal(noopPatch.status, 200);
    const { rows: allAudit } = await query(
      `SELECT 1 FROM audit_log WHERE organization_id = $1`,
      [organizationId],
    );
    assert.equal(allAudit.length, 4);

    // Invalid GSTIN check character is rejected and nothing changes.
    const badEdit = newTaxDetails();
    const badGstin = badEdit.gstin.slice(0, 14) + (badEdit.gstin[14] === "0" ? "1" : "0");
    const invalidPatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: adminToken,
      body: { gstin: badGstin, pan: badEdit.pan },
    });
    assert.equal(invalidPatch.status, 400);
    assert.match(invalidPatch.body.error, /check character/i);

    // GSTIN/PAN already used by another company is rejected.
    const otherEmail = `other-${randomUUID()}@example.com`;
    const otherTax = newTaxDetails();
    const otherSignup = await signup(server.baseUrl, { ...otherTax, email: otherEmail });
    createdOrganizations.push(otherSignup.user.organizationId);
    const duplicatePatch = await request(server.baseUrl, "/api/organization", {
      method: "PATCH",
      token: adminToken,
      body: otherTax,
    });
    assert.equal(duplicatePatch.status, 409);
  } finally {
    if (createdOrganizations.length > 0) {
      await query(`DELETE FROM organizations WHERE id = ANY($1::char(36)[])`, [createdOrganizations]);
    }
    await server.close();
    await closeDatabase();
  }
});
