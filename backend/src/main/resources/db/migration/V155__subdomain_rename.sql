-- Owners can rename their free address (name.elmanassa.shop / name.elmustashar.net): one change per 30 days, the old name stays reserved for 90 days so nobody else can take over its links.
ALTER TABLE core.tenants ADD COLUMN IF NOT EXISTS slug_changed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS core.slug_history (
    id         BIGSERIAL PRIMARY KEY,
    tenant_id  UUID        NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    old_slug   VARCHAR(63) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by UUID
);
CREATE INDEX IF NOT EXISTS idx_slug_history_old ON core.slug_history (old_slug, changed_at DESC);
