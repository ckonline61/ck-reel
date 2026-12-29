'use strict';
// "भर्ती की खबर" चुनने वाले छात्र। Resume यहाँ नहीं आता, वह छात्र के phone में ही बनता है।
const crypto = require('crypto');
const D = require('./districts'), O = require('./orders'), S = require('./site'), { hiDate, istToday } = require('./util');
const BOT = 'ck_bharti_alert_bot', DAY = 864e5, MAX = 2000, PER_DAY = 5; // एक छात्र को दिन में ज़्यादा से ज़्यादा 5 खबर, बाकी अगले दिन
const EDU = { 8: ['8वीं पास', 1], 10: ['10वीं पास', 2], 12: ['12वीं पास', 3], grad: ['Graduate (BA, BSc, BCom, BE)', 4], pg: ['Post graduate (MA, MSc, MCom)', 5] };
const EX = { iti: 'ITI', dip: 'Diploma (Polytechnic)', bed: 'B.Ed या D.El.Ed', comp: 'DCA, PGDCA या computer course' };
const thisYear = (now = Date.now()) => +istToday(now).slice(0, 4);
const own = Object.hasOwn;

function read(b, now = Date.now()) {
  const y = /^\d{4}$/.test(b.year || '') ? +b.year : 0, Y = thisYear(now);
  const v = { name: O.mask(O.line(b.name, 60)).slice(0, 60).toWellFormed(), phone: O.phone(b.phone), district: D.all.includes(b.district) || b.district === D.OTHER ? b.district : '', edu: own(EDU, b.edu || '') ? b.edu : '', ex: [...new Set(String(b.x || '').split(','))].filter(x => own(EX, x)), year: y };
  const err = v.name.length < 2 ? 'अपना नाम लिखें।' : !v.phone ? 'Mobile number 10 अंक का लिखें।' : !v.district ? 'अपना जिला चुनें।' : !v.edu ? 'अपनी सबसे ऊँची पढ़ाई चुनें।' : !(y >= Y - 65 && y <= Y - 18) ? 'जन्म का साल चुनें। यह सेवा 18 साल या उससे बड़ों के लिए है।' : b.ok !== '1' ? 'खबर पाने के लिए सहमति वाले खाने पर निशान लगाएँ।' : '';
  return { v, err };
}
const same = (a, b) => ['name', 'phone', 'district', 'edu', 'year'].every(k => a[k] === b[k]) && a.ex.join() === b.ex.join();
function create(store, v, now = Date.now()) {
  const old = store.data.subs.find(s => same(s, v) && !s.chat && now - s.at < 6e5); if (old) return old;
  return store.update(d => {
    clean(d, now); if (d.subs.length >= MAX) throw new Error('सूची की सीमा पूरी');
    const s = { id: crypto.randomBytes(6).toString('hex'), key: crypto.randomBytes(12).toString('hex'), ...v, at: now, chat: '', on: 0, got: {} }; d.subs.push(s); return s;
  });
}
// Start नहीं दबाया: 30 दिन बाद; चालू: 2 साल बाद हटता है
function clean(d, now = Date.now()) { d.subs = d.subs.filter(s => now - (s.on || s.at) < (s.chat ? 730 : 30) * DAY); }
const byKey = (store, id, key) => { const s = store.data.subs.find(x => x.id === id); return s && /^[0-9a-f]{24}$/.test(key || '') && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(s.key)) ? s : null; };

