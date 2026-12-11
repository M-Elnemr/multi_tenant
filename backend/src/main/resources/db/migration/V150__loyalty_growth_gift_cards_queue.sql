-- Growth tools around the loyalty card: Apple Wallet with the shop's OWN Apple developer account, targeted card notifications, referral rewards,
-- birthday gifts, Google review requests, win-back offers, gift cards (Apple / Google Wallet), digital receipts that claim points, and a QR waiting line.

-- 1) Apple Wallet keys belong to each shop (its own Pass Type ID certificate); the platform pays nothing to Apple.
CREATE TABLE commerce.wallet_apple_keys (
    tenant_id       UUID PRIMARY KEY REFERENCES core.tenants(id) ON DELETE CASCADE,
    pass_type_id    VARCHAR(120) NOT NULL,
    team_id         VARCHAR(20)  NOT NULL,
    p12_enc         TEXT NOT NULL,             -- the .p12 (base64), encrypted
    password_enc    TEXT NOT NULL,
    wwdr_pem        TEXT,                      -- Apple's public WWDR intermediate certificate (when the shop uploaded one)
    expires_at      TIMESTAMPTZ,
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- a device can now hold a gift card too, so the serial is no longer only a loyalty card's
ALTER TABLE commerce.wallet_pass_devices DROP CONSTRAINT IF EXISTS wallet_pass_devices_serial_fkey;

-- 2) the automatic rewards and messages of the program
ALTER TABLE commerce.loyalty_settings
    ADD COLUMN referral_reward  INTEGER      NOT NULL DEFAULT 0 CHECK (referral_reward BETWEEN 0 AND 1000),   -- 0 = off; stamps (stamp card) or points, for both friends
    ADD COLUMN birthday_reward  INTEGER      NOT NULL DEFAULT 0 CHECK (birthday_reward BETWEEN 0 AND 1000),
    ADD COLUMN birthday_text    VARCHAR(200) NOT NULL DEFAULT '',
    ADD COLUMN review_url       VARCHAR(500) NOT NULL DEFAULT '',                                            -- the shop's "write a review" link on Google
    ADD COLUMN review_ask       BOOLEAN      NOT NULL DEFAULT FALSE,
    ADD COLUMN review_text      VARCHAR(200) NOT NULL DEFAULT '',
    ADD COLUMN winback_days     INTEGER      NOT NULL DEFAULT 0 CHECK (winback_days = 0 OR winback_days BETWEEN 14 AND 180),
    ADD COLUMN winback_reward   INTEGER      NOT NULL DEFAULT 0 CHECK (winback_reward BETWEEN 0 AND 1000),
    ADD COLUMN winback_text     VARCHAR(200) NOT NULL DEFAULT '';

ALTER TABLE commerce.loyalty_accounts
    ADD COLUMN referred_by          UUID,          -- the serial of the friend who invited this member
    ADD COLUMN referral_rewarded_at TIMESTAMPTZ,
    ADD COLUMN birth_month          SMALLINT CHECK (birth_month BETWEEN 1 AND 12),
    ADD COLUMN birth_day            SMALLINT CHECK (birth_day BETWEEN 1 AND 31),
    ADD COLUMN birthday_year        SMALLINT,      -- the year the last birthday gift was given
    ADD COLUMN review_asked_at      TIMESTAMPTZ,
    ADD COLUMN winback_sent_at      TIMESTAMPTZ;
CREATE INDEX idx_loyalty_accounts_referred ON commerce.loyalty_accounts (referred_by) WHERE referred_by IS NOT NULL;
CREATE INDEX idx_loyalty_accounts_birthday ON commerce.loyalty_accounts (birth_month, birth_day) WHERE birth_month IS NOT NULL;

ALTER TABLE commerce.loyalty_ledger DROP CONSTRAINT loyalty_ledger_reason_check;
ALTER TABLE commerce.loyalty_ledger ADD CONSTRAINT loyalty_ledger_reason_check
    CHECK (reason IN ('EARN', 'REDEEM', 'REVERSE', 'STAMP', 'REWARD', 'WELCOME', 'SCAN', 'REFERRAL', 'BIRTHDAY', 'WINBACK', 'RECEIPT'));

ALTER TABLE commerce.wallet_campaigns
    ADD COLUMN kind      VARCHAR(10) NOT NULL DEFAULT 'MANUAL' CHECK (kind IN ('MANUAL', 'BIRTHDAY', 'WINBACK', 'REVIEW')),
    ADD COLUMN target    VARCHAR(60) NOT NULL DEFAULT 'ALL';

