// One item per search. Both sources offer a public API.
const himalayas = ['ai engineer', 'automation engineer', 'llm engineer', 'python backend'];
const jobicy = ['ai engineer', 'automation', 'python'];
const PROFILE = __PROFILE__;
return [
  ...himalayas.map((q) => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&country=${encodeURIComponent(PROFILE.country)}&ai_training=hide&sort=recent`),
  ...jobicy.map((q) => `https://jobicy.com/api/jobs?count=50&tag=${encodeURIComponent(q)}`),
].map((url) => ({ json: { url } }));
