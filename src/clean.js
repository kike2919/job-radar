// Gives both sources the same shape, removes duplicates and jobs already analysed.
const PROFILE = __PROFILE__;
const LIMIT = 40; // jobs for the model to read
const CLOSED_LIMIT = 10; // jobs the board already closes to this country
const RELEVANT = /\b(ai|llm|ml|machine learning|automation|agents?|agentic|python|back-?end|devops|mlops|cloud|platform|forward deployed|integrations?|software|data)\b/i;
const IGNORED = /\b(sales|account|manager|director|head of|vp|recruiter|intern|trainer|tutor|marketing|designer)\b|task creation/i;
const known = new Set($('Known jobs').first().json.known ?? []);

const text = (html) => String(html ?? '')
  .replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&(rsquo|lsquo|#8217|#39);/g, "'")
  .replace(/&(ldquo|rdquo|quot);/g, '"').replace(/&(ndash|mdash|#8211|#8212);/g, '-').replace(/&[a-z#0-9]+;/gi, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const perMonth = { hourly: 160, weekly: 4.33, fortnightly: 2.17, monthly: 1, annual: 1 / 12, yearly: 1 / 12 };
const salary = (min, max, currency, period) => {
  const rate = perMonth[String(period ?? 'annual').toLowerCase()];
  const top = Number(max) || Number(min) || 0;
  return currency === 'USD' && rate && top ? Math.round(top * rate) : null;
};
const iso = (v) => { const d = typeof v === 'number' ? new Date(v * 1000) : new Date(v); return isNaN(d) ? null : d.toISOString(); };

const bySource = { Himalayas: [], Jobicy: [] };
for (const { json } of $('Fetch jobs').all()) {
  for (const j of Array.isArray(json?.jobs) ? json.jobs : []) {
    if (j.guid) {
      bySource.Himalayas.push({
        uid: `himalayas:${j.guid}`, source: 'Himalayas', title: j.title, company: j.companyName,
        url: j.applicationLink, places: j.locationRestrictions ?? [], expires_at: iso(j.expiryDate),
        monthly_usd: salary(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod), text: text(j.description),
      });
    } else if (j.jobTitle) {
      bySource.Jobicy.push({
        uid: `jobicy:${j.id}`, source: 'Jobicy', title: text(j.jobTitle), company: text(j.companyName),
        url: j.url, places: text(j.jobGeo).split(',').map((s) => s.trim()).filter(Boolean), expires_at: iso(j.expiryDate),
        monthly_usd: salary(j.salaryMin, j.salaryMax, j.salaryCurrency, j.salaryPeriod), text: text(j.jobDescription),
      });
    }
  }
}
const seen = new Set();
const fresh = (list) => list.filter((j) => {
  const key = `${j.title}|${j.company}`.toLowerCase();
  if (known.has(j.uid) || seen.has(j.uid) || seen.has(key) || !j.text || !/^https:\/\//.test(j.url ?? '')) return false;
  if (!RELEVANT.test(j.title) || IGNORED.test(j.title)) return false;
  seen.add(j.uid).add(key);
  return true;
});
const mine = [PROFILE.country, ...PROFILE.regions].map((s) => s.toLowerCase());
const all = [...fresh(bySource.Himalayas), ...fresh(bySource.Jobicy)];
const isOpen = (j) => !j.places.length || j.places.some((p) => mine.includes(p.toLowerCase()));
const open = all.filter(isOpen).slice(0, LIMIT), closed = all.filter((j) => !isOpen(j)).slice(0, CLOSED_LIMIT);
const every = Math.max(1, Math.ceil(open.length / (closed.length || 1)));
const out = open.flatMap((j, i) => (i % every === 0 && closed.length ? [j, closed.shift()] : [j]));
return [...out, ...closed].map((json) => ({ json }));
