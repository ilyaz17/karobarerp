import { Router } from "express";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../db.js";
import { authenticate, requirePermission } from "../auth.js";
import { HttpError, isDuplicateEntry } from "../errors.js";

export const crmRouter = Router();
const stages = new Set(["new", "qualified", "proposal", "won", "lost"]);

function text(value, label, max = 180, optional = false) {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, `${label} is required (max ${max} characters)`);
  }
  return value.trim();
}
function optionalText(value, label, max = 254) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) throw new HttpError(400, `${label} is too long`);
  return value.trim() || null;
}
function leadInput(body, partial = false) {
  const input = {};
  if (!partial || body.title !== undefined) input.title = text(body.title, "Lead title");
  if (!partial || body.contactName !== undefined) input.contactName = text(body.contactName, "Contact name", 160);
  for (const [key, field, max] of [["company","company",160],["email","email",254],["phone","phone",32],["source","source",64],["notes","notes",5000]]) {
    if (!partial || body[key] !== undefined) input[field] = optionalText(body[key], field, max);
  }
  if (!partial || body.value !== undefined) {
    const value = Number(body.value ?? 0);
    if (!Number.isFinite(value) || value < 0 || value > 999999999999) throw new HttpError(400, "Lead value must be a non-negative number");
    input.value = value;
  }
  if (!partial || body.stage !== undefined) {
    const stage = body.stage ?? "new";
    if (!stages.has(stage)) throw new HttpError(400, "Invalid pipeline stage");
    input.stage = stage;
  }
  if (!partial || body.followUpAt !== undefined) {
    const date = body.followUpAt ? new Date(body.followUpAt) : null;
    if (body.followUpAt && Number.isNaN(date.getTime())) throw new HttpError(400, "Follow-up date is invalid");
    input.followUpAt = date;
  }
  return input;
}
const columns = `id, title, company, contact_name AS "contactName", email, phone, source,
  value::float8 AS value, stage, follow_up_at AS "followUpAt", notes,
  contact_id AS "contactId", converted_at AS "convertedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

crmRouter.get("/crm/summary", authenticate, requirePermission("crm:read"), async (req,res,next) => {
  try {
    const [counts, followups] = await Promise.all([
      query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE stage='new')::int AS new,
        count(*) FILTER (WHERE stage='qualified')::int AS qualified,
        count(*) FILTER (WHERE stage='proposal')::int AS proposal,
        count(*) FILTER (WHERE stage='won')::int AS won,
        count(*) FILTER (WHERE stage='lost')::int AS lost,
        COALESCE(sum(value) FILTER (WHERE stage NOT IN ('won','lost')),0)::float8 AS pipeline_value
        FROM crm_leads WHERE organization_id=$1`, [req.auth.organizationId]),
      query(`SELECT ${columns} FROM crm_leads
        WHERE organization_id=$1 AND follow_up_at IS NOT NULL AND follow_up_at >= now()
          AND stage NOT IN ('won','lost')
        ORDER BY follow_up_at ASC LIMIT 5`, [req.auth.organizationId]),
    ]);
    return res.json({ summary: counts.rows[0], upcomingFollowUps: followups.rows });
  } catch(error) { return next(error); }
});

crmRouter.get("/crm/leads", authenticate, requirePermission("crm:read"), async (req,res,next) => {
  try {
    const values=[req.auth.organizationId];
    let where="organization_id=$1";
    if (req.query.stage && stages.has(req.query.stage)) { values.push(req.query.stage); where += " AND stage=$2"; }
    const { rows }=await query(`SELECT ${columns} FROM crm_leads WHERE ${where} ORDER BY updated_at DESC LIMIT 250`,values);
    return res.json({ leads: rows });
  } catch(error) { return next(error); }
});

