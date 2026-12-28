#!/bin/bash
# Starts the database and dashboard, and imports the workflow into the local n8n.
# Safe to repeat, but it replaces edits made to this workflow inside n8n.
# With --fresh it also clears the analysed jobs, so the next scan reads them again.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
N8N="${N8N_CONTAINER:-n8n}"
fail() { echo "ERROR: $1" >&2; exit 1; }
for tool in docker python3 curl ollama openssl; do command -v "$tool" >/dev/null || fail "$tool is missing."; done
docker info >/dev/null 2>&1 || fail "Open Docker and try again."
docker exec "$N8N" true 2>/dev/null || fail "The n8n container is not running."
curl -fsS -m 5 http://localhost:11434/api/tags >/dev/null || fail "Ollama is not running."
MODEL="${MODEL:-$(ollama list | awk '$1 ~ /^qwen3:/ {print $1; exit}')}"
[ -n "$MODEL" ] || fail "No qwen3 model found. Run: ollama pull qwen3:8b"
[ -f profile.json ] || cp profile.example.json profile.json

echo "1/4 Database and dashboard ($MODEL)"
[ -f .env ] || (umask 077; echo "DB_PASSWORD=$(openssl rand -hex 24)" > .env)
DB_PASSWORD="$(sed -n 's/^DB_PASSWORD=//p' .env)"
chmod -R a+rX dashboard nginx.conf
docker compose up -d
for _ in $(seq 60); do docker exec job-radar-db pg_isready -q -h 127.0.0.1 -U radar && break; sleep 1; done
docker exec -i job-radar-db psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U radar -d radar < db/schema.sql || fail "Could not prepare the database."
if [ "${1:-}" = "--fresh" ]; then docker exec job-radar-db psql -q -h 127.0.0.1 -U radar -d radar -c "TRUNCATE jobs"; fi

echo "2/4 Import into n8n"
put() { docker exec -i "$N8N" sh -c "umask 077; cat > $1"; }
trap 'docker exec "$N8N" rm -f /tmp/jr-credential.json /tmp/jr-workflow.json >/dev/null 2>&1 || true' EXIT
put /tmp/jr-credential.json <<JSON
[{"id":"jobRadarDb000001","name":"Job Radar DB","type":"postgres","data":{"host":"host.docker.internal","port":5434,"database":"radar","user":"radar","password":"$DB_PASSWORD","ssl":"disable"}}]
JSON
python3 scripts/build_workflow.py --profile profile.json --model "$MODEL" --out - | put /tmp/jr-workflow.json
docker exec "$N8N" n8n import:credentials --input=/tmp/jr-credential.json
docker exec "$N8N" n8n import:workflow --input=/tmp/jr-workflow.json

echo "3/4 Publish"
docker exec "$N8N" n8n publish:workflow --id=jobRadar00000001 || fail "Open 'Job Radar' in n8n and press Publish."
docker restart "$N8N" >/dev/null

echo "4/4 Test"
OK=""
for _ in $(seq 60); do sleep 2; curl -fsS -m 10 http://localhost:8090/api/jobs 2>/dev/null | grep -q '"jobs"' && OK=1 && break; done
[ -n "$OK" ] || fail "The dashboard cannot reach n8n. Check Executions in http://localhost:5678"
echo "READY: http://localhost:8090"
command -v open >/dev/null && open http://localhost:8090 || true
