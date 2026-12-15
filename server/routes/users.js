import { Router } from "express";
import bcrypt from "bcryptjs";
import { and, eq, gt } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDatabase } from "../db.js";
import { invitations, organizations, roles, users } from "../schema.js";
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
    const db = getDatabase();
    const result = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        status: users.status,
        roleId: roles.id,
        role: roles.name,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(
        roles,
        and(eq(roles.id, users.roleId), eq(roles.organizationId, users.organizationId)),
      )
      .where(eq(users.organizationId, req.auth.organizationId));
    return res.json({ users: result });
  } catch (error) {
    return next(error);
  }
});

usersRouter.get("/roles", authenticate, requirePermission("users:read"), async (req, res, next) => {
  try {
    const db = getDatabase();
    const result = await db
      .select({
        id: roles.id,
        name: roles.name,
        permissions: roles.permissions,
      })
      .from(roles)
      .where(eq(roles.organizationId, req.auth.organizationId));
    return res.json({ roles: result });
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
        createdAt: new Date(),
      };
      await getDatabase().insert(roles).values(role);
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
      const db = getDatabase();
      const [role] = await db
        .select({ id: roles.id, name: roles.name })
        .from(roles)
        .where(
          and(
            eq(roles.id, req.params.roleId),
            eq(roles.organizationId, req.auth.organizationId),
          ),
        )
        .limit(1);
      if (!role) {
        throw new HttpError(404, "Role not found");
      }
      if (isBuiltInRole(role.name)) {
        throw new HttpError(400, "Built-in roles cannot be changed");
      }
      const permissions = validateRolePermissions(req.body?.permissions);
      await db
        .update(roles)
        .set({ permissions })
        .where(
          and(
            eq(roles.id, role.id),
            eq(roles.organizationId, req.auth.organizationId),
          ),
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
      const db = getDatabase();
      const [organization] = await db
        .select({
          id: organizations.id,
          name: organizations.name,
          gstin: organizations.gstin,
          pan: organizations.pan,
          createdAt: organizations.createdAt,
        })
        .from(organizations)
        .where(eq(organizations.id, req.auth.organizationId))
        .limit(1);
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
      const db = getDatabase();
      const [existingUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existingUser) {
        throw new HttpError(409, "A user with this email already exists");
      }
      const [role] = await db
        .select({ id: roles.id, name: roles.name })
        .from(roles)
        .where(and(eq(roles.id, roleId), eq(roles.organizationId, req.auth.organizationId)))
        .limit(1);
      if (!role) {
        throw new HttpError(400, "Role does not belong to this organization");
      }
      if (role.name === "Owner" && req.auth.roleName !== "Owner") {
        throw new HttpError(403, "Only an organization owner can invite another owner");
      }

      const rawToken = newOpaqueToken();
      const invitationId = randomUUID();
      await db.insert(invitations).values({
        id: invitationId,
        organizationId: req.auth.organizationId,
        roleId: role.id,
        invitedBy: req.auth.id,
        name,
        email,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 7 * 86400000),
        createdAt: new Date(),
      });
      try {
        await sendEmail({
          to: email,
          subject: `You've been invited to Karobar ERP`,
          text: `Hello ${name}, you have been invited to join your organization as ${role.name}. Accept the invitation within 7 days: ${frontendUrl("/accept-invitation", rawToken)}`,
        });
      } catch (error) {
        await db.delete(invitations).where(eq(invitations.id, invitationId));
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
    const db = getDatabase();
    const [invitation] = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.tokenHash, tokenHash), gt(invitations.expiresAt, new Date())))
      .limit(1);
    if (!invitation) {
      throw new HttpError(400, "Invitation is invalid or expired");
    }
    const passwordHash = await bcrypt.hash(preparePassword(password), 12);
    const userId = randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        organizationId: invitation.organizationId,
        roleId: invitation.roleId,
        name: invitation.name,
        email: invitation.email,
        passwordHash,
        status: "active",
        createdAt: new Date(),
        },
      );
      await tx.delete(invitations).where(eq(invitations.id, invitation.id));
    });
    return res.status(201).json({ message: "Invitation accepted. You can now log in." });
  } catch (error) {
    if (isDuplicateEntry(error)) {
      return next(new HttpError(409, "This invitation has already been used"));
    }
    return next(error);
  }
});
