BEGIN;

-- New chat reservations record the plan they were created under so Free and
-- Pro allowances are counted independently. Existing rows remain NULL as an
-- unassigned legacy bucket; they are never arbitrarily rewritten to Free or
-- Pro. The service counts legacy NULL rows conservatively against whichever
-- plan is active and preserves their completion/release/expiry lifecycle.
ALTER TABLE public.chat_allowance_reservations
  ADD COLUMN plan_id VARCHAR,
  ADD CONSTRAINT chat_allowance_reservations_plan_id_check
    CHECK (plan_id IS NULL OR plan_id IN ('free', 'pro'));

COMMIT;
