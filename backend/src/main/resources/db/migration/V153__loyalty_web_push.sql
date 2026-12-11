-- A member's browser can receive the shop's notifications through their web card, even when the browser is closed (Web Push).
CREATE TABLE commerce.loyalty_web_push (
    id          BIGSERIAL PRIMARY KEY,
    serial      UUID NOT NULL REFERENCES commerce.loyalty_accounts(serial) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL UNIQUE,
    p256dh      VARCHAR(200) NOT NULL,
    auth        VARCHAR(100) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_loyalty_web_push_serial ON commerce.loyalty_web_push (serial);
ALTER TABLE commerce.wallet_campaigns ADD COLUMN sent_web INTEGER NOT NULL DEFAULT 0;
