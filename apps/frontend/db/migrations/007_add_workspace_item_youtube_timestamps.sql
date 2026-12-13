BEGIN;

ALTER TABLE public.workspace_items
  ADD COLUMN youtube_transcript_cues JSONB,
  ADD COLUMN youtube_timestamps JSONB;

COMMIT;
