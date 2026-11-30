-- Facebook pages and Instagram accounts the admin connects: the page access token (encrypted like the shops' tokens).
ALTER TABLE outreach.channels ADD COLUMN token_enc TEXT;
CREATE UNIQUE INDEX channels_external_uq ON outreach.channels (kind, external_id) WHERE external_id IS NOT NULL;
