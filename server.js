'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Store } = require('./lib/store'), { Auth } = require('./lib/auth'), F = require('./lib/fetcher'), P = require('./lib/pages');
const { bySlug } = require('./lib/services'), S = require('./lib/site'), { validDate, istToday } = require('./lib/util'), { notify, configured } = require('./lib/notify');

const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const files = {};
(function walk(d, u) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? walk(f, u + e.name + '/') : files[u + e.name] = { body: fs.readFileSync(f), type: TYPES[path.extname(f)] || 'application/octet-stream' }; } })(path.join(__dirname, 'public'), '/');
const HEAD = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src https://www.google.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'strict-transport-security': 'max-age=15552000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function createApp({ dataDir, setupCode, secure = true, fetchOpts = {}, notifyFn = notify, notifyOn = configured() }) {
  const store = new Store(dataDir), auth = new Auth(store, setupCode); let running = null;
  function check() {
    return running ||= F.run(store, fetchOpts).then(async rep => {
      // Telegram का निशान message पहुँचने के बाद ही लगता है; fail हो तो अगली जाँच फिर कोशिश करती है।
      const wait = store.data.jobs.filter(j => j.status === 'pending' && j.kind === 'new' && !j.told);
      const today = store.data.lastNotify && istToday(store.data.lastNotify) === istToday();
      const other = store.data.jobs.filter(j => j.status === 'pending' && j.kind === 'other').length;
      if (!wait.length && today) return rep;
      const sent = await notifyFn(rep, wait, other);
      if (!sent) { if (notifyOn) store.update(d => { d.notifyFail = Date.now(); }); return rep; }
      store.update(d => { d.lastNotify = Date.now(); d.notifyFail = 0; const s = new Set(wait.map(j => j.id)); d.jobs.forEach(j => { if (s.has(j.id)) j.told = 1; }); });
      return rep;
    }).catch(e => console.error('[bharti] जाँच रुकी:', e.message)).finally(() => { running = null; });
  }
  const body = req => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', b => { n += b.length; if (n > 65536) { no(Object.assign(new Error('big'), { code: 413 })); req.destroy(); } else c.push(b); }); req.on('end', () => ok(Object.fromEntries(new URLSearchParams(Buffer.concat(c).toString('utf8'))))); req.on('error', no); });

  async function handle(req, res) {
    const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/(.)\/+$/, '$1');
    const send = (code, html, h = {}) => { res.writeHead(code, { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': p.startsWith('/admin') ? 'no-store' : 'public, max-age=60', ...h }); res.end(req.method === 'HEAD' ? undefined : html); };
    const go = (to, h = {}) => { res.writeHead(303, { ...HEAD, location: to, 'cache-control': 'no-store', ...h }); res.end(); };
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return send(405, 'Method not allowed');
    const isPost = req.method === 'POST';

    if (!isPost) {
      if (files[p]) { const f = files[p]; return send(200, f.body, { 'content-type': f.type, 'cache-control': p.startsWith('/fonts') || u.search ? 'public, max-age=31536000, immutable' : 'public, max-age=86400' }); }
      if (p === '/') return send(200, P.home(store.data.jobs));
      if (p === '/sewayen') return send(200, P.servicesPage());
      if (p.startsWith('/sewayen/') && Object.hasOwn(bySlug, p.slice(9))) return send(200, P.servicePage(bySlug[p.slice(9)]));
      if (p === '/bharti') return send(200, P.jobsPage(store.data.jobs));
      if (p === '/sampark') return send(200, P.contactPage());
      if (p === '/privacy') return send(200, P.privacyPage());
      if (p === '/sitemap.xml') return send(200, P.sitemap(), { 'content-type': 'application/xml; charset=utf-8' });
      if (p === '/robots.txt') return send(200, `User-agent: *\nDisallow: /admin\nSitemap: ${S.origin}/sitemap.xml\n`, { 'content-type': 'text/plain; charset=utf-8' });
      if (p === '/healthz') return send(200, 'ok', { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    }
    if (p === '/admin' || p.startsWith('/admin/')) return admin(req, res, u, p, isPost, send, go);
    return send(404, P.errorPage('यह page नहीं मिला', 'हो सकता है पता गलत लिखा हो या page हटा दिया गया हो।'));
  }

  async function admin(req, res, u, p, isPost, send, go) {
    // Traefik असली IP सूची के आखिर में जोड़ता है; आगे वाला हिस्सा कोई भी नकली भेज सकता है।
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim().replace(/^((?:[\da-f]*:){4}).*$/i, '$1'); // IPv6 में पूरा /64 एक
    const tok = /(?:^|;\s*)ck=([^;]+)/.exec(req.headers.cookie || '')?.[1], inside = auth.valid(tok);
    const cookie = (v, age) => ({ 'set-cookie': `ck=${v}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}` });
    const show = (m, bad, code = 200, draft = null) => send(code, P.adminPage(store.data, auth.csrf(tok), m, bad, !!running, F.SOURCES, notifyOn, draft));
    const OK = { add: 'भर्ती website पर आ गई।', approve: 'भर्ती website पर दिख रही है।', reject: 'हटा दी गई। गलती से हटी हो तो नीचे "हटाई हुई" से वापस लाएँ।', restore: 'वापस मंज़ूरी वाली सूची में आ गई।', run: 'जाँच शुरू हो गई।' };
    if (!isPost) {
      if (p === '/admin/setup') return auth.setupOpen() ? send(200, P.setupPage(u.searchParams.get('code') || '')) : go('/admin');
      if (p !== '/admin') return go('/admin');
      if (inside) return show(OK[u.searchParams.get('ok')]);
      return send(200, P.loginPage(auth.hasPassword() ? '' : 'अभी password नहीं बना है। Setup वाला link खोलें।'));
    }
    if (req.headers.origin && req.headers.origin !== 'null') { let h; try { h = new URL(req.headers.origin).host; } catch {} if (h !== req.headers.host) return send(403, P.errorPage('यह काम नहीं हो सका', 'Page दोबारा खोलकर कोशिश करें।')); }
    const b = await body(req);
    if (p === '/admin/login' || p === '/admin/setup') {
      if (auth.blocked(ip)) return send(429, P.loginPage('बहुत बार गलत कोशिश हुई। 15 मिनट बाद फिर कोशिश करें।'));
      if (p === '/admin/setup') {
        if (!auth.setupOpen()) return go('/admin');
        const pw = b.password || '';
        if (pw.length < 10 || pw.length > 200) return send(400, P.setupPage(b.code, 'Password कम से कम 10 अक्षर का रखें।'));
        if (pw !== b.again) return send(400, P.setupPage(b.code, 'दोनों password एक जैसे नहीं हैं।'));
        if (!await auth.setPassword(b.code || '', pw)) { auth.fail(ip); return send(403, P.setupPage('', 'Setup code सही नहीं है।')); }
      } else {
        await auth.slow(); auth.fail(ip); // पहले गिनती, ताकि एक साथ कई कोशिशें सीमा पार न करें
        if (!await auth.check(String(b.password || '').slice(0, 200))) return send(403, P.loginPage('Password सही नहीं है।'));
      }
      auth.ok(ip); return go('/admin', cookie(auth.issue(), 30 * 86400));
    }
    if (!inside) return send(403, P.loginPage('Login का समय पूरा हो गया। फिर से login करें।'));
    if (b.csrf !== auth.csrf(tok)) return show('Page पुराना हो गया था। फिर से कोशिश करें।', true, 403);
    if (p === '/admin/logout') { auth.logoutAll(); return go('/admin', cookie('', 0)); }
    if (p === '/admin/run') { check(); return go('/admin?ok=run'); }
    if (p === '/admin/reject') { store.update(d => { const j = d.jobs.find(x => x.id === b.id); if (j) { j.status = 'rejected'; j.gone = Date.now(); } prune(d); }); return go('/admin?ok=reject'); }
    if (p === '/admin/restore') { store.update(d => { const j = d.jobs.find(x => x.id === b.id && x.status === 'rejected'); if (j) j.status = 'pending'; }); return go('/admin?ok=restore'); }
    if (p === '/admin/clear-others') { const s = new Set(String(b.ids).split(',')); store.update(d => { d.jobs.forEach(j => { if (s.has(j.id) && j.status === 'pending' && j.kind === 'other') { j.status = 'rejected'; j.gone = Date.now(); } }); prune(d); }); return go('/admin?ok=reject'); }
    if (p === '/admin/approve' || p === '/admin/add') {
      const v = { title: String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 300).toWellFormed(), sourceName: String(b.sourceName || '').trim().slice(0, 80).toWellFormed(), last: String(b.last || ''), note: String(b.note || '').trim().slice(0, 200).toWellFormed(), url: '' };
      try { const x = new URL(String(b.url).trim()); if (/^https?:$/.test(x.protocol)) v.url = x.href; } catch {}
      const err = !v.title || !v.sourceName ? 'भर्ती का नाम और विभाग लिखें।' : !validDate(v.last) ? 'आखिरी तारीख चुनें।' : v.last < istToday() ? 'यह आखिरी तारीख निकल चुकी है।' : !v.url ? 'Official link पूरा लिखें, https:// के साथ।' : '';
      if (err) return show(err + ' भर्ती अभी save नहीं हुई।', true, 400, { action: p, id: String(b.id || ''), ...v, url: String(b.url || '').slice(0, 1000) });
      const done = store.update(d => {
        if (p === '/admin/add') { if (!d.jobs.some(j => j.status === 'approved' && j.title === v.title && j.last === v.last)) d.jobs.push({ id: crypto.randomBytes(8).toString('hex'), source: 'manual', status: 'approved', kind: 'new', found: istToday(), ...v }); return true; }
        const j = d.jobs.find(x => x.id === b.id && x.status !== 'rejected'); if (!j) return false; Object.assign(j, v, { status: 'approved' }); if (j.prev) { d.jobs = d.jobs.filter(x => x.id !== j.prev); j.prev = ''; } return true;
      });
      return done ? go('/admin?ok=' + p.slice(7)) : show('यह भर्ती अब सूची में नहीं है।', true, 404);
    }
    return go('/admin');
  }
  // 14 दिन पहले हटाई हुई और बहुत पुरानी entries साफ़; seen वाला निशान रहता है, इसलिए दोबारा नहीं आतीं।
  function prune(d) { const old = istToday(Date.now() - 60 * 864e5); d.jobs = d.jobs.filter(j => j.status === 'pending' || (j.status === 'rejected' && (j.gone || 0) > Date.now() - 14 * 864e5) || (j.status === 'approved' && j.last >= old)); }

  const server = http.createServer((req, res) => handle(req, res).catch(e => {
    console.error('[web]', req.method, req.url.split('?')[0], e.message);
    if (res.headersSent) return res.end();
    res.writeHead(e.code === 413 ? 413 : 500, { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(P.errorPage('अभी यह काम नहीं हो सका', 'थोड़ी देर बाद फिर कोशिश करें। जरूरी काम हो तो call करें: ' + S.phoneShow));
  }));
  server.requestTimeout = 30000;
  return { server, store, auth, check };
}

// अगली सुबह 7:30 IST. Server बंद रहा और run छूट गया, तो चालू होते ही जाँच होगी।
const due = (last, now = Date.now()) => { const slot = Math.floor((now + 198e5 - 27e6) / 864e5) * 864e5 - 198e5 + 27e6; return !last || last < slot; };

if (require.main === module) {
  const app = createApp({ dataDir: process.env.DATA_DIR || './data', setupCode: process.env.SETUP_CODE });
  app.server.listen(process.env.PORT || 8080, () => console.log('CK website चालू है, port', process.env.PORT || 8080));
  // जो source fail हुआ, उसके लिए 3 घंटे बाद फिर कोशिश
  const tick = () => { const d = app.store.data, bad = Object.values(d.sources).some(s => !s.ok); if (due(d.lastRun) || (bad && Date.now() - d.lastRun > 3 * 36e5)) app.check(); };
  setTimeout(tick, 5000); setInterval(tick, 5 * 60000);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
}
module.exports = { createApp, due };
