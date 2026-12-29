'use strict';
process.env.TELEGRAM_BOT_TOKEN = ''; process.env.ALERT_WEBHOOK = ''; process.env.AI_WEBHOOK = ''; process.env.BHARTI_WEBHOOK = '';
const t = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createApp } = require('../server'), O = require('../lib/orders'), { services } = require('../lib/services'), { notifyOrders } = require('../lib/notify');
const CODE = 'setup-code-1234567890', PW = 'bahut-lamba-password', open = new Set();
t.afterEach(() => { for (const x of open) { x.closeAllConnections(); x.close(); } open.clear(); });
async function boot(opt = {}) {
  const dir = opt.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'cko-')), app = createApp({ dataDir: dir, setupCode: CODE, secure: false, photoFetch: async () => { throw new Error('off'); }, ...opt });
  open.add(app.server); await new Promise(r => app.server.listen(0, r)); const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const get = (p, h = {}) => fetch(base + p, { redirect: 'manual', headers: { cookie, ...h } });
  const post = async (p, b, h = {}) => { const r = await fetch(base + p, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(b) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
  return { ...app, dir, get, post, setup: async () => { await post('/admin/setup', { code: CODE, password: PW, again: PW }); return /name="csrf" value="(\w+)"/.exec(await (await get('/admin/orders')).text())[1]; } };
}
const good = { service: 'pan-card', name: 'राम साहू', phone: '9876543210', district: 'रायपुर', msg: '' };

t('पूरा रास्ता: order, WhatsApp link, admin में दिखना, स्थिति बदलना, ग्राहक को दिखना', async () => {
  const s = await boot(), r = await s.post('/order', { ...good, msg: 'पिता का नाम <b>गलत</b> & है' }); A.equal(r.status, 303); const loc = r.headers.get('location'), v = await s.get(loc), h = await v.text(), o = s.store.data.orders[0];
  A.equal(v.status, 200); A.equal(v.headers.get('cache-control'), 'no-store'); A.match(h, /noindex/); A.ok(h.includes(o.id)); A.ok(h.includes('wa.me/918319114519')); A.ok(decodeURIComponent(h).includes('Order: ' + o.id)); A.ok(h.includes('आधार कार्ड'));
  const c = await s.setup(), a = await (await s.get('/admin/orders')).text(); A.ok(a.includes('राम साहू')); A.ok(a.includes('&lt;b&gt;')); A.ok(!a.includes('<b>गलत')); A.ok(a.includes('wa.me/919876543210'));
  A.equal((await s.post('/admin/order', { csrf: c, id: o.id, status: 'filed', note: 'रसीद भेज दी <i>' })).status, 303); const h2 = await (await s.get(loc)).text(); A.ok(h2.includes('रसीद भेज दी &lt;i&gt;')); A.ok(/class="now"[^>]*>आवेदन जमा हो गया/.test(h2));
  A.equal((await s.post('/admin/order', { csrf: c, id: o.id, status: 'hack' })).status, 404); A.equal(s.store.data.orders[0].status, 'filed');
});
t('गलत जानकारी पर साफ़ message, लिखा हुआ नहीं मिटता, कुछ save नहीं होता', async () => {
  const s = await boot(); for (const x of [{ service: '' }, { service: '__proto__' }, { name: ' ' }, { phone: '12345' }, { phone: '1234567890' }, { district: 'लंदन' }, { service: 'other' }]) { const r = await s.post('/order', { ...good, ...x }); A.equal(r.status, 400, JSON.stringify(x)); const h = await r.text(); A.ok(h.includes('role="alert"')); if (!('name' in x)) A.ok(h.includes('value="राम साहू"')); if (x.phone) A.ok(h.includes(`value="${x.phone}"`)); }
  A.equal(s.store.data.orders.length, 0);
});
t('Mobile number हर तरह से: +91, 0, जगह, हिंदी अंक', () => { for (const p of ['9876543210', '+91 98765 43210', '09876543210', '0091-9876543210', '९८७६५४३२१०', '91 9876543210']) A.equal(O.phone(p), '9876543210', p); for (const p of ['987654321', '98765432101', '5876543210', '', null]) A.equal(O.phone(p), '', String(p)); A.equal(O.phone('9198765432'), '9198765432'); });
t('Button दो बार दबा: एक ही order; अलग काम: अलग order', async () => { const s = await boot(), a = await s.post('/order', good), b = await s.post('/order', good); A.equal(a.headers.get('location'), b.headers.get('location')); await s.post('/order', { ...good, service: 'gst' }); A.equal(s.store.data.orders.length, 2); });
t('Disk fail या जगह भरी: order खोता नहीं, WhatsApp पर पहुँचाने का रास्ता मिलता है', async () => {
  const s = await boot(), real = fs.renameSync; fs.renameSync = () => { throw new Error('disk full'); }; let r; try { r = await s.post('/order', good); } finally { fs.renameSync = real; }
  A.equal(r.status, 503); const h = decodeURIComponent((await r.text()).replace(/&amp;/g, '&')); A.ok(h.includes('नाम: राम साहू')); A.ok(h.includes('काम: PAN')); A.equal(s.store.data.orders.length, 0);
});
t('दूसरे का order नहीं दिखता: गलत key, गलत mobile, अंदाज़ा लगाना', async () => {
  const s = await boot(); await s.post('/order', good); const o = s.store.data.orders[0];
  for (const q of ['', '?k=', '?k=' + 'a'.repeat(24), '?k=' + 'अ'.repeat(24)]) A.equal((await s.get(`/order/${o.id}${q}`)).status, 303, q);
  const w = await s.post('/order-status', { id: o.id, phone: '9876543211' }); A.equal(w.status, 404); A.ok(!(await w.text()).includes('राम')); A.equal((await s.post('/order-status', { id: o.id.toLowerCase().replace('ck', 'ck-'), phone: '+91 9876543210' })).status, 303);
  let last; for (let i = 0; i < 62; i++) last = await s.post('/order-status', { id: 'CK22222' + i, phone: '9876543210' }, { 'x-forwarded-for': '4.4.4.' + i }); A.equal(last.status, 429);
  A.equal((await s.get('/admin/orders')).status, 200); A.ok(!(await (await s.get('/admin/orders')).text()).includes('राम')); A.equal((await s.post('/admin/order', { id: o.id, status: 'done' })).status, 403);
});
t('Bot, दूसरी site और बहुत सारे order रुकते हैं', async () => {
  const s = await boot(); await s.post('/order', { ...good, website: 'http://spam' }); A.equal(s.store.data.orders.length, 0); A.equal((await s.post('/order', good, { origin: 'https://evil.example' })).status, 403);
  let r; for (let i = 0; i < 8; i++) r = await s.post('/order', { ...good, msg: 'x' + i }); A.equal(r.status, 429); A.ok((await r.text()).includes('wa.me')); A.equal(s.store.data.orders.length, 6);
});
t('पुराने order हटते हैं, चालू वाले नहीं', () => { const D = 864e5, n = Date.now(), d = { orders: [{ id: 'a', status: 'done', upd: n - 91 * D }, { id: 'b', status: 'done', upd: n - 89 * D }, { id: 'c', status: 'work', upd: n - 100 * D }, { id: 'd', status: 'new', upd: n - 181 * D }] }; O.clean(d, n); A.deepEqual(d.orders.map(o => o.id), ['b', 'c']); });
t('Telegram: fail हो तो दोबारा, पहुँचे तो एक बार; ग्राहक की जानकारी साथ जाती है', async () => {
  let ok = false; const got = [], s = await boot({ notifyOn: true, orderNotifyFn: async l => { got.push(JSON.stringify(l)); return ok; } }); await s.post('/order', good); await new Promise(r => setTimeout(r, 30)); A.ok(s.store.data.notifyFail); ok = true; await s.tell(); await s.tell(); A.equal(got.length, 2); A.ok(got[0].includes('राम साहू') && got[0].includes('9876543210')); A.equal(await notifyOrders([], {}), false);
});
t('पुराने version का data (orders के बिना) खुलता है और order लेता है', async () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cko-')); fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ version: 1, jobs: [], seen: {}, sources: {}, auth: null })); const s = await boot({ dir }); A.equal((await s.post('/order', good)).status, 303); });
t('तस्वीरें: न आएँ तो page पूरा, आएँ तो दिखें, आधी file स्वीकार नहीं', async () => {
  const webp = Buffer.concat([Buffer.from('RIFF0000WEBP'), Buffer.alloc(3000)]); let mode = 'bad'; const s = await boot({ photoFetch: async () => mode === 'bad' ? new Response('<html>') : new Response(webp) }); await s.photos.sync(); let h = await (await s.get('/')).text(); A.ok(!h.includes('/photo/')); A.equal((await s.get('/photo/phone-640.webp')).status, 404); mode = 'ok'; await s.photos.sync(); h = await (await s.get('/')).text(); A.ok(h.includes('/photo/phone-1200.webp')); const r = await s.get('/photo/phone-640.webp'); A.equal(r.headers.get('content-type'), 'image/webp'); A.equal((await s.get('/photo/constructor')).status, 404);
});
t('SEO: हर page पर अलग title, description, एक h1, canonical, सही JSON-LD; robots और sitemap मिलते हैं', async () => {
  const s = await boot(), map = [...(await (await s.get('/sitemap.xml')).text()).matchAll(/<loc>https:\/\/ckonlinecenter\.com([^<]*)/g)].map(m => m[1] || '/'), T = new Set(), Dd = new Set(); A.ok(map.length >= 18);
  for (const p of map) { const h = await (await s.get(p)).text(), ti = /<title>([^<]*)/.exec(h)[1], de = /name="description" content="([^"]*)/.exec(h)[1]; A.ok(!T.has(ti), 'title ' + p); A.ok(!Dd.has(de), 'desc ' + p); T.add(ti); Dd.add(de); A.ok(de.length > 40, p); A.equal((h.match(/<h1/g) || []).length, 1, p); A.ok(h.includes(`rel="canonical" href="https://ckonlinecenter.com${p}"`), p); A.ok(!h.includes('noindex'), p); for (const m of h.matchAll(/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]); A.ok(!/undefined|\[object|NaN/.test(h.replace(/<script.*?<\/script>/gs, '')), p); }
  A.match(await (await s.get('/robots.txt')).text(), /Disallow: \/order\/\n/); A.match(await (await s.get('/order-status')).text(), /canonical/);
  for (const x of services) A.ok(x.title && x.faq.length >= 3 && x.label && (x.mode === 'home' || x.how), x.slug);
});

t('आधार, PAN और OTP save नहीं होते; आम बात वैसी ही रहती है', async () => {
  const s = await boot(); await s.post('/order', { ...good, name: 'राम 234567890123', msg: 'आधार 2345 6789 0123, २३४५-६७८९-०१२३ PAN ABCPE1234F pan: abcpe 1234 f OTP है 482913 ओटीपी 1234' }); const x = JSON.stringify(s.store.data.orders[0]); for (const b of ['6789', '६७८९', '1234F', 'abcpe', '482913', '1234"']) A.ok(!x.includes(b), b + ' ' + x);
  for (const m of ['खसरा number 123/4, गाँव मैनपुर', 'Pin 493888', 'पिन 493888', '+91 9876543210', '91 9876543210', 'Application number 2026 12345678', '01-12-2026 - 31-12-2026', 'shopping mall 2026', 'दुकान 2026 a block', 'जन्म 12/05/1998, call 9876543210', 'भर्ती: GROUP-3 2026 (G10027)', 'PAN में नाम गलत है']) A.equal(O.mask(m), m, m);
  for (const m of ['2345,6789,0123', '2345–6789–0123', '482913 OTP है', 'OTP 4 8 2 9 1 3', 'UPI PIN 4821', 'ABCPE-1234-F']) A.ok(O.mask(m).includes(O.CUT) && !/[1-9]{3}/.test(O.mask(m)), m);
  A.ok((await (await s.get('/order/' + s.store.data.orders[0].id + '?k=' + s.store.data.orders[0].key)).text()).includes('सुरक्षा के लिए'));
});
t('फ़र्ज़ी orders की बाढ़: रद्द करने या हटाने से जगह बनती है, admin को चेतावनी मिलती है', async () => {
  const s = await boot(), c = await s.setup(), n = Date.now(); s.store.update(d => { for (let i = 0; i < 3000; i++) d.orders.push({ id: 'CKX' + i, key: 'k', service: 'gst', name: 'x', phone: '9000000000', district: 'रायपुर', msg: '', status: 'new', note: '', at: n, upd: n }); });
  A.equal((await s.post('/order', good)).status, 503); const h = await (await s.get('/admin/orders?page=30')).text(); A.ok(h.includes('चालू orders 3000')); A.ok(h.includes('फ़र्ज़ी')); A.ok(h.includes('CKX0,')); A.ok(h.includes('खबर phone पर नहीं आती'));
  A.equal((await s.post('/admin/orders-delete', { csrf: 'x', ids: 'CKX1' })).status, 403); const f = new URLSearchParams([['csrf', c], ['ids', 'CKX1'], ['ids', 'CKX2']]); const cf = await s.post('/admin/orders-delete', f); A.equal(cf.status, 200); const ch = await cf.text(); A.ok(ch.includes('CKX1,') && ch.includes('CKX2,') && !ch.includes('CKX3,')); A.equal(s.store.data.orders.length, 3000); f.set('sure', '1'); await s.post('/admin/orders-delete', f); A.equal(s.store.data.orders.length, 2998); A.equal((await s.post('/order', good)).status, 303);
  A.match((await s.post('/admin/orders-delete', { csrf: c })).headers.get('location'), /onone/); A.equal(s.store.data.orders.length, 2999); s.store.update(d => { d.orders.forEach(o => { if (o.id.startsWith('CKX')) o.status = 'cancel'; }); }); A.equal((await s.post('/order', { ...good, service: 'itr' })).status, 303);
});
t('स्थिति देखना: गलत number वालों से दूसरे नहीं रुकते, कोई और ग्राहक को रोक नहीं सकता; private page कहीं save नहीं होता', async () => {
  const s = await boot(), r0 = await s.post('/order', good), o = s.store.data.orders[0]; for (let i = 0; i < 40; i++) A.equal((await s.post('/order-status', { id: 'x', phone: '12' }, { 'x-forwarded-for': '1.1.1.' + i })).status, 400);
  for (let i = 0; i < 15; i++) await s.post('/order-status', { id: 'x', phone: good.phone }, { 'x-forwarded-for': '6.6.6.6' }); A.equal((await s.post('/order-status', { id: o.id, phone: good.phone }, { 'x-forwarded-for': '7.7.7.7' })).status, 303);
  const r = await s.get(r0.headers.get('location')); A.equal(r.headers.get('referrer-policy'), 'no-referrer');
  let x; for (let i = 0; i < 27; i++) x = await s.post('/order', { ...good, phone: '98765432' + String(10 + i) }, { 'x-forwarded-for': '8.8.8.8' }); A.equal(x.status, 429);
});

t('n8n webhook: पहुँचने का सबूत मिले तभी "पहुँचा"; n8n बंद, गलत जवाब या redirect पर दोबारा कोशिश', async () => {
  const env = { ALERT_WEBHOOK: 'https://n.example/webhook/x' }, L = [{ id: 'CK1', name: 'PAN', district: 'रायपुर', customer: 'राम', phone: '9876543210', msg: '' }]; let n = 0, sent;
  A.equal(await notifyOrders(L, env, async (u, o) => { n++; sent = JSON.parse(o.body); A.equal(u, env.ALERT_WEBHOOK); return n < 3 ? new Response('x', { status: 502 }) : new Response('{"ok":true,"result":{"message_id": 77}}'); }, 1), true); A.equal(n, 3); A.ok(sent.text.includes('CK1') && sent.text.includes('/admin/orders'));
  for (const r of ['{"message":"Workflow was started"}', '<html>', '']) A.equal(await notifyOrders(L, env, async () => new Response(r), 1), false);
  A.equal(await notifyOrders(L, env, async () => { throw new TypeError('down'); }, 1), false); A.equal(await notifyOrders(L, { ALERT_WEBHOOK: 'http://unsafe' }, async () => { throw new Error('नहीं बुलाना था'); }, 1), false);
});
t('खबर न पहुँचे तो admin में दिखता है और order "नया" ही रहता है', async () => { const s = await boot({ notifyOn: true, orderNotifyFn: async () => false }), c = await s.setup(); await s.post('/order', good); await new Promise(r => setTimeout(r, 40)); A.ok((await (await s.get('/admin/orders')).text()).includes('Telegram पर खबर नहीं पहुँच रही')); A.ok(!s.store.data.orders[0].told && c); });

t('Telegram message: call और WhatsApp का number, खाली बात नहीं, बहुत सारे लंबे order भी सीमा में, आधार नहीं', async () => {
  const { orderText } = require('../lib/notify'), o = { id: 'CKABC234', name: 'GST', district: 'मोहला-मानपुर-अंबागढ़ चौकी', customer: 'राम', phone: '9876543210', msg: '' };
  const a = orderText([o]); for (const x of ['ग्राहक: राम', '+919876543210', 'https://wa.me/919876543210', 'CKABC234', '/admin/orders']) A.ok(a.includes(x), x); A.ok(!a.includes('बात:')); A.ok(orderText([{ ...o, msg: 'नाम गलत है' }]).includes('बात: नाम गलत है'));
  const big = orderText(Array(300).fill({ ...o, customer: '😀'.repeat(80), msg: 'क'.repeat(500) })); A.ok(big.length < 3500, String(big.length)); A.ok(big.includes('और 292') && big.endsWith('/admin/orders') && big.isWellFormed());
  let got; const s = await boot({ notifyOn: true, orderNotifyFn: async l => { got = orderText(l); return true; } }); await s.post('/order', { ...good, msg: 'आधार 2345 6789 0123' }); A.ok(got.includes('राम साहू') && !got.includes('6789'));
});

t('loan सेवाएँ: home, sitemap, order और बिना official link वाला page ठीक', () => {
  const P = require('../lib/pages'), { bySlug } = require('../lib/services'), h = P.home([]);
  for (const k of ['project-report', 'cma-data', 'balance-sheet']) {
    A.ok(h.includes(`/sewayen/${k}`) && P.sitemap().includes(`/sewayen/${k}<`) && P.orderPage({ service: k }).includes(`value="${k}" selected`), k);
    const pg = P.servicePage(bySlug[k]); A.ok(!/undefined|\[object/.test(pg), k); A.match(pg, /CA /); A.ok(!/loan पक्का मिलेगा|100%/.test(pg));
  }
  A.match(require('../lib/job-pages').jobsPage({ jobs: [], sources: {} }, null, ''), /CG Vacancy \d{4}/);
});

t('loan के साल और रकम बचते हैं, आधार फिर भी हटता है', () => {
  for (const x of ['2022, 2023, 2024 की balance sheet', 'ITR 2023/2024/2025', '5000, 6000, 7000', '2000 3000 5000', 'loan 2500000', '25,00,000', '10 लाख']) A.equal(O.mask(x), x);
  for (const x of ['2345 6789 0123', '234567890123', '2022-2023-4567', '२३४५ ६७८९ ०१२३', '500060007000']) A.equal(O.mask(x), O.CUT, x);
  A.equal(O.statusOf({ service: 'cma-data' }, 'work'), 'रिपोर्ट बन रही है'); A.equal(O.statusOf({ service: 'pan-card' }, 'work'), O.STATUS.work);
});

t('Charge: service page, सूची और आम सवाल में एक ही रकम', () => {
  const P = require('../lib/pages'), { bySlug } = require('../lib/services'), h = P.home([]), l = P.servicesPage();
  for (const [k, r] of [['pan-card', '₹300 से'], ['itr', '₹600 से'], ['gst', '₹1,000 से'], ['udyam', '₹150 से'], ['project-report', '₹1,500 से'], ['cma-data', '₹1,000 से'], ['balance-sheet', '₹1,000 से'], ['rojgar-panjiyan', '₹100 से']]) { const s = bySlug[k], p = P.servicePage(s); A.ok(s.price.endsWith(r) && p.includes(`class="price">${s.price}<`) && l.includes(s.price) && h.includes(r), k); A.ok(s.faq.some(f => f[1].includes(r)), k + ' faq'); }
});