-- 3) gift cards: sold at the counter or requested online, kept in Apple / Google Wallet, spent at the counter or turned into an online coupon
CREATE TABLE commerce.gift_cards (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    serial          UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    auth_token      VARCHAR(64) NOT NULL,
    code            VARCHAR(20) NOT NULL,
    status          VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'VOID')),
    source          VARCHAR(10) NOT NULL DEFAULT 'COUNTER' CHECK (source IN ('COUNTER', 'ONLINE')),
    initial_minor   BIGINT NOT NULL CHECK (initial_minor > 0),
    balance_minor   BIGINT NOT NULL CHECK (balance_minor >= 0),
    currency        VARCHAR(3) NOT NULL,
    buyer_name      VARCHAR(120) NOT NULL DEFAULT '',
    buyer_phone     VARCHAR(30),
    recipient_name  VARCHAR(120) NOT NULL DEFAULT '',
    recipient_phone VARCHAR(30),
    message         VARCHAR(300) NOT NULL DEFAULT '',
    expires_at      TIMESTAMPTZ,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    activated_at    TIMESTAMPTZ,
    pass_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, code)
);
CREATE INDEX idx_gift_cards_tenant ON commerce.gift_cards (tenant_id, created_at DESC);

CREATE TABLE commerce.gift_card_ledger (
    id              BIGSERIAL PRIMARY KEY,
    card_id         UUID NOT NULL REFERENCES commerce.gift_cards(id) ON DELETE CASCADE,
    delta_minor     BIGINT NOT NULL,
    reason          VARCHAR(10) NOT NULL CHECK (reason IN ('ISSUE', 'SPEND', 'COUPON', 'VOID', 'ADJUST')),
    coupon_code     VARCHAR(40),
    by_user         UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_gift_card_ledger_card ON commerce.gift_card_ledger (card_id, id DESC);

ALTER TABLE commerce.loyalty_settings
    ADD COLUMN gift_online      BOOLEAN      NOT NULL DEFAULT FALSE,     -- customers can request a gift card on the website
    ADD COLUMN gift_amounts     VARCHAR(120) NOT NULL DEFAULT '200,500,1000',
    ADD COLUMN gift_pay_note    VARCHAR(300) NOT NULL DEFAULT '';         -- how to pay for an online gift card (InstaPay, cash at the shop ...)

-- 4) the waiting line (cafés, salons, barbers, service centres): customers scan the QR, take a number and follow their turn on the phone
CREATE TABLE commerce.queue_settings (
    tenant_id       UUID PRIMARY KEY REFERENCES core.tenants(id) ON DELETE CASCADE,
    enabled         BOOLEAN NOT NULL DEFAULT FALSE,
    is_open         BOOLEAN NOT NULL DEFAULT TRUE,
    avg_minutes     INTEGER NOT NULL DEFAULT 10 CHECK (avg_minutes BETWEEN 1 AND 240),
    note            VARCHAR(300) NOT NULL DEFAULT '',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE commerce.queue_tickets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    day             DATE NOT NULL,
    number          INTEGER NOT NULL,
    token           VARCHAR(64) NOT NULL,
    name            VARCHAR(80) NOT NULL DEFAULT '',
    phone           VARCHAR(30),
    party_size      INTEGER NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 50),
    note            VARCHAR(200) NOT NULL DEFAULT '',
    status          VARCHAR(10) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'CALLED', 'SERVED', 'NO_SHOW', 'CANCELLED')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    called_at       TIMESTAMPTZ,
    done_at         TIMESTAMPTZ,
    UNIQUE (tenant_id, day, number)
);
CREATE INDEX idx_queue_tickets_open ON commerce.queue_tickets (tenant_id, day, status, number);

INSERT INTO core.permissions (code, name) VALUES ('queue.manage', 'Call and serve the waiting line'), ('giftcards.manage', 'Sell and spend gift cards') ON CONFLICT DO NOTHING;
INSERT INTO core.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM core.roles r, core.permissions p
WHERE r.code IN ('STORE_OWNER', 'STORE_ADMIN') AND r.tenant_id IS NULL AND p.code IN ('queue.manage', 'giftcards.manage')
ON CONFLICT DO NOTHING;
