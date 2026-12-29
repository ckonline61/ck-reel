'use strict';
process.env.TELEGRAM_BOT_TOKEN = ''; process.env.ALERT_WEBHOOK = ''; process.env.BHARTI_WEBHOOK = ''; process.env.AI_WEBHOOK = '';
const t = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createApp } = require('../server'), U = require('../lib/subs'), { istToday } = require('../lib/util');
const CODE = 'setup-code-1234567890', PW = 'bahut-lamba-password', HOOK = 'https://n8n.example/webhook/x', open = new Set(), Y = U.thisYear();
t.afterEach(() => { for (const x of open) { x.closeAllConnections(); x.close(); } open.clear(); });
async function boot(opt = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cks-')), sent = [], app = createApp({ dataDir: dir, setupCode: CODE, secure: false, photoFetch: async () => { throw new Error('off'); }, tgHook: HOOK, tgGap: 0, tgSend: async (c, x) => { const r = opt.result?.(c, x) || 'ok'; if (r === 'ok') sent.push([c, x]); return r; }, ...opt });
  open.add(app.server); await new Promise(r => app.server.listen(0, r)); const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const get = p => fetch(base + p, { redirect: 'manual', headers: { cookie } });
  const post = async (p, b, h = {}) => { const r = await fetch(base + p, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(b) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
  const tg = async (chat, text, p = app.tgPath) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, text }) }); return r.status === 200 ? (await r.json()).text : r.status; };
  const join = async (chat, o = {}) => { await post('/khabar', { ...good, ...o }); const s = app.store.data.subs.at(-1); await tg(chat, '/start ' + s.key); return s; };
  const job = (id, o = {}) => app.store.update(d => { d.jobs.push({ id, status: 'approved', kind: 'new', title: 'भर्ती ' + id, sourceName: 'CGPSC', last: istToday(Date.now() + 5 * 864e5), url: 'https://psc.cg.gov.in/' + id, note: '', ...o }); });
  return { ...app, sent, get, post, tg, join, job, setup: async () => { await post('/admin/setup', { code: CODE, password: PW, again: PW }); return /name="csrf" value="(\w+)"/.exec(await (await get('/admin/orders')).text())[1]; } };
}
const good = { name: 'सीमा साहू', phone: '9876543210', district: 'गरियाबंद', edu: '12', year: String(Y - 22), ok: '1' };

