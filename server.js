'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Store } = require('./lib/store'), { Auth } = require('./lib/auth'), F = require('./lib/fetcher'), P = require('./lib/pages'), AP = require('./lib/admin-pages'), O = require('./lib/orders'), U = require('./lib/subs'), SP = require('./lib/student-pages'), JP = require('./lib/job-pages'), J = require('./lib/jobs'), AI = require('./lib/ai'), D = require('./lib/districts'), { Photos } = require('./lib/photos');
const { bySlug } = require('./lib/services'), S = require('./lib/site'), { validDate, istToday } = require('./lib/util'), { notify, notifyOrders, configured } = require('./lib/notify');

const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const files = {};
(function walk(d, u) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? walk(f, u + e.name + '/') : files[u + e.name] = { body: fs.readFileSync(f), type: TYPES[path.extname(f)] || 'application/octet-stream' }; } })(path.join(__dirname, 'public'), '/');
const HEAD = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src https://www.google.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'strict-transport-security': 'max-age=15552000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function createApp({ dataDir, setupCode, secure = true, fetchOpts = {}, notifyFn = notify, notifyOn = configured(), orderNotifyFn = notifyOrders, photoFetch, tgHook = U.hook(), tgSend = U.sendTg, tgGap = 60, aiOn = !!AI.hook(), aiAsk = AI.ask, aiMax = 120 }) {
  const store = new Store(dataDir), auth = new Auth(store, setupCode); let running = null, telling = null, pushing = null, reading = null, aiPause = 0; const tgPath = tgHook ? '/tg/' + U.secret(tgHook) : ''; const photos = new Photos(dataDir, photoFetch); P.usePhotos(photos);
  // एक IP से बहुत सारी कोशिशें रोकना। Mobile network पर कई लोग एक IP से आते हैं, इसलिए सीमा खुली रखी है।
  const hits = new Map();
  function over(k, max, ms) { const now = Date.now(); if (hits.size > 5000) for (const [a, v] of hits) if (now > v.end) hits.delete(a); let v = hits.get(k); if (!v || now > v.end) hits.set(k, v = { n: 0, end: now + ms }); return ++v.n > max; }
  // नए order की खबर: पहुँचने के बाद ही निशान लगता है, नहीं तो अगली बार फिर जाती है।
  function tell() {
    const list = store.data.orders.filter(o => !o.told && o.status === 'new'); if (!notifyOn || !list.length || telling) return telling;
    return telling = orderNotifyFn(list.map(o => ({ id: o.id, name: O.nameOf(o), district: o.district, customer: o.name, phone: o.phone, msg: o.msg }))).then(ok => { store.update(d => { if (ok) { const s = new Set(list.map(o => o.id)); d.orders.forEach(o => { if (s.has(o.id)) o.told = 1; }); d.notifyFail = 0; } else d.notifyFail = Date.now(); }); }).catch(e => console.error('[order] खबर नहीं गई:', e.message)).finally(() => { telling = null; });
  }
  // मंज़ूर की हुई भर्ती की खबर छात्रों को; एक समय पर एक ही भेजना चलता है
  const pushAll = only => { if (!tgHook || !store.data.subs.length) return pushing; return pushing ||= U.push(store, tgSend, tgGap, only).catch(e => console.error('[छात्र खबर] रुकी:', e.message)).finally(() => { pushing = null; }); };
  const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim().replace(/^((?:[\da-f]*:){4}).*$/i, '$1'); // Traefik असली IP आखिर में जोड़ता है; IPv6 में पूरा /64 एक
  const foreign = req => { const o = req.headers.origin; if (!o || o === 'null') return false; try { return new URL(o).host !== req.headers.host; } catch { return true; } };
  // कौन सी site देखनी है, यह समय और पिछले नतीजे से तय होता है; force = admin का "अभी जाँच करें"
  function check(force = true) {
    if (running) return running; const src = force ? fetchOpts.sources || F.SOURCES : F.dueList(store.data, Date.now(), fetchOpts.sources); if (!src.length) return null;
    return running = F.run(store, { ...fetchOpts, sources: src }).then(rep => { if (rep.some(r => r.added)) store.update(prune); readAll(); return rep; }).catch(e => console.error('[bharti] जाँच रुकी:', e.message)).finally(() => { running = null; });
  }
  // नई भर्तियों की PDF एक-एक करके AI से पढ़वाना, फिर मिलते छात्रों को खबर
  const busy = new Set(); // दो PDF एक साथ पढ़ी जाती हैं
  async function readLoop() {
    while (aiOn && Date.now() >= aiPause) {
      const day = istToday(), used = store.data.aiDay?.d === day ? store.data.aiDay.n : 0; if (used >= aiMax) return;
      const j = J.waitAi(store.data).find(x => !busy.has(x.id)); if (!j) return; busy.add(j.id);
      store.update(d => { d.aiDay = { d: day, n: used + 1 }; });
      let x; try { x = await aiAsk(j, j.try?.n || 0); } finally { busy.delete(j.id); }
      store.update(d => { const y = d.jobs.find(q => q.id === j.id); if (!y || !y.auto) return; if (!x.retry) { J.apply(y, x); delete y.try; d.aiFail = 0; d.aiOk = Date.now(); } else { d.aiFail = Date.now(); d.aiWhy = x.why; if (x.net) { const t = y.try || { n: 0 }, net = (t.net || 0) + 1, since = t.since || Date.now(), own = net >= 3 && (d.aiOk || 0) > since; y.try = { n: t.n + (own ? 1 : 0), net: own ? 0 : net, since: own ? 0 : since, at: Date.now(), why: x.why }; return; } const soft = x.limit || x.busy, lim = soft ? (y.try?.lim || 0) + 1 : 0; y.try = { n: (y.try?.n || 0) + (soft && lim < 6 ? 0 : 1), lim: lim < 6 ? lim : 0, at: Date.now(), why: x.why }; } });
      if (!x.retry && tgGap) console.log('[AI] पढ़ी:', j.id, x.type, x.ok ? 'साफ़' : 'साफ़ नहीं', x.posts.length + ' पद', x.last);
      if (x.retry) { console.error('[AI] नहीं पढ़ी:', j.id, x.why); if (x.limit || x.net || x.busy) { aiPause = Date.now() + (x.limit ? 36e5 : x.net ? 6e5 : 24e4); return; } }
      pushDay(); await new Promise(k => setTimeout(k, tgGap ? 5000 : 0));
    }
  }
  const readAll = () => reading ||= Promise.all([readLoop(), tgGap ? readLoop() : null]).catch(e => console.error('[AI] रुकी:', e.message)).finally(() => { reading = null; });
  // छात्रों को खबर सुबह 8 से रात 9 के बीच
  const pushDay = (now = Date.now()) => { const h = new Date(now + 198e5).getUTCHours(); return h >= 8 && h < 21 ? pushAll() : null; };
  // मालिक को सार: सुबह 8 और शाम 6 के बाद, पहुँचने पर ही निशान; न पहुँचे तो 30 मिनट बाद फिर
  async function digest(now = Date.now()) {
    const h = new Date(now + 198e5).getUTCHours(), slot = h < 8 ? '' : istToday(now) + (h < 18 ? 'a' : 'b'), d = store.data; if (!slot || d.digest === slot || !d.lastRun || running || (d.notifyFail && now - d.notifyFail < 18e5)) return;
    const fresh = d.jobs.filter(j => j.auto && !j.told && J.shown(j)), list = fresh.filter(j => j.kind !== 'other'), all = J.vacs(d.jobs).filter(j => j.auto), sum = d.jobs.reduce((n, j) => n + (j.alert?.sent || 0), 0);
    const ok = await notifyFn({ when: h < 18 ? 'सुबह' : 'शाम', list, notes: fresh.length - list.length, sent: Math.max(0, sum - (d.sentSeen || 0)), unread: all.filter(j => !j.ai && j.files?.length && !(j.try?.n >= 4)).length, ask: J.toCheck(d).length, bad: F.SOURCES.filter(s => d.sources[s.id]?.ok === false).map(s => s.name) });
    store.update(x => { if (!ok) { if (notifyOn) x.notifyFail = now; else x.digest = slot; return; } x.digest = slot; x.sentSeen = sum; x.notifyFail = 0; x.lastNotify = now; const s = new Set(fresh.map(j => j.id)); x.jobs.forEach(j => { if (s.has(j.id)) j.told = 1; }); });
  }
  // एक ही नाम के कई checkbox (ids) comma से जुड़ जाते हैं
  const form = s => { const u = new URLSearchParams(s), o = Object.fromEntries(u); for (const k of ['ids', 'x']) if (u.has(k)) o[k] = u.getAll(k).join(','); return o; };
  const body = (req, read = form) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', b => { n += b.length; if (n > 65536) { no(Object.assign(new Error('big'), { code: 413 })); req.destroy(); } else c.push(b); }); req.on('end', () => { try { ok(read(Buffer.concat(c).toString('utf8'))); } catch { no(Object.assign(new Error('bad'), { code: 400 })); } }); req.on('error', no); });

  async function handle(req, res) {
    const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/(.)\/+$/, '$1');
    const send = (code, html, h = {}) => { res.writeHead(code, { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': p.startsWith('/admin') ? 'no-store' : 'public, max-age=60', ...h }); res.end(req.method === 'HEAD' ? undefined : html); };
    const go = (to, h = {}) => { res.writeHead(303, { ...HEAD, location: to, 'cache-control': 'no-store', ...h }); res.end(); };
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return send(405, 'Method not allowed');
    const isPost = req.method === 'POST';

    if (!isPost) {
      if (files[p]) { const f = files[p]; return send(200, f.body, { 'content-type': f.type, 'cache-control': p.startsWith('/fonts') || u.search ? 'public, max-age=31536000, immutable' : 'public, max-age=86400' }); }
      if (p === '/') return send(200, P.home(J.vacs(store.data.jobs)));
      if (p === '/sewayen') return send(200, P.servicesPage());
      if (p.startsWith('/sewayen/') && Object.hasOwn(bySlug, p.slice(9))) return send(200, P.servicePage(bySlug[p.slice(9)]));
      if (p === '/ghar-baithe') return send(200, P.remotePage());
      if (p === '/order') { const s = u.searchParams.get('s') || '', j = J.vacs(store.data.jobs).find(x => x.id === u.searchParams.get('j')); return send(200, P.orderPage({ service: Object.hasOwn(bySlug, s) || s === 'other' ? s : '' }, '', j)); }
      if (p === '/order-status') return send(200, P.statusPage());
      if (p.startsWith('/order/')) { const o = O.byKey(store, p.slice(7), u.searchParams.get('k')); return o ? send(200, P.orderView(o, u.searchParams.has('new')), { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }) : go('/order-status'); }
      if (p.startsWith('/photo/')) { const b = photos.get(p.slice(7)); return b ? send(200, b, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=2592000' }) : send(404, '', { 'cache-control': 'no-store' }); }
      if (p === '/llms.txt') return send(200, P.llms(), { 'content-type': 'text/plain; charset=utf-8' });
      if (p === '/bharti' || p.startsWith('/bharti/')) {
        const q = u.searchParams.get('d'), e = u.searchParams.get('e'), edu = Object.hasOwn(U.EDU, e || '') ? e : '', slug = p.slice(8);
        if (!slug && q !== null) return go('/bharti' + (Object.hasOwn(D.bySlug, q) ? '/' + q : '') + (edu ? '?e=' + edu : '')); // फॉर्म से सीधे जिले के page पर
        if (slug && !Object.hasOwn(D.bySlug, slug)) return go('/bharti');
        return send(200, JP.jobsPage(store.data, slug ? D.bySlug[slug] : null, edu));
      }
      if (p.startsWith('/naukri/')) { const j = store.data.jobs.find(x => x.id === p.slice(8) && x.kind !== 'other' && x.status === 'approved'), was = store.data.jobs.find(x => x.id === p.slice(8) && x.to); if (!j && was) { res.writeHead(301, { ...HEAD, location: '/naukri/' + was.to, 'cache-control': 'public, max-age=3600' }); return res.end(); } return j ? send(J.shown(j) ? 200 : 410, JP.jobPage(j)) : send(404, P.errorPage('यह भर्ती अब यहाँ नहीं है', 'इसकी आखिरी तारीख निकल गई होगी या सूचना हटा ली गई है।')); }
      if (p === '/resume') return send(200, SP.resumePage());
      if (p === '/khabar') return send(200, SP.khabarPage({}, '', !!tgHook));
      if (p.startsWith('/khabar/')) { const s = U.byKey(store, p.slice(8), u.searchParams.get('k')); return s ? send(200, SP.subView(s), { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }) : go('/khabar'); }
      if (p === '/sampark') return send(200, P.contactPage());
      if (p === '/privacy') return send(200, P.privacyPage());
      if (p === '/sitemap.xml') return send(200, P.sitemap(JP.links(store.data)), { 'content-type': 'application/xml; charset=utf-8' });
      if (p === '/robots.txt') return send(200, `User-agent: *\nDisallow: /admin\nDisallow: /order/\nDisallow: /khabar/\nSitemap: ${S.origin}/sitemap.xml\n`, { 'content-type': 'text/plain; charset=utf-8' });
      if (p === '/healthz') return send(200, 'ok', { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    }
    // Telegram bot का message, n8n के रास्ते। पता गुप्त है और सिर्फ़ n8n को पता है।
    if (isPost && tgPath && p === tgPath) {
      const b = await body(req, JSON.parse), before = store.data.subs, text = U.reply(store, b?.chat, String(b?.text ?? '').slice(0, 500));
      if (store.data.subs !== before) setTimeout(() => pushAll({ chat: String(b.chat) }), 3000).unref(); // पहले "चालू हो गई" पहुँचे, फिर सिर्फ़ इसी छात्र की भर्तियाँ
      return send(200, JSON.stringify({ text }), { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    }
    if (isPost && (p === '/khabar' || p === '/khabar-hatao')) return student(req, p, send, go);
    if (isPost && (p === '/order' || p === '/order-status')) return customer(req, p, send, go);
    if (p === '/admin' || p.startsWith('/admin/')) return admin(req, res, u, p, isPost, send, go);
    return send(404, P.errorPage('यह page नहीं मिला', 'हो सकता है पता गलत लिखा हो या page हटा दिया गया हो।'));
  }

  async function student(req, p, send, go) {
    const no = { 'cache-control': 'no-store' }, ip = ipOf(req);
    if (foreign(req)) return send(403, P.errorPage('यह काम नहीं हो सका', 'Page दोबारा खोलकर कोशिश करें।'), no);
    const b = await body(req);
    if (p === '/khabar-hatao') { const s = U.byKey(store, String(b.id || ''), b.k); if (s) store.update(d => { d.subs = d.subs.filter(x => x.id !== s.id && (x.chat || x.phone !== s.phone)); }, true); return send(200, SP.goneView(), no); }
    if (!tgHook) return send(503, SP.khabarPage({}, '', false), no);
    const { v, err } = U.read(b);
    if (err) return send(400, SP.khabarPage({ ...v, rawPhone: String(b.phone || '').slice(0, 20) }, err), no);
    if (b.website || over('k' + ip, 30, 36e5) || over('kp' + v.phone, 6, 36e5)) return send(429, SP.failView(), no);
    let s; try { s = U.create(store, v); } catch (e) { console.error('[khabar] save नहीं हुआ:', e.message); return send(503, SP.failView(), no); }
    return go(`/khabar/${s.id}?k=${s.key}`);
  }

  async function customer(req, p, send, go) {
    const no = { 'cache-control': 'no-store' }, ip = ipOf(req);
    if (foreign(req)) return send(403, P.errorPage('यह काम नहीं हो सका', 'Page दोबारा खोलकर कोशिश करें।'), no);
    const b = await body(req);
    if (p === '/order-status') {
      const v = { id: String(b.id || '').slice(0, 20), phone: String(b.phone || '').slice(0, 20) };
      if (!O.phone(b.phone)) return send(400, P.statusPage(v, 'Mobile number 10 अंक का लिखें।'), no);
      if (over('s' + ip, 30, 9e5) || over('s' + ip + O.phone(b.phone), 10, 9e5) || over('s*' + O.phone(b.phone), 60, 9e5)) return send(429, P.statusPage(v, 'बहुत बार कोशिश हुई। 15 मिनट बाद देखें या call करें।'), no);
      const o = O.find(store, b.id, b.phone); return o ? go(`/order/${o.id}?k=${o.key}`) : send(404, P.statusPage(v, 'इस order number और mobile number से कोई order नहीं मिला। दोनों मिलाकर फिर लिखें।'), no);
    }
    const { v, err } = O.read(b);
    if (err) return send(400, P.orderPage({ ...v, rawPhone: String(b.phone || '').slice(0, 20) }, err), no);
    if (b.website) return send(200, P.orderFail(v), no); // Bot छुपा खाना भर देता है; असली इंसान को फिर भी WhatsApp का रास्ता मिलता है
    if (over('o' + ip, 25, 36e5) || over('p' + v.phone, 6, 36e5)) return send(429, P.orderFail(v), no);
    let o; try { o = O.create(store, v); } catch (e) { console.error('[order] save नहीं हुआ:', e.message); return send(503, P.orderFail(v), no); }
    tell(); return go(`/order/${o.id}?k=${o.key}&new=1`);
  }

  async function admin(req, res, u, p, isPost, send, go) {
    const ip = ipOf(req);
    const tok = /(?:^|;\s*)ck=([^;]+)/.exec(req.headers.cookie || '')?.[1], inside = auth.valid(tok);
    const cookie = (v, age) => ({ 'set-cookie': `ck=${v}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}` });
    const show = (m, bad, code = 200, draft = null) => send(code, AP.adminPage(store.data, auth.csrf(tok), m, bad, !!running, fetchOpts.sources || F.SOURCES, notifyOn, draft, { aiOn }));
    const OK = { achg: 'बदलाव save हो गया। ध्यान दें: इस भर्ती की पुरानी जानकारी छात्रों को Telegram पर जा चुकी है। तारीख या link बदला हो तो नीचे "खबर की शर्त बदलें" से दोबारा भेजें।', add: 'भर्ती website पर आ गई।', approve: 'भर्ती website पर दिख रही है।', reject: 'हटा दी गई। गलती से हटी हो तो नीचे "हटाई हुई" से वापस लाएँ।', restore: 'वापस website पर आ गई।', run: 'जाँच शुरू हो गई। सभी sites देखने में 1-2 मिनट लगते हैं।', order: 'Order save हो गया।', odel: 'चुने हुए order हमेशा के लिए हटा दिए गए।', onone: 'कोई order चुना नहीं गया था, कुछ नहीं हटा।', alert: 'खबर भेजना शुरू हो गया। कितनों को पहुँची, यह नीचे भर्ती के साथ दिखेगा।', astop: 'इस भर्ती की खबर रोक दी गई। जिन्हें जा चुकी है, उनसे वापस नहीं होगी।', sdel: 'छात्र की जानकारी हटा दी गई।' };
    if (!isPost) {
      if (p === '/admin/setup') return auth.setupOpen() ? send(200, AP.setupPage(u.searchParams.get('code') || '')) : go('/admin');
      if (p === '/admin/orders' && inside) return send(200, AP.ordersPage(store.data, auth.csrf(tok), OK[u.searchParams.get('ok')], false, { q: (u.searchParams.get('q') || '').slice(0, 80), show: u.searchParams.get('show') || '', page: Math.max(1, parseInt(u.searchParams.get('page'), 10) || 1), notifyOn }));
      if (p === '/admin/chhatra' && inside) return send(200, AP.studentsPage(store.data, auth.csrf(tok), OK[u.searchParams.get('ok')], (u.searchParams.get('q') || '').slice(0, 60), !!tgHook));
      if (p === '/admin/alert' && inside) { const j = J.vacs(store.data.jobs).filter(j => j.last).find(x => x.id === u.searchParams.get('id')); return j ? send(200, AP.alertPage(store.data, j, auth.csrf(tok))) : go('/admin'); }
      if (p !== '/admin' && p !== '/admin/orders') return go('/admin');
      if (inside) return show(OK[u.searchParams.get('ok')]);
      return send(200, AP.loginPage(auth.hasPassword() ? '' : 'अभी password नहीं बना है। Setup वाला link खोलें।'));
    }
    if (foreign(req)) return send(403, P.errorPage('यह काम नहीं हो सका', 'Page दोबारा खोलकर कोशिश करें।'));
    const b = await body(req);
    if (p === '/admin/login' || p === '/admin/setup') {
      if (auth.blocked(ip)) return send(429, AP.loginPage('बहुत बार गलत कोशिश हुई। 15 मिनट बाद फिर कोशिश करें।'));
      if (p === '/admin/setup') {
        if (!auth.setupOpen()) return go('/admin');
        const pw = b.password || '';
        if (pw.length < 10 || pw.length > 200) return send(400, AP.setupPage(b.code, 'Password कम से कम 10 अक्षर का रखें।'));
        if (pw !== b.again) return send(400, AP.setupPage(b.code, 'दोनों password एक जैसे नहीं हैं।'));
        if (!await auth.setPassword(b.code || '', pw)) { auth.fail(ip); return send(403, AP.setupPage('', 'Setup code सही नहीं है।')); }
      } else {
        await auth.slow(); auth.fail(ip); // पहले गिनती, ताकि एक साथ कई कोशिशें सीमा पार न करें
        if (!await auth.check(String(b.password || '').slice(0, 200))) return send(403, AP.loginPage('Password सही नहीं है।'));
      }
      auth.ok(ip); return go('/admin/orders', cookie(auth.issue(), 30 * 86400));
    }
    if (!inside) return send(403, AP.loginPage('Login का समय पूरा हो गया। फिर से login करें।'));
    if (b.csrf !== auth.csrf(tok)) return show('Page पुराना हो गया था। फिर से कोशिश करें।', true, 403);
    if (p === '/admin/logout') { auth.logoutAll(); return go('/admin', cookie('', 0)); }
    if (p === '/admin/order') {
      const ok = Object.hasOwn(O.STATUS, b.status || '') && store.update(d => { const o = d.orders.find(x => x.id === b.id); if (!o) return false; o.status = b.status; o.note = O.line(b.note, 200); o.upd = Date.now(); O.clean(d); return true; });
      return ok ? go('/admin/orders?ok=order') : send(404, AP.ordersPage(store.data, auth.csrf(tok), 'यह order अब सूची में नहीं है।', true, { notifyOn }));
    }
    if (p === '/admin/orders-delete') { const ids = new Set(String(b.ids || '').split(',').filter(Boolean)); const pick = store.data.orders.filter(o => ids.has(o.id)); if (pick.length && b.sure !== '1') return send(200, AP.deletePage(pick, auth.csrf(tok))); const n = pick.length && store.update(d => { const a = d.orders.length; d.orders = d.orders.filter(o => !ids.has(o.id)); return a - d.orders.length; }, true); return go('/admin/orders?ok=' + (n ? 'odel' : 'onone')); }
    if (p === '/admin/student-delete') { store.update(d => { d.subs = d.subs.filter(s => s.id !== b.id); }, true); return go('/admin/chhatra?ok=sdel'); }
    if (p === '/admin/alert-stop') { store.update(d => { const j = d.jobs.find(x => x.id === b.id); if (j?.alert) j.alert.on = false; }); return go('/admin?ok=astop'); }
    if (p === '/admin/alert') {
      const j = J.vacs(store.data.jobs).filter(j => j.last).find(x => x.id === b.id); if (!j) return show('यह भर्ती अब website पर चालू नहीं है।', true, 404);
      const { a, err } = U.readAlert(b);
      const stale = b.sure === '1' && String(j.alert?.at || 0) !== b.v;
      if (stale) return go('/admin?ok=alert'); // button दो बार दबा: पहली बार वाला ही चलता है
      if (err || !tgHook || b.sure !== '1') return send(err ? 400 : 200, AP.alertPage(store.data, j, auth.csrf(tok), a, err || (tgHook ? '' : 'Telegram bot अभी जुड़ा नहीं है।'), b.again === '1'));
      store.update(d => { const x = d.jobs.find(q => q.id === j.id); const again = b.again === '1' && (x.alert?.sent || x.alert?.unsure); x.alert = { ...a, on: true, at: Date.now(), sent: again ? 0 : x.alert?.sent || 0, fix: !!again || !!x.alert?.fix, rev: (x.alert?.rev || 0) + (again ? 1 : 0) }; if (again) d.subs.forEach(s => { delete s.got[j.id]; if (s.un) delete s.un[j.id]; }); }); pushAll({ job: j.id }); return go('/admin?ok=alert');
    }
    if (p === '/admin/run') { check(); return go('/admin?ok=run'); }
    if (p === '/admin/reject') { store.update(d => { const j = d.jobs.find(x => x.id === b.id); if (j) { j.status = 'rejected'; j.gone = Date.now(); if (j.alert) j.alert.on = false; if (j.base) ((d.block ||= {})[j.base] ||= []).push({ id: j.id, url: j.url }); } prune(d); }); return go('/admin?ok=reject'); }
    if (p === '/admin/restore') { store.update(d => { const j = d.jobs.find(x => x.id === b.id && x.status === 'rejected'); if (j) { j.status = 'approved'; j.miss = 0; if (d.block?.[j.base]) d.block[j.base] = d.block[j.base].filter(b => b.id !== j.id); } }); return go('/admin?ok=restore'); }
    if (p === '/admin/clear-others') { const s = new Set(String(b.ids).split(',')); store.update(d => { d.jobs.forEach(j => { if (s.has(j.id) && j.status === 'pending' && j.kind === 'other') { j.status = 'rejected'; j.gone = Date.now(); } }); prune(d); }); return go('/admin?ok=reject'); }
    if (p === '/admin/approve' || p === '/admin/add') {
      const v = { title: String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 300).toWellFormed(), sourceName: String(b.sourceName || '').trim().slice(0, 80).toWellFormed(), last: String(b.last || ''), note: String(b.note || '').trim().slice(0, 200).toWellFormed(), url: '' };
      try { const x = new URL(String(b.url).trim()); if (/^https?:$/.test(x.protocol)) v.url = x.href; } catch {}
      const err = !v.title || !v.sourceName ? 'भर्ती का नाम और विभाग लिखें।' : !validDate(v.last) ? 'आखिरी तारीख चुनें।' : v.last < istToday() ? 'यह आखिरी तारीख निकल चुकी है।' : !v.url || v.url.length > 1000 ? 'Official link पूरा और सही लिखें, https:// के साथ।' : '';
      if (err) return show(err + ' भर्ती अभी save नहीं हुई।', true, 400, { action: p, id: String(b.id || ''), ...v, url: String(b.url || '').slice(0, 1000) });
      const was = store.data.jobs.find(x => x.id === b.id), oldAlert = was?.alert || store.data.jobs.find(x => x.id === was?.prev)?.alert, moved = !!oldAlert?.sent && (!!was.prev || ['title', 'url', 'last', 'note'].some(k => was[k] !== v[k]));
      const done = store.update(d => {
        if (p === '/admin/add') { if (!d.jobs.some(j => j.status === 'approved' && j.title === v.title && j.last === v.last)) d.jobs.push({ id: crypto.randomBytes(8).toString('hex'), source: 'manual', status: 'approved', kind: 'new', found: istToday(), ...v }); return true; }
        const j = d.jobs.find(x => x.id === b.id && x.status !== 'rejected'); if (!j) return false; Object.assign(j, v, { status: 'approved', kind: 'new', auto: 0, siteLast: v.last, siteNew: '' }); if (j.prev) { d.jobs = d.jobs.filter(x => x.id !== j.prev); j.prev = ''; } return true;
      });
      return done ? go('/admin?ok=' + (moved ? 'achg' : p.slice(7))) : show('यह भर्ती अब सूची में नहीं है।', true, 404);
    }
    return go('/admin');
  }
  // 14 दिन पहले हटाई हुई और बहुत पुरानी entries साफ़; seen वाला निशान रहता है, इसलिए दोबारा नहीं आतीं।
  function prune(d) { const old = istToday(Date.now() - 60 * 864e5); d.jobs = d.jobs.filter(j => j.status === 'pending' || (j.status === 'rejected' && (j.gone || 0) > Date.now() - 14 * 864e5) || (j.status === 'approved' && (j.last || istToday(Date.parse(j.start || j.found || 0) + F.HOLD * 864e5)) >= old)); }

  const server = http.createServer((req, res) => handle(req, res).catch(e => {
    console.error('[web]', req.method, req.url.split('?')[0], e.message);
    if (res.headersSent) return res.end();
    res.writeHead([400, 413].includes(e.code) ? e.code : 500, { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(P.errorPage('अभी यह काम नहीं हो सका', 'थोड़ी देर बाद फिर कोशिश करें। जरूरी काम हो तो call करें: ' + S.phoneShow));
  }));
  server.requestTimeout = 30000;
  return { server, store, auth, check, tell, photos, pushAll, pushDay, readAll, digest, tgPath };
}

if (require.main === module) {
  const app = createApp({ dataDir: process.env.DATA_DIR || './data', setupCode: process.env.SETUP_CODE });
  app.server.listen(process.env.PORT || 8080, () => console.log('CK website चालू है, port', process.env.PORT || 8080));
  // एक बार का बदलाव: पुरानी "मंज़ूरी बाकी" वाली सूचनाएँ नए नियम से चलें; गरियाबंद की पुरानी entries नई जगह से फिर आती हैं
  if (!app.store.data.v2) app.store.update(d => { d.v2 = 1; const old = new Set(d.jobs.filter(j => j.status === 'pending' && j.prev).map(j => j.prev)); d.jobs = d.jobs.filter(j => !(j.status === 'pending' && j.source === 'gariaband') && !(old.has(j.id) && j.source !== 'gariaband')); d.jobs.forEach(j => { if (j.status === 'rejected' && j.base) ((d.block ||= {})[j.base] ||= []).push({ id: j.id, url: j.url }); if (j.status === 'rejected' && j.source === 'gariaband') (d.blockUrl ||= []).push(j.url); if (j.source === 'gariaband' && j.status === 'approved') j.dist = 'गरियाबंद'; }); d.jobs.forEach(j => { if (j.status === 'pending') Object.assign(j, { status: 'approved', auto: 1, siteLast: j.last, files: /\.pdf($|\?)/i.test(j.url) && F.gov(j.url) ? [j.url] : [] }); }); delete d.sources.gariaband; });
  // छाँटने का नियम सुधरे तो बिना पढ़ी सूचनाएँ नए नियम से फिर छँटती हैं
  app.store.update(d => d.jobs.forEach(j => { if (j.auto && !j.start) j.start = F.titleDate(j.title); if (!j.auto || j.ai || !j.dist) return; const v = F.look(j.title, j.desc); j.kind = v === 'new' ? 'new' : 'other'; j.maybe = v === 'maybe' ? 1 : 0; }));
  const safe = (n, f) => { try { const x = f(); if (x?.catch) x.catch(e => console.error('[tick]', n, e.message)); } catch (e) { console.error('[tick]', n, e.message); } };
  const tick = () => {
    safe('order', app.tell); safe('push', () => app.pushDay()); safe('check', () => app.check(false)); safe('ai', app.readAll); safe('digest', () => app.digest());
    safe('clean', () => { const c = structuredClone(app.store.data); U.clean(c); O.clean(c); if (c.subs.length < app.store.data.subs.length || c.orders.length < app.store.data.orders.length) app.store.update(d => { U.clean(d); O.clean(d); }); });
  };
  app.photos.sync(); setInterval(() => app.photos.sync(), 36e5);
  setTimeout(tick, 5000); setInterval(tick, 5 * 60000);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
}
module.exports = { createApp };
