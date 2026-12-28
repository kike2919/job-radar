INSERT INTO jobs (uid, source, title, company, url, verdict, score, monthly_usd, reasons, matched, missing, words_read, model_ms, expires_at)
SELECT uid, source, title, company, url, verdict, score, monthly_usd, reasons, matched, missing, words_read, model_ms, expires_at
FROM json_to_record($1::json) AS x(
  uid text, source text, title text, company text, url text, verdict text, score integer, monthly_usd integer,
  reasons jsonb, matched jsonb, missing jsonb, words_read integer, model_ms integer, expires_at timestamptz)
ON CONFLICT (uid) DO NOTHING
RETURNING uid;
