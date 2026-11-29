-- Lawyers phase 4: the client portal on the web (and the same API for the app). The lawyer decides what a client sees: a case update
-- (an action) or a document is shown only when it is shared; clients can send documents and messages to the office.

ALTER TABLE legal.case_actions ADD COLUMN IF NOT EXISTS shared_with_client BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE legal.case_documents
    ADD COLUMN IF NOT EXISTS shared_with_client BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS uploaded_by_client UUID REFERENCES legal.clients(id) ON DELETE SET NULL;

-- Messages between a client and the office, optionally about one case.
CREATE TABLE IF NOT EXISTS legal.portal_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    client_id UUID NOT NULL REFERENCES legal.clients(id) ON DELETE CASCADE,
    case_id UUID REFERENCES legal.cases(id) ON DELETE SET NULL,
    sender VARCHAR(6) NOT NULL CHECK (sender IN ('CLIENT','OFFICE')),
    sender_user UUID,
    body VARCHAR(2000) NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_portal_messages_client ON legal.portal_messages (client_id, created_at);
CREATE INDEX IF NOT EXISTS idx_legal_portal_messages_unread ON legal.portal_messages (tenant_id) WHERE sender = 'CLIENT' AND read_at IS NULL;

-- Bug fix: case documents (category LEGAL_DOCUMENT) were refused by the files table's own check since lawyers were added (V71), so every
-- document upload from a law office failed. The service already allowed the category; the table now does too.
ALTER TABLE core.files DROP CONSTRAINT IF EXISTS files_category_check;
ALTER TABLE core.files ADD CONSTRAINT files_category_check CHECK (category IN ('PRODUCT_IMAGE','LOGO','AVATAR','LAB_RESULT','MEDICAL_DOCUMENT','PRESCRIPTION','LEGAL_DOCUMENT'));
