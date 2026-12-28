ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS name text;

ALTER TABLE public.stakeholders
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS account_id integer REFERENCES public.accounts(id);

CREATE INDEX IF NOT EXISTS stakeholders_account_idx ON public.stakeholders (account_id, id DESC);
CREATE INDEX IF NOT EXISTS stakeholders_unlinked_phone_idx ON public.stakeholders (phone) WHERE account_id IS NULL AND phone IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS stakeholders_foreman_phone_unique ON public.stakeholders (foreman_account_id, phone) WHERE phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS workers_unlinked_phone_idx ON public.workers (phone) WHERE account_id IS NULL AND phone IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workers_shift_account_unique ON public.workers (shift_id, account_id) WHERE account_id IS NOT NULL;