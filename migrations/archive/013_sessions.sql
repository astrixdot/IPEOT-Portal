-- connect-pg-simple session store (shared by authservice + crudservice)
-- Design notes place this in public.sessions (not tenant-scoped).

CREATE TABLE IF NOT EXISTS public.sessions (
  sid varchar NOT NULL COLLATE "default",
  sess json NOT NULL,
  expire timestamp(6) NOT NULL,
  CONSTRAINT sessions_pkey PRIMARY KEY (sid)
);

CREATE INDEX IF NOT EXISTS idx_sessions_expire ON public.sessions (expire);
