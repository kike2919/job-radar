// Runs the workflow's own prompt and rules against labelled posts. Runs inside the n8n container.
import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const url = process.env.OLLAMA_URL ?? 'http://host.docker.internal:11434', model = process.env.MODEL;
const fill = (f) => read(`src/${f}`).replaceAll('__MODEL__', model).replaceAll('__PROFILE__', read('profile.example.json'));
const wrap = (json) => ({ first: () => ({ json }) });
const run = (code, input, nodes = {}) => new Function('$input', '$', code)(wrap(input), (n) => wrap(nodes[n]))[0].json;
const rows = [];
for (const c of JSON.parse(read('evals/cases.json'))) {
  const built = run(fill('prompt.js'), { uid: c.id, source: 'Eval', title: 'Automation Engineer', places: [], monthly_usd: c.monthly_usd ?? null, text: c.text });
  let response;
  try {
    const r = await fetch(`${url}/api/chat`, { method: 'POST', body: JSON.stringify(built.request), signal: AbortSignal.timeout(180000) });
    response = await r.json();
  } catch (error) { response = { error: String(error) }; }
  const got = run(fill('rules.js'), response, { 'Build prompt': built });
  const ok = got.verdict === c.verdict && (!c.reason || got.reasons.some((r) => r.code === c.reason));
  rows.push({ id: c.id, ok, expected: c, got, facts: response?.message?.content });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.id.padEnd(24)}${ok ? '' : ` expected ${c.verdict}/${c.reason ?? '-'}, got ${got.verdict}/${got.reasons.map((r) => r.code).join('+') || '-'}`}`);
}
const n = (f) => rows.filter(f).length;
const summary = {
  cases: rows.length, correct: n((r) => r.ok),
  good_jobs_lost: n((r) => r.expected.verdict !== 'skip' && r.got.verdict === 'skip'),
  bad_jobs_recommended: n((r) => r.expected.verdict !== 'apply' && r.got.verdict === 'apply'),
};
writeFileSync(new URL('results.json', import.meta.url), JSON.stringify({ model, summary, rows }, null, 2));
console.log(''); for (const [k, v] of Object.entries(summary)) console.log(k.padEnd(22), v);
const pass = summary.correct / summary.cases >= 0.85 && !summary.good_jobs_lost && !summary.bad_jobs_recommended;
console.log(pass ? '\nPASS' : '\nBELOW TARGET'); process.exitCode = pass ? 0 : 1;
