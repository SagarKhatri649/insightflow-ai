BEGIN;

-- Server-issued upload provenance. UploadThing completion writes authoritative
-- file metadata to a pending intent; processing consumes the completed intent.
CREATE TABLE public.upload_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR NOT NULL,
  status VARCHAR NOT NULL DEFAULT 'pending'
    CONSTRAINT upload_intents_status_check
    CHECK (status IN ('pending', 'completed', 'consumed', 'failed', 'expired')),
  file_key TEXT,
  file_url TEXT,
  file_name TEXT,
  file_type TEXT,
  file_size BIGINT
    CONSTRAINT upload_intents_file_size_check
    CHECK (file_size IS NULL OR file_size > 0),
  file_hash TEXT
    CONSTRAINT upload_intents_file_hash_check
    CHECK (file_hash IS NULL OR length(btrim(file_hash)) > 0),
  created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP WITHOUT TIME ZONE,
  consumed_at TIMESTAMP WITHOUT TIME ZONE,
  expires_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE UNIQUE INDEX upload_intents_file_key_idx
  ON public.upload_intents (file_key)
  WHERE file_key IS NOT NULL;

CREATE INDEX upload_intents_user_status_idx
  ON public.upload_intents (user_id, status);

CREATE INDEX upload_intents_pending_expiry_idx
  ON public.upload_intents (expires_at)
  WHERE status = 'pending';

-- Trusted processing duration and upload provenance for new workspace items.
-- Existing rows remain valid with NULL values and are not backfilled.
ALTER TABLE public.workspace_items
  ADD COLUMN duration_ms BIGINT,
  ADD COLUMN duration_source TEXT,
  ADD COLUMN upload_intent_id UUID
    REFERENCES public.upload_intents (id) ON DELETE SET NULL;

ALTER TABLE public.workspace_items
  ADD CONSTRAINT workspace_items_duration_check
  CHECK (
    (duration_ms IS NULL AND duration_source IS NULL)
    OR (
      duration_ms IS NOT NULL
      AND duration_ms > 0
      AND duration_source IS NOT NULL
      AND length(btrim(duration_source)) > 0
    )
  );

CREATE UNIQUE INDEX workspace_items_upload_intent_id_idx
  ON public.workspace_items (upload_intent_id)
  WHERE upload_intent_id IS NOT NULL;

-- Per-user UTC calendar-month processing balances.
CREATE TABLE public.usage_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  plan_id VARCHAR NOT NULL
    CONSTRAINT usage_periods_plan_id_check
    CHECK (plan_id IN ('free', 'pro')),
  included_ms BIGINT NOT NULL
    CONSTRAINT usage_periods_included_ms_check
    CHECK (included_ms > 0),
  reserved_ms BIGINT NOT NULL DEFAULT 0
    CONSTRAINT usage_periods_reserved_ms_check
    CHECK (reserved_ms >= 0),
  consumed_ms BIGINT NOT NULL DEFAULT 0
    CONSTRAINT usage_periods_consumed_ms_check
    CHECK (consumed_ms >= 0),
  created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT usage_periods_period_start_first_day_check
    CHECK (EXTRACT(DAY FROM period_start) = 1),
  CONSTRAINT usage_periods_period_end_first_day_check
    CHECK (EXTRACT(DAY FROM period_end) = 1),
  CONSTRAINT usage_periods_period_bounds_check
    CHECK (period_end > period_start),
  CONSTRAINT usage_periods_balance_check
    CHECK (reserved_ms + consumed_ms <= included_ms),
  CONSTRAINT usage_periods_user_period_unique
    UNIQUE (user_id, period_start),
  CONSTRAINT usage_periods_id_user_unique
    UNIQUE (id, user_id)
);

