-- LAWYER INBOX: one screen for every chat (own WhatsApp, Messenger, Instagram, the website chat), the website chat + its assistant on by default,
-- the customers' inquiries (callbacks and «talk to a person» requests), and a permission to see and answer them.
INSERT INTO core.permissions (code, name) VALUES ('legal.inbox.read','View chats and inquiries'),('legal.inbox.manage','Reply to chats and handle inquiries') ON CONFLICT (code) DO NOTHING;
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.tenant_id IS NULL AND p.code IN ('legal.inbox.read','legal.inbox.manage') AND r.code IN ('LAWYER_OWNER','LEGAL_SECRETARY') ON CONFLICT DO NOTHING;

ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS web_chat BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS bot_web BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS wa_inbox BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS legal.inquiries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    kind            VARCHAR(10) NOT NULL CHECK (kind IN ('CALLBACK', 'HUMAN', 'MESSAGE')),
    name            VARCHAR(150) NOT NULL DEFAULT '',
    phone           VARCHAR(30) NOT NULL DEFAULT '',
    topic           VARCHAR(1000) NOT NULL DEFAULT '',
    area            VARCHAR(60) NOT NULL DEFAULT '',
    channel         VARCHAR(12) NOT NULL DEFAULT 'WEB',
    conversation_id UUID REFERENCES chat.conversations(id) ON DELETE SET NULL,
    status          VARCHAR(10) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'CONTACTED', 'DONE')),
    note            VARCHAR(500) NOT NULL DEFAULT '',
    handled_by      UUID REFERENCES core.users(id),
    handled_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_inquiries_tenant ON legal.inquiries (tenant_id, status, created_at DESC);
