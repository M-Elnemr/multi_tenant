-- Platform outreach (admin only): businesses collected from public sources, grouped by the admin, and the global
-- "one ad message per phone number, ever" list. Nothing here belongs to a tenant.
CREATE SCHEMA IF NOT EXISTS outreach;

INSERT INTO core.permissions (code, name) VALUES ('platform.outreach.manage', 'Collect prospects, run outreach and the outreach inbox (platform)')
ON CONFLICT DO NOTHING;
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.code IN ('PLATFORM_OWNER', 'PLATFORM_ADMIN') AND r.tenant_id IS NULL AND p.code = 'platform.outreach.manage'
ON CONFLICT DO NOTHING;

-- Who may push scraped rows in (the scraper container and any tool the admin runs). Only the hash is stored.
CREATE TABLE outreach.import_tokens (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(80) NOT NULL,
    token_hash  CHAR(64) NOT NULL UNIQUE,
    revoked     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ
);

-- One row per import run (a scrape job, a CSV upload, an OpenStreetMap pull).
CREATE TABLE outreach.import_batches (
    id          BIGSERIAL PRIMARY KEY,
    run_id      VARCHAR(80) NOT NULL,
    tool        VARCHAR(30) NOT NULL,          -- OVERPASS, GMAPS, SCRAPY, CRAWLEE, CSV
    source_kind VARCHAR(30) NOT NULL,
    type_hint   VARCHAR(12),
    tos_note    VARCHAR(200),
    received    INT NOT NULL DEFAULT 0,
    created     INT NOT NULL DEFAULT 0,
    merged      INT NOT NULL DEFAULT 0,
    rejected    INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (run_id, tool)
);

CREATE TABLE outreach.prospects (
    id            BIGSERIAL PRIMARY KEY,
    name          VARCHAR(200) NOT NULL,
    name_norm     VARCHAR(200) NOT NULL,
    type          VARCHAR(12) NOT NULL,          -- STORE, CLINIC, LAWYER, SERVICE (same words as tenant types) or OTHER
    category      VARCHAR(120),
    governorate   VARCHAR(40),                   -- EgyptPlaces keys
    district      VARCHAR(60),
    city          VARCHAR(120),
    address       VARCHAR(400),
    phone_norm    VARCHAR(20),                   -- the number we message (E.164), null when none was found
    phones        TEXT[] NOT NULL DEFAULT '{}',
    website       VARCHAR(300),
    facebook      VARCHAR(300),
    instagram     VARCHAR(300),
    email         VARCHAR(160),
    lat           DOUBLE PRECISION,
    lng           DOUBLE PRECISION,
    rating        NUMERIC(3,1),
    quality       SMALLINT NOT NULL DEFAULT 0,   -- 0-100: more filled fields, more sources
    status        VARCHAR(12) NOT NULL DEFAULT 'NEW',   -- NEW, CONTACTED, REPLIED, JOINED, EXCLUDED
    notes         VARCHAR(500),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX prospects_phone_uq ON outreach.prospects (phone_norm) WHERE phone_norm IS NOT NULL;
CREATE INDEX prospects_name_geo_idx ON outreach.prospects (name_norm, governorate, type);
CREATE INDEX prospects_filter_idx ON outreach.prospects (type, governorate, status, id DESC);

-- Where each prospect came from (a prospect can be seen by several tools).
CREATE TABLE outreach.prospect_sources (
    id           BIGSERIAL PRIMARY KEY,
    prospect_id  BIGINT NOT NULL REFERENCES outreach.prospects(id) ON DELETE CASCADE,
    batch_id     BIGINT NOT NULL REFERENCES outreach.import_batches(id) ON DELETE CASCADE,
    tool         VARCHAR(30) NOT NULL,
    external_ref VARCHAR(300) NOT NULL,
    seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tool, external_ref)
);
CREATE INDEX prospect_sources_prospect_idx ON outreach.prospect_sources (prospect_id);

CREATE TABLE outreach.groups (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(120) NOT NULL,
    note        VARCHAR(300),
    created_by  UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived    BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE outreach.group_members (
    group_id    BIGINT NOT NULL REFERENCES outreach.groups(id) ON DELETE CASCADE,
    prospect_id BIGINT NOT NULL REFERENCES outreach.prospects(id) ON DELETE CASCADE,
    added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, prospect_id)
);
CREATE INDEX group_members_prospect_idx ON outreach.group_members (prospect_id);

-- THE one-ever rule: a phone number in this table is never sent an ad again, from any group or channel.
-- The primary key is what enforces it (INSERT ... ON CONFLICT DO NOTHING in the same transaction that claims a send).
CREATE TABLE outreach.suppression (
    phone_norm        VARCHAR(20) PRIMARY KEY,
    reason            VARCHAR(10) NOT NULL,      -- SENT, OPT_OUT, MANUAL, INVALID
    first_campaign_id BIGINT,
    first_sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Scraper runs started from the admin screen (the scraper container does the work).
CREATE TABLE outreach.scrape_jobs (
    id          BIGSERIAL PRIMARY KEY,
    tool        VARCHAR(30) NOT NULL,
    query       VARCHAR(300) NOT NULL,
    type_hint   VARCHAR(12),
    area        VARCHAR(80),
    max_results INT NOT NULL DEFAULT 100,
    status      VARCHAR(12) NOT NULL DEFAULT 'QUEUED',   -- QUEUED, RUNNING, DONE, FAILED, CANCELLED
    found       INT NOT NULL DEFAULT 0,
    created     INT NOT NULL DEFAULT 0,
    merged      INT NOT NULL DEFAULT 0,
    message     VARCHAR(400),
    created_by  UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at  TIMESTAMPTZ,
    finished_at TIMESTAMPTZ
);