t('छात्र का पूरा रास्ता: फॉर्म, Start, मंज़ूरी, खबर एक ही बार, /stop पर जानकारी हटना', async () => {
  const s = await boot(), r = await s.post('/khabar', { ...good, x: 'iti' }); A.equal(r.status, 303); const loc = r.headers.get('location'), h = await (await s.get(loc)).text(), sub = s.store.data.subs[0];
  A.ok(h.includes(`https://t.me/${U.BOT}?start=${sub.key}`)); A.match(h, /बस एक कदम/); A.deepEqual(sub.ex, ['iti']);
  s.job('j1'); const c = await s.setup(); let p = await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '10' }); A.match(await p.text(), />0 छात्रों को जाएगी/); // Start से पहले किसी को नहीं
  A.match(await s.tg(555001, '/start ' + sub.key), /चालू हो गई/); A.match(await (await s.get(loc)).text(), /खबर चालू है/);
  p = await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '10' }); A.match(await p.text(), />1 छात्रों को जाएगी/); A.equal(s.sent.length, 0); // हाँ से पहले कुछ नहीं जाता
  A.equal((await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '10', sure: '1', v: '0' })).status, 303); await s.pushAll(); await s.pushAll();
  A.equal(s.sent.length, 1); A.equal(s.sent[0][0], '555001'); A.ok(s.sent[0][1].includes('https://psc.cg.gov.in/j1') && s.sent[0][1].includes('j=j1') && s.sent[0][1].includes('/stop'));
  A.match(await (await s.get('/admin')).text(), /1 को पहुँची, 0 बाकी/); A.match(await (await s.get('/admin/chhatra')).text(), /सीमा साहू/);
  A.match(await s.tg(555001, '/stop'), /हटा दी गई/); A.equal(s.store.data.subs.length, 0); A.ok(!fs.readFileSync(path.join(s.store.dir, 'data.json'), 'utf8').includes('9876543210'));
});
t('गलत या अधूरा फॉर्म, नाबालिग, बिना सहमति: save नहीं, लिखा हुआ बचा', async () => {
  const s = await boot(); for (const x of [{ name: '' }, { phone: '123' }, { district: 'x' }, { edu: '__proto__' }, { edu: '' }, { year: String(Y - 17) }, { year: 'abcd' }, { ok: '' }]) { const r = await s.post('/khabar', { ...good, ...x }), h = await r.text(); A.equal(r.status, 400, JSON.stringify(x)); A.ok(h.includes('role="alert"')); if (!('name' in x)) A.ok(h.includes('सीमा साहू')); }
  A.equal(s.store.data.subs.length, 0); await s.post('/khabar', { ...good, website: 'spam' }); A.equal(s.store.data.subs.length, 0); A.equal((await s.post('/khabar', good, { origin: 'https://evil.example' })).status, 403);
});
t('मिलान: पढ़ाई, ITI, उम्र के किनारे, जिला', () => {
  const s = { edu: '12', ex: ['iti'], year: Y - 30, district: 'रायपुर' }, a = { edu: '10', ex: '', min: 0, max: 0, dist: '' };
  for (const [x, w] of [[{}, 1], [{ edu: 'grad' }, 0], [{ edu: '12' }, 1], [{ ex: 'iti' }, 1], [{ ex: 'bed' }, 0], [{ min: 30 }, 1], [{ min: 31 }, 0], [{ max: 28 }, 1], [{ max: 27 }, 0], [{ dist: 'रायपुर' }, 1], [{ dist: 'दुर्ग' }, 0]]) A.equal(U.fits({ ...a, ...x }, s), !!w, JSON.stringify(x));
});
t('बीच में fail: बचे हुए को बाद में, दोबारा किसी को नहीं; block करने वाला हटता है', async () => {
  let down = true; const s = await boot({ result: c => c === '555002' ? 'gone' : down && c !== '555001' ? 'fail' : 'ok' });
  for (let i = 1; i <= 6; i++) await s.join(555000 + i, { phone: '987654321' + i }); A.equal(s.store.data.subs.length, 6); s.job('j1'); s.store.update(d => { d.jobs[0].alert = { edu: '8', ex: '', min: 0, max: 0, dist: '', on: true, at: 1, sent: 0 }; });
  await s.pushAll(); A.equal(s.sent.length, 1); A.ok(s.store.data.pushFail); A.equal(s.store.data.subs.length, 5); down = false; await s.pushAll(); A.equal(s.sent.length, 1); s.store.update(d => d.subs.forEach(x => { if (x.bad) x.bad.at = 0; })); await s.pushAll(); A.equal(s.sent.length, 5); A.equal(new Set(s.sent.map(x => x[0])).size, 5); A.equal(s.store.data.pushFail, 0); A.equal(s.store.data.jobs[0].alert.sent, 5);
});
t('हटाई, रोकी या पुरानी भर्ती नहीं जाती; बाद में जुड़ा छात्र पाता है, पर 3 से ज़्यादा नहीं', async () => {
  const s = await boot(), al = at => ({ alert: { edu: '8', ex: '', min: 0, max: 0, dist: '', on: true, at, sent: 0 } });
  s.job('old', { ...al(1), last: '2020-01-01' }); s.job('rej', { ...al(2), status: 'rejected' }); s.job('off', { alert: { ...al(3).alert, on: false } }); for (let i = 1; i <= 5; i++) s.job('n' + i, al(10 + i));
  await s.join(555001); await s.pushAll(); A.deepEqual(s.sent.map(x => /j=(\w+)/.exec(x[1])[1]), ['n3', 'n4', 'n5']);
});
t('दोबारा फॉर्म: पुरानी जानकारी बदलती है, वही भर्ती फिर नहीं आती; दूसरे का link नहीं चलता', async () => {
  const s = await boot(), one = await s.join(555001); s.job('j1', { alert: { edu: '8', ex: '', min: 0, max: 0, dist: '', on: true, at: 1, sent: 0 } }); await s.pushAll();
  A.match(await s.tg(555009, '/start ' + one.key), /किसी और/); await s.join(555001, { edu: 'grad' }); await s.pushAll(); A.equal(s.sent.length, 1); A.equal(s.store.data.subs.length, 1); A.equal(s.store.data.subs[0].edu, 'grad');
});
t('Bot के दूसरे message, group, गलत पता और टूटा data', async () => {
  const s = await boot(); A.match(await s.tg(555001, '/start'), /khabar/); A.match(await s.tg(555001, 'नमस्ते'), /khabar/); A.match(await s.tg(555001, '/stop'), /कोई जानकारी/); A.match(await s.tg(555001, '/start ' + 'a'.repeat(24)), /पुराना/); A.equal(await s.tg(-100123, '/start'), '');
  A.equal(await s.tg(1, 'x', '/tg/galat'), 404); const u = 'http://127.0.0.1:' + s.server.address().port + s.tgPath; for (const b of ['{', 'null', '[]', '{"chat":{}}']) A.ok([200, 400].includes((await fetch(u, { method: 'POST', body: b })).status), b);
});
t('दूसरा कोई जानकारी नहीं देख या हटा सकता; छात्र खुद हटा सकता है', async () => {
  const s = await boot(), x = await s.join(555001); for (const k of ['', 'a'.repeat(24), 'अ'.repeat(24)]) { A.equal((await s.get(`/khabar/${x.id}?k=${encodeURIComponent(k)}`)).status, 303); await s.post('/khabar-hatao', { id: x.id, k }); } A.equal(s.store.data.subs.length, 1);
  A.ok(!(await (await s.get('/admin/chhatra')).text()).includes('सीमा')); A.equal((await s.post('/admin/student-delete', { id: x.id })).status, 403); A.equal((await s.post('/admin/alert', { id: 'j1', edu: '8', sure: '1' })).status, 403); await s.post('/khabar-hatao', { id: x.id, k: x.key }); A.equal(s.store.data.subs.length, 0);
});
t('Bot जुड़ा न हो: resume चलता है, फॉर्म बंद दिखता है, कुछ save नहीं', async () => { const s = await boot({ tgHook: '' }); A.equal((await s.get('/resume')).status, 200); A.match(await (await s.get('/khabar')).text(), /जल्द चालू/); A.equal((await s.post('/khabar', good)).status, 503); A.equal(s.store.data.subs.length, 0); A.equal(await s.tg(1, 'x', '/tg/'), 404); });
t('पहुँचा तभी, जब message_id आए', async () => { const f = (b, st = 200) => async () => new Response(b, { status: st }); A.equal(await U.sendTg('1', 'x', HOOK, f('{"message_id": 5}')), 'ok'); A.equal(await U.sendTg('1', 'x', HOOK, f('{"ok":true}')), 'unsure'); A.equal(await U.sendTg('1', 'x', HOOK, f('{"error":"chat not found"}')), 'fail'); A.equal(await U.sendTg('1', 'x', HOOK, async () => { throw new DOMException('t', 'TimeoutError'); }), 'unsure'); A.equal(await U.sendTg('1', 'x', HOOK, f('', 502)), 'fail'); A.equal(await U.sendTg('1', 'x', HOOK, f('{"error":"Forbidden: bot was blocked by the user"}')), 'gone'); A.equal(await U.sendTg('1', 'x', HOOK, async () => { throw new Error('net'); }), 'fail'); });
t('पुराना हटना: Start नहीं 30 दिन, चालू 2 साल', () => { const D = 864e5, n = Date.now(), d = { subs: [{ id: 1, chat: '', at: n - 31 * D }, { id: 2, chat: '', at: n - 29 * D }, { id: 3, chat: '9', on: n - 700 * D, at: 1 }, { id: 4, chat: '9', on: n - 731 * D, at: 1 }] }; U.clean(d, n); A.deepEqual(d.subs.map(x => x.id), [2, 3]); });

