-- LAW FIRMS: one office with several lawyers (each sees only their own cases/clients/appointments), a money-visibility switch for every kind of business,
-- finer screen permissions for the lawyers' setup screens, and the new lawyer pricing (single lawyer 250 / office 500, 14% VAT added on the invoice).

-- 1) permissions
INSERT INTO core.permissions (code, name) VALUES
 ('money.view','See amounts of money'),('money.manage','Record money (fees, payments)'),
 ('legal.website.read','View the website settings'),('legal.website.manage','Edit the website'),
 ('legal.channels.read','View social and assistant settings'),('legal.channels.manage','Manage social and assistant'),
 ('legal.services.read','View services'),('legal.services.manage','Manage services'),
 ('legal.whatsapp.read','View WhatsApp settings'),('legal.whatsapp.manage','Manage WhatsApp'),
 ('legal.start.read','View the guided setup'),('legal.start.manage','Use the guided setup'),
 ('legal.firm.manage','Manage the office lawyers and assign cases'),
 ('legal.expense.own','Record own expenses')
ON CONFLICT (code) DO NOTHING;

INSERT INTO core.roles (code, name, scope) VALUES ('LAWYER_FIRM','Office lawyer','TENANT') ON CONFLICT DO NOTHING;

-- the owner gets everything new
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.code = 'LAWYER_OWNER' AND r.tenant_id IS NULL AND p.code IN ('legal.website.read','legal.website.manage','legal.channels.read','legal.channels.manage','legal.services.read','legal.services.manage',
  'legal.whatsapp.read','legal.whatsapp.manage','legal.start.read','legal.start.manage','legal.firm.manage','legal.expense.own')
ON CONFLICT DO NOTHING;
-- an office lawyer can always record their own expenses
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p WHERE r.code = 'LAWYER_FIRM' AND r.tenant_id IS NULL AND p.code = 'legal.expense.own' ON CONFLICT DO NOTHING;
-- money: every existing fixed role keeps seeing amounts; hand-picked staff get it only from their screen choice (the *_STAFF roles and the office lawyer role do not carry it)
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.scope = 'TENANT' AND r.tenant_id IS NULL AND r.code NOT IN ('CUSTOMER','PATIENT','GUARDIAN','LAWYER_FIRM') AND r.code NOT LIKE '%\_STAFF' AND p.code IN ('money.view','money.manage')
ON CONFLICT DO NOTHING;

-- 2) hand-picked staff keep what they could do: the old "settings" screen of a lawyer's office becomes several screens, "finance" becomes "money",
--    and every other business gets the "money" screen at the level they already had on their screens.
INSERT INTO core.membership_screen_access (membership_id, screen, level)
SELECT a.membership_id, s.screen, a.level FROM core.membership_screen_access a
JOIN core.user_tenant_memberships m ON m.id = a.membership_id JOIN core.tenants t ON t.id = m.tenant_id
CROSS JOIN (VALUES ('website'),('channels'),('services'),('whatsapp'),('start')) AS s(screen)
WHERE t.tenant_type = 'LAWYER' AND a.screen = 'settings' ON CONFLICT DO NOTHING;
INSERT INTO core.membership_screen_access (membership_id, screen, level)
SELECT a.membership_id, 'money', a.level FROM core.membership_screen_access a
JOIN core.user_tenant_memberships m ON m.id = a.membership_id JOIN core.tenants t ON t.id = m.tenant_id
WHERE t.tenant_type = 'LAWYER' AND a.screen = 'finance' ON CONFLICT DO NOTHING;
DELETE FROM core.membership_screen_access a USING core.user_tenant_memberships m, core.tenants t
WHERE m.id = a.membership_id AND t.id = m.tenant_id AND t.tenant_type = 'LAWYER' AND a.screen = 'finance';
INSERT INTO core.membership_screen_access (membership_id, screen, level)
SELECT a.membership_id, 'money', CASE WHEN bool_or(a.level = 'WRITE') THEN 'WRITE' ELSE 'READ' END FROM core.membership_screen_access a
JOIN core.user_tenant_memberships m ON m.id = a.membership_id JOIN core.tenants t ON t.id = m.tenant_id
WHERE t.tenant_type <> 'LAWYER' AND a.screen <> 'money' GROUP BY a.membership_id ON CONFLICT DO NOTHING;

-- 3) the office: several lawyers, each with their own cases, clients and appointments
CREATE TABLE IF NOT EXISTS legal.case_lawyers (
    case_id   UUID NOT NULL REFERENCES legal.cases(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (case_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_legal_case_lawyers_user ON legal.case_lawyers (tenant_id, user_id);
CREATE TABLE IF NOT EXISTS legal.client_lawyers (
    client_id UUID NOT NULL REFERENCES legal.clients(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (client_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_legal_client_lawyers_user ON legal.client_lawyers (tenant_id, user_id);
ALTER TABLE legal.bookings ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES core.users(id);
CREATE INDEX IF NOT EXISTS idx_legal_bookings_assigned ON legal.bookings (tenant_id, assigned_to);
INSERT INTO legal.case_lawyers (case_id, user_id, tenant_id) SELECT id, assigned_to, tenant_id FROM legal.cases WHERE assigned_to IS NOT NULL ON CONFLICT DO NOTHING;
ALTER TABLE legal.expenses ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(150);

-- 4) pricing: single lawyer 250 / month (LAWYER_PRO), office of two or more lawyers 500 / month (LAWYER_FIRM); 14% VAT is added on the request / invoice
INSERT INTO billing.subscription_plans (code, tenant_type, name, price_minor, currency, "interval", sort_order) VALUES
 ('LAWYER_FIRM','LAWYER','Office (two lawyers or more)', 50000,'EGP','MONTH',40),
 ('LAWYER_FIRM_YEARLY','LAWYER','Office (yearly)', 500000,'EGP','YEAR',45)
ON CONFLICT (code) DO NOTHING;
INSERT INTO billing.subscription_plan_features (plan_id, feature_key, enabled, limit_value)
SELECT p.id, f.feature_key, f.enabled, f.limit_value FROM billing.subscription_plans p
JOIN billing.subscription_plan_features f ON f.plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO')
WHERE p.code IN ('LAWYER_FIRM','LAWYER_FIRM_YEARLY') ON CONFLICT DO NOTHING;
INSERT INTO billing.subscription_plan_features (plan_id, feature_key, enabled, limit_value)
SELECT id, 'max_lawyers', TRUE, CASE WHEN code IN ('LAWYER_PRO','LAWYER_PRO_YEARLY') THEN 1 ELSE NULL END FROM billing.subscription_plans WHERE tenant_type = 'LAWYER' AND code <> 'LAWYER_FREE'
ON CONFLICT DO NOTHING;
INSERT INTO billing.subscription_plan_features (plan_id, feature_key, enabled, limit_value)
SELECT id, 'max_lawyers', TRUE, NULL FROM billing.subscription_plans WHERE code = 'LAWYER_FREE' ON CONFLICT DO NOTHING;
UPDATE billing.subscription_plans SET name = 'Single lawyer' WHERE code = 'LAWYER_PRO';
UPDATE billing.subscription_plans SET name = 'Single lawyer (yearly)' WHERE code = 'LAWYER_PRO_YEARLY';
ALTER TABLE billing.pay_requests ADD COLUMN IF NOT EXISTS vat_minor BIGINT NOT NULL DEFAULT 0;
