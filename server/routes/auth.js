import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../db.js";
import { authenticate, assertAuthConfiguration, createAccessToken, createRefreshToken } from "../auth.js";
import { hashToken, newOpaqueToken, normalizeEmail, preparePassword, validateCompanyDetails, validatePassword } from "../auth-utils.js";
import { HttpError, isDuplicateEntry } from "../errors.js";
import { assertSmtpConfiguration, frontendUrl, sendEmail } from "../mailer.js";
import { rateLimit } from "../rate-limit.js";

export const authRouter = Router();

const refreshCookie = "karobar_refresh";
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/auth",
  maxAge: Number(process.env.JWT_REFRESH_TTL_DAYS || 30) * 86400000,
});

function requireText(value, label, maxLength = 255) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} is required`);
  }
  return value.trim();
}

function publicUser(user) {
  return {
    id: user.id,
    organizationId: user.organizationId,
    roleId: user.roleId,
    name: user.name,
    email: user.email,
  };
}

async function createSession(user, res) {
  const tokenId = randomUUID();
  const { token, expiresAt } = createRefreshToken(user, tokenId);
  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at, created_at)
     VALUES ($1, $2, $3, $4, NULL, $5)`,
    [tokenId, user.id, hashToken(token), expiresAt, new Date()],
  );
  res.cookie(refreshCookie, token, cookieOptions());
  return createAccessToken(user);
}

function getRefreshToken(req) {
  const cookie = req.get("cookie") || "";
  const entry = cookie.split(";").map((part) => part.trim()).find((part) =>
    part.startsWith(`${refreshCookie}=`),
  );
  return entry ? entry.slice(refreshCookie.length + 1) : "";
}

function verifyRefreshToken(token) {
  const secret = process.env.JWT_REFRESH_SECRET;
  const claims = jwt.verify(token, secret, {
    issuer: "karobar-erp",
    audience: "karobar-erp-api",
  });
  if (typeof claims === "string" || claims.type !== "refresh" || !claims.jti) {
    throw new HttpError(401, "Authentication required");
  }
  return claims;
}

function clearRefreshCookie(res) {
  res.clearCookie(refreshCookie, { ...cookieOptions(), maxAge: undefined });
}