// सिर्फ़ जन्म का साल पता है और उम्र की गिनती पिछले साल की तारीख से भी हो सकती है, इसलिए किनारे वाली उम्र को बाहर नहीं करते
function fits(a, s, now = Date.now()) {
  const age = thisYear(now) - s.year, can = p => EDU[s.edu][1] >= EDU[p.edu][1] && (!p.ex || s.ex.includes(p.ex));
  return (a.posts ? a.posts.some(can) : can(a)) && (!a.min || age >= a.min) && (!a.max || age - 2 <= a.max) && (!a.dist || a.dist === s.district);
}
const liveAlerts = (d, now = Date.now()) => d.jobs.filter(j => j.status === 'approved' && j.alert?.on && j.last >= istToday(now)).sort((a, b) => a.alert.at - b.alert.at);
const waiting = (d, j, now) => d.subs.filter(s => s.chat && !s.got[j.id] && fits(j.alert, s, now));
const cut = (s, n) => { const a = Array.from(s || ''); return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
const aiText = j => { const x = j.ai; if (!x?.ok || !x.posts.length) return ''; return [x.posts.slice(0, 5).map(p => `• ${cut(p.name, 70)}${p.n ? `, ${p.n} पद` : ''}\n  योग्यता: ${cut(p.edu, 130)}`).join('\n') + (x.posts.length > 5 ? `\nऔर ${x.posts.length - 5} तरह के पद` : ''), x.age && 'उम्र: ' + cut(x.age, 130), x.local && 'निवास: ' + cut(x.local, 120), x.apply && 'आवेदन: ' + cut(x.apply, 200)].filter(Boolean).join('\n'); };
const jobText = j => [j.alert?.fix ? 'भर्ती की खबर: बदली हुई जानकारी' : 'भर्ती की खबर', j.title, `विभाग: ${j.sourceName}\nआखिरी तारीख: ${hiDate(j.last)}${j.note ? '\n' + j.note : ''}`, aiText(j), `पूरी जानकारी: ${S.origin}/naukri/${j.id}\nOfficial सूचना: ${j.url}`, `फॉर्म खुद भरें, या हमसे भरवाएँ:\n${S.origin}/order?s=bharti-form&j=${j.id}`, 'आवेदन से पहले योग्यता, उम्र और छूट official सूचना में मिला लें।\nखबर बंद करने के लिए /stop'].filter(Boolean).join('\n\n');
const about = s => `नाम: ${s.name}\nजिला: ${s.district}\nपढ़ाई: ${[EDU[s.edu][0], ...s.ex.map(x => EX[x])].join(', ')}\nजन्म का साल: ${s.year}`;

// Bot को आया message; जो लौटता है वही छात्र को जवाब में जाता है
function reply(store, chat, text, now = Date.now()) {
  chat = String(chat ?? ''); if (!/^\d{3,20}$/.test(chat)) return ''; // सिर्फ़ निजी chat, group नहीं
  const t = String(text || '').trim(), cmd = t.toLowerCase().split(/[\s@]/)[0], me = store.data.subs.find(s => s.chat === chat), form = `${S.origin}/khabar`;
  const key = /^\/start(?:@\w+)?\s+([0-9a-f]{24})$/i.exec(t)?.[1]?.toLowerCase();
  if (key) {
    const s = store.data.subs.find(x => x.key === key);
    if (!s) return `यह link पुराना हो गया है। नया link यहाँ से लें:\n${form}`;
    if (s.chat && s.chat !== chat) return `यह link किसी और के लिए बना था। अपनी पढ़ाई और उम्र के हिसाब से खबर पाने के लिए अपना फॉर्म भरें:\n${form}`;
    if (!s.chat) store.update(d => {
      const x = d.subs.find(q => q.id === s.id), old = d.subs.find(q => q.chat === chat); x.chat = chat; x.on = now; if (old) x.got = { ...old.got };
      d.subs = d.subs.filter(q => q === x || q.chat !== chat);
      // जुड़ते ही messages की बाढ़ न आए: सबसे नई 3 भर्तियाँ, बाकी website पर दिखती हैं
      liveAlerts(d, now).filter(j => !x.got[j.id] && fits(j.alert, x, now)).slice(0, -3).forEach(j => { x.got[j.id] = 2; });
    });
    return `नमस्ते ${s.name}, भर्ती की खबर चालू हो गई।\n\n${about(s)}\n\nआपके जिले या पूरे राज्य की जो भर्ती आपकी पढ़ाई और उम्र से मिलेगी, उसका message यहीं आएगा। हर भर्ती इसमें नहीं होती, इसलिए official site भी देखते रहें।\n\nजानकारी गलत है तो फॉर्म दोबारा भरें: ${form}\nबंद करने और अपनी जानकारी हटाने के लिए /stop`;
  }
  if (cmd === '/stop' || cmd === 'stop' || cmd === 'बंद') {
    if (!me) return 'आपकी कोई जानकारी यहाँ नहीं है, इसलिए कोई खबर नहीं आएगी।';
    store.update(d => { d.subs = d.subs.filter(s => s.chat !== chat && (s.chat || s.phone !== me.phone)); }, true);
    return `भर्ती की खबर बंद हो गई और आपकी जानकारी website से हटा दी गई।\nदोबारा चाहिए तो: ${form}`;
  }
  if (me) return `आपकी खबर चालू है।\n\n${about(me)}\n\nबदलना हो तो फॉर्म दोबारा भरें: ${form}\nबंद करने के लिए /stop\nकोई सवाल हो तो WhatsApp करें: https://wa.me/91${S.phone}`;
  return `नमस्ते। यहाँ आपकी पढ़ाई और उम्र के हिसाब से सरकारी भर्ती की खबर आती है।\n\nपहले यह छोटा फॉर्म भरें, फिर वहाँ का Telegram button दबाएँ:\n${form}`;
}

// n8n के रास्ते message भेजना। 'ok' तभी, जब Telegram का message_id वापस आए।
const hook = (env = process.env) => /^https:\/\//.test(env.BHARTI_WEBHOOK || '') ? env.BHARTI_WEBHOOK : '';
const secret = url => url ? crypto.createHash('sha256').update('tg|' + url).digest('hex').slice(0, 40) : '';
// 'ok' पहुँचा, 'gone' छात्र ने block किया, 'fail' पक्का नहीं पहुँचा, 'unsure' शायद पहुँच गया पर जवाब नहीं आया
async function sendTg(chat, text, url = hook(), fetchFn = fetch) {
  try {
    const r = await fetchFn(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, text }) }), t = await r.text();
    if (r.ok && /"message_id"\s*:\s*\d+/.test(t)) return 'ok';
    if (/bot was blocked by the user|user is deactivated/i.test(t)) return 'gone';
    console.error('[छात्र खबर] नहीं पहुँची: HTTP', r.status);
    return r.ok && !/"error/i.test(t) ? 'unsure' : 'fail';
  } catch (e) { console.error('[छात्र खबर] नहीं पहुँची:', e.name); return /Timeout|Abort/.test(e.name) ? 'unsure' : 'fail'; }
}
// मंज़ूर की हुई खबर बचे हुए छात्रों को। निशान पहुँचने के बाद लगता है, इसलिए बीच में रुके तो बाकी को अगली बार जाती है।
// जिसे न पहुँचे, उसकी बारी पीछे जाती है और अगली कोशिश देर से (10 मिनट से 6 घंटे), ताकि वह बाकी सबको न रोके।
const later = n => Math.min(6 * 36e5, 3e5 * 2 ** n);
async function push(store, sendFn, gap = 60, only = {}) {
  let bad = 0, sent = 0;
  const mine = (d, chat) => d.subs.find(q => q.chat === chat), today = istToday(), ready = s => (!s.bad?.n || Date.now() - s.bad.at >= later(s.bad.n)) && !(s.day?.d === today && s.day.n >= PER_DAY);
  run: for (const { id } of liveAlerts(store.data)) {
    const j0 = store.data.jobs.find(j => j.id === id); if (!j0 || (only.job && only.job !== id)) continue;
    for (const { chat } of waiting(store.data, j0).filter(s => ready(s) && (!only.chat || only.chat === s.chat)).sort((a, b) => (a.bad?.n || 0) - (b.bad?.n || 0))) {
      const j = liveAlerts(store.data).find(x => x.id === id); if (!j) break; // बीच में रोक दी गई
      const s = waiting(store.data, j).find(x => x.chat === chat); if (!s || !ready(s)) continue; // बीच में बंद कर दिया
      const r = await sendFn(chat, jobText(j));
      if (r === 'ok') { bad = 0; sent++; store.update(d => { const x = mine(d, chat), y = d.jobs.find(q => q.id === id); if ((y?.alert?.rev || 0) !== (j.alert.rev || 0)) return; if (x) { x.got[id] = 1; delete x.bad; x.day = { d: today, n: (x.day?.d === today ? x.day.n : 0) + 1 }; } if (y?.alert) y.alert.sent++; }); }
      else if (r === 'gone') { bad = 0; store.update(d => { d.subs = d.subs.filter(q => q.chat !== chat); }, true); }
      else {
        // जवाब न आए तो शायद पहुँच चुका है: कुल 2 कोशिश, फिर उसी message की झड़ी नहीं
        store.update(d => { const x = mine(d, chat); if (!x) return; x.bad = { n: Math.min(9, (x.bad?.n || 0) + 1), at: Date.now() }; if (r === 'unsure') { x.un ||= {}; x.un[id] = (x.un[id] || 0) + 1; if (x.un[id] >= 2) { x.got[id] = 3; const y = d.jobs.find(q => q.id === id); if (y?.alert) y.alert.unsure = (y.alert.unsure || 0) + 1; } } });
        if (++bad >= 5) break run; // शायद n8n या Telegram ही बंद है; बाकी को अगली बार
      }
      if (gap) await new Promise(k => setTimeout(k, gap));
    }
  }
  const L = liveAlerts(store.data), stuck = store.data.subs.some(s => s.chat && s.bad?.n && L.some(j => !s.got[j.id] && fits(j.alert, s))); if (stuck !== !!store.data.pushFail || bad) store.update(d => { d.pushFail = stuck ? Date.now() : 0; });
  return sent;
}
function readAlert(b) {
  const n = x => /^\d{2}$/.test(x || '') ? +x : 0, a = { edu: own(EDU, b.edu || '') ? b.edu : '', ex: own(EX, b.ex || '') ? b.ex : '', min: n(b.min), max: n(b.max), dist: D.all.includes(b.dist) ? b.dist : '' };
  const err = !a.edu ? 'कम से कम पढ़ाई चुनें।' : (b.min && !a.min) || (b.max && !a.max) ? 'उम्र दो अंकों में लिखें, जैसे 18।' : a.min && a.max && a.min > a.max ? 'कम उम्र, ज़्यादा उम्र से बड़ी है।' : '';
  return { a, err };
}
module.exports = { BOT, EDU, EX, MAX, read, create, clean, byKey, fits, liveAlerts, waiting, jobText, reply, hook, secret, sendTg, push, readAlert, thisYear };
