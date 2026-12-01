-- Per connected screen: how it answers messages, comments and the private message to commenters. NULL = not chosen here, the tenant-wide settings (chat.settings, chat.comment_settings,
-- legal.office_profiles.bot_*) keep deciding, so nothing changes for existing businesses.
ALTER TABLE chat.channels
    ADD COLUMN reply_mode   VARCHAR(8) CHECK (reply_mode   IN ('OFF', 'AI', 'BOT')),
    ADD COLUMN comment_mode VARCHAR(8) CHECK (comment_mode IN ('OFF', 'STAMP', 'AI', 'BOT')),
    ADD COLUMN dm_mode      VARCHAR(8) CHECK (dm_mode      IN ('OFF', 'STAMP', 'AI', 'BOT')),
    ADD COLUMN stamp_text   VARCHAR(500);
