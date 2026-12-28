# Job Radar

A local assistant that reads remote job posts, checks the fine print against my profile and shows which ones are worth applying to.

I built it after a set of jobs looked right for me but most had a catch, such as a country limit or experience I did not have.

## How it works

1. Every morning, or on demand, n8n fetches jobs from the public APIs of [Himalayas](https://himalayas.app) and [Jobicy](https://jobicy.com).
2. Jobs that the board itself closes to my country are skipped without using the model.
3. A local model (Qwen3 on Ollama) extracts location limits, years of experience, languages, degrees and skills.
4. For each limit, the model must copy the exact sentence from the post. Fixed rules check that the sentence exists, so an invented quote cannot reject a job.
5. Postgres stores the result, and the dashboard shows it as **Apply**, **Check first** or **Skip**, with the reason.

It never applies on its own.

## Run it

Requires Docker, Python 3, Ollama with a `qwen3` model, and n8n running in a container named `n8n` on port 5678 with its owner account created.

```bash
bash scripts/setup.sh
```

Then open http://localhost:8090 and press **Scan new jobs**.

The first run creates `profile.json` from `profile.example.json`. Edit your country, years, languages, salary and skills there, then run `bash scripts/setup.sh --fresh` to analyse the jobs again. That file is not committed.

## Evals

```bash
bash scripts/evals.sh
```

This runs the workflow's prompt and rules on 24 labelled posts, written for this project. Six of them come from mistakes found in the first real scan, such as reading "4 hours of overlap with US Eastern time" as a country limit. The target is at least 85% correct, with no good job skipped and no unsuitable job recommended.

Latest run (December 28, 2026), with Qwen3 on a MacBook Pro M5 Pro: 23 of 24 correct, with no good job skipped and no unsuitable job recommended. The miss flagged an optional master's degree as required.

The first real scans also exposed mistakes that the tests had missed. Each one is now a test.

## Development

Edit `src/` and `db/`, then rebuild the workflow file and run the tests:

```bash
python3 scripts/build_workflow.py
node --test tests/*.test.mjs
```

## Limits

- It covers two job boards, not the whole market.
- The match score compares skill names. It does not measure real fit.
- It can miss a limit that the model does not find. Read the post before applying.
- Listings belong to their sources, and every job links back to its original page.

Built with Claude as a coding assistant. The fonts are under the SIL Open Font License, included in `dashboard/fonts`.
