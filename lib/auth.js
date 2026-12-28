'use strict';
const crypto = require('crypto');
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { const x = Buffer.from(sha(a)), y = Buffer.from(sha(b)); return crypto.timingSafeEqual(x, y); };
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 32, (e, k) => e ? no(e) : ok(k.toString('hex'))));
const DAYS = 30;

class Auth {
  constructor(store, setupCode) { this.store = store; this.code = setupCode || ''; this.fails = new Map(); }
  // नया SETUP_CODE server पर डालने से password दोबारा बनाया जा सकता है। एक code एक ही बार चलता है।
  setupOpen() { const a = this.store.data.auth; return this.code.length >= 12 && (!a || a.usedCode !== sha(this.code)); }
  hasPassword() { return !!this.store.data.auth; }
  async setPassword(code, pw) {
    if (!this.setupOpen() || !same(code, this.code)) return false;
    const salt = crypto.randomBytes(16).toString('hex'), hash = await scrypt(pw, salt);
    if (!this.setupOpen()) return false;
    this.store.update(d => { d.auth = { salt, hash, usedCode: sha(this.code), key: crypto.randomBytes(32).toString('hex') }; });
    return true;
  }
  async check(pw) {
    const a = this.store.data.auth; if (!a) return false;
    return same(await scrypt(pw, a.salt), a.hash);
  }
  sign(body) { return crypto.createHmac('sha256', this.store.data.auth.key).update(body).digest('hex'); }
  issue() { const b = String(Date.now() + DAYS * 864e5); return b + '.' + this.sign(b); }
  valid(tok) {
    if (!tok || !this.store.data.auth) return false;
    const [b, s] = String(tok).split('.');
    return !!b && !!s && Number(b) > Date.now() && same(s, this.sign(b));
  }
  csrf(tok) { return this.sign('csrf:' + tok).slice(0, 32); }
  logoutAll() { this.store.update(d => { d.auth.key = crypto.randomBytes(32).toString('hex'); }); }
  // एक IP से 15 मिनट में 8 गलत कोशिशें। बहुत सारे IP से हमला हो तो जवाब धीमा होता है, मालिक बाहर नहीं होता।
  slow() { return (this.fails.get('*')?.n || 0) > 60 ? new Promise(r => setTimeout(r, 2000)) : null; }
  blocked(ip) {
    const now = Date.now();
    for (const [k, v] of this.fails) if (now - v.t > 9e5) this.fails.delete(k);
    return (this.fails.get(ip)?.n || 0) >= 8;
  }
  fail(ip) { for (const k of [ip, '*']) { const v = this.fails.get(k) || { n: 0, t: Date.now() }; v.n++; this.fails.set(k, v); } }
  ok(ip) { this.fails.delete(ip); }
}
module.exports = { Auth };
