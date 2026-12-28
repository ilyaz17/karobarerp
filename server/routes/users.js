import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../db.js";
import { authenticate, requirePermission } from "../auth.js";
import {
  hashToken,
  newOpaqueToken,
  normalizeEmail,
  preparePassword,
  validatePassword,
  validateRolePermissions,
} from "../auth-utils.js";
import { HttpError, isDuplicateEntry } from "../errors.js";
import { assertSmtpConfiguration, frontendUrl, sendEmail } from "../mailer.js";
import { rateLimit } from "../rate-limit.js";

export const usersRouter = Router();

function requiredText(value, label, maxLength = 255) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} is required`);
  }
  return value.trim();
}

function requireOwner(req, res, next) {
  if (req.auth.roleName !== "Owner") {
    return next(new HttpError(403, "Only an organization owner can manage roles"));
  }
  return next();
}

function isBuiltInRole(name) {
  return ["owner", "admin", "member"].includes(name.toLowerCase());
}

usersRouter.get("/users", authenticate, requirePermission("users:read"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT u.id,
              u.name,
              u.email,
              u.status,
              r.id AS "roleId",
              r.name AS role,
              u.created_at AS "createdAt"
         FROM users u
         JOIN roles r
           ON r.id = u.role_id AND r.organization_id = u.organization_id
        WHERE u.organization_id = $1`,
      [req.auth.organizationId],
    );
    return res.json({ users: rows });
  } catch (error) {
    return next(error);
  }
});

usersRouter.get("/roles", authenticate, requirePermission("users:read"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, name, permissions
         FROM roles
        WHERE organization_id = $1`,
      [req.auth.organizationId],
    );
    return res.json({ roles: rows });
  } catch (error) {
    return next(error);
  }
});

usersRouter.post(
  "/roles",
  authenticate,
  requireOwner,
  async (req, res, next) => {
    try {
      const name = requiredText(req.body?.name, "Role name", 64);
      if (isBuiltInRole(name)) {
        throw new HttpError(400, "That role name is reserved");
      }
      const permissions = validateRolePermissions(req.body?.permissions);
      const role = {
        id: randomUUID(),
        organizationId: req.auth.organizationId,
        name,
        permissions,
      };
      await query(
        `INSERT INTO roles (id, organization_id, name, permissions, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [role.id, role.organizationId, role.name, JSON.stringify(role.permissions), new Date()],
      );
      return res.status(201).json({
        role: { id: role.id, name: role.name, permissions: role.permissions },
      });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        return next(new HttpError(409, "A role with this name already exists"));
      }
      return next(error);
    }
  },
);

usersRouter.patch(
  "/roles/:roleId",
  authenticate,
  requireOwner,
  async (req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, name
           FROM roles
          WHERE id = $1 AND organization_id = $2
          LIMIT 1`,
        [req.params.roleId, req.auth.organizationId],
      );
      const role = rows[0];
      if (!role) {
        throw new HttpError(404, "Role not found");
      }
      if (isBuiltInRole(role.name)) {
        throw new HttpError(400, "Built-in roles cannot be changed");
      }
      const permissions = validateRolePermissions(req.body?.permissions);
      await query(
        `UPDATE roles
            SET permissions = $1::jsonb
          WHERE id = $2 AND organization_id = $3`,
        [JSON.stringify(permissions), role.id, req.auth.organizationId],
      );
      return res.json({ role: { ...role, permissions } });
    } catch (error) {
      return next(error);
    }
  },
);

usersRouter.get(
  "/organization",
  authenticate,
  requirePermission("organization:read"),
  async (req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, name, gstin, pan, created_at AS "createdAt"
           FROM organizations
          WHERE id = $1
          LIMIT 1`,
        [req.auth.organizationId],
      );
      const organization = rows[0];
      if (!organization) {
        throw new HttpError(404, "Organization not found");
      }
      return res.json({ organization });
    } catch (error) {
      return next(error);
    }
  },
);

usersRouter.post(
  "/users/invitations",
  authenticate,
  requirePermission("users:invite"),
  async (req, res, next) => {
    try {
      const name = requiredText(req.body?.name, "Name");
      const email = normalizeEmail(req.body?.email);
      const roleId = requiredText(req.body?.roleId, "Role ID", 36);
      assertSmtpConfiguration();
      const { rows: existingUsers } = await query(
        `SELECT id FROM users WHERE email = $1 LIMIT 1`,
        [email],
      );
      if (existingUsers[0]) {
        throw new HttpError(409, "A user with this email already exists");
      }
      const { rows: roleRows } = await query(
        `SELECT id, name
           FROM roles
          WHERE id = $1 AND organization_id = $2
          LIMIT 1`,
        [roleId, req.auth.organizationId],
      );
      const role = roleRows[0];
      if (!role) {
        throw new HttpError(400, "Role does not belong to this organization");
      }
      if (role.name === "Owner" && req.auth.roleName !== "Owner") {
        throw new HttpError(403, "Only an organization owner can invite another owner");
      }

      const rawToken = newOpaqueToken();
      const invitationId = randomUUID();
      await query(
        `INSERT INTO invitations
           (id, organization_id, role_id, invited_by, name, email, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          invitationId,
          req.auth.organizationId,
          role.id,
          req.auth.id,
          name,
          email,
          hashToken(rawToken),
          new Date(Date.now() + 7 * 86400000),
          new Date(),
        ],
      );
      try {
        await sendEmail({
          to: email,
          subject: `You've been invited to Karobar ERP`,
          text: `Hello ${name}, you have been invited to join your organization as ${role.name}. Accept the invitation within 7 days: ${frontendUrl("/accept-invitation", rawToken)}`,
        });
      } catch (error) {
        await query(`DELETE FROM invitations WHERE id = $1`, [invitationId]);
        console.error("Invitation email delivery failed:", error);
        throw new HttpError(503, "Invitation email could not be sent");
      }
      return res.status(201).json({ message: "Invitation sent" });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        return next(new HttpError(409, "An invitation for this email already exists"));
      }
      return next(error);
    }
  },
);

usersRouter.post(
  "/users/invitations/accept",
  rateLimit({ max: 10, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
  try {
    const token = requiredText(req.body?.token, "Invitation token", 128);
    const password = validatePassword(req.body?.password);
    const tokenHash = hashToken(token);
    const { rows } = await query(
      `SELECT id,
              organization_id AS "organizationId",
              role_id AS "roleId",
              name,
              email
         FROM invitations
        WHERE token_hash = $1 AND expires_at > $2
        LIMIT 1`,
      [tokenHash, new Date()],
    );
    const invitation = rows[0];
    if (!invitation) {
      throw new HttpError(400, "Invitation is invalid or expired");
    }
    const passwordHash = await bcrypt.hash(preparePassword(password), 12);
    const userId = randomUUID();
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (id, organization_id, role_id, name, email, password_hash, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          userId,
          invitation.organizationId,
          invitation.roleId,
          invitation.name,
          invitation.email,
          passwordHash,
          "active",
          new Date(),
        ],
      );
      await client.query(`DELETE FROM invitations WHERE id = $1`, [invitation.id]);
    });
    return res.status(201).json({ message: "Invitation accepted. You can now log in." });
  } catch (error) {
    if (isDuplicateEntry(error)) {
      return next(new HttpError(409, "This invitation has already been used"));
    }
    return next(error);
  }
});
