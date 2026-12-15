import jwt from "jsonwebtoken";
import { and, eq } from "drizzle-orm";
import { getDatabase } from "./db.js";
import { roles, users } from "./schema.js";
import { HttpError } from "./errors.js";
import { hasPermission } from "./auth-utils.js";

const issuer = "karobar-erp";
const audience = "karobar-erp-api";

function authSecrets() {
  const accessSecret = process.env.JWT_ACCESS_SECRET;
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (
    !accessSecret ||
    !refreshSecret ||
    accessSecret.length < 32 ||
    refreshSecret.length < 32 ||
    accessSecret === refreshSecret
  ) {
    throw new Error(
      "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different values of at least 32 characters",
    );
  }
  return { accessSecret, refreshSecret };
}

export function assertAuthConfiguration() {
  authSecrets();
}

export function createAccessToken(user) {
  const { accessSecret } = authSecrets();
  return jwt.sign(
    { organizationId: user.organizationId, roleId: user.roleId, type: "access" },
    accessSecret,
    { subject: user.id, issuer, audience, expiresIn: process.env.JWT_ACCESS_TTL || "15m" },
  );
}

export function createRefreshToken(user, tokenId) {
  const { refreshSecret } = authSecrets();
  const refreshDays = Number(process.env.JWT_REFRESH_TTL_DAYS || 30);
  if (!Number.isInteger(refreshDays) || refreshDays < 1 || refreshDays > 90) {
    throw new Error("JWT_REFRESH_TTL_DAYS must be between 1 and 90");
  }
  const token = jwt.sign(
    {
      organizationId: user.organizationId,
      roleId: user.roleId,
      type: "refresh",
    },
    refreshSecret,
    {
      subject: user.id,
      jwtid: tokenId,
      issuer,
      audience,
      expiresIn: `${refreshDays}d`,
    },
  );
  return { token, expiresAt: new Date(Date.now() + refreshDays * 86400000) };
}

function verifyAccessToken(token) {
  const { accessSecret } = authSecrets();
  const claims = jwt.verify(token, accessSecret, { issuer, audience });
  if (typeof claims === "string" || claims.type !== "access") {
    throw new HttpError(401, "Authentication required");
  }
  return claims;
}

export async function authenticate(req, res, next) {
  const authorization = req.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) {
    return next(new HttpError(401, "Authentication required"));
  }

  try {
    const claims = verifyAccessToken(token);
    const db = getDatabase();
    const [result] = await db
      .select({
        id: users.id,
        organizationId: users.organizationId,
        name: users.name,
        email: users.email,
        roleId: roles.id,
        roleName: roles.name,
        permissions: roles.permissions,
        status: users.status,
      })
      .from(users)
      .innerJoin(
        roles,
        and(eq(roles.id, users.roleId), eq(roles.organizationId, users.organizationId)),
      )
      .where(
        and(
          eq(users.id, claims.sub),
          eq(users.organizationId, claims.organizationId),
          eq(users.status, "active"),
        ),
      )
      .limit(1);

    if (!result) {
      return next(new HttpError(401, "Authentication required"));
    }
    req.auth = result;
    return next();
  } catch (error) {
    if (error instanceof HttpError) {
      return next(error);
    }
    if (error?.name === "JsonWebTokenError" || error?.name === "TokenExpiredError") {
      return next(new HttpError(401, "Authentication required"));
    }
    return next(error);
  }
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.auth || !hasPermission(req.auth.permissions, permission)) {
      return next(new HttpError(403, "You do not have permission to perform this action"));
    }
    return next();
  };
}
