CREATE TABLE IF NOT EXISTS jobs (
  uid         text PRIMARY KEY,
  source      text NOT NULL,
  title       text NOT NULL,
  company     text,
  url         text NOT NULL,
  verdict     text NOT NULL CHECK (verdict IN ('apply', 'check', 'skip')),
  score       integer NOT NULL,
  monthly_usd integer,
  reasons     jsonb NOT NULL,
  matched     jsonb NOT NULL,
  missing     jsonb NOT NULL,
  words_read  integer NOT NULL,
  model_ms    integer NOT NULL,
  expires_at  timestamptz,
  found_at    timestamptz NOT NULL DEFAULT now()
);
