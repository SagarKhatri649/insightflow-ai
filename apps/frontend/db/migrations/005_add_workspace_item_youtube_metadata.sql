BEGIN;

ALTER TABLE public.workspace_items
  ADD COLUMN youtube_video_id TEXT,
  ADD COLUMN youtube_channel_name TEXT;

CREATE UNIQUE INDEX workspace_items_user_youtube_video_id_idx
  ON public.workspace_items (user_id, youtube_video_id)
  WHERE youtube_video_id IS NOT NULL
    AND status <> 'failed';

COMMIT;
