BEGIN;

-- Current plan for an application user. An absent row means Free.
-- The user ID is the Clerk user ID already used by other application tables.
CREATE TABLE public.user_plans (
  user_id VARCHAR PRIMARY KEY,
  plan_id VARCHAR NOT NULL DEFAULT 'free',
  created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT user_plans_plan_id_check
    CHECK (plan_id IN ('free', 'pro'))
);

COMMIT;
