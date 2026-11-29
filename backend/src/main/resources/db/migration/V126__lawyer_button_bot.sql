-- Lawyers phase 3: a free rule-based assistant (menus and buttons, no AI) on WhatsApp (the office's own number), Messenger and Instagram,
-- and fixed replies to comments. Everything OFF until the lawyer turns it on.

ALTER TABLE legal.profiles
    ADD COLUMN IF NOT EXISTS bot_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,          -- answer on the linked WhatsApp number
    ADD COLUMN IF NOT EXISTS bot_whatsapp_all BOOLEAN NOT NULL DEFAULT FALSE,      -- FALSE: start only when the first message asks for a lawyer/booking (the number is often personal)
    ADD COLUMN IF NOT EXISTS bot_meta BOOLEAN NOT NULL DEFAULT FALSE,              -- answer on the connected Facebook page / Instagram account
    ADD COLUMN IF NOT EXISTS bot_welcome VARCHAR(300) NOT NULL DEFAULT '';         -- an extra welcome line under the greeting (optional)

-- One conversation with the assistant per person and channel; it forgets after a day of silence. Handed off = the lawyer answers; the bot stays quiet.
CREATE TABLE IF NOT EXISTS legal.bot_sessions (
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    channel VARCHAR(12) NOT NULL,
    user_key VARCHAR(80) NOT NULL,
    state VARCHAR(20) NOT NULL DEFAULT 'MENU',
    data JSONB NOT NULL DEFAULT '{}',
    handed_off_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, channel, user_key)
);

-- Where a booking came from: the website, the office, the client app, or the assistant on a channel.
ALTER TABLE legal.bookings ALTER COLUMN source TYPE VARCHAR(12);
