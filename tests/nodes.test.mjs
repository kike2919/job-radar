import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const wrap = (json) => ({ first: () => ({ json }), all: () => (Array.isArray(json) ? json : [json]).map((j) => ({ json: j })) });
const run = (file, input, nodes = {}) => new Function('$input', '$', read(`src/${file}`).replaceAll('__PROFILE__', read('profile.example.json')))(wrap(input), (n) => wrap(nodes[n]));
const POST = 'You must live in Canada. We need 8+ years of experience. Fluent German is required. Python, SQL, Docker and Kafka.';
const facts = { location_quote: '', allowed_places: [], years_required: 0, years_quote: '', languages_required: [], languages_quote: '', degree_quote: '', skills: ['Python', 'SQL', 'Docker'] };
const rules = (f, job = {}, needs_model = true) => run('rules.js', { message: { content: JSON.stringify({ ...facts, ...f }) } }, { 'Build prompt': { needs_model, job: { uid: 'x', source: 'S', title: 't', url: 'https://x.co', text: POST, places: [], ...job } } })[0].json;
const codes = (r) => r.reasons.map((x) => x.code);

test('a clean match is recommended', () => assert.equal(rules({}).verdict, 'apply'));
test('proven limits reject', () => {
  assert.deepEqual(codes(rules({ location_quote: 'You must live in Canada.', allowed_places: ['Canada'] })), ['location']);
  assert.deepEqual(codes(rules({ years_required: 8, years_quote: 'We need 8+ years of experience.' })), ['experience']);
  assert.deepEqual(codes(rules({ languages_required: ['German'], languages_quote: 'Fluent German is required.' })), ['language']);
  assert.equal(rules({}, { monthly_usd: 900 }).verdict, 'skip');
});
test('invented quotes cannot reject', () => {
  assert.equal(rules({ location_quote: 'Only residents of Spain.', allowed_places: ['Spain'] }).verdict, 'apply');
  assert.equal(rules({ years_required: 9, years_quote: 'We need 8+ years of experience.' }).verdict, 'apply');
  assert.equal(rules({ languages_required: ['French'], languages_quote: 'Fluent German is required.' }).verdict, 'apply');
});
test('unreadable output is flagged, never recommended', () => {
  const r = run('rules.js', { error: 'timeout' }, { 'Build prompt': { needs_model: true, job: { uid: 'x', source: 'S', title: 't', text: POST, places: [] } } })[0].json;
  assert.equal(r.verdict, 'check'); assert.equal(r.words_read, 0);
});
test('jobs closed to the country skip the model', () => {
  const p = (places) => run('prompt.js', { title: 't', text: 'x', places })[0].json.needs_model;
  assert.equal(p(['USA']), false); assert.equal(p(['Panama', 'Peru']), true); assert.equal(p(['LATAM']), true); assert.equal(p([]), true);
});
test('both sources are cleaned and deduplicated', () => {
  const him = { guid: 'g1', title: 'AI Engineer', companyName: 'A', applicationLink: 'https://a.co/1', description: '<p>Hi&nbsp;there</p>', locationRestrictions: [], minSalary: 20, maxSalary: 30, currency: 'USD', salaryPeriod: 'hourly', expiryDate: 1803667102 };
  const job = { id: 5, jobTitle: 'Python Developer &amp; more', companyName: 'B', url: 'https://b.co/5', jobGeo: 'Europe,  USA', jobDescription: 'x y' };
  const go = (known) => run('clean.js', {}, { 'Known jobs': { known }, 'Fetch jobs': [{ jobs: [him, him] }, { error: 'x' }, { jobs: [job, { ...job, id: 6, jobTitle: 'Sales Manager, AI' }, { ...job, id: 7, jobTitle: 'Airline Host' }] }] }).map((x) => x.json);
  const out = go([]);
  assert.equal(out.length, 2); assert.equal(out[0].monthly_usd, 4800); assert.equal(out[0].text, 'Hi there');
  assert.deepEqual(out[1].places, ['Europe', 'USA']); assert.equal(out[1].title, 'Python Developer & more');
  assert.equal(go(['himalayas:g1']).length, 1);
});

test('mistakes from the first real scan stay fixed', () => {
  const at = (text, f) => rules(f, { text: `${text} Python, SQL, Docker.` }).verdict;
  for (const [q, places] of [
    ['Prior remote work experience and at least 4 hours of overlap with US Eastern time', ['US']],
    ['have ideally worked with US or UK-based companies.', ['US', 'UK']],
    ['Location: Remote', ['Remote']],
    ['Availability to work with a US-based team', ['US']],
    ["We're remote-first across AMER, EMEA, and APAC time zones", ['AMER', 'EMEA', 'APAC']],
    ['Modalidad: 100% remota, desde Latinoamérica.', ['Latinoamérica']],
    ['even where connectivity is limited, in local Nigerian languages', ['local Nigerian languages']],
  ]) assert.equal(at(q, { location_quote: q, allowed_places: places }), 'apply', q);
  assert.equal(at('Inglés B2 como mínimo.', { languages_required: ['Inglés'], languages_quote: 'Inglés B2 como mínimo.' }), 'apply');
  assert.equal(at('with Python as the primary language', { languages_required: ['Python'], languages_quote: 'with Python as the primary language' }), 'apply');
  assert.deepEqual(rules({ skills: ['JavaScript', 'GitOps', 'LLMs'] }, { text: 'JavaScript GitOps LLMs' }).matched, ['LLMs']);
});
test('real location limits still reject', () => {
  for (const [q, places] of [
    ['at this time we can only hire people who reside in the USA', ['USA']],
    ['Remote within Europe only', ['Europe']],
    ['Applicants must be based in Canada', ['Canada']],
    ['You must live in the US and work Eastern hours', ['US']],
    ['Candidates must be located in the United States and authorized to work there', ['United States']],
  ]) assert.equal(rules({ location_quote: q, allowed_places: places }, { text: q }).verdict, 'skip', q);
});
