-- Unofficial Instagram / Facebook sending is removed (it broke Meta's platform terms). Official Graph API channels are untouched.
-- Stored account logins (encrypted passwords / cookies) are deleted with the table.
DROP TABLE IF EXISTS chat.unofficial_sessions;
DROP TABLE IF EXISTS commerce.prospect_syncs;
DROP TABLE IF EXISTS commerce.prospects;
DROP TABLE IF EXISTS chat.contact_imports;

-- Messenger contacts that were imported through a cookie session (no messages, never in the inbox)
DELETE FROM chat.conversations c WHERE c.imported_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM chat.messages m WHERE m.conversation_id = c.id);
ALTER TABLE chat.conversations DROP COLUMN IF EXISTS imported_at;

-- the manual-style lane of broadcasts
DROP INDEX IF EXISTS commerce.broadcast_recipients_manual_idx;
ALTER TABLE commerce.broadcast_recipients DROP COLUMN IF EXISTS route;
ALTER TABLE commerce.broadcasts
    DROP COLUMN IF EXISTS manual_next_at,
    DROP COLUMN IF EXISTS manual_seq,
    DROP COLUMN IF EXISTS manual_since_break,
    DROP COLUMN IF EXISTS manual_break_after,
    DROP COLUMN IF EXISTS manual_last_hash,
    DROP COLUMN IF EXISTS kind;
