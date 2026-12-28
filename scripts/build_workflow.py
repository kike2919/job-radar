"""Builds the importable n8n workflow from src/, db/ and a profile."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CREDENTIAL = {"postgres": {"id": "jobRadarDb000001", "name": "Job Radar DB"}}


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def build(profile, model, ollama_url):
    nodes, links = [], {}

    def node(name, kind, version, position, parameters, **extra):
        nodes.append({"id": f"job-radar-{len(nodes) + 1:02d}", "name": name, "type": f"n8n-nodes-base.{kind}",
                      "typeVersion": version, "position": position, "parameters": parameters, **extra})

    def code(name, file, position):
        js = read(f"src/{file}").replace("__MODEL__", model).replace("__PROFILE__", json.dumps(profile))
        node(name, "code", 2, position, {"jsCode": js})

    def postgres(name, file, position, values=None, **extra):
        options = {"queryReplacement": values} if values else {}
        node(name, "postgres", 2.6, position, {"operation": "executeQuery", "query": read(f"db/{file}"), "options": options},
             credentials=CREDENTIAL, **extra)

    def link(source, *targets):
        links[source] = {"main": [[{"node": t, "type": "main", "index": 0}] if t else [] for t in targets]}

    node("Scan now", "webhook", 2, [0, 0], {"httpMethod": "POST", "path": "job-radar/scan", "responseMode": "onReceived", "options": {}},
         webhookId="0f6b0a53-8f0e-4b54-9d0b-3b1b7a5f2c01")
    node("Every morning", "scheduleTrigger", 1.2, [0, 200], {"rule": {"interval": [{"field": "days", "daysInterval": 1, "triggerAtHour": 8, "triggerAtMinute": 12}]}})
    postgres("Known jobs", "known.sql", [220, 100])
    code("Set searches", "searches.js", [440, 100])
    node("Fetch jobs", "httpRequest", 4.2, [660, 100], {
        "url": "={{ $json.url }}", "options": {"timeout": 60000, "batching": {"batch": {"batchSize": 1, "batchInterval": 1500}}},
    }, onError="continueRegularOutput")
    code("New jobs", "clean.js", [880, 100])
    node("One at a time", "splitInBatches", 3, [1100, 100], {"options": {}})
    code("Build prompt", "prompt.js", [1320, 200])
    node("Needs reading?", "if", 2.2, [1540, 200], {"conditions": {
        "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
        "conditions": [{"id": "needs-model", "leftValue": "={{ $json.needs_model }}", "rightValue": "",
                        "operator": {"type": "boolean", "operation": "true", "singleValue": True}}], "combinator": "and"}, "options": {}})
    node("Read the fine print", "httpRequest", 4.2, [1760, 100], {
        "method": "POST", "url": f"{ollama_url}/api/chat", "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify($json.request) }}", "options": {"timeout": 180000}}, onError="continueRegularOutput")
    code("Apply rules", "rules.js", [1980, 200])
    postgres("Save job", "save.sql", [2200, 200], "={{ [JSON.stringify($json)] }}", alwaysOutputData=True)
    node("Open dashboard", "webhook", 2, [0, 480], {"httpMethod": "GET", "path": "job-radar/jobs", "responseMode": "responseNode", "options": {}},
         webhookId="0f6b0a53-8f0e-4b54-9d0b-3b1b7a5f2c02")
    postgres("List jobs", "list.sql", [220, 480])
    node("Send jobs", "respondToWebhook", 1.1, [440, 480], {"respondWith": "json", "responseBody": "={{ JSON.stringify($json) }}", "options": {}})

    link("Scan now", "Known jobs")
    link("Every morning", "Known jobs")
    link("Known jobs", "Set searches")
    link("Set searches", "Fetch jobs")
    link("Fetch jobs", "New jobs")
    link("New jobs", "One at a time")
    link("One at a time", None, "Build prompt")
    link("Build prompt", "Needs reading?")
    link("Needs reading?", "Read the fine print", "Apply rules")
    link("Read the fine print", "Apply rules")
    link("Apply rules", "Save job")
    link("Save job", "One at a time")
    link("Open dashboard", "List jobs")
    link("List jobs", "Send jobs")
    return {"id": "jobRadar00000001", "name": "Job Radar", "active": False, "nodes": nodes, "connections": links,
            "settings": {"executionOrder": "v1", "timezone": "America/Panama"}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", default="profile.example.json")
    parser.add_argument("--model", default="qwen3:8b")
    parser.add_argument("--ollama-url", default="http://host.docker.internal:11434")
    parser.add_argument("--out", default=str(ROOT / "workflow/job-radar.json"))
    args = parser.parse_args()
    text = json.dumps(build(json.loads(read(args.profile)), args.model, args.ollama_url), indent=2, ensure_ascii=False) + "\n"
    if args.out == "-":
        print(text, end="")
    else:
        Path(args.out).write_text(text, encoding="utf-8")
