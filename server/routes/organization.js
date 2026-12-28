import { Router } from "express";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../db.js";
import { authenticate, requirePermission } from "../auth.js";
import { hasPermission, validateCompanyDetails } from "../auth-utils.js";
import { HttpError, isDuplicateEntry } from "../errors.js";

export const organizationRouter = Router();

const organizationColumns = `id, name, gstin, pan, created_at AS "createdAt"`;

organizationRouter.get(
  "/organization",
  authenticate,
  requirePermission("organization:read"),
  async (req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT ${organizationColumns}
           FROM organizations
          WHERE id = $1
          LIMIT 1`,
        [req.auth.organizationId],
      );
      const organization = rows[0];
      if (!organization) {
        throw new HttpError(404, "Organization not found");
      }
      return res.json({
        organization,
        canEditTaxDetails: hasPermission(req.auth.permissions, "organization:update"),
      });
    } catch (error) {
      return next(error);
    }
  },
);

organizationRouter.patch(
  "/organization",
  authenticate,
  requirePermission("organization:update"),
  async (req, res, next) => {
    try {
      const taxDetails = validateCompanyDetails({
        gstin: req.body?.gstin,
        pan: req.body?.pan,
      });

      const organization = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `SELECT ${organizationColumns}
             FROM organizations
            WHERE id = $1
            FOR UPDATE`,
          [req.auth.organizationId],
        );
        const current = rows[0];
        if (!current) {
          throw new HttpError(404, "Organization not found");
        }

        const changes = [
          { field: "gstin", oldValue: current.gstin, newValue: taxDetails.gstin },
          { field: "pan", oldValue: current.pan, newValue: taxDetails.pan },
        ].filter((change) => change.oldValue !== change.newValue);

        if (changes.length === 0) {
          return current;
        }

        const updated = await client.query(
          `UPDATE organizations
              SET gstin = $1, pan = $2
            WHERE id = $3
        RETURNING ${organizationColumns}`,
          [taxDetails.gstin, taxDetails.pan, current.id],
        );
        const now = new Date();
        for (const change of changes) {
          await client.query(
            `INSERT INTO audit_log
               (id, organization_id, user_id, field, old_value, new_value, changed_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              randomUUID(),
              current.id,
              req.auth.id,
              change.field,
              change.oldValue,
              change.newValue,
              now,
            ],
          );
        }
        return updated.rows[0];
      });

      return res.json({ organization });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        return next(new HttpError(409, "Another company already uses this GSTIN or PAN"));
      }
      return next(error);
    }
  },
);
