#!/bin/bash
# Scores the prompt and the rules with the local model.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
N8N="${N8N_CONTAINER:-n8n}"; MODEL="${MODEL:-$(ollama list | awk '$1 ~ /^qwen3:/ {print $1; exit}')}"; DIR=/tmp/job-radar-evals
docker exec "$N8N" sh -c "rm -rf $DIR && mkdir -p $DIR/src $DIR/evals"
for f in src/prompt.js src/rules.js profile.example.json evals/cases.json evals/run.mjs; do docker exec -i "$N8N" sh -c "cat > $DIR/$f" < "$f"; done
STATUS=0; docker exec -e MODEL="$MODEL" "$N8N" node "$DIR/evals/run.mjs" || STATUS=$?
docker exec "$N8N" cat "$DIR/evals/results.json" > evals/results.json || true
exit $STATUS
