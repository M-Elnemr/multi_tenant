-- the outbox carries browser messages too: a new channel, and an address long enough for a push endpoint
ALTER TABLE notifications.outbox DROP CONSTRAINT outbox_channel_check;
ALTER TABLE notifications.outbox ADD CONSTRAINT outbox_channel_check CHECK (channel IN ('EMAIL','SMS','WHATSAPP','PUSH','WEBPUSH'));
ALTER TABLE notifications.outbox ALTER COLUMN to_address TYPE TEXT;
