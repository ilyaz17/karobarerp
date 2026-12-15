import {
  char,
  datetime,
  index,
  json,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const organizations = mysqlTable(
  "organizations",
  {
    id: char("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    gstin: varchar("gstin", { length: 15 }),
    pan: varchar("pan", { length: 10 }),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    gstinUnique: uniqueIndex("organizations_gstin_unique").on(table.gstin),
    panUnique: uniqueIndex("organizations_pan_unique").on(table.pan),
  }),
);

export const roles = mysqlTable(
  "roles",
  {
    id: char("id", { length: 36 }).primaryKey(),
    organizationId: char("organization_id", { length: 36 }).notNull(),
    name: varchar("name", { length: 64 }).notNull(),
    permissions: json("permissions").notNull(),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    organizationNameUnique: uniqueIndex("roles_organization_name_unique").on(
      table.organizationId,
      table.name,
    ),
  }),
);

export const users = mysqlTable(
  "users",
  {
    id: char("id", { length: 36 }).primaryKey(),
    organizationId: char("organization_id", { length: 36 }).notNull(),
    roleId: char("role_id", { length: 36 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    emailUnique: uniqueIndex("users_email_unique").on(table.email),
    organizationIndex: index("users_organization_index").on(table.organizationId),
  }),
);

export const refreshTokens = mysqlTable(
  "refresh_tokens",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 }).notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    expiresAt: datetime("expires_at").notNull(),
    revokedAt: datetime("revoked_at"),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("refresh_tokens_hash_unique").on(table.tokenHash),
    userIndex: index("refresh_tokens_user_index").on(table.userId),
  }),
);

export const invitations = mysqlTable(
  "invitations",
  {
    id: char("id", { length: 36 }).primaryKey(),
    organizationId: char("organization_id", { length: 36 }).notNull(),
    roleId: char("role_id", { length: 36 }).notNull(),
    invitedBy: char("invited_by", { length: 36 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    expiresAt: datetime("expires_at").notNull(),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("invitations_hash_unique").on(table.tokenHash),
    organizationEmailUnique: uniqueIndex("invitations_organization_email_unique").on(
      table.organizationId,
      table.email,
    ),
  }),
);

export const passwordResetTokens = mysqlTable(
  "password_reset_tokens",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 }).notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    expiresAt: datetime("expires_at").notNull(),
    usedAt: datetime("used_at"),
    createdAt: datetime("created_at").notNull(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("password_reset_tokens_hash_unique").on(table.tokenHash),
    userIndex: index("password_reset_tokens_user_index").on(table.userId),
  }),
);
