ALTER TABLE public.stakeholders ADD COLUMN foreman_account_id integer REFERENCES public.accounts(id);
CREATE INDEX stakeholders_foreman_idx ON public.stakeholders (foreman_account_id, id DESC);

ALTER TABLE public.notifications ADD COLUMN account_id integer REFERENCES public.accounts(id);
CREATE INDEX notifications_account_idx ON public.notifications (account_id, id DESC);

ALTER TABLE public.push_subs ADD COLUMN account_id integer REFERENCES public.accounts(id);
CREATE INDEX push_subs_account_idx ON public.push_subs (account_id);