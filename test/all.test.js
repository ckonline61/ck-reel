'use strict';
process.env.TELEGRAM_BOT_TOKEN = ''; process.env.ALERT_WEBHOOK = '';
const t = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createApp, due } = require('../server'), F = require('../lib/fetcher'), { istToday } = require('../lib/util'), { notify } = require('../lib/notify');
const CODE = 'setup-code-1234567890', PW = 'bahut-lamba-password';
const psc = (...n) => '<ul>' + n.map(x => `<li><a href='PDFs/advertisement/${x}.pdf' target='_blank'>${x}</a></li>`).join('') + '</ul>';
const gar = r => `<table><tr><th>Title</th></tr>${r.map(x => `<tr><td>${x}</td><td>${x}</td><td>17/12/2026</td><td>31/12/2026</td><td><a href="https://cdn.s3waas.gov.in/a.pdf">View</a></td></tr>`).join('')}</table>`;
const ssc = r => JSON.stringify({ data: r.map((h, i) => ({ id: h, headline: h, createdAt: '2026-12-28T10:00:00Z' })) });
const world = { psc: psc('CIVIL_JUDGE-2026_ADVERTISEMENT (01-12-2026)', 'OLD_CORRIGENDUM (1)'), ssc: ssc(['Notice of CGL 2027', 'Result of MTS']), gar: gar(['वनरक्षक भर्ती सूचना &amp; पद']) };
const down = new Set();
const fetchFn = async u => { const k = u.includes('psc') ? 'psc' : u.includes('ssc') ? 'ssc' : 'gar'; if (down.has(k)) throw new Error('timeout'); return new Response(world[k]); };
const open = new Set(); t.afterEach(() => { for (const x of open) { x.closeAllConnections(); x.close(); } open.clear(); });
async function boot(opt = {}) {
  const dir = opt.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'ck-'));
  const app = createApp({ dataDir: dir, setupCode: CODE, secure: false, fetchOpts: { fetchFn, wait: 1 }, notifyFn: async () => false, ...opt });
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
t('नई भर्ती मंज़ूरी से पहले public नहीं दिखती, मंज़ूरी के बाद दिखती है', async () => {
  reset(); const s = await boot(); await s.check(); await s.setup();
  A.ok(!(await (await s.get('/bharti')).text()).includes('CIVIL JUDGE'));
  const j = s.store.data.jobs.find(x => /CIVIL JUDGE/.test(x.title)), f = { csrf: await s.csrf(), id: j.id, title: 'Civil Judge <script>x</script>', sourceName: 'CGPSC', last: istToday(), url: j.url, note: '' };
  const bad = await s.post('/admin/approve', { ...f, last: '', note: 'मेरा लिखा note' }); A.equal(bad.status, 400); A.ok((await bad.text()).includes('मेरा लिखा note')); A.equal((await s.post('/admin/approve', { ...f, last: '2020-01-01' })).status, 400); A.equal((await s.post('/admin/approve', { ...f, url: 'javascript:alert(1)' })).status, 400);
  A.equal((await s.post('/admin/approve', f)).status, 303);
  const h = await (await s.get('/bharti')).text(); A.ok(h.includes('Civil Judge &lt;script&gt;')); A.ok(!h.includes('<script>x')); A.ok(h.includes('आज आखिरी दिन')); s.stop();
});
t('आखिरी तारीख निकलते ही भर्ती हट जाती है', () => { const { live } = require('../lib/pages'); const j = [{ status: 'approved', last: '2026-12-28' }]; A.equal(live(j, '2026-12-28').length, 1); A.equal(live(j, '2026-12-29').length, 0); });
t('दो बार जाँच: duplicate नहीं; हटाई हुई भर्ती वापस नहीं आती', async () => {
  reset(); const s = await boot(); await s.check(); const n = s.store.data.jobs.length; await s.check(); A.equal(s.store.data.jobs.length, n);
  await s.setup(); await s.post('/admin/reject', { csrf: await s.csrf(), id: s.store.data.jobs[0].id }); await s.check(); A.equal(s.store.data.jobs.length, n); A.equal(s.store.data.jobs[0].status, 'rejected'); const id = s.store.data.jobs[0].id; await s.post('/admin/restore', { csrf: await s.csrf(), id }); A.equal(s.store.data.jobs[0].status, 'pending');
});
t('एक site बंद: बाकी चलती हैं, admin में दिखता है, चालू होने पर छूटी भर्ती मिलती है', async () => {
  reset(); const s = await boot(); await s.check(); await s.setup(); const old = world.psc; world.psc = psc('NEW_POST-2026_ADVERTISEMENT (28-12-2026)', 'CIVIL_JUDGE-2026_ADVERTISEMENT (01-12-2026)');
  down.add('psc'); await s.check(); A.ok((await (await s.get('/admin')).text()).includes('जाँच नहीं हो पाई')); A.ok(s.store.data.sources.ssc.ok); A.ok(!s.store.data.jobs.some(j => /NEW POST/.test(j.title)));
  down.clear(); await s.check(); A.ok(s.store.data.jobs.some(j => /NEW POST/.test(j.title))); A.ok(s.store.data.sources.cgpsc.ok); world.psc = old; s.stop();
});
t('खाली या टूटा page "कुछ नया नहीं" नहीं माना जाता', async () => {
  reset(); const s = await boot(), o = { ...world }; world.psc = '<html></html>'; world.ssc = '<html>error</html>'; await s.check(); A.equal(s.store.data.sources.cgpsc.ok, false); A.equal(s.store.data.sources.ssc.ok, false); A.ok(s.store.data.sources.gariaband.ok); Object.assign(world, o); s.stop();
});
t('disk लिखना fail: भर्ती "देखी हुई" नहीं मानी जाती, अगली बार मिलती है', async () => {
  reset(); const s = await boot(), real = fs.renameSync; fs.renameSync = () => { throw new Error('disk full'); };
  try { await s.check(); } finally { fs.renameSync = real; } A.equal(s.store.data.jobs.length, 0); A.deepEqual(s.store.data.seen, {}); await s.check(); A.ok(s.store.data.jobs.length > 0); s.stop();
});
t('Telegram fail: खबर अगली जाँच में दोबारा जाती है, पहुँचने पर दोहराई नहीं जाती', async () => {
  reset(); let ok = false; const got = []; const s = await boot({ notifyFn: async (r, w) => { got.push(w.length); return ok; } });
  await s.check(); ok = true; await s.check(); await s.check(); A.ok(got[0] > 0); A.equal(got[1], got[0]); A.equal(got.length, 2); s.stop();
  A.equal(await notify([], [], 0, { TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1' }, async () => new Response('', { status: 500 }), 1), false);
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
t('रोज़ 7:30 IST; छूटा हुआ run चालू होते ही होता है', () => { const at = s => Date.parse(s + '+05:30'); A.equal(due(at('2026-12-28T07:31'), at('2026-12-29T07:29')), false); A.equal(due(at('2026-12-28T07:31'), at('2026-12-29T07:30')), true); A.equal(due(null), true); A.equal(due(at('2026-12-28T06:00'), at('2026-12-28T12:00')), true); });

t('पहली जाँच: तारीख बाकी वाली सभी आती हैं, छोड़ी हुई की गिनती दिखती है', async () => {
  reset(); const o = { ...world }; world.gar = gar(Array.from({ length: 10 }, (_, i) => 'पद भर्ती सूचना ' + i)).replaceAll('31/12/2026', '31/12/2099'); world.psc = psc(...Array.from({ length: 9 }, (_, i) => 'POST_' + i + '_ADVERTISEMENT'));
  const s = await boot(); await s.check(); await s.setup(); A.equal(s.store.data.jobs.filter(j => j.source === 'gariaband').length, 10); A.equal(s.store.data.jobs.filter(j => j.source === 'cgpsc').length, 6); A.ok((await (await s.get('/admin')).text()).includes('शुरू में 3 पुरानी')); Object.assign(world, o);
});
t('आखिरी तारीख बदली: दोबारा मंज़ूरी माँगता है और पुरानी की जगह लेता है', async () => {
  reset(); const o = { ...world }; world.gar = gar(['वनरक्षक भर्ती सूचना']).replaceAll('31/12/2026', '10/01/2099'); const s = await boot(); await s.check(); await s.setup();
  const ok = async j => s.post('/admin/approve', { csrf: await s.csrf(), id: j.id, title: j.title, sourceName: 'x', last: j.last, url: j.url }), g = st => s.store.data.jobs.filter(j => j.source === 'gariaband' && j.status === st);
  await ok(g('pending')[0]); world.gar = world.gar.replaceAll('10/01/2099', '20/01/2099'); await s.check(); A.equal(g('approved')[0].last, '2099-01-10'); A.equal(g('pending').length, 1); await ok(g('pending')[0]); A.deepEqual(g('approved').map(j => j.last), ['2099-01-20']); Object.assign(world, o);
});
t('नई भर्ती और दूसरी सूचना की छँटाई', () => {
  for (const x of ['Special Recruitment Drive for Scheduled Tribe candidates', 'वनरक्षक भर्ती एवं पात्रता सूचना', 'MICRO_BIOLOGIST-2026_ADVERTISEMENT (08-09-2026)', 'Notice of CGL Examination, 2027']) A.equal(F.kind(x), 'new', x);
  for (const x of ['PSYCHIATRIST-2026_CORRIGENDUM (21-08-2026)', 'Declaration of Result of MTS', 'पात्र / अपात्र सूची', 'दावा आपत्ति', 'Uploading of Marks and Final Answer Key(s)']) A.equal(F.kind(x), 'other', x);
});
t('टूटा हुआ बड़ा page server को नहीं अटकाता; बहुत बड़ा page रोका जाता है', async () => {
  for (const [i, x] of [[0, '<a href="x">'], [2, '<tr><td>'], [2, '<td '], [0, '<a <a']]) { const a = Date.now(); F.SOURCES[i].parse(x.repeat(1.4e6 / x.length)); A.ok(Date.now() - a < 2500, x + (Date.now() - a)); }
  const r = await F.run((await boot()).store, { wait: 1, fetchFn: async () => new Response('x'.repeat(2e6)) }); A.ok(r.every(x => !x.ok));
});
t('कई IP से हमला हो तब भी सही password चलता है; अधूरा emoji page नहीं तोड़ता', async () => {
  reset(); const s = await boot(); await s.setup(); for (let i = 0; i < 70; i++) s.auth.fail('10.0.0.' + i); A.equal((await s.post('/admin/login', { password: PW }, { 'x-forwarded-for': '7.7.7.7' })).status, 303);
  await s.post('/admin/add', { csrf: await s.csrf(), title: 'x'.repeat(299) + '\u{1F600}', sourceName: 'a', last: '2099-01-01', url: 'https://a.in' }); A.equal(s.store.data.jobs.length, 1); A.equal((await s.get('/')).status, 200); A.equal((await s.get('/bharti')).status, 200);
});
t('एक बार network fail होने पर उसी जाँच में दोबारा कोशिश होती है', async () => {
  reset(); let n = 0; const s = await boot({ fetchOpts: { wait: 1, fetchFn: async u => { if (n++ === 0) throw new Error('reset'); return fetchFn(u); } } }); await s.check(); A.ok(s.store.data.sources.cgpsc.ok);
});
