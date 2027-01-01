-- Add edited_at column to portal_messages so staff edits show an Edited badge
ALTER TABLE IF EXISTS portal_messages
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
