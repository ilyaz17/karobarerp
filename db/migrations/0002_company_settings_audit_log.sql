CREATE TABLE audit_log (
  id CHAR(36) NOT NULL PRIMARY KEY,
  organization_id CHAR(36) NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id CHAR(36) NOT NULL REFERENCES users (id),
  field VARCHAR(64) NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_organization_index ON audit_log (organization_id, changed_at);

-- Admins may edit the company tax details from company settings.
UPDATE roles
   SET permissions = permissions || '["organization:update"]'::jsonb
 WHERE lower(name) = 'admin'
   AND NOT permissions @> '["organization:update"]'::jsonb
   AND NOT permissions @> '["*"]'::jsonb;