-- Idempotent processing reservations. Active/finalized rows block duplicate
-- provider work for the same key; released/expired rows keep their audit trail
-- without blocking a legitimate retry.
CREATE TABLE public.usage_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usage_period_id UUID NOT NULL,
  user_id VARCHAR NOT NULL,
  operation_kind VARCHAR NOT NULL
    CONSTRAINT usage_reservations_operation_kind_check
    CHECK (operation_kind IN ('local_transcription', 'youtube_import')),
  idempotency_key TEXT NOT NULL
    CONSTRAINT usage_reservations_idempotency_key_check
    CHECK (
      length(btrim(idempotency_key)) > 0
      AND char_length(idempotency_key) <= 128
    ),
  workspace_item_id UUID
    REFERENCES public.workspace_items (id) ON DELETE SET NULL,
  upload_intent_id UUID
    REFERENCES public.upload_intents (id) ON DELETE SET NULL,
  reserved_ms BIGINT NOT NULL
    CONSTRAINT usage_reservations_reserved_ms_check
    CHECK (reserved_ms > 0),
  finalized_ms BIGINT
    CONSTRAINT usage_reservations_finalized_ms_check
    CHECK (
      finalized_ms IS NULL
      OR (finalized_ms > 0 AND finalized_ms <= reserved_ms)
    ),
  status VARCHAR NOT NULL DEFAULT 'reserved'
    CONSTRAINT usage_reservations_status_check
    CHECK (status IN ('reserved', 'finalized', 'released', 'expired')),
  failure_code TEXT
    CONSTRAINT usage_reservations_failure_code_check
    CHECK (
      failure_code IS NULL
      OR failure_code IN (
        'provider_error',
        'provider_timeout',
        'invalid_output',
        'cancelled',
        'abandoned',
        'internal_error'
      )
    ),
  created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
  finalized_at TIMESTAMP WITHOUT TIME ZONE,
  released_at TIMESTAMP WITHOUT TIME ZONE,
  CONSTRAINT usage_reservations_period_user_fkey
    FOREIGN KEY (usage_period_id, user_id)
    REFERENCES public.usage_periods (id, user_id)
    ON DELETE RESTRICT,
  CONSTRAINT usage_reservations_expiry_check
    CHECK (expires_at > created_at),
  CONSTRAINT usage_reservations_state_check
    CHECK (
      (
        status = 'reserved'
        AND finalized_ms IS NULL
        AND finalized_at IS NULL
        AND released_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status = 'finalized'
        AND finalized_ms IS NOT NULL
        AND finalized_at IS NOT NULL
        AND released_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status = 'released'
        AND finalized_ms IS NULL
        AND finalized_at IS NULL
        AND released_at IS NOT NULL
        AND failure_code IS NOT NULL
      )
      OR (
        status = 'expired'
        AND finalized_ms IS NULL
        AND finalized_at IS NULL
        AND released_at IS NOT NULL
        AND failure_code = 'abandoned'
      )
    ),
  CONSTRAINT usage_reservations_lifecycle_timestamps_check
    CHECK (
      (finalized_at IS NULL OR finalized_at >= created_at)
      AND (released_at IS NULL OR released_at >= created_at)
    )
);

CREATE UNIQUE INDEX usage_reservations_active_idempotency_idx
  ON public.usage_reservations (user_id, operation_kind, idempotency_key)
  WHERE status IN ('reserved', 'finalized');

CREATE INDEX usage_reservations_period_status_idx
  ON public.usage_reservations (usage_period_id, status);

CREATE INDEX usage_reservations_user_created_at_idx
  ON public.usage_reservations (user_id, created_at DESC);

CREATE INDEX usage_reservations_reserved_expiry_idx
  ON public.usage_reservations (expires_at)
  WHERE status = 'reserved';

CREATE INDEX usage_reservations_workspace_item_idx
  ON public.usage_reservations (workspace_item_id)
  WHERE workspace_item_id IS NOT NULL;

CREATE INDEX usage_reservations_upload_intent_idx
  ON public.usage_reservations (upload_intent_id)
  WHERE upload_intent_id IS NOT NULL;

-- Per-video chat allowance reservations. Historical chat_messages rows are not
-- represented here and therefore never consume the new allowance.
CREATE TABLE public.chat_allowance_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_item_id UUID NOT NULL
    REFERENCES public.workspace_items (id) ON DELETE CASCADE,
  user_id VARCHAR NOT NULL,
  request_id UUID NOT NULL,
  kind VARCHAR NOT NULL
    CONSTRAINT chat_allowance_reservations_kind_check
    CHECK (kind IN ('chat', 'suggested')),
  chat_message_id UUID
    REFERENCES public.chat_messages (id) ON DELETE SET NULL,
  status VARCHAR NOT NULL DEFAULT 'pending'
    CONSTRAINT chat_allowance_reservations_status_check
    CHECK (status IN ('pending', 'complete', 'released')),
  created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP WITHOUT TIME ZONE,
  released_at TIMESTAMP WITHOUT TIME ZONE,
  CONSTRAINT chat_allowance_reservations_state_check
    CHECK (
      (
        status = 'pending'
        AND completed_at IS NULL
        AND released_at IS NULL
      )
      OR (
        status = 'complete'
        AND completed_at IS NOT NULL
        AND released_at IS NULL
      )
      OR (
        status = 'released'
        AND completed_at IS NULL
        AND released_at IS NOT NULL
      )
    ),
  CONSTRAINT chat_allowance_reservations_timestamps_check
    CHECK (
      (completed_at IS NULL OR completed_at >= created_at)
      AND (released_at IS NULL OR released_at >= created_at)
    )
);

CREATE UNIQUE INDEX chat_allowance_reservations_active_request_idx
  ON public.chat_allowance_reservations (
    workspace_item_id,
    user_id,
    request_id
  )
  WHERE status IN ('pending', 'complete');

CREATE INDEX chat_allowance_reservations_item_user_status_idx
  ON public.chat_allowance_reservations (
    workspace_item_id,
    user_id,
    status
  );

CREATE INDEX chat_allowance_reservations_pending_created_at_idx
  ON public.chat_allowance_reservations (created_at)
  WHERE status = 'pending';

COMMIT;
