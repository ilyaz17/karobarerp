# karobarerp
Karobar ERP is a cloud ERP built for Indian businesses. It covers GST-ready billing, inventory, purchases, accounts, HR, and reports in one place. Small businesses start with the core modules and add extra modules as they grow. Corporate teams can use the same platform with higher limits, more users, and advanced add-ons.

## C1 API setup

The Express API uses PostgreSQL via the `pg` driver, with plain SQL migrations in `db/migrations`. Copy `.env.example` to `.env`, configure the database, JWT secrets, and SMTP settings, then run `npm run db:migrate` and `npm run server`. The API also applies pending migrations at startup. `npm run dev` starts the API and Vite frontend.

Required environment variables:

```text
DATABASE_URL=postgresql://user:password@host:5432/karobarerp
JWT_ACCESS_SECRET=<unique random value of at least 32 characters>
JWT_REFRESH_SECRET=<different unique random value of at least 32 characters>
SMTP_HOST=<smtp host>
SMTP_PORT=587
SMTP_FROM=<verified sender address>
SMTP_USER=<smtp username, if required>
SMTP_PASSWORD=<smtp password, if required>
FRONTEND_ORIGIN=http://localhost:5173
```

SMTP is required to send invitations and password-reset links. `JWT_ACCESS_TTL` defaults to `15m`; `JWT_REFRESH_TTL_DAYS` defaults to `30` and can be set from 1 to 90. Set `SMTP_SECURE=true` for SMTP-over-TLS configurations where appropriate. Refresh tokens are stored as hashes in HTTP-only cookies; access tokens are returned in JSON for bearer authentication.

Implemented C1 endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` | Create an organization, owner, and default roles |
| POST | `/api/auth/login` | Authenticate and issue access/refresh tokens |
| POST | `/api/auth/refresh` | Rotate the refresh token and issue a new access token |
| POST | `/api/auth/logout` | Revoke the current refresh token |
| GET | `/api/auth/me` | Return the current user, role, and permissions |
| POST | `/api/auth/password/forgot` | Send a short-lived password-reset link |
| POST | `/api/auth/password/reset` | Set a new password and revoke active sessions |
| GET | `/api/users`, `/api/roles` | List users and organization roles (permission-gated) |
| GET | `/api/organization` | Read the authenticated user's organization details |
| POST, PATCH | `/api/roles` | Create or update custom role permissions (owner-only) |
| POST | `/api/users/invitations` | Invite a user by email with an organization role |
| POST | `/api/users/invitations/accept` | Accept an invitation and set a password |

Passwords must be 12–128 characters. Signup accepts `companyName`, `name`, `email`, `password`, and optional GSTIN/PAN. Invites expire after 7 days and password-reset links after 30 minutes. `npm test` runs backend unit tests and `npm run build` builds the frontend.