authRouter.post("/signup", rateLimit({ max: 5, windowMs: 60 * 60 * 1000 }), async (req, res, next) => {
  try {
    assertAuthConfiguration();
    const companyName = requireText(req.body?.companyName, "Company name");
    const name = requireText(req.body?.name, "Your name");
    const email = normalizeEmail(req.body?.email);
    const password = validatePassword(req.body?.password);
    const taxDetails = validateCompanyDetails({
      gstin: req.body?.gstin,
      pan: req.body?.pan,
    });
    const passwordHash = await bcrypt.hash(preparePassword(password), 12);
    const organizationId = randomUUID();
    const ownerRoleId = randomUUID();
    const adminRoleId = randomUUID();
    const memberRoleId = randomUUID();
    const userId = randomUUID();
    const now = new Date();

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO organizations (id, name, gstin, pan, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [organizationId, companyName, taxDetails.gstin, taxDetails.pan, now],
      );
      await client.query(
        `INSERT INTO roles (id, organization_id, name, permissions, created_at)
         VALUES ($1, $4, $5, $6::jsonb, $7),
                ($2, $4, $8, $9::jsonb, $7),
                ($3, $4, $10, $11::jsonb, $7)`,
        [
          ownerRoleId,
          adminRoleId,
          memberRoleId,
          organizationId,
          "Owner",
          JSON.stringify(["*"]),
          now,
          "Admin",
          JSON.stringify(["organization:read", "organization:update", "users:read", "users:invite"]),
          "Member",
          JSON.stringify(["organization:read"]),
        ],
      );
      await client.query(
        `INSERT INTO users (id, organization_id, role_id, name, email, password_hash, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [userId, organizationId, ownerRoleId, name, email, passwordHash, "active", now],
      );
    });

    const user = { id: userId, organizationId, roleId: ownerRoleId, name, email };
    const accessToken = await createSession(user, res);
    return res.status(201).json({ user: publicUser(user), accessToken });
  } catch (error) {
    if (isDuplicateEntry(error)) {
      return next(new HttpError(409, "An account or company with these details already exists"));
    }
    return next(error);
  }
});

authRouter.post("/login", rateLimit({ max: 10, windowMs: 15 * 60 * 1000 }), async (req, res, next) => {
  try {
    assertAuthConfiguration();
    const email = normalizeEmail(req.body?.email);
    if (typeof req.body?.password !== "string") {
      throw new HttpError(400, "Password is required");
    }
    const { rows } = await query(
      `SELECT id,
              organization_id AS "organizationId",
              role_id AS "roleId",
              name,
              email,
              password_hash AS "passwordHash",
              status
         FROM users
        WHERE email = $1
        LIMIT 1`,
      [email],
    );
    const user = rows[0];
    if (
      !user ||
      user.status !== "active" ||
      !(await bcrypt.compare(preparePassword(req.body.password), user.passwordHash))
    ) {
      throw new HttpError(401, "Email or password is incorrect");
    }
    const accessToken = await createSession(user, res);
    return res.json({ user: publicUser(user), accessToken });
  } catch (error) {
    return next(error);
  }
});

authRouter.post("/refresh", async (req, res, next) => {
  try {
    assertAuthConfiguration();
    const token = getRefreshToken(req);
    if (!token) {
      throw new HttpError(401, "Authentication required");
    }
    const claims = verifyRefreshToken(token);
    const { rows: sessions } = await query(
      `SELECT id, expires_at AS "expiresAt", revoked_at AS "revokedAt"
         FROM refresh_tokens
        WHERE id = $1 AND token_hash = $2
        LIMIT 1`,
      [claims.jti, hashToken(token)],
    );
    const session = sessions[0];
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new HttpError(401, "Authentication required");
    }

    const { rows: users } = await query(
      `SELECT id,
              organization_id AS "organizationId",
              role_id AS "roleId",
              name,
              email
         FROM users
        WHERE id = $1 AND status = 'active'
        LIMIT 1`,
      [claims.sub],
    );
    const user = users[0];
    if (!user) {
      throw new HttpError(401, "Authentication required");
    }

    const updated = await query(
      `UPDATE refresh_tokens
          SET revoked_at = $1
        WHERE id = $2 AND revoked_at IS NULL`,
      [new Date(), session.id],
    );
    if (updated.rowCount !== 1) {
      throw new HttpError(401, "Authentication required");
    }
    const accessToken = await createSession(user, res);
    return res.json({ user: publicUser(user), accessToken });
  } catch (error) {
    clearRefreshCookie(res);
    if (error instanceof HttpError) {
      return next(error);
    }
    if (error?.name === "JsonWebTokenError" || error?.name === "TokenExpiredError") {
      return next(new HttpError(401, "Authentication required"));
    }
    return next(error);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const token = getRefreshToken(req);
    if (token) {
      await query(
        `UPDATE refresh_tokens
            SET revoked_at = $1
          WHERE token_hash = $2 AND revoked_at IS NULL`,
        [new Date(), hashToken(token)],
      );
    }
    clearRefreshCookie(res);
    return res.sendStatus(204);
  } catch (error) {
    return next(error);
  }
});

authRouter.get("/me", authenticate, (req, res) => {
  res.json({
    user: {
      ...publicUser(req.auth),
      role: req.auth.roleName,
      permissions: req.auth.permissions,
    },
  });
});

authRouter.post("/password/forgot", rateLimit({ max: 5, windowMs: 60 * 60 * 1000 }), async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    assertSmtpConfiguration();
    const { rows } = await query(
      `SELECT id, email, status FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    const user = rows[0];
    if (!user || user.status !== "active") {
      return res.status(202).json({ message: "If the account exists, password reset instructions will be emailed" });
    }

    const rawToken = newOpaqueToken();
    const resetId = randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE password_reset_tokens
            SET used_at = $1
          WHERE user_id = $2 AND used_at IS NULL`,
        [new Date(), user.id],
      );
      await client.query(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
         VALUES ($1, $2, $3, $4, NULL, $5)`,
        [resetId, user.id, hashToken(rawToken), expiresAt, new Date()],
      );
    });
    try {
      await sendEmail({
        to: user.email,
        subject: "Reset your Karobar ERP password",
        text: `Use this link within 30 minutes to reset your password: ${frontendUrl("/reset-password", rawToken)}`,
      });
    } catch (error) {
      await query(`DELETE FROM password_reset_tokens WHERE id = $1`, [resetId]);
      console.error("Password reset email delivery failed:", error);
      return res.status(202).json({ message: "If the account exists, password reset instructions will be emailed" });
    }
    return res.status(202).json({ message: "If the account exists, password reset instructions will be emailed" });
  } catch (error) {
    return next(error);
  }
});

authRouter.post("/password/reset", rateLimit({ max: 10, windowMs: 60 * 60 * 1000 }), async (req, res, next) => {
  try {
    const token = requireText(req.body?.token, "Reset token", 128);
    const password = validatePassword(req.body?.password);
    const tokenHash = hashToken(token);
    const { rows } = await query(
      `SELECT id, user_id AS "userId"
         FROM password_reset_tokens
        WHERE token_hash = $1
          AND used_at IS NULL
          AND expires_at > $2
        LIMIT 1`,
      [tokenHash, new Date()],
    );
    const reset = rows[0];
    if (!reset) {
      throw new HttpError(400, "Reset token is invalid or expired");
    }

    const passwordHash = await bcrypt.hash(preparePassword(password), 12);
    await withTransaction(async (client) => {
      const now = new Date();
      const updated = await client.query(
        `UPDATE password_reset_tokens
            SET used_at = $1
          WHERE id = $2
            AND used_at IS NULL
            AND expires_at > $1`,
        [now, reset.id],
      );
      if (updated.rowCount !== 1) {
        throw new HttpError(400, "Reset token is invalid or expired");
      }
      await client.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
        passwordHash,
        reset.userId,
      ]);
      await client.query(
        `UPDATE refresh_tokens
            SET revoked_at = $1
          WHERE user_id = $2 AND revoked_at IS NULL`,
        [now, reset.userId],
      );
      await client.query(
        `UPDATE password_reset_tokens
            SET used_at = $1
          WHERE user_id = $2 AND used_at IS NULL`,
        [now, reset.userId],
      );
    });
    clearRefreshCookie(res);
    return res.json({ message: "Password has been reset. Please log in again." });
  } catch (error) {
    return next(error);
  }
});
