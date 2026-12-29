'use strict';
// घर बैठे order. यहाँ आधार, PAN या कोई कागज़ जमा नहीं होता: सिर्फ़ नाम, number, जिला और काम।
const crypto = require('crypto');
const { bySlug } = require('./services'), D = require('./districts');
const STATUS = { new: 'Order मिला, कागज़ का इंतज़ार', docs: 'कागज़ मिले, जाँच चल रही है', work: 'फॉर्म भरा जा रहा है', filed: 'आवेदन जमा हो गया', done: 'काम पूरा', cancel: 'रद्द' };
const OPEN = ['new', 'docs', 'work', 'filed'];
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', DAY = 864e5, MAX = 3000;
// आधार, PAN या OTP कोई लिख भी दे, तो server पर save नहीं होता
const CUT = '[number हटाया गया]', N = '[0-9०-९]', G = '[\\s.,\\-_/\\u2010-\\u2015]{0,3}';
const G1 = G.replace('{0,3}', '{1,3}'), latin = t => t.replace(/[०-९]/g, c => c.charCodeAt(0) - 0x966).replace(/\D/g, '');
const R12 = new RegExp(`(?<!${N})(?:${N}{12}|${N}{4}${G1}${N}{4}${G1}${N}{4})(?!${N})`, 'g'); // आधार: 12 अंक, 4-4-4
const RPAN = new RegExp(`(?<![A-Za-z])[A-Za-z]{3}[PCHFATBLJG][A-Za-z]${G}${N}{4}${G}[A-Za-z](?![A-Za-z])`, 'gi');
const W = '(?:\\botp\\b|\\bo\\.t\\.p\\.?|ओटीपी|ओ\\.टी\\.पी\\.?|password|पासवर्ड|(?:atm|upi|एटीएम|यूपीआई)\\s*(?:pin|पिन))', D8 = `${N}(?:\\s?${N}){3,7}(?!\\s?${N})`;
const RO1 = new RegExp(`(${W}[^0-9०-९]{0,15}?)${D8}`, 'gi'), RO2 = new RegExp(`(?<!${N})${D8}([^0-9०-९]{0,5}${W})`, 'gi');
// तीन साल (2022, 2023, 2024) या तीन गोल रकम (5000, 6000, 7000) आधार नहीं हैं, इन्हें न हटाएँ
const plain = g => g.length === 3 && (g.every(x => /^(?:19[89]|20[0-4])\d$/.test(x)) || g.every(x => /00$/.test(x)));
const mask = s => s.replace(R12, m => /^(?:[01]|91[6-9])/.test(latin(m)) || plain((m.match(/[0-9०-९]+/g) || []).map(latin)) ? m : CUT).replace(RPAN, CUT).replace(RO1, '$1' + CUT).replace(RO2, CUT + '$1');
const code = () => 'CK' + Array.from(crypto.randomBytes(6), b => ABC[b % 32]).join('');
const line = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).toWellFormed();
// हिंदी अंक, +91, 0 और बीच की जगह सब चलता है
function phone(v) { const d = String(v || '').replace(/[०-९]/g, c => c.charCodeAt(0) - 0x966).replace(/\D/g, '').replace(/^(?:0091|91|0)(?=\d{10}$)/, ''); return /^[6-9]\d{9}$/.test(d) ? d : ''; }

function read(b) {
  const v = { service: Object.hasOwn(bySlug, b.service || '') || b.service === 'other' ? b.service : '', name: mask(line(b.name, 80)).slice(0, 80).toWellFormed(), phone: phone(b.phone), district: [...D.all, D.OTHER].includes(b.district) ? b.district : '', msg: mask(line(b.msg, 500)) };
  const err = !v.service ? 'काम चुनें।' : v.name.length < 2 ? 'अपना नाम लिखें।' : !v.phone ? 'Mobile number 10 अंक का लिखें।' : !v.district ? 'अपना जिला चुनें।' : v.service === 'other' && !v.msg ? 'कौन सा काम करवाना है, नीचे लिखें।' : '';
  return { v, err };
}
function create(store, v, now = Date.now()) {
  // Button दो बार दब जाए या page दोबारा भेजा जाए, तो नया order नहीं, पहले वाला ही मिलता है
  const old = store.data.orders.find(o => o.phone === v.phone && o.service === v.service && o.msg === v.msg && o.name === v.name && now - o.at < 6e5 && OPEN.includes(o.status));
  if (old) return old;
  return store.update(d => {
    clean(d, now); if (d.orders.filter(o => OPEN.includes(o.status)).length >= MAX || d.orders.length >= MAX + 1500) throw Object.assign(new Error('orders की सीमा पूरी'), { full: true });
    let id; do id = code(); while (d.orders.some(o => o.id === id));
    const o = { id, key: crypto.randomBytes(12).toString('hex'), ...v, status: 'new', note: '', at: now, upd: now }; d.orders.push(o); return o;
  });
}
// पूरा या रद्द: 90 दिन बाद, और जिस पर कुछ नहीं हुआ: 180 दिन बाद हटता है
function clean(d, now = Date.now()) { d.orders = d.orders.filter(o => now - o.upd < (OPEN.includes(o.status) ? 180 : 90) * DAY); }
const find = (store, id, ph) => { const k = String(id || '').toUpperCase().replace(/[^0-9A-Z]/g, ''), p = phone(ph); return p && store.data.orders.find(o => o.id === k && o.phone === p); };
const byKey = (store, id, key) => { const o = store.data.orders.find(x => x.id === id); return o && /^[0-9a-f]{24}$/.test(key || '') && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(o.key)) ? o : null; };
const LOAN = { work: 'रिपोर्ट बन रही है', filed: 'रिपोर्ट तैयार, आपको भेजी गई' };
const statusOf = (o, k) => (bySlug[o.service]?.group === 'loan' && LOAN[k]) || STATUS[k];
const nameOf = o => bySlug[o.service]?.name || 'दूसरा काम';
const load = (d, now = Date.now()) => ({ open: d.orders.filter(o => OPEN.includes(o.status)).length, hour: d.orders.filter(o => now - o.at < 36e5).length, max: MAX });
module.exports = { CUT, mask, load, STATUS, OPEN, read, create, clean, find, byKey, phone, line, nameOf, statusOf };
