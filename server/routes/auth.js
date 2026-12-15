import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { and, eq, gt, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDatabase } from "../db.js";
import { organizations, passwordResetTokens, refreshTokens, roles, users } from "../schema.js";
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
  const db = getDatabase();
  const tokenId = randomUUID();
  const { token, expiresAt } = createRefreshToken(user, tokenId);
  await db.insert(refreshTokens).values({
    id: tokenId,
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
    revokedAt: null,
    createdAt: new Date(),
  });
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
    const db = getDatabase();

    await db.transaction(async (tx) => {
      await tx.insert(organizations).values({
        id: organizationId,
        name: companyName,
        ...taxDetails,
        createdAt: new Date(),
      });
      await tx.insert(roles).values([
        {
          id: ownerRoleId,
          organizationId,
          name: "Owner",
          permissions: ["*"],
          createdAt: new Date(),
        },
        {
          id: adminRoleId,
          organizationId,
          name: "Admin",
          permissions: ["organization:read", "users:read", "users:invite"],
          createdAt: new Date(),
        },
        {
          id: memberRoleId,
          organizationId,
          name: "Member",
          permissions: ["organization:read"],
          createdAt: new Date(),
        },
      ]);
      await tx.insert(users).values({
        id: userId,
        organizationId,
        roleId: ownerRoleId,
        name,
        email,
        passwordHash,
        status: "active",
        createdAt: new Date(),
      });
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
    const db = getDatabase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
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
    const db = getDatabase();
    const [session] = await db
      .select({ id: refreshTokens.id, expiresAt: refreshTokens.expiresAt, revokedAt: refreshTokens.revokedAt })
      .from(refreshTokens)
      .where(and(eq(refreshTokens.id, claims.jti), eq(refreshTokens.tokenHash, hashToken(token))))
      .limit(1);
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new HttpError(401, "Authentication required");
    }

    const [user] = await db
      .select({
        id: users.id,
        organizationId: users.organizationId,
        roleId: users.roleId,
        name: users.name,
        email: users.email,
      })
      .from(users)
      .where(and(eq(users.id, claims.sub), eq(users.status, "active")))
      .limit(1);
    if (!user) {
      throw new HttpError(401, "Authentication required");
    }

    const [updated] = await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, session.id), isNull(refreshTokens.revokedAt)));
    if (updated.affectedRows !== 1) {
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
      const db = getDatabase();
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.tokenHash, hashToken(token)), isNull(refreshTokens.revokedAt)));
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
    const db = getDatabase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || user.status !== "active") {
      return res.status(202).json({ message: "If the account exists, password reset instructions will be emailed" });
    }

    const rawToken = newOpaqueToken();
    const resetId = randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));
      await tx.insert(passwordResetTokens).values({
        id: resetId,
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt,
        usedAt: null,
        createdAt: new Date(),
      });
    });
    try {
      await sendEmail({
        to: user.email,
        subject: "Reset your Karobar ERP password",
        text: `Use this link within 30 minutes to reset your password: ${frontendUrl("/reset-password", rawToken)}`,
      });
    } catch (error) {
      await db.delete(passwordResetTokens).where(eq(passwordResetTokens.id, resetId));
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
    const db = getDatabase();
    const [reset] = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!reset) {
      throw new HttpError(400, "Reset token is invalid or expired");
    }

    const passwordHash = await bcrypt.hash(preparePassword(password), 12);
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(passwordResetTokens.id, reset.id),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, new Date()),
          ),
        );
      if (updated.affectedRows !== 1) {
        throw new HttpError(400, "Reset token is invalid or expired");
      }
      await tx.update(users).set({ passwordHash }).where(eq(users.id, reset.userId));
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, reset.userId), isNull(refreshTokens.revokedAt)));
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.userId, reset.userId), isNull(passwordResetTokens.usedAt)));
    });
    clearRefreshCookie(res);
    return res.json({ message: "Password has been reset. Please log in again." });
  } catch (error) {
    return next(error);
  }
});
