// Turns the extracted facts into a verdict. A quote that is not in the post cannot reject a job.
const PROFILE = __PROFILE__;
const { job, needs_model } = $('Build prompt').first().json;
const response = $input.first().json;
const norm = (v) => String(v ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}+#']+/gu, ' ').trim();
const post = ` ${norm(job.text)} `;
const inPost = (quote) => norm(quote).length > 3 && post.includes(norm(quote));
const mine = [PROFILE.country, ...PROFILE.regions].map(norm);
const NOT_A_PLACE = /^(remote|remoto|remota|hybrid|home|online|flexible|your location|any|all countries|open to all.*|.*(time ?zones?|languages?))$/;
// A place counts as a hiring limit only when the sentence is about where the candidate lives or can be hired.
const LIVES = /\b(live|living|reside\w*|residents?|citizens?|authori[sz]ed|eligible to work|work permit|right to work|residir|residentes?|vivir)\b|\b(candidates?|applicants?|you)\b.{0,40}\b(located|based)\b/;
const HIRES = /\b(only|solo|exclusively|within|located|based|hire|hiring|desde|from)\b/;
const NOT_ABOUT_HOME = /time ?zones?|overlap|\bbased teams?\b|\bhours?\b|\b(companies|clients?|customers?|headquarter\w*|offices?)\b/;
const LANGUAGES = { 'inglés': 'english', ingles: 'english', 'español': 'spanish', espanol: 'spanish', 'portugués': 'portuguese', 'alemán': 'german', 'francés': 'french' };
const HUMAN = new Set('english spanish portuguese german french italian dutch polish czech russian ukrainian turkish arabic hebrew hindi urdu bengali chinese mandarin cantonese japanese korean vietnamese thai indonesian tagalog swedish norwegian danish finnish greek romanian hungarian swahili'.split(' '));
const GENERIC = new Set(['ai', 'artificial intelligence', 'remote work', 'leadership', 'communication', 'teamwork', 'collaboration']);
const skip = [], check = [];
const add = (list, code, label, quote = '') => list.push({ code, label, quote: String(quote).slice(0, 240) });

let facts = null;
if (!needs_model) {
  add(skip, 'location', `Only hires in ${job.places.slice(0, 3).join(', ')}${job.places.length > 3 ? '…' : ''}`, `${job.source} location: ${job.places.slice(0, 6).join(', ')}`);
} else {
  try {
    const raw = String(response?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '');
    facts = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  } catch { facts = null; }
  if (!facts) add(check, 'unread', 'Could not be read automatically');
}

let matched = [], skills = [];
if (facts) {
  const list = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  const quote = facts.location_quote;
  const allowed = list(facts.allowed_places).map(norm).filter((p) => p && !NOT_A_PLACE.test(p));
  if (allowed.length && inPost(quote)) {
    const q = ` ${norm(quote)} `;
    const open = mine.some((m) => q.includes(` ${m} `) || allowed.includes(m));
    const named = allowed.some((p) => q.includes(` ${p} `)) || /\b(us|u s|usa|uk|eu|canada|united states)\b/.test(q);
    const lives = LIVES.test(q);
    if (!open && named && (lives || !NOT_ABOUT_HOME.test(q))) {
      const sure = lives || HIRES.test(q);
      add(sure ? skip : check, 'location', sure ? `Only hires in ${list(facts.allowed_places).slice(0, 3).join(', ')}` : 'Mentions a location limit', quote);
    }
  }

  const years = Number(facts.years_required) || 0;
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const yearsQuote = norm(facts.years_quote);
  const proven = inPost(facts.years_quote) && (new RegExp(`(^|\\D)${years}(\\D|$)`).test(yearsQuote) || (words[years] && yearsQuote.includes(words[years])));
  if (years > PROFILE.years && proven) add(years >= PROFILE.years + 2 ? skip : check, 'experience', `Asks for ${years}+ years`, facts.years_quote);

  const missing = list(facts.languages_required).filter((l) => {
    const name = LANGUAGES[norm(l)] ?? norm(l);
    return HUMAN.has(name) && !PROFILE.languages.includes(name) && norm(facts.languages_quote).includes(norm(l));
  });
  if (missing.length && inPost(facts.languages_quote)) add(skip, 'language', `Requires ${missing.join(', ')}`, facts.languages_quote);

  if (inPost(facts.degree_quote) && /\b(master'?s?|phd|ph d|doctorate|doctoral)\b/.test(norm(facts.degree_quote)) && !/\bbachelor/.test(norm(facts.degree_quote))) add(check, 'degree', 'Asks for an advanced degree', facts.degree_quote);

  skills = [...new Set(list(facts.skills).filter((x) => post.includes(` ${norm(x)}`) && !GENERIC.has(norm(x))))].slice(0, 8);
  matched = skills.filter((x) => PROFILE.skills.some((p) => [` ${norm(p)} `, ` ${norm(p)}s `].some((w) => ` ${norm(x)} `.includes(w))));
}
if (job.monthly_usd && job.monthly_usd < PROFILE.min_monthly_usd) add(skip, 'salary', `Pays up to $${job.monthly_usd.toLocaleString('en-US')} a month`);

const score = skills.length ? Math.round((100 * matched.length) / skills.length) : 0;
if (facts && skills.length < 3) add(check, 'skills', 'Lists few concrete skills');
else if (facts && score < 25) add(skip, 'skills', `Matches ${matched.length} of ${skills.length} key skills`);
else if (facts && score < 50) add(check, 'skills', `Matches ${matched.length} of ${skills.length} key skills`);

const verdict = skip.length ? 'skip' : check.length ? 'check' : 'apply';
return [{
  json: {
    uid: job.uid, source: job.source, title: job.title, company: job.company, url: job.url,
    expires_at: job.expires_at ?? null, monthly_usd: job.monthly_usd ?? null, verdict, score,
    reasons: [...skip, ...check], matched, missing: skills.filter((x) => !matched.includes(x)),
    words_read: facts ? job.text.split(/\s+/).length : 0,
    model_ms: Math.round((Number(response?.total_duration) || 0) / 1e6),
  },
}];
