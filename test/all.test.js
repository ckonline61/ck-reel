'use strict';
process.env.TELEGRAM_BOT_TOKEN = ''; process.env.ALERT_WEBHOOK = ''; process.env.AI_WEBHOOK = ''; process.env.BHARTI_WEBHOOK = '';
const t = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createApp } = require('../server'), F = require('../lib/fetcher'), { istToday } = require('../lib/util'), { notify } = require('../lib/notify');
const CODE = 'setup-code-1234567890', PW = 'bahut-lamba-password';
const psc = (...n) => '<ul>' + n.map(x => `<li><a href='PDFs/advertisement/${x}.pdf' target='_blank'>${x}</a></li>`).join('') + '</ul>';
const gar = r => `<html><i class="notice_category"></i><table><tr><th>Title</th></tr>${r.map(x => `<tr><td>${x}</td><td>${x}</td><td>17/12/2026</td><td>31/12/2099</td><td><a href="https://cdn.s3waas.gov.in/a.pdf">View</a></td></tr>`).join('')}</table></html>`;
const ssc = r => JSON.stringify({ data: r.map((h, i) => ({ id: h, headline: h, createdAt: '2026-12-28T10:00:00Z' })) });
const dmy = n => istToday(Date.now() + n * 864e5).split('-').reverse().join('-');
const world = { psc: psc(`CIVIL_JUDGE-2026_ADVERTISEMENT (${dmy(-3)})`, 'OLD_CORRIGENDUM (1)'), ssc: ssc(['Notice of CGL 2027', 'Result of MTS']), gar: gar(['वनरक्षक भर्ती सूचना &amp; पद']) };
const down = new Set(), SRC = F.SOURCES.filter(s => ['cgpsc', 'ssc', 'd-gariaband'].includes(s.id));
const fetchFn = async u => { const k = u.includes('psc') ? 'psc' : u.includes('ssc') ? 'ssc' : 'gar'; if (down.has(k)) throw new Error('timeout'); return new Response(world[k]); };
const open = new Set(); t.afterEach(() => { for (const x of open) { x.closeAllConnections(); x.close(); } open.clear(); });
async function boot(opt = {}) {
  const dir = opt.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'ck-'));
  const app = createApp({ dataDir: dir, setupCode: CODE, secure: false, fetchOpts: { fetchFn, wait: 1, sources: SRC, gapMs: 0 }, notifyFn: async () => false, ...opt });
  open.add(app.server); await new Promise(r => app.server.listen(0, r)); const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const get = (p, h = {}) => fetch(base + p, { redirect: 'manual', headers: { cookie, ...h } });
  const post = async (p, b, h = {}) => { const r = await fetch(base + p, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(b) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
  const csrf = async () => /name="csrf" value="(\w+)"/.exec(await (await get('/admin')).text())?.[1];
  return { ...app, dir, base, get, post, csrf, stop: () => app.server.close(), setup: () => post('/admin/setup', { code: CODE, password: PW, again: PW }) };
}
const reset = () => { down.clear(); };

t('सभी public pages खुलते हैं और अंदर के links टूटे नहीं हैं', async () => {
  const s = await boot(); const seen = new Set(), q = ['/'];
  while (q.length) { const p = q.pop(); if (seen.has(p)) continue; seen.add(p); const r = await s.get(p); A.equal(r.status, 200, p); if (!/html/.test(r.headers.get('content-type'))) continue; for (const m of (await r.text()).matchAll(/(?:href|src)="(\/[^"#]*)"/g)) q.push(m[1].replace(/&amp;/g, '&')); }
  A.ok(seen.size > 20); A.equal((await s.get('/nahi')).status, 404); A.equal((await s.get('/sewayen/__proto__')).status, 404); A.equal((await s.get('/..%2f..%2fserver.js')).status, 404); A.equal((await s.get('/sitemap.xml')).status, 200); s.stop();
});
t('नई भर्ती अपने आप दिखती है; मालिक सुधारे या हटाए तो वही रहता है', async () => {
  reset(); const s = await boot(); await s.check(); await s.setup(); const h0 = await (await s.get('/bharti')).text(); A.ok(h0.includes('CIVIL JUDGE') && h0.includes('वनरक्षक भर्ती सूचना &amp; पद')); A.ok(h0.indexOf('Result of MTS') > h0.indexOf('दूसरी सूचनाएँ'));
  const g = await (await s.get('/bharti/gariaband')).text(); A.ok(g.includes('वनरक्षक भर्ती')); A.ok((await (await s.get('/bharti/raipur')).text()).includes('कोई चालू भर्ती अभी सूची में नहीं'));
  const j = s.store.data.jobs.find(x => /CIVIL JUDGE/.test(x.title)), f = { csrf: await s.csrf(), id: j.id, title: 'Civil Judge <script>x</script>', sourceName: 'CGPSC', last: istToday(), url: j.url, note: '' };
  const bad = await s.post('/admin/approve', { ...f, last: '', note: 'मेरा लिखा note' }); A.equal(bad.status, 400); A.ok((await bad.text()).includes('मेरा लिखा note')); A.equal((await s.post('/admin/approve', { ...f, last: '2020-01-01' })).status, 400); A.equal((await s.post('/admin/approve', { ...f, url: 'javascript:alert(1)' })).status, 400);
  A.equal((await s.post('/admin/approve', f)).status, 303); await s.check();
  for (const p of ['/bharti', '/naukri/' + j.id, '/']) { const h = await (await s.get(p)).text(); A.ok(h.includes('Civil Judge &lt;script&gt;'), p); A.ok(!h.includes('<script>x')); } A.ok((await (await s.get('/bharti')).text()).includes('आज आखिरी दिन')); s.stop();
});
t('आखिरी तारीख निकलते ही भर्ती हट जाती है; बिना तारीख वाली 45 दिन', () => { const J = require('../lib/jobs'), n = (x, d) => J.vacs([{ status: 'approved', kind: 'new', ...x }], d).length; A.equal(n({ last: '2026-12-28' }, '2026-12-28'), 1); A.equal(n({ last: '2026-12-28' }, '2026-12-29'), 0); A.equal(n({ found: '2026-12-01' }, '2027-01-10'), 1); A.equal(n({ found: '2026-12-01' }, '2027-02-01'), 0); A.equal(n({}, '2026-12-29'), 0); });
t('दो बार जाँच: duplicate नहीं; हटाई हुई भर्ती वापस नहीं आती, पर वापस लाई जा सकती है', async () => {
  reset(); const s = await boot(); await s.check(); const n = s.store.data.jobs.length; await s.check(); A.equal(s.store.data.jobs.length, n);
  await s.setup(); const id = s.store.data.jobs[0].id, st = () => s.store.data.jobs.find(j => j.id === id).status; await s.post('/admin/reject', { csrf: await s.csrf(), id }); await s.check(); A.equal(s.store.data.jobs.length, n); A.equal(st(), 'rejected'); await s.post('/admin/restore', { csrf: await s.csrf(), id }); A.equal(st(), 'approved');
});
t('एक site बंद: बाकी चलती हैं, admin में दिखता है, चालू होने पर छूटी भर्ती मिलती है', async () => {
  reset(); const s = await boot(); await s.check(); await s.setup(); const old = world.psc; world.psc = psc(`NEW_POST-2026_ADVERTISEMENT (${dmy(-1)})`, `CIVIL_JUDGE-2026_ADVERTISEMENT (${dmy(-3)})`);
  down.add('psc'); await s.check(); A.ok((await (await s.get('/admin')).text()).includes('जाँच नहीं हो पाई')); A.ok(s.store.data.sources.ssc.ok); A.ok(!s.store.data.jobs.some(j => /NEW POST/.test(j.title)));
  down.clear(); await s.check(); A.ok(s.store.data.jobs.some(j => /NEW POST/.test(j.title))); A.ok(s.store.data.sources.cgpsc.ok); world.psc = old; s.stop();
});
t('खाली या टूटा page "कुछ नया नहीं" नहीं माना जाता', async () => {
  reset(); const s = await boot(), o = { ...world }; world.psc = '<html></html>'; world.ssc = '<html>error</html>'; await s.check(); A.equal(s.store.data.sources.cgpsc.ok, false); A.equal(s.store.data.sources.ssc.ok, false); A.ok(s.store.data.sources['d-gariaband'].ok); world.gar = '<html>notice_category</html>'; await s.check(); A.ok(s.store.data.sources['d-gariaband'].ok); world.gar = '<html>notice_category<a class="pdf-download-link"></a></html>'; await s.check(); A.equal(s.store.data.sources['d-gariaband'].ok, false); Object.assign(world, o); s.stop();
});
t('disk लिखना fail: भर्ती "देखी हुई" नहीं मानी जाती, अगली बार मिलती है', async () => {
  reset(); const s = await boot(), real = fs.renameSync; fs.renameSync = () => { throw new Error('disk full'); };
  try { await s.check(); } finally { fs.renameSync = real; } A.equal(s.store.data.jobs.length, 0); A.deepEqual(s.store.data.seen, {}); await s.check(); A.ok(s.store.data.jobs.length > 0); s.stop();
});
t('मालिक को सार दिन में दो बार; fail हो तो दोबारा, पहुँचे तो दोहराया नहीं', async () => {
  reset(); let ok = false; const got = [], s = await boot({ notifyOn: true, notifyFn: async g => { got.push(g); return ok; } }), at = x => Date.parse(istToday() + 'T' + x + ':00+05:30');
  await s.check(); await s.digest(at('06:00')); A.equal(got.length, 0); await s.digest(at('08:05')); A.ok(got[0].list.length >= 2); ok = true; await s.digest(at('08:10')); A.equal(got.length, 1); await s.digest(at('08:40')); A.equal(got[1].list.length, got[0].list.length); await s.digest(at('12:00')); A.equal(got.length, 2); await s.digest(at('18:01')); A.equal(got[2].list.length, 0); s.stop();
  A.equal(await notify({ list: [], bad: [] }, { TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1' }, async () => new Response('', { status: 500 }), 1), false);
});
t('restart के बाद data बचा रहता है; खराब file पर पिछली copy चलती है', async () => {
  reset(); const a = await boot(); await a.check(); const n = a.store.data.jobs.length; a.stop(); fs.writeFileSync(path.join(a.dir, 'data.json'), '{आधा'); const b = await boot({ dir: a.dir }); A.equal(b.store.data.jobs.length, n); b.stop();
});
t('Login: बिना password, गलत password, गलत csrf, दूसरी site से request सब रुकते हैं', async () => {
  reset(); const s = await boot(); A.equal((await s.post('/admin/add', { title: 'x' })).status, 403); A.equal((await s.post('/admin/login', { password: '' })).status, 403);
  A.equal((await s.post('/admin/setup', { code: 'galat', password: PW, again: PW })).status, 403); A.equal((await s.setup()).status, 303); A.equal((await s.setup()).status, 303); A.equal((await s.get('/admin/setup')).status, 303);
  const c = await s.csrf(); A.equal((await s.post('/admin/run', { csrf: 'x' })).status, 403); A.equal((await s.post('/admin/run', { csrf: c }, { origin: 'https://evil.example' })).status, 403);
  await s.post('/admin/logout', { csrf: c }); A.equal(await s.csrf(), undefined);
  for (let i = 0; i < 8; i++) await s.post('/admin/login', { password: 'galat' + i }, { 'x-forwarded-for': `9.9.9.${i}, 5.5.5.5` });
  A.equal((await s.post('/admin/login', { password: PW }, { 'x-forwarded-for': '1.1.1.1, 5.5.5.5' })).status, 429); A.equal((await s.post('/admin/login', { password: PW }, { 'x-forwarded-for': '6.6.6.6' })).status, 303);
  A.ok(!fs.readFileSync(path.join(s.dir, 'data.json'), 'utf8').includes(PW)); s.stop();
});
t('बहुत बड़ी request रुकती है और server चलता रहता है', async () => { const s = await boot(); await s.post('/admin/login', { password: 'x'.repeat(2e5) }).catch(() => {}); A.equal((await s.get('/')).status, 200); s.stop(); });
t('कब कौन सी site: ठीक वाली 2-3 घंटे, fail वाली 1 घंटे, बार-बार fail 6 घंटे, रात में कम', () => {
  const at = x => Date.parse('2026-12-29T' + x + ':00+05:30'), n = (src, x, h) => F.dueList({ sources: src }, at(x), SRC).map(s => s.id).includes(h), o = (id, x, y) => ({ [id]: { at: at(x), ok: true, ...y } });
  A.equal(F.dueList({ sources: {} }, at('12:00'), SRC).length, 3); A.equal(n(o('d-gariaband', '10:00'), '11:59', 'd-gariaband'), false); A.equal(n(o('d-gariaband', '10:00'), '12:00', 'd-gariaband'), true); A.equal(n(o('cgpsc', '10:00'), '12:30', 'cgpsc'), false);
  A.equal(n(o('ssc', '10:00', { ok: false, fails: 1 }), '11:00', 'ssc'), true); A.equal(n(o('ssc', '10:00', { ok: false, fails: 5 }), '15:59', 'ssc'), false); A.equal(n(o('ssc', '10:00', { ok: false, fails: 5 }), '16:00', 'ssc'), true); A.equal(n(o('d-gariaband', '00:30'), '05:00', 'd-gariaband'), false);
});
t('पहली जाँच: तारीख बाकी वाली सभी आती हैं, छोड़ी हुई की गिनती दिखती है', async () => {
  reset(); const o = { ...world }; world.gar = gar(Array.from({ length: 10 }, (_, i) => 'पद भर्ती सूचना ' + i)); world.psc = psc(...Array.from({ length: 9 }, (_, i) => 'POST_' + i + '_ADVERTISEMENT'));
  const s = await boot(); await s.check(); await s.setup(); A.equal(s.store.data.jobs.filter(j => j.source === 'd-gariaband').length, 10); A.equal(s.store.data.jobs.filter(j => j.source === 'cgpsc').length, 6); A.ok((await (await s.get('/admin')).text()).includes('शुरू में 3 पुरानी')); Object.assign(world, o);
});
t('आखिरी तारीख बदली: पुरानी की जगह नई; जिले ने हटाई तो दो जाँच बाद हटती है', async () => {
  reset(); const o = { ...world }; world.gar = gar(['वनरक्षक भर्ती सूचना', 'लिपिक भर्ती सूचना']).replaceAll('31/12/2099', '10/01/2099'); const s = await boot(), on = () => s.store.data.jobs.filter(j => j.source === 'd-gariaband' && j.status === 'approved').map(j => j.title.split(' ')[0] + ' ' + j.last); await s.check(); A.equal(on().length, 2);
  world.gar = world.gar.replaceAll('10/01/2099', '20/01/2099'); await s.check(); A.deepEqual(on(), ['वनरक्षक 2099-01-20', 'लिपिक 2099-01-20']); world.gar = gar(['लिपिक भर्ती सूचना']).replaceAll('31/12/2099', '20/01/2099'); await s.check(); A.equal(on().length, 2); down.add('gar'); await s.check(); A.equal(on().length, 2); down.clear(); await s.check(); A.deepEqual(on(), ['लिपिक 2099-01-20']); Object.assign(world, o);
});
t('नई भर्ती और दूसरी सूचना की छँटाई', () => {
  for (const x of ['Special Recruitment Drive for Scheduled Tribe candidates', 'वनरक्षक भर्ती एवं पात्रता सूचना', 'MICRO_BIOLOGIST-2026_ADVERTISEMENT (08-09-2026)', 'Notice of CGL Examination, 2027', 'रोजगार सहायक के रिक्त पद पर भर्ती हेतु विज्ञापन', 'भर्ती हेतु संशोधित विज्ञापन', 'वॉक-इन-इन्टरव्यु – नियुक्ति हेतु सूचना']) A.equal(F.kind(x), 'new', x);
  for (const x of ['PSYCHIATRIST-2026_CORRIGENDUM (21-08-2026)', 'Declaration of Result of MTS', 'पात्र / अपात्र सूची', 'दावा आपत्ति', 'Uploading of Marks and Final Answer Key(s)', 'रिक्त पद हेतु पात्र-अपात्र सूची एवं दावा आपत्ति सूचना', 'विज्ञापन के संबंध में दावा आपत्ति निराकरण', 'अंतिम चयन सह प्रतीक्षा सूची', 'निरस्तीकरण विज्ञप्ति सूचना']) A.equal(F.kind(x), 'other', x);
});
t('टूटा हुआ बड़ा page server को नहीं अटकाता; बहुत बड़ा page रोका जाता है', async () => {
  for (const [i, x] of [[0, '<a href="x">'], [2, '<tr><td>'], [2, '<td '], [0, '<a <a']]) { const a = Date.now(); try { F.SOURCES[i].parse(x.repeat(1.4e6 / x.length)); } catch {} A.ok(Date.now() - a < 2500, x + (Date.now() - a)); }
  const r = await F.run((await boot()).store, { wait: 1, fetchFn: async () => new Response('x'.repeat(2e6)) }); A.equal(r.length, 35); A.ok(r.every(x => !x.ok));
});
t('कई IP से हमला हो तब भी सही password चलता है; अधूरा emoji page नहीं तोड़ता', async () => {
  reset(); const s = await boot(); await s.setup(); for (let i = 0; i < 70; i++) s.auth.fail('10.0.0.' + i); A.equal((await s.post('/admin/login', { password: PW }, { 'x-forwarded-for': '7.7.7.7' })).status, 303);
  await s.post('/admin/add', { csrf: await s.csrf(), title: 'x'.repeat(299) + '\u{1F600}', sourceName: 'a', last: '2099-01-01', url: 'https://a.in' }); A.equal(s.store.data.jobs.length, 1); A.equal((await s.get('/')).status, 200); A.equal((await s.get('/bharti')).status, 200);
});
t('एक बार network fail होने पर उसी जाँच में दोबारा कोशिश होती है', async () => {
  reset(); let n = 0; const s = await boot({ fetchOpts: { wait: 1, sources: SRC, fetchFn: async u => { if (n++ === 0) throw new Error('reset'); return fetchFn(u); } } }); await s.check(); A.ok(s.store.data.sources.cgpsc.ok);
});

/* ---------- AI और जिले ---------- */
const AI = require('../lib/ai'), J = require('../lib/jobs'), U = require('../lib/subs'), D = require('../lib/districts');
const near = n => istToday(Date.now() + n * 864e5), good = (o = {}) => ({ type: 'vacancy', type_sure: true, readable: true, confidence: 'high', title_hi: 'रोजगार सहायक भर्ती, गरियाबंद', department_hi: 'जनपद पंचायत', posts: [{ name_hi: 'रोजगार सहायक', count: 16, education_hi: '12वीं पास', min_education: '12', extra: 'no' }], age_min: 18, age_max: 40, age_max_relaxed: null, age_hi: '18 से 40', last_date: near(10), apply_hi: 'डाक से', fee_hi: '', local_hi: '', summary_hi: 'सार <b>', ...o });
const base = () => ({ id: 'a1', status: 'approved', auto: 1, kind: 'new', title: 'पुराना', dist: 'गरियाबंद', sourceName: 'जिला गरियाबंद', start: near(-3), found: near(-1), last: near(12), siteLast: near(12), files: ['https://a.gov.in/x.pdf'], url: 'https://a.gov.in/x.pdf' });
t('AI का नतीजा: साफ़ हो तभी अपने आप खबर; तारीख में पहले वाली; गलत तारीख नहीं मानी जाती', () => {
  const go = o => { const j = base(); J.apply(j, AI.tidy(good(o), j)); return j; }; let j = go(); A.equal(j.last, near(10)); A.equal(j.title, 'रोजगार सहायक भर्ती, गरियाबंद'); A.deepEqual(j.alert.posts, [{ edu: '12', ex: '' }]); A.equal(j.alert.max, 45); A.equal(j.alert.dist, 'गरियाबंद');
  A.equal(go({ last_date: near(30) }).last, near(12)); for (const x of [{ last_date: '2024-01-10' }, { last_date: 'कल' }, { last_date: null }, { type: 'result_or_list', type_sure: false, confidence: 'low' }, { confidence: 'low' }, { readable: false }, { posts: [] }, { posts: [{ name_hi: 'नर्स', education_hi: 'GNM', min_education: 'special', extra: 'no' }] }, { posts: [{ name_hi: 'x', education_hi: '', min_education: 'unknown', extra: 'no' }] }, { last_date: near(0) }]) { j = go(x); A.ok(!j.alert, JSON.stringify(x)); A.equal(j.kind, 'new'); }
  for (const x of ['result_or_list', 'cancelled', 'other']) { j = go({ type: x }); A.equal(j.kind, 'other'); A.ok(!j.alert); } for (const x of [null, [], {}, { type: 'hack' }, 'x']) A.equal(AI.tidy(x, base()), null); A.equal(AI.tidy(good({ posts: 'x', age_min: '18', age_max: 900 }), base()).posts.length, 0);
});
t('एक भर्ती में कई पद: छात्र किसी एक के लायक हो तो खबर; ITI वाली शर्त मानी जाती है', () => { const a = { posts: [{ edu: 'grad', ex: 'comp' }, { edu: '10', ex: 'iti' }], min: 0, max: 0, dist: 'रायपुर' }, s = (edu, ex, district = 'रायपुर') => ({ edu, ex, year: 2000, district }); A.ok(U.fits(a, s('12', ['iti']))); A.ok(!U.fits(a, s('12', []))); A.ok(U.fits(a, s('pg', ['comp']))); A.ok(!U.fits(a, s('grad', []))); A.ok(!U.fits(a, s('12', ['iti'], 'दुर्ग'))); });
async function aiBoot(ask, o = {}) { reset(); const sent = [], s = await boot({ aiOn: true, aiAsk: ask, tgHook: 'https://x/h', tgGap: 0, tgSend: async (c, x) => { sent.push([c, x]); return 'ok'; }, ...o }); s.store.update(d => { ['गरियाबंद', 'दुर्ग'].forEach((x, i) => d.subs.push({ id: 's' + i, key: 'k', name: 'x', phone: '9', district: x, edu: '12', ex: [], year: +istToday().slice(0, 4) - 25, at: Date.now(), on: Date.now(), chat: '100' + i, got: {} })); }); return { ...s, sent }; }
t('पूरा रास्ता: जिले की site, PDF पढ़ना, page पर योग्यता, उसी जिले के छात्र को खबर', async () => {
  const s = await aiBoot(async j => AI.tidy(good({ title_hi: j.title }), j)); await s.check(); await s.readAll(); await s.pushAll(); const j = s.store.data.jobs.find(x => x.dist); A.ok(j.ai.sure); const h = await (await s.get('/naukri/' + j.id)).text(); A.ok(h.includes('रोजगार सहायक') && h.includes('16 पद') && h.includes('JobPosting') && h.includes('सार &lt;b&gt;') && !h.includes('सार <b>'));
  A.ok((await (await s.get('/sitemap.xml')).text()).includes('/naukri/' + j.id)); const mine = s.sent.filter(x => x[1].includes(j.id)); A.equal(mine.length, 1); A.equal(mine[0][0], '1000'); A.ok(mine[0][1].includes('योग्यता: 12वीं पास') && mine[0][1].length < 3500);
  A.ok((await (await s.get('/bharti/gariaband?e=12')).text()).includes('/naukri/' + j.id)); A.ok(!(await (await s.get('/bharti/gariaband?e=10')).text()).split('सूची, result')[0].includes(`<h3><a href="/naukri/${j.id}`)); A.equal((await s.get('/bharti?d=gariaband&e=12')).headers.get('location'), '/bharti/gariaband?e=12'); A.equal((await s.get('/bharti/__proto__')).status, 303); A.equal((await s.get('/naukri/x')).status, 404);
});
t('AI fail: भर्ती दिखती रहती है, 4 कोशिश के बाद रुकता है; सीमा आए तो पूरा रुकता है और गिनती नहीं घटती', async () => {
  let n = 0; let s = await aiBoot(async () => { n++; return { retry: true, why: 'x' }; }); await s.check(); for (let i = 0; i < 8; i++) { await s.readAll(); s.store.update(d => d.jobs.forEach(j => { if (j.try) j.try.at = 0; })); } const w = J.vacs(s.store.data.jobs).filter(j => j.files.length); A.equal(n, w.length * 4); A.equal(s.sent.length, 0); await s.setup(); A.match(await (await s.get('/admin')).text(), /PDF नहीं पढ़ी जा सकी/); A.ok((await (await s.get('/bharti')).text()).includes('वनरक्षक'));
  n = 0; s = await aiBoot(async () => { n++; return { retry: true, limit: true, why: 'सीमा' }; }); await s.check(); await s.readAll(); await s.readAll(); A.equal(n, 1); A.equal(s.store.data.jobs.find(j => j.try).try.n, 0); n = 0; s = await aiBoot(async () => { n++; return { retry: true, net: true, why: 'n8n बंद' }; }); await s.check(); await s.readAll(); await s.readAll(); A.equal(n, 1); A.equal(s.store.data.jobs.find(j => j.try).try.n, 0); n = 0; s = await aiBoot(async j => { n++; return AI.tidy(good(), j); }, { aiMax: 1 }); await s.check(); await s.readAll(); await s.readAll(); A.equal(n, 1);
});
t('AI पढ़ रहा हो तभी मालिक सुधार दे: मालिक का लिखा नहीं बदलता', async () => { let go; const s = await aiBoot(j => new Promise(r => { go = () => r(AI.tidy(good(), j)); })); await s.check(); await s.setup(); const j = J.waitAi(s.store.data)[0]; await s.post('/admin/approve', { csrf: await s.csrf(), id: j.id, title: 'मेरा नाम', sourceName: 'x', last: '2099-01-01', url: 'https://a.in' }); go(); await new Promise(r => setTimeout(r, 30)); const k = s.store.data.jobs.find(x => x.id === j.id); A.equal(k.title, 'मेरा नाम'); A.ok(!k.alert); });
t('Gemini का जवाब: सही, अधूरा, सीमा, टूटा हुआ', async () => { const clr = () => { for (const k of Object.keys(AI.rest)) delete AI.rest[k]; };
  const f = (b, st = 200) => async () => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status: st }), c = (x, fr = 'STOP') => ({ candidates: [{ finishReason: fr, content: { parts: [{ text: 'सोच', thought: true }, { text: JSON.stringify(x) }] } }] }), ask = b => { clr(); return AI.ask(base(), 0, 'https://x/h', b); };
  A.equal((await ask(f(c(good())))).posts[0].n, 16); A.ok((await ask(f(c(good(), 'MAX_TOKENS')))).retry); A.ok((await ask(f({ error: { message: '429 - RESOURCE_EXHAUSTED quota' } }))).limit); A.ok((await ask(f('<html>', 502))).net); A.ok(!(await ask(f({ error: 'PDF 84291 bytes too big' }))).limit); A.ok((await ask(f({ error: { message: 'x', httpCode: '429' } }))).limit); A.ok((await ask(f(''))).retry); A.ok((await ask(async () => { throw new Error('net'); })).net); A.ok(!(await ask(async () => { throw new DOMException('t', 'TimeoutError'); })).net); clr();
});
t('एक छात्र को दिन में 5 से ज़्यादा खबर नहीं', async () => { const s = await aiBoot(async () => null); s.store.update(d => { for (let i = 0; i < 9; i++) d.jobs.push({ ...base(), id: 'z' + i, alert: { on: true, at: i, sent: 0, posts: [{ edu: '8', ex: '' }], min: 0, max: 0, dist: 'गरियाबंद' } }); }); await s.pushAll(); await s.pushAll(); A.equal(s.sent.length, 5); s.store.update(d => d.subs.forEach(x => { if (x.day) x.day.d = '2020-01-01'; })); await s.pushAll(); A.equal(s.sent.length, 9); });
t('सभी 33 जिलों का page और पता', async () => { const s = await boot(); A.equal(new Set(Object.values(D.SITE).map(x => x[0])).size, 33); for (const x of D.all) { const r = await s.get('/bharti/' + D.slugOf(x)); A.equal(r.status, 200, x); const h = await r.text(); A.ok(h.includes(x + ' जिले की चालू') && !/undefined|NaN/.test(h), x); } });

t('तारीख के मुश्किल मामले: बंद भर्ती चालू नहीं दिखती, बढ़ी हुई तारीख वाली गायब नहीं होती', () => {
  const go = (o, b) => { const j = { ...base(), ...b }; J.apply(j, AI.tidy(good(o), j)); return j; };
  let j = go({ last_date: '2026-09-01' }, { start: '', siteLast: '', last: '' }); A.equal(j.last, '2026-09-01'); A.ok(!J.shown(j)); A.ok(!J.shown({ status: 'approved', kind: 'new', start: '2023-05-01', found: istToday(), last: '' }));
  j = go({ last_date: near(2) }, { ext: 1 }); A.equal(j.last, near(12)); A.ok(!j.alert && j.ai.dates); j = go({ last_date: near(-2) }); A.equal(j.last, near(12)); A.ok(!j.alert); j = go({ confidence: 'low', posts: [], last_date: null, type: 'result_or_list' }); A.equal(j.kind, 'other'); j = go({ readable: false, last_date: near(3), type: 'result_or_list' }); A.equal(j.last, near(12)); A.equal(j.kind, 'new'); A.equal(j.title, 'पुराना');
});
t('एक ही शीर्षक की तीन PDF अलग रहती हैं; हिंदी page एक बार खाली आए तो English की नकल नहीं जुड़ती; हटकर लौटी सूचना लौटती है', async () => {
  reset(); const o = { ...world }, row = i => `<tr><td>संक्षिप्त भर्ती सूचना</td><td>x</td><td>17/12/2026</td><td>31/12/2099</td><td><a href="https://cdn.s3waas.gov.in/${i}.pdf">v</a></td></tr>`, pg = r => `<html>notice_category<table>${r}</table></html>`; world.gar = pg(row(1) + row(2) + row(3)); const s = await boot(), on = () => s.store.data.jobs.filter(j => j.dist && j.status === 'approved').length;
  await s.check(); A.equal(on(), 3); const ids = s.store.data.jobs.map(j => j.id).join(); world.gar = pg(row(1) + row(2) + row(3) + row(4)); await s.check(); A.equal(on(), 4); A.ok(s.store.data.jobs.map(j => j.id).join().startsWith(ids)); world.gar = pg(row(1) + row(2) + row(3)); await s.check(); await s.check(); A.equal(on(), 3); const en = async u => u.includes('/en/') ? new Response(gar(['English copy recruitment'])) : new Response(pg('')); for (let i = 0; i < 2; i++) await F.run(s.store, { fetchFn: en, wait: 1, gapMs: 0, sources: SRC.slice(2) }); A.equal(on(), 0); A.ok(!s.store.data.jobs.some(j => /English/.test(j.title))); await s.check(); A.equal(on(), 3);
  const f = await boot(); await F.run(f.store, { fetchFn: en, wait: 1, sources: SRC.slice(2) }); A.equal(f.store.data.jobs.length, 1); await f.check(); A.ok(f.store.data.jobs.filter(j => j.dist && j.status === 'approved').every(j => j.lang === 'hi')); Object.assign(world, o);
});
t('तारीख बदलने पर मालिक का सुधार और मालिक का हटाया, दोनों वैसे ही रहते हैं; पुराना link नए पर जाता है', async () => {
  reset(); const o = { ...world }, set = d => { world.gar = gar(['वनरक्षक भर्ती सूचना', 'लिपिक भर्ती सूचना', 'भृत्य भर्ती सूचना']).replaceAll('31/12/2099', d); }; set('10/01/2099'); const s = await boot(); await s.check(); await s.setup(); const g = x => s.store.data.jobs.filter(j => j.dist && j.title.startsWith(x)), c = await s.csrf(), a = g('वन')[0], b = g('लिपिक')[0], old = g('भृत्य')[0].id;
  await s.post('/admin/approve', { csrf: c, id: a.id, title: 'वन मेरा', sourceName: 'x', last: '2099-01-09', url: a.url }); await s.post('/admin/reject', { csrf: c, id: b.id }); set('20/01/2099'); await s.check(); A.equal(g('वन').length, 1); A.equal(g('वन')[0].last, '2099-01-09'); A.equal(g('वन')[0].siteNew, '2099-01-20'); A.match(await (await s.get('/admin')).text(), /आखिरी तारीख अब 20 जनवरी 2099/); A.equal(g('लिपिक').length, 1); A.equal(g('लिपिक')[0].status, 'rejected');
  A.match((await s.get('/naukri/' + old)).headers.get('location'), /^\/naukri\/\w+$/); Object.assign(world, o);
});
t('शीर्षक से पक्का न हो तो AI तय करता है; रात में जुड़ा छात्र सिर्फ़ अपनी खबर पाता है', async () => {
  for (const [x, w] of [['वॉक-इन-इंटरव्यू का परिणाम', 'maybe'], ['लिखित परीक्षा हेतु ऑनलाइन आवेदन', 'maybe'], ['Online application from eligible candidates for Guard', 'maybe'], ['पात्र-अपात्र सूची', 'other']]) A.equal(F.sort(x), w, x);
  const o = { ...world }; world.gar = gar(['लिखित परीक्षा हेतु ऑनलाइन आवेदन']); let s = await aiBoot(async j => AI.tidy(good(), j)); await s.check(); await s.readAll(); A.equal(s.store.data.jobs.find(j => j.dist).kind, 'new'); Object.assign(world, o);
  s = await aiBoot(async () => null); s.store.update(d => { d.subs.push({ ...d.subs[0], id: 's9', chat: '1009' }); d.jobs.push({ ...base(), id: 'z1', alert: { on: true, at: 1, sent: 0, posts: [{ edu: '8', ex: '' }], min: 0, max: 0, dist: 'गरियाबंद' } }); }); await s.pushAll({ chat: '1009' }); A.deepEqual(s.sent.map(x => x[0]), ['1009']);
});

t('एक PDF पर n8n बार-बार 500 दे: बाकी PDF फिर भी पढ़ी जाती हैं', async () => {
  const done = [], s = await aiBoot(async j => j.id === 'bad' ? { retry: true, net: true, why: 'HTTP 500' } : (done.push(j.id), AI.tidy(good(), j))); s.store.update(d => { ['bad', 'p1', 'p2'].forEach((id, i) => d.jobs.push({ ...base(), id, last: near(5 + i), siteLast: near(5 + i) })); });
  const real = Date.now; let add = 0; Date.now = () => real() + add; try { for (let i = 0; i < 4; i++) { await s.readAll(); add += 7e5; } } finally { Date.now = real; } A.deepEqual(done.sort(), ['p1', 'p2']); A.ok(s.store.data.jobs.find(j => j.id === 'bad').try);
});

t('भर्ती page पर पड़ी दूसरी चीज़ें भर्ती नहीं बनतीं; गोल-मोल शीर्षक AI तय करता है', () => {
  for (const [a, b, w] of [['राज्य वीरता पुरुस्कार हेतु आवेदन का आमंत्रण', '', 'other'], ['कार्यालय अनविभागीय अधिकारी राजस्व एवं भू अर्जन अधिकारी भोपालपटनम', 'x', 'other'], ['अतिरिक्त कक्ष निर्माण कार्य की द्वितीय ऑनलाइन निविदा।', '', 'other'], ['कार्यालय जिला पंचायत', 'मनरेगा में तकनीकी सहायक के रिक्त पद पर भर्ती', 'new'], ['कार्यालय जिला पंचायत', 'सूचना', 'maybe'], ['कार्यालय जिला पंचायत', 'पात्र अपात्र सूची एवं दावा आपत्ति', 'maybe'], ['ग्राम रोजगार सहायक के 33 पदों पर भर्ती', '', 'new'], ['प्रेस विज्ञप्ति वॉक-इन-इंटरव्ययू', '', 'new'], ['भू अर्जन कार्यालय में लिपिक की भर्ती', '', 'new']]) A.equal(F.look(a, b), w, a);
});
t('Gemini व्यस्त हो तो दूसरा model; Google PDF न खोल पाए तो हम लाकर भेजते हैं', async () => {
  const c = JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(good()) }] } }] }), log = [], run = f => AI.ask(base(), 0, 'https://x/h', async (u, o) => { if (u === 'https://x/h') { const b = JSON.parse(o.body); log.push(b.model + (b.request.contents[0].parts[0].inline_data ? '+pdf' : '')); return new Response(f(log.length)); } return new Response(f(0)); });
  A.ok((await run(n => n === 1 ? '{"error":{"message":"503 - high demand"}}' : c)).ok); A.deepEqual(log, ['gemini-3.8-flash', 'gemini-3.6-flash']); log.length = 0;
  A.ok((await run(n => n === 1 ? '{"error":{"message":"400 - Cannot fetch content from the provided URL"}}' : n ? c : '%PDF-1.4 x')).ok); A.deepEqual(log, ['gemini-3.8-flash', 'gemini-3.8-flash+pdf']); log.length = 0;
  A.match((await run(n => n ? '{"error":{"message":"400 - Cannot fetch content"}}' : '<html>')).why, /PDF नहीं/); log.length = 0; A.ok((await run(() => '{"error":{"message":"503 - high demand"}}')).retry); A.equal(log.length, 4); log.length = 0; A.ok((await run(n => n < 3 ? '{"error":{"message":"429 - quota"}}' : c)).ok); log.length = 0; A.ok((await run(() => c)).ok); A.deepEqual(log, ['gemini-3.5-flash-lite']); for (const k of Object.keys(AI.rest)) delete AI.rest[k];
});

t('Gemini पर भीड़: कोशिश गिनी नहीं जाती, थोड़ी देर बाद फिर', async () => { let n = 0; const s = await aiBoot(async () => { n++; return { retry: true, busy: true, why: '503' }; }); await s.check(); await s.readAll(); await s.readAll(); A.equal(n, 1); A.equal(s.store.data.jobs.find(j => j.try).try.n, 0); });

t('CGPSC: शीर्षक की तारीख से पुराना विज्ञापन नहीं दिखता, नया दिखता है', async () => { reset(); const o = { ...world }; world.psc = psc(`NEW_EXAM_ADVERTISEMENT (${dmy(-2)})`, `OLD_EXAM_ADVERTISEMENT (${dmy(-100)})`); const s = await boot(); await s.check(); const h = await (await s.get('/bharti')).text(); A.ok(h.includes('NEW EXAM')); A.ok(!h.includes('OLD EXAM')); Object.assign(world, o); });
