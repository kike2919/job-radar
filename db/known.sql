SELECT coalesce(json_agg(uid), '[]'::json) AS known FROM jobs;