crmRouter.post("/crm/leads", authenticate, requirePermission("crm:write"), async (req,res,next) => {
  try {
    const v=leadInput(req.body || {});
    const id=randomUUID(), now=new Date();
    const { rows }=await query(`INSERT INTO crm_leads
      (id,organization_id,title,company,contact_name,email,phone,source,value,stage,follow_up_at,notes,created_by,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) RETURNING ${columns}`,
      [id,req.auth.organizationId,v.title,v.company,v.contactName,v.email,v.phone,v.source,v.value,v.stage,v.followUpAt,v.notes,req.auth.id,now]);
    return res.status(201).json({lead:rows[0]});
  } catch(error) { return next(error); }
});

crmRouter.patch("/crm/leads/:id", authenticate, requirePermission("crm:write"), async (req,res,next) => {
  try {
    const v=leadInput(req.body || {},true);
    const fields={title:"title",company:"company",contactName:"contact_name",email:"email",phone:"phone",source:"source",value:"value",stage:"stage",followUpAt:"follow_up_at",notes:"notes"};
    const keys=Object.keys(v);
    if(!keys.length) throw new HttpError(400,"No lead fields supplied");
    const sets=keys.map((key,i)=>`${fields[key]}=$${i+3}`);
    const values=[req.auth.organizationId,req.params.id,...keys.map(k=>v[k]),new Date()];
    const {rows}=await query(`UPDATE crm_leads SET ${sets.join(",")}, updated_at=$${values.length}
      WHERE organization_id=$1 AND id=$2 AND converted_at IS NULL RETURNING ${columns}`,values);
    if(!rows[0]) throw new HttpError(404,"Lead not found or already converted");
    return res.json({lead:rows[0]});
  } catch(error) { return next(error); }
});

crmRouter.delete("/crm/leads/:id", authenticate, requirePermission("crm:write"), async (req,res,next) => {
  try {
    const {rowCount}=await query("DELETE FROM crm_leads WHERE id=$1 AND organization_id=$2 AND converted_at IS NULL",[req.params.id,req.auth.organizationId]);
    if(!rowCount) throw new HttpError(404,"Lead not found or already converted");
    return res.sendStatus(204);
  } catch(error) { return next(error); }
});

crmRouter.post("/crm/leads/:id/convert", authenticate, requirePermission("crm:write"), async (req,res,next) => {
  try {
    const customer=await withTransaction(async client=>{
      const {rows}=await client.query(`SELECT * FROM crm_leads WHERE id=$1 AND organization_id=$2 FOR UPDATE`,[req.params.id,req.auth.organizationId]);
      const lead=rows[0];
      if(!lead) throw new HttpError(404,"Lead not found");
      if(lead.converted_at) throw new HttpError(409,"Lead has already been converted");
      const contactId=randomUUID(), customerId=randomUUID(), now=new Date();
      await client.query(`INSERT INTO crm_contacts (id,organization_id,name,email,phone,company,notes,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
        [contactId,req.auth.organizationId,lead.contact_name,lead.email,lead.phone,lead.company,lead.notes,now]);
      const {rows:created}=await client.query(`INSERT INTO crm_customers
        (id,organization_id,contact_id,source_lead_id,name,company,email,phone,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING id,name,company,email,phone,created_at AS "createdAt"`,
        [customerId,req.auth.organizationId,contactId,lead.id,lead.contact_name,lead.company,lead.email,lead.phone,now]);
      await client.query("UPDATE crm_leads SET contact_id=$1, converted_at=$2, stage='won', updated_at=$2 WHERE id=$3",[contactId,now,lead.id]);
      return created[0];
    });
    return res.status(201).json({customer});
  } catch(error) { if(isDuplicateEntry(error)) return next(new HttpError(409,"Lead has already been converted")); return next(error); }
});

crmRouter.get("/crm/contacts", authenticate, requirePermission("crm:read"), async(req,res,next)=>{
  try {
    const {rows}=await query(`SELECT id,name,email,phone,company,notes,created_at AS "createdAt"
      FROM crm_contacts WHERE organization_id=$1 ORDER BY name LIMIT 250`,[req.auth.organizationId]);
    return res.json({contacts:rows});
  } catch(error){return next(error);}
});
