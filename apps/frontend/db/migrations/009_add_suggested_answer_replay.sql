BEGIN;

-- Suggested answers are not stored in chat_messages. Persist the generated
-- answer and its normalized question on the allowance reservation so a retry
-- after a lost response can return the original answer without generating or
-- charging again. Legacy completed rows may keep both columns NULL.
ALTER TABLE public.chat_allowance_reservations
  ADD COLUMN suggested_answer TEXT,
  ADD COLUMN suggested_question TEXT,
  ADD CONSTRAINT chat_allowance_reservations_suggested_replay_check
    CHECK (
      (suggested_answer IS NULL AND suggested_question IS NULL)
      OR (
        kind = 'suggested'
        AND chat_message_id IS NULL
        AND status = 'complete'
        AND suggested_answer IS NOT NULL
        AND btrim(suggested_answer) <> ''
        AND suggested_question IS NOT NULL
        AND btrim(suggested_question) <> ''
      )
    );

COMMIT;
