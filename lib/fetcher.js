'use strict';
// Official sites से नई सूचनाएँ खोजता है। कुछ भी अपने आप public नहीं होता: सब "मंज़ूरी बाकी" में जाता है।
const crypto = require('crypto');
const { decode, istToday } = require('./util');
const id = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const clean = s => decode(String(s).replace(/<[^<>]*>/g, ' ')).replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const http = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

// टुकड़ों में काटकर पढ़ते हैं, ताकि टूटा या बहुत बड़ा page भी server को न अटकाए।
const parts = (html, tag) => html.split(new RegExp(`<${tag}(?=[\\s>])`, 'i')).slice(1).map(x => x.slice(0, 20000));
const until = (x, end) => { const i = x.toLowerCase().indexOf(end); return i < 0 ? x : x.slice(0, i); };
function anchors(html, base) {
  return parts(html, 'a').map(x => {
    const gt = x.indexOf('>'); if (gt < 0) return null;
    const m = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(x), url = m && http(decode(m[1] ?? m[2]).trim(), base);
    if (!url) return null;
    return { url, title: clean(until(x.slice(m.index + m[0].length).replace(/^[^>]*>/, ''), '</a')) };
  }).filter(Boolean);
}
const SOURCES = [
  { id: 'cgpsc', name: 'CGPSC', url: 'https://psc.cg.gov.in/Advertisement.php', page: 'https://psc.cg.gov.in/Advertisement.php',
    parse(html) { return anchors(html, this.url).filter(a => /\/advertisement\/.*\.pdf/i.test(a.url)).map(a => ({ key: a.url, url: a.url, title: a.title.replace(/_+/g, ' ').replace(/\s+/g, ' ') })); } },
  { id: 'ssc', name: 'SSC', page: 'https://ssc.gov.in/home/notice-board',
    url: 'https://ssc.gov.in/api/general-website/portal/records?page=1&limit=25&contentType=notice-boards&key=createdAt&order=DESC&isPaginationRequired=false&isAttachment=true&language=english&attributes=id,headline,examId,contentType,redirectUrl,startDate,endDate,language,createdAt',
    parse(t) { return JSON.parse(t).data.map(r => ({ key: String(r.id), url: this.page, title: clean(r.headline), date: String(r.createdAt || '').slice(0, 10) })); } },
  { id: 'gariaband', name: 'जिला गरियाबंद', url: 'https://gariaband.gov.in/en/notice_category/recruitment/', page: 'https://gariaband.gov.in/en/notice_category/recruitment/',
    parse(html) {
      return parts(html, 'tr').map(r => {
        const td = parts(r, 'td').map(x => clean(until(x.slice(x.indexOf('>') + 1), '</td'))); if (!td[0]) return null;
        const a = anchors(r, this.url)[0]; const end = (td[3] || '').match(/(\d{2})\/(\d{2})\/(\d{4})/), last = end ? `${end[3]}-${end[2]}-${end[1]}` : '';
        // आखिरी तारीख बदले तो नई सूचना मानी जाती है; base से पुरानी वाली पहचानी जाती है
        return { base: td[0] + '|' + (td[2] || ''), key: td[0] + '|' + (td[2] || '') + '|' + last, title: td[0], url: a ? a.url : this.page, last };
      }).filter(Boolean);
    } },
];
// सिर्फ़ छाँटने के लिए; कुछ छुपाया नहीं जाता, admin में "दूसरी सूचनाएँ" में दिखता है।
const OTHER = /\b(results?|admit|answer keys?|marks|shortlist\w*|corrigendum|(in)?eligible|claims|objections?|schedules?|verification|cut-?off|selection list|final|postpone\w*|cancel\w*|status|calendar)\b|परिणाम|प्रवेश पत्र|दावा|आपत्ति|(^|[\s/(,])(अ)?पात्र(?=[\s/),]|$)|चयन सूची/i;
const NEW = /recruitment drive|notice of|advertisement|भर्ती\s*(सूचना|विज्ञापन)|भर्ती एवं पात्रता/i;
const kind = t => { t = t.replace(/_/g, ' '); return OTHER.test(t) && !NEW.test(t) ? 'other' : 'new'; };
const MAX = 1.5e6;
async function read(r) {
  let n = 0; const c = [];
  for await (const b of r.body) { n += b.length; if (n > MAX) throw new Error('page बहुत बड़ा है'); c.push(b); }
  return Buffer.concat(c).toString('utf8');
}

async function get(url, fetchFn, tries = 3, wait = 4000) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetchFn(url, { signal: AbortSignal.timeout(25000), redirect: 'follow', headers: { 'user-agent': 'CKOnlineCenter/1.0 (+https://ckonlinecenter.com)', accept: '*/*' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await read(r);
    } catch (e) { err = e; if (i < tries - 1) await new Promise(k => setTimeout(k, wait * (i + 1))); }
  }
  throw new Error([err.message, err.cause?.code].filter(Boolean).join(' '));
}

async function run(store, { fetchFn = fetch, sources = SOURCES, wait } = {}) {
  const report = [];
  for (const s of sources) {
    try {
      const items = s.parse(await get(s.url, fetchFn, 3, wait)).filter(x => x.title && x.title.length > 5);
      // खाली सूची = page बदल गया या आधा आया। इसे "कुछ नया नहीं" कभी नहीं मानते।
      if (!items.length) throw new Error('page खुला, पर सूची खाली मिली (site का ढाँचा बदला हो सकता है)');
      // "देख लिया" का निशान और नई entry एक ही बार में लिखे जाते हैं, इसलिए बीच में कुछ नहीं छूटता।
      const added = store.update(d => {
        const seen = d.seen[s.id] ||= {}, first = !Object.keys(seen).length, today = istToday(); let n = 0, skipped = 0;
        items.forEach((x, i) => {
          const k = id(s.id + x.key); if (seen[k]) return; seen[k] = 1;
          // पहली बार: जिनकी तारीख बाकी है वे सब, और बिना तारीख वाली सिर्फ़ ऊपर की 6। छोड़ी हुई की गिनती admin में दिखती है।
          if (first && !(x.last ? x.last >= today : i < 6)) { skipped++; return; }
          const base = id(s.id + (x.base || x.key)), old = d.jobs.find(j => j.base === base && j.status === 'approved');
          d.jobs = d.jobs.filter(j => !(j.base === base && j.status === 'pending'));
          d.jobs.push({ id: k, base, prev: old ? old.id : '', source: s.id, sourceName: s.name, status: 'pending', kind: kind(x.title), title: x.title.slice(0, 300).toWellFormed(), url: x.url, last: x.last || '', found: istToday(), note: '' }); n++;
        });
        d.sources[s.id] = { ok: true, at: Date.now(), okAt: Date.now(), count: items.length, skipped: first ? skipped : d.sources[s.id]?.skipped || 0, error: '' };
        return n;
      });
      report.push({ name: s.name, ok: true, added });
    } catch (e) {
      console.error('[bharti]', s.id, e.message);
      store.update(d => { d.sources[s.id] = { ...d.sources[s.id], ok: false, at: Date.now(), error: String(e.message).slice(0, 200) }; });
      report.push({ name: s.name, ok: false, added: 0, error: e.message });
    }
  }
  store.update(d => { d.lastRun = Date.now(); });
  return report;
}
module.exports = { run, SOURCES, kind };
