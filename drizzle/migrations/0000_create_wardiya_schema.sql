CREATE TABLE public.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE public.accounts (
  id serial PRIMARY KEY,
  phone text NOT NULL UNIQUE,
  pin_hash text NOT NULL,
  role text NOT NULL,
  session_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.shifts (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active',
  stage text NOT NULL DEFAULT 'duwam',
  outcome text,
  amount numeric(14,2),
  foreman_account_id integer REFERENCES public.accounts(id),
  created_at timestamptz DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX shifts_foreman_idx ON public.shifts (foreman_account_id, id DESC);

CREATE TABLE public.workers (
  id serial PRIMARY KEY,
  shift_id integer NOT NULL REFERENCES public.shifts(id),
  name text NOT NULL,
  nickname text,
  team text NOT NULL,
  device_id text,
  phone text,
  account_id integer REFERENCES public.accounts(id)
);
CREATE INDEX workers_device_idx ON public.workers (device_id);
CREATE INDEX workers_shift_idx ON public.workers (shift_id);
CREATE INDEX workers_account_idx ON public.workers (account_id);

CREATE TABLE public.absences (
  id serial PRIMARY KEY,
  shift_id integer NOT NULL REFERENCES public.shifts(id),
  worker_id integer NOT NULL REFERENCES public.workers(id),
  stage text NOT NULL
);
CREATE UNIQUE INDEX absences_unique ON public.absences (worker_id, stage);
CREATE INDEX absences_shift_idx ON public.absences (shift_id);

CREATE TABLE public.stakeholders (
  id serial PRIMARY KEY,
  type text NOT NULL,
  label text,
  code_hash text NOT NULL UNIQUE,
  session_version integer NOT NULL DEFAULT 1,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.payouts (
  id serial PRIMARY KEY,
  shift_id integer NOT NULL REFERENCES public.shifts(id),
  stakeholder_id integer NOT NULL REFERENCES public.stakeholders(id),
  outcome text NOT NULL,
  amount numeric(14,2),
  paid_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX payouts_unique ON public.payouts (shift_id, stakeholder_id);
CREATE INDEX payouts_stakeholder_idx ON public.payouts (stakeholder_id, id DESC);

CREATE TABLE public.sessions (
  id serial PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL,
  account_id integer REFERENCES public.accounts(id),
  worker_id integer REFERENCES public.workers(id),
  stakeholder_id integer REFERENCES public.stakeholders(id),
  shift_id integer REFERENCES public.shifts(id),
  session_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_account_idx ON public.sessions (account_id);
CREATE INDEX sessions_worker_idx ON public.sessions (worker_id);
CREATE INDEX sessions_stakeholder_idx ON public.sessions (stakeholder_id);
CREATE INDEX sessions_shift_idx ON public.sessions (shift_id);

CREATE TABLE public.push_subs (
  id serial PRIMARY KEY,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  role text NOT NULL,
  worker_id integer REFERENCES public.workers(id),
  stakeholder_id integer REFERENCES public.stakeholders(id),
  shift_id integer REFERENCES public.shifts(id),
  created_at timestamptz DEFAULT now()
);
CREATE INDEX push_subs_worker_idx ON public.push_subs (worker_id);
CREATE INDEX push_subs_stakeholder_idx ON public.push_subs (stakeholder_id);
CREATE INDEX push_subs_shift_idx ON public.push_subs (shift_id);
CREATE INDEX push_subs_role_idx ON public.push_subs (role);

CREATE TABLE public.notifications (
  id serial PRIMARY KEY,
  role text NOT NULL,
  worker_id integer REFERENCES public.workers(id),
  stakeholder_id integer REFERENCES public.stakeholders(id),
  shift_id integer REFERENCES public.shifts(id),
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX notifications_worker_idx ON public.notifications (worker_id, id DESC);
CREATE INDEX notifications_stakeholder_idx ON public.notifications (stakeholder_id, id DESC);
CREATE INDEX notifications_shift_idx ON public.notifications (shift_id);
CREATE INDEX notifications_role_idx ON public.notifications (role, id DESC);

CREATE TABLE public.sign_in_attempts (
  key text PRIMARY KEY,
  attempts int NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.app_settings, public.accounts, public.shifts, public.workers, public.absences,
  public.stakeholders, public.payouts, public.sessions, public.push_subs, public.notifications,
  public.sign_in_attempts FROM anon, authenticated;
GRANT ALL ON public.app_settings, public.accounts, public.shifts, public.workers, public.absences,
  public.stakeholders, public.payouts, public.sessions, public.push_subs, public.notifications,
  public.sign_in_attempts TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sign_in_attempts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.take_sign_in_attempt(_key text, _limit int, _window interval)
RETURNS boolean
LANGUAGE sql
SET search_path = ''
AS $$
  INSERT INTO public.sign_in_attempts AS a (key, attempts) VALUES (_key, 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN a.window_start < now() - _window THEN 1 ELSE a.attempts + 1 END,
    window_start = CASE WHEN a.window_start < now() - _window THEN now() ELSE a.window_start END
  RETURNING a.attempts <= _limit;
$$;
REVOKE EXECUTE ON FUNCTION public.take_sign_in_attempt FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_sign_in_attempt TO service_role;

CREATE FUNCTION public.return_sign_in_attempt(_key text)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.sign_in_attempts SET attempts = greatest(attempts - 1, 0) WHERE key = _key;
$$;
REVOKE EXECUTE ON FUNCTION public.return_sign_in_attempt FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.return_sign_in_attempt TO service_role;