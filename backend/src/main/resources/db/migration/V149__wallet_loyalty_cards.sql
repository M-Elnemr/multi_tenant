-- Loyalty cards in Apple Wallet / Google Wallet. A shop picks the kind of card (points, stamps or cashback), customers join by scanning the shop's QR,
-- staff scan the card to add stamps / points, and the shop can send a short notification to its members' cards (paid from its points balance).

ALTER TABLE commerce.loyalty_settings
    ADD COLUMN card_type        VARCHAR(10)  NOT NULL DEFAULT 'POINTS' CHECK (card_type IN ('POINTS', 'STAMPS', 'CASHBACK')),
    ADD COLUMN stamps_needed    INTEGER      NOT NULL DEFAULT 10 CHECK (stamps_needed BETWEEN 2 AND 30),
    ADD COLUMN reward_text      VARCHAR(120) NOT NULL DEFAULT '',     -- what a full stamp card gives, e.g. «مشروب مجاني»
    ADD COLUMN card_title       VARCHAR(60)  NOT NULL DEFAULT '',     -- shown on the card; empty = the shop name
    ADD COLUMN card_color       VARCHAR(7)   NOT NULL DEFAULT '',     -- #RRGGBB; empty = the shop's brand colour
    ADD COLUMN text_color       VARCHAR(7)   NOT NULL DEFAULT '#FFFFFF',
    ADD COLUMN welcome_points   INTEGER      NOT NULL DEFAULT 0 CHECK (welcome_points BETWEEN 0 AND 10000),
    ADD COLUMN terms            VARCHAR(600) NOT NULL DEFAULT '',
    ADD COLUMN nearby_text      VARCHAR(90)  NOT NULL DEFAULT '',     -- the lock-screen line near a branch (Apple); a branch can override it
    ADD COLUMN join_open        BOOLEAN      NOT NULL DEFAULT TRUE;

ALTER TABLE commerce.loyalty_accounts
    ADD COLUMN stamps           INTEGER      NOT NULL DEFAULT 0 CHECK (stamps >= 0),
    ADD COLUMN rewards_earned   INTEGER      NOT NULL DEFAULT 0,
    ADD COLUMN name             VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN serial           UUID         UNIQUE,                 -- the card number inside the QR on the card (null until the customer takes a card)
    ADD COLUMN auth_token       VARCHAR(64),                         -- Apple's web-service token / the web card's secret
    ADD COLUMN joined_at        TIMESTAMPTZ,
    ADD COLUMN marketing_ok_at  TIMESTAMPTZ,                         -- agreed to receive the shop's notifications on the card
    ADD COLUMN message_text     VARCHAR(200) NOT NULL DEFAULT '',     -- the shop's latest notification, shown on the card
    ADD COLUMN pass_updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now();

ALTER TABLE commerce.loyalty_ledger DROP CONSTRAINT loyalty_ledger_reason_check;
ALTER TABLE commerce.loyalty_ledger ADD CONSTRAINT loyalty_ledger_reason_check CHECK (reason IN ('EARN', 'REDEEM', 'REVERSE', 'STAMP', 'REWARD', 'WELCOME', 'SCAN'));
ALTER TABLE commerce.loyalty_ledger ADD COLUMN by_user UUID;

ALTER TABLE commerce.branches ADD COLUMN nearby_text VARCHAR(90) NOT NULL DEFAULT '';

-- Which wallets a card was added to (Apple tells us when a device registers; Google when the save link is used).
CREATE TABLE commerce.wallet_pass_devices (
    id              BIGSERIAL PRIMARY KEY,
    serial          UUID NOT NULL REFERENCES commerce.loyalty_accounts(serial) ON DELETE CASCADE,
    device_id       VARCHAR(120) NOT NULL,
    push_token      VARCHAR(200) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (serial, device_id)
);

CREATE TABLE commerce.wallet_campaigns (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    message         VARCHAR(200) NOT NULL,
    audience        INTEGER NOT NULL DEFAULT 0,
    sent_apple      INTEGER NOT NULL DEFAULT 0,
    sent_google     INTEGER NOT NULL DEFAULT 0,
    skipped_limit   INTEGER NOT NULL DEFAULT 0,
    charged_minor   BIGINT  NOT NULL DEFAULT 0,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_campaigns_tenant ON commerce.wallet_campaigns (tenant_id, created_at DESC);

-- Google allows 3 notifications a card a day: every one we send is counted here.
CREATE TABLE commerce.wallet_google_notices (
    serial          UUID NOT NULL,
    sent_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_google_notices ON commerce.wallet_google_notices (serial, sent_at DESC);

ALTER TABLE core.phone_otps DROP CONSTRAINT phone_otps_purpose_check;
ALTER TABLE core.phone_otps ADD CONSTRAINT phone_otps_purpose_check CHECK (purpose IN ('REGISTER', 'RESET', 'ONBOARD', 'RESETSTAFF', 'BOOKING', 'LOYALTY'));

ALTER TABLE billing.wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE billing.wallet_entries ADD CONSTRAINT wallet_entries_kind_check CHECK (kind IN ('TOPUP', 'MESSAGE', 'REFUND', 'ADJUST', 'GIFT', 'AI', 'DOMAIN', 'CARD'));

-- Staff can be allowed to scan cards (add stamps / points) without managing the loyalty settings.
INSERT INTO core.permissions (code, name) VALUES ('loyalty.read', 'See loyalty card members'), ('loyalty.scan', 'Scan loyalty cards to add stamps or points');
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.code IN ('STORE_OWNER', 'STORE_ADMIN') AND r.tenant_id IS NULL AND p.code IN ('loyalty.read', 'loyalty.scan')
ON CONFLICT DO NOTHING;
