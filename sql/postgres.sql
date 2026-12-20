BEGIN;
CREATE TABLE IF NOT EXISTS jm_users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  contact text NOT NULL DEFAULT '',
  dob date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jm_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES jm_users ON DELETE CASCADE,
  expires timestamptz NOT NULL DEFAULT now()+interval '7 days'
);
CREATE INDEX IF NOT EXISTS jm_session_expiry ON jm_sessions(expires);
CREATE TABLE IF NOT EXISTS jm_mail (
  id uuid PRIMARY KEY,
  owner uuid NOT NULL REFERENCES jm_users ON DELETE CASCADE,
  sender text NOT NULL,
  recipient text NOT NULL,
  cc text NOT NULL DEFAULT '',
  bcc text NOT NULL DEFAULT '',
  subject text NOT NULL,
  body text NOT NULL,
  folder text NOT NULL CHECK (folder IN ('inbox','sent','draft')),
  seen boolean NOT NULL DEFAULT false,
  starred boolean NOT NULL DEFAULT false,
  important boolean NOT NULL DEFAULT false,
  spam boolean NOT NULL DEFAULT false,
  trash boolean NOT NULL DEFAULT false,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jm_by_owner ON jm_mail(owner,updated DESC);
CREATE TABLE IF NOT EXISTS jm_limits (
  bucket text PRIMARY KEY, hits integer NOT NULL, expires timestamptz NOT NULL
);
COMMIT;
