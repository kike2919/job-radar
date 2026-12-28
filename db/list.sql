SELECT
  (SELECT coalesce(json_agg(j ORDER BY j.found_at DESC), '[]'::json)
   FROM (SELECT * FROM jobs WHERE expires_at IS NULL OR expires_at > now() ORDER BY found_at DESC LIMIT 300) j) AS jobs,
  (SELECT json_build_object(
     'words_read', coalesce(sum(words_read), 0),
     'model_seconds', round(coalesce(sum(model_ms), 0) / 1000.0),
     'read_by_ai', count(*) FILTER (WHERE words_read > 0))
   FROM jobs WHERE expires_at IS NULL OR expires_at > now()) AS stats;
