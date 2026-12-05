BEGIN;

ALTER TABLE public.chat_messages
  ADD COLUMN request_id UUID,
  ADD COLUMN status TEXT NOT NULL DEFAULT 'complete'
    CONSTRAINT chat_messages_status_check
    CHECK (status IN ('pending', 'complete'));

CREATE UNIQUE INDEX chat_messages_workspace_item_user_request_role_idx
  ON public.chat_messages (
    workspace_item_id,
    user_id,
    request_id,
    role
  )
  WHERE request_id IS NOT NULL;

CREATE UNIQUE INDEX chat_messages_workspace_item_user_pending_idx
  ON public.chat_messages (workspace_item_id, user_id)
  WHERE role = 'user'
    AND status = 'pending';

COMMIT;
