'use strict';
// भर्तियों के नियम: क्या दिखेगा, AI का नतीजा कैसे लगेगा, खबर किसे जाएगी
const { istToday, hiDate } = require('./util'), { HOLD } = require('./fetcher'), D = require('./districts');
const DAY = 864e5, RANK = { none: 0, 8: 1, 10: 2, 12: 3, grad: 4, pg: 5 };
const shown = (j, today = istToday()) => j.status === 'approved' && (j.last ? j.last >= today : !!(j.start || j.found) && Date.parse(today) - Date.parse(j.start || j.found) <= HOLD * DAY);
const order = (a, b) => (a.last || '9999').localeCompare(b.last || '9999') || (b.found || '').localeCompare(a.found || '');
const vacs = (jobs, today) => jobs.filter(j => shown(j, today) && j.kind !== 'other').sort(order);
const notes = (jobs, today) => jobs.filter(j => shown(j, today) && j.kind === 'other').sort((a, b) => (b.start || b.found || '').localeCompare(a.start || a.found || ''));
// पढ़ाई का filter: योग्यता पढ़ी न गई हो तो भर्ती छुपाते नहीं
// nursing जैसी खास योग्यता 8वीं और 10वीं वालों को नहीं दिखाते
const forEdu = (j, e) => !e || !j.ai?.ok || !j.ai.posts.length || j.ai.posts.some(p => p.min in RANK ? RANK[p.min] <= RANK[e] : p.min === 'special' ? RANK[e] >= 3 : true);
// AI का नतीजा भर्ती पर लगाना। साफ़ न पढ़ा गया हो तो site की जानकारी ज्यों की त्यों रहती है।
function apply(j, x, now = Date.now()) {
  const today = istToday(now); if (x.type !== 'vacancy' && x.tsure) { j.ai = { ...x, ok: true, at: now }; j.kind = 'other'; j.maybe = 0; return; } if (!x.ok) { j.ai = { type: x.type, ok: false, sure: false, posts: [], at: now }; return; }
  j.ai = { ...x, at: now }; j.kind = x.type === 'vacancy' ? 'new' : 'other'; j.maybe = 0; if (j.kind === 'other') return;
  if (x.title) j.title = x.title;
  // तारीख में site और PDF अलग हों तो पहले वाली। पर site ने तारीख बढ़ाई हो, या PDF की तारीख निकल चुकी हो और site अब भी दिखा रही हो,
  // तो site वाली रहती है और छात्रों को अपने आप खबर नहीं जाती; मालिक देखता है।
  let doubt = false;
  if (x.last && j.siteLast && x.last !== j.siteLast) { if (x.last < j.siteLast && (j.ext || x.last < today)) doubt = true; else j.last = x.last < j.siteLast ? x.last : j.siteLast; } else if (x.last) j.last = x.last;
  if (doubt) { j.ai.sure = false; j.ai.dates = 1; j.ai.last = ''; }
  const p = x.posts.filter(q => q.min in RANK);
  // खबर अपने आप तभी, जब सब साफ़ पढ़ा गया हो और आवेदन के लिए कम से कम एक दिन बचा हो
  if (j.ai.sure && p.length && j.last > today && !j.alert) j.alert = { auto: 1, on: true, at: now, sent: 0, fix: !!j.fix, rev: 0, edu: '', ex: '', posts: p.map(q => ({ edu: q.min === 'none' ? '8' : q.min, ex: q.ex })), min: x.min || 0, max: x.max ? x.rel || x.max + 5 : 0, dist: j.dist || '' };
}
const tries = j => (j.try?.n || 0) + (j.try?.lim || 0) + (j.try?.net || 0);
const waitAi = (d, now = Date.now()) => d.jobs.filter(j => shown(j, istToday(now)) && (j.kind !== 'other' || j.maybe) && j.auto && j.files?.length && !j.ai && !((j.try?.n || 0) >= 4) && !(j.try && now - j.try.at < 9e5 * 4 ** Math.max(0, j.try.n - 1))).sort((a, b) => tries(a) - tries(b) || (a.maybe || 0) - (b.maybe || 0) || order(a, b));
// मालिक को देखने वाली: छात्रों को अपने आप नहीं गई, शीर्षक से पक्का नहीं हुआ, या site पर तारीख बदली
const toCheck = (d, today = istToday()) => d.jobs.filter(j => j.status === 'approved' && ((j.siteNew && j.siteNew >= today) || (shown(j, today) && j.auto && !j.alert && (j.kind !== 'other' ? j.ai || !j.files?.length || j.try?.n >= 4 : j.maybe && (j.ai || j.try?.n >= 4))))).sort(order);
const clear = j => !j.auto || !!j.ai?.ok; // Google को वही page देते हैं जिसमें पूरी जानकारी हो
const count = j => j.ai?.posts?.length ? j.ai.posts.reduce((n, p) => n + (p.n || 0), 0) : 0;
module.exports = { shown, vacs, notes, forEdu, apply, waitAi, count, clear, toCheck, RANK };
