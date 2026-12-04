-- Browser notifications (Web Push): a browser's subscription lives with the phones' device tokens (the endpoint is the token, platform WEB)
ALTER TABLE notifications.device_tokens ALTER COLUMN token TYPE VARCHAR(1024);
ALTER TABLE notifications.device_tokens ADD COLUMN IF NOT EXISTS p256dh VARCHAR(200);
ALTER TABLE notifications.device_tokens ADD COLUMN IF NOT EXISTS auth VARCHAR(100);
