-- Outreach channels (WhatsApp numbers now; Facebook / Instagram pages later), manual campaigns and the conversations their replies create.

CREATE TABLE outreach.channels (
    id            BIGSERIAL PRIMARY KEY,
    kind          VARCHAR(20) NOT NULL DEFAULT 'WHATSAPP',      -- WHATSAPP (unofficial, own number), FACEBOOK, INSTAGRAM
    name          VARCHAR(80) NOT NULL,
    types         TEXT[] NOT NULL,                               -- business types this channel talks to AND knows about; never empty
    instance      VARCHAR(60),                                   -- Evolution instance (outreach-<id>)
    external_id   VARCHAR(80),                                   -- page / account id for Facebook and Instagram
    status        VARCHAR(14) NOT NULL DEFAULT 'DISCONNECTED',   -- DISCONNECTED, CONNECTING, CONNECTED, BANNED
    phone         VARCHAR(20),
    disposable    BOOLEAN NOT NULL DEFAULT TRUE,                 -- a spare number: the admin is warned if this is off (a main number can be banned)
    daily_cap     INT,                                           -- null = the warm-up ramp, 0 = no cap, n = fixed
    connected_at  DATE,                                          -- day 1 of the warm-up ramp
    reply_mode    VARCHAR(8) NOT NULL DEFAULT 'OFF',             -- OFF, AI, BOT
    comment_mode  VARCHAR(8) NOT NULL DEFAULT 'OFF',             -- OFF, STAMP, AI, BOT (Facebook / Instagram)
    kill_switch   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT channels_types_nonempty CHECK (cardinality(types) > 0)
);
CREATE UNIQUE INDEX channels_instance_uq ON outreach.channels (instance) WHERE instance IS NOT NULL;

CREATE TABLE outreach.channel_daily_counts (
    channel_id BIGINT NOT NULL REFERENCES outreach.channels(id) ON DELETE CASCADE,
    day        DATE NOT NULL,
    sent       INT NOT NULL DEFAULT 0,
    PRIMARY KEY (channel_id, day)
);

CREATE TABLE outreach.settings (
    key   VARCHAR(40) PRIMARY KEY,
    value VARCHAR(200) NOT NULL
);

CREATE TABLE outreach.campaigns (
    id                   BIGSERIAL PRIMARY KEY,
    name                 VARCHAR(120) NOT NULL,
    channel_id           BIGINT NOT NULL REFERENCES outreach.channels(id),
    group_id             BIGINT REFERENCES outreach.groups(id) ON DELETE SET NULL,
    template             VARCHAR(1500) NOT NULL,
    status               VARCHAR(10) NOT NULL DEFAULT 'RUNNING',   -- RUNNING, PAUSED, COMPLETED, CANCELLED
    total                INT NOT NULL DEFAULT 0,
    sent                 INT NOT NULL DEFAULT 0,
    failed               INT NOT NULL DEFAULT 0,
    skipped              INT NOT NULL DEFAULT 0,
    next_send_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_since_break     INT NOT NULL DEFAULT 0,
    break_after          INT NOT NULL DEFAULT 0,
    consecutive_failures INT NOT NULL DEFAULT 0,
    last_hash            VARCHAR(64),
    message              VARCHAR(300),
    created_by           UUID,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ
);
CREATE INDEX campaigns_active_idx ON outreach.campaigns (status, next_send_at) WHERE status = 'RUNNING';

CREATE TABLE outreach.campaign_recipients (
    id          BIGSERIAL PRIMARY KEY,
    campaign_id BIGINT NOT NULL REFERENCES outreach.campaigns(id) ON DELETE CASCADE,
    prospect_id BIGINT NOT NULL REFERENCES outreach.prospects(id),
    phone_norm  VARCHAR(20) NOT NULL,
    seq         INT NOT NULL,
    status      VARCHAR(8) NOT NULL DEFAULT 'PENDING',     -- PENDING, SENDING, SENT, FAILED, SKIPPED
    skip_reason VARCHAR(30),                               -- ALREADY_MESSAGED, TYPE_MISMATCH, NO_MOBILE, OPTED_OUT
    rendered    VARCHAR(1600),
    error       VARCHAR(300),
    sent_at     TIMESTAMPTZ,
    claimed_at  TIMESTAMPTZ
);
CREATE INDEX recipients_next_idx ON outreach.campaign_recipients (campaign_id, status, seq);
-- the same number cannot wait in two campaigns at once
CREATE UNIQUE INDEX recipients_live_phone_uq ON outreach.campaign_recipients (phone_norm) WHERE status IN ('PENDING', 'SENDING');

CREATE TABLE outreach.conversations (
    id              BIGSERIAL PRIMARY KEY,
    channel_id      BIGINT NOT NULL REFERENCES outreach.channels(id) ON DELETE CASCADE,
    platform        VARCHAR(12) NOT NULL DEFAULT 'WHATSAPP',
    external_id     VARCHAR(60) NOT NULL,                  -- the other side's phone digits / page-scoped id
    prospect_id     BIGINT REFERENCES outreach.prospects(id) ON DELETE SET NULL,
    display_name    VARCHAR(120),
    handler         VARCHAR(6) NOT NULL DEFAULT 'AI',      -- AI, BOT, HUMAN (HUMAN stops both, until the admin hands back)
    status          VARCHAR(8) NOT NULL DEFAULT 'OPEN',    -- OPEN, CLOSED
    unread          INT NOT NULL DEFAULT 0,
    last_text       VARCHAR(200),
    last_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (channel_id, external_id)
);
CREATE INDEX conversations_inbox_idx ON outreach.conversations (status, last_at DESC);

CREATE TABLE outreach.messages (
    id              BIGSERIAL PRIMARY KEY,
    conversation_id BIGINT NOT NULL REFERENCES outreach.conversations(id) ON DELETE CASCADE,
    direction       VARCHAR(3) NOT NULL,                   -- IN, OUT
    sender          VARCHAR(10) NOT NULL,                  -- PROSPECT, CAMPAIGN, AI, BOT, ADMIN
    text            TEXT,
    external_id     VARCHAR(80),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv_idx ON outreach.messages (conversation_id, id);
CREATE UNIQUE INDEX messages_external_uq ON outreach.messages (conversation_id, external_id) WHERE external_id IS NOT NULL;
