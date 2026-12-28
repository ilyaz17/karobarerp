CREATE TABLE crm_contacts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  organization_id CHAR(36) NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254),
  phone VARCHAR(32),
  company VARCHAR(160),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX crm_contacts_org_name_idx ON crm_contacts (organization_id, name);

CREATE TABLE crm_leads (
  id CHAR(36) NOT NULL PRIMARY KEY,
  organization_id CHAR(36) NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  contact_id CHAR(36) REFERENCES crm_contacts (id) ON DELETE SET NULL,
  title VARCHAR(180) NOT NULL,
  company VARCHAR(160),
  contact_name VARCHAR(160) NOT NULL,
  email VARCHAR(254),
  phone VARCHAR(32),
  source VARCHAR(64),
  value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  stage VARCHAR(24) NOT NULL DEFAULT 'new' CHECK (stage IN ('new','qualified','proposal','won','lost')),
  follow_up_at TIMESTAMPTZ,
  notes TEXT,
  converted_at TIMESTAMPTZ,
  created_by CHAR(36) REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX crm_leads_org_stage_idx ON crm_leads (organization_id, stage);
CREATE INDEX crm_leads_org_follow_up_idx ON crm_leads (organization_id, follow_up_at);
CREATE INDEX crm_leads_org_created_idx ON crm_leads (organization_id, created_at DESC);

CREATE TABLE crm_customers (
  id CHAR(36) NOT NULL PRIMARY KEY,
  organization_id CHAR(36) NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  contact_id CHAR(36) REFERENCES crm_contacts (id) ON DELETE SET NULL,
  source_lead_id CHAR(36) REFERENCES crm_leads (id) ON DELETE SET NULL,
  name VARCHAR(160) NOT NULL,
  company VARCHAR(160),
  email VARCHAR(254),
  phone VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crm_customers_source_lead_unique UNIQUE (source_lead_id)
);
CREATE INDEX crm_customers_org_name_idx ON crm_customers (organization_id, name);

-- CRM is available to built-in owners and admins; custom roles can be granted CRM permissions.
UPDATE roles
   SET permissions = permissions || '["crm:read","crm:write"]'::jsonb
 WHERE lower(name) IN ('owner','admin')
   AND NOT permissions @> '["*"]'::jsonb;