const AL = (at = 1) => ({ alert: { edu: '8', ex: '', min: 0, max: 0, dist: '', on: true, at, sent: 0 } });
t('सूची की शुरुआत में 7 खराब chat: बाकी सबको फिर भी जाती है', async () => {
  const s = await boot({ result: c => +c < 555008 ? 'fail' : 'ok' }); for (let i = 1; i <= 10; i++) { s.store.update(d => { d.subs.push({ id: 'i' + i, key: 'k' + i, name: 'x', phone: '98765432' + (10 + i), district: 'रायपुर', edu: '12', ex: [], year: Y - 22, at: Date.now(), on: Date.now(), chat: String(555000 + i), got: {} }); }); }
  s.job('j1', AL()); s.job('j2', AL(2)); for (let i = 0; i < 3; i++) await s.pushAll(); A.equal(s.sent.length, 6); A.equal(s.store.data.subs.length, 10); A.ok(s.store.data.pushFail);
});
t('Telegram का जवाब न आए: वही message ज़्यादा से ज़्यादा 2 बार, फिर चेतावनी में गिनती', async () => {
  let n = 0; const s = await boot({ result: () => { n++; return 'unsure'; } }); await s.join(555001); s.job('j1', AL()); for (let i = 0; i < 5; i++) { await s.pushAll(); s.store.update(d => d.subs.forEach(x => { if (x.bad) x.bad.at = 0; })); } A.equal(n, 2); A.equal(s.store.data.jobs[0].alert.unsure, 1); A.equal(s.store.data.pushFail, 0); const c = await s.setup(); A.match(await (await s.get('/admin/alert?id=j1')).text(), /name="again"/); await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '8', again: '1', sure: '1', v: '1' }); await s.pushAll(); A.equal(n, 3);
});
t('/stop पर उसी number का अधूरा फॉर्म और .bak भी साफ़', async () => {
  const s = await boot(); await s.join(555001); await s.post('/khabar', { ...good, edu: 'grad' }); A.equal(s.store.data.subs.length, 2); await s.tg(555001, '/stop'); A.equal(s.store.data.subs.length, 0); for (const f of ['data.json', 'data.json.bak']) A.ok(!fs.readFileSync(path.join(s.store.dir, f), 'utf8').includes('9876543210'), f);
});
t('हटाकर वापस लाई भर्ती अपने आप नहीं जाती; बदलाव पर चेतावनी और चुनने पर दोबारा भेजना', async () => {
  const s = await boot(), c = await s.setup(); await s.join(555001); s.job('j1', AL()); await s.pushAll(); A.equal(s.sent.length, 1); const v = { csrf: c, id: 'j1', title: 'भर्ती j1', sourceName: 'CGPSC', url: 'https://psc.cg.gov.in/j1', last: istToday(Date.now() + 9 * 864e5), note: '' };
  A.equal((await s.post('/admin/approve', v)).headers.get('location'), '/admin?ok=achg'); await s.pushAll(); A.equal(s.sent.length, 1);
  A.match(await (await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '8', again: '1' })).text(), />1 छात्रों/); await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '8', again: '1', sure: '1', v: '1' }); await s.post('/admin/alert', { csrf: c, id: 'j1', edu: '8', again: '1', sure: '1', v: '1' }); await s.pushAll(); A.equal(s.sent.length, 2); A.match(s.sent[1][1], /बदली हुई/);
  await s.join(555002, { phone: '9876543222' }); await s.pushAll(); const n = s.sent.length; await s.post('/admin/reject', { csrf: c, id: 'j1' }); await s.post('/admin/restore', { csrf: c, id: 'j1' }); await s.post('/admin/approve', v); await s.join(555003, { phone: '9876543333' }); await s.pushAll(); A.equal(s.sent.length, n);
});
t('Docker की settings में हर ज़रूरी नाम है', () => { const y = fs.readFileSync(path.join(__dirname, '..', 'docker-compose.yml'), 'utf8'); for (const k of ['REF', 'SETUP_CODE', 'ALERT_WEBHOOK', 'BHARTI_WEBHOOK', 'AI_WEBHOOK']) A.ok(y.includes(`- ${k}=\${${k}`), k); });
