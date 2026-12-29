'use strict';
// Official sites से नई सूचनाएँ खोजता है। कुछ भी अपने आप public नहीं होता: सब "मंज़ूरी बाकी" में जाता है।
const crypto = require('crypto');
const { decode, istToday } = require('./util'), D = require('./districts');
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
];
// जिलों की sites एक ही सरकारी ढाँचे (S3WaaS) पर हैं: शीर्षक, विवरण, शुरू, आखिरी तारीख, file
const iso = x => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(x || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const gov = u => { try { return /(^|\.)(gov|nic)\.in$/.test(new URL(u).hostname); } catch { return false; } };
function district(html) {
  const rows = parts(html, 'tr').map(r => {
    const raw = parts(r, 'td').map(x => until(x.slice(x.indexOf('>') + 1), '</td')), td = raw.map(clean); if (raw.length < 4 || !td[0]) return null;
    const files = [...anchors(raw[4] || '', this.url), ...anchors(raw[1] || '', this.url)].filter(a => /\.pdf($|\?)/i.test(a.url) && gov(a.url)).map(a => a.url), start = iso(td[2]), last = iso(td[3]);
    return { base: td[0] + '|' + start, key: [td[0], start, last, files[0] || ''].join('|'), title: td[0], desc: td[1] === td[0] ? '' : td[1].slice(0, 400), start, last, url: files[0] || this.page, files: [...new Set(files)].slice(0, 6) };
  }).filter(Boolean);
  if (!rows.length && (/pdf-download-link|data-th=/.test(html) || !/<\/html>/i.test(html) || !/notice_category/.test(html))) throw new Error('page खुला, पर पढ़ा नहीं गया (site का ढाँचा बदला हो सकता है)');
  return rows;
}
for (const [name, [slug, , host]] of Object.entries(D.SITE)) { const b = `https://${host}`, hi = `${b}/notice_category/${encodeURIComponent('भर्ती')}/`; SOURCES.push({ id: 'd-' + slug, dist: name, name: 'जिला ' + name, url: hi, alt: b + '/en/notice_category/recruitment/', page: hi, parse: district }); }
// सिर्फ़ छाँटने के लिए; कुछ छुपाया नहीं जाता, website पर "सूची, result और दूसरी सूचनाएँ" में दिखता है। AI बाद में इसे सुधार भी सकता है।
// CGPSC शीर्षक में ही जारी होने की तारीख लिखता है, जैसे (08-05-2026)
const titleDate = t => { const m = /\((\d{2})-(\d{2})-(20\d{2})\)\s*$/.exec(t); return m && +m[2] <= 12 && +m[1] <= 31 ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const LIST = /(अ)?पात्र\s*[-–/ ]?\s*(एवं|व|और)?\s*(अ)?पात्र|पात्र[^।]{0,20}सूची|दावा|आपत्ति|मेरिट|वरीयता|प्रावीण्य|चयन\s*(सह|एवं|व)?\s*[-–]?\s*(प्रतीक्षा)?\s*सूची|चयनित|प्रतीक्षा सूची|अंतिम सूची|परिणाम|निरस्त|स्थगित|उत्तर कुंजी|प्राप्तांक|कौशल परीक्षा|लिखित परीक्षा|दस्तावेज(ों)? (का )?सत्यापन|merit list|waiting list|ineligible|eligible\s*(\/|and|&|or)|(list|lists) of (provisionally )?eligible|claims? and objections?|provisional list/i;
const OTHER = /\b(results?|admit|answer keys?|marks|shortlist\w*|corrigendum|(in)?eligible|claims|objections?|schedules?|verification|cut-?off|selection list|final|postpone\w*|cancel\w*|status|calendar)\b|परिणाम|प्रवेश पत्र|दावा|आपत्ति|(^|[\s/(,])(अ)?पात्र(?=[\s/),]|$)|चयन सूची/i;
const NEW = /recruitment drive|notice of|advertisement|भर्ती\s*(सूचना|विज्ञापन)|भर्ती एवं पात्रता/i;
const OPEN = /वॉक.?इन|walk.?in|आवेदन|inviting application|applications? |विज्ञापन/i;
// new = भर्ती, other = सूची या result, maybe = शीर्षक से पक्का नहीं: "दूसरी सूचनाओं" में दिखती है और AI PDF पढ़कर तय करता है
const sort = t => { t = t.replace(/_/g, ' '); if (LIST.test(t)) return OPEN.test(t) ? 'maybe' : 'other'; return OTHER.test(t) && !NEW.test(t) ? (OPEN.test(t) ? 'maybe' : 'other') : 'new'; };
// जिलों के भर्ती page पर निविदा, पुरस्कार और ज़मीन अधिग्रहण भी डाल दिए जाते हैं। भर्ती वही मानते हैं जिसमें पद या भर्ती की बात लिखी हो।
const NOT = /निविदा|tender|वीरता पुर|पुरस्कार|भू\s*[-–]?\s*अर्जन|भूमि अर्जन|भू\s*[-–]?\s*राजस्व संहिता|नीलामी/i, POST = /भर्ती|विज्ञापन|नियुक्ति|रिक्त|पदों|पद (पर|हेतु|के)|संविदा|वॉक.?इन|walk.?in|recruit|vacan|advertis|appoint|guest lecturer|अतिथि/i;
function look(title, desc = '') {
  const all = title + ' ' + desc; if (NOT.test(all) && !/भर्ती|नियुक्ति|रिक्त पद/.test(all)) return 'other';
  const v = sort(title); if (v !== 'new') return v; if (LIST.test(desc)) return 'maybe'; return POST.test(all) ? 'new' : 'maybe';
}
const kind = t => sort(t) === 'new' ? 'new' : 'other';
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

const HOUR = 36e5, HOLD = 45; // बिना आखिरी तारीख वाली सूचना इतने दिन दिखती है
// कौन सी site अब देखनी है: ठीक चल रही हर 2 घंटे (दिन में), fail हुई 1 घंटे बाद, बार-बार fail हर 6 घंटे
function dueList(d, now = Date.now(), sources = SOURCES) {
  const h = new Date(now + 198e5).getUTCHours(), day = h >= 6 && h < 23;
  return sources.filter(s => { const x = d.sources[s.id]; if (!x) return true; const wait = x.ok ? (day ? (s.dist ? 2 : 3) : 8) : (x.fails || 1) < 3 ? 1 : 6; return now - x.at >= wait * HOUR; });
}
async function one(store, s, fetchFn, wait, gapMs = 3 * HOUR) {
  const today = istToday(), slow = (store.data.sources[s.id]?.fails || 0) >= 3;
  try {
    const hadHi = store.data.sources[s.id]?.hi; let lang = 'hi', items = s.parse(await get(s.url, fetchFn, slow ? 1 : 3, wait)).filter(x => x.title && x.title.length > 5);
    if (!items.length && s.alt && !hadHi) { lang = 'en'; items = s.parse.call({ ...s, url: s.alt }, await get(s.alt, fetchFn, 2, wait)).filter(x => x.title && x.title.length > 5); }
    // खाली सूची = page बदल गया या आधा आया। इसे "कुछ नया नहीं" कभी नहीं मानते। जिलों में सच में खाली हो सकती है।
    if (!items.length && !s.dist) throw new Error('page खुला, पर सूची खाली मिली (site का ढाँचा बदला हो सकता है)');
    // "देख लिया" का निशान और नई entry एक ही बार में लिखे जाते हैं, इसलिए बीच में कुछ नहीं छूटता।
    const added = store.update(d => {
      const seen = d.seen[s.id] ||= {}, first = !Object.keys(seen).length, here = new Set(items.map(x => id(s.id + x.key))); let n = 0, skipped = 0;
      items.forEach((x, i) => {
        const k = id(s.id + x.key), base = id(s.id + (x.base || x.key));
        if (seen[k]) { const was = d.jobs.find(j => j.id === k); if (was?.sys && was.status === 'rejected' && !(was.last && was.last < today)) { Object.assign(was, { status: 'approved', miss: 0 }); delete was.sys; } return; } // site से हटकर फिर आ गई
        seen[k] = 1;
        // पहली बार: जिनकी तारीख बाकी है वे सब, और बिना तारीख वाली सिर्फ़ ऊपर की 6। छोड़ी हुई की गिनती admin में दिखती है।
        const start = x.start || x.date || titleDate(x.title), oldNews = !x.last && start && Date.parse(today) - Date.parse(start) > HOLD * 864e5;
        if (first && !(x.last ? x.last >= today : i < 6 && !oldNews)) { skipped++; return; }
        if ((x.last && x.last < today) || oldNews || d.blockUrl?.includes(x.url) || d.block?.[base]?.some(b => b.url === x.url || !here.has(b.id))) return; // मालिक की हटाई हुई, तारीख बदलने पर भी वापस नहीं आती
        // उसी सूचना की तारीख बदली: पुरानी की जगह नई। मालिक ने खुद सुधारी हो तो उसकी बात रहती है और admin में बताया जाता है।
        // वही शीर्षक पर पुरानी वाली site पर अब भी हो, तो यह अलग सूचना है
        const old = d.jobs.find(j => j.base === base && j.status === 'approved' && !here.has(j.id));
        if (old && !old.auto) { old.siteNew = x.last || ''; return; }
        if (old) { old.status = 'rejected'; old.sys = 1; old.gone = Date.now(); old.to = k; }
        const v = s.dist ? look(x.title, x.desc) : sort(x.title), files = x.files || (/\.pdf($|\?)/i.test(x.url) && gov(x.url) ? [x.url] : []), weak = !s.dist && !files.length && !/recruit|advertis|notice of .*exam|भर्ती|विज्ञापन/i.test(x.title);
        d.jobs.push({ id: k, base, source: s.id, dist: s.dist || '', lang, sourceName: s.name, status: 'approved', auto: 1, kind: v === 'new' && !weak ? 'new' : 'other', maybe: v === 'maybe' ? 1 : 0, title: x.title.slice(0, 300).toWellFormed(), desc: (x.desc || '').toWellFormed(), url: x.url, files, start, last: x.last || '', siteLast: x.last || '', found: today, note: '', ext: old ? 1 : 0, fix: !!old?.alert?.sent }); n++;
      });
      if (s.dist && lang === 'hi' && items.length) d.jobs.forEach(j => { if (j.source === s.id && j.lang === 'en' && j.auto && j.status === 'approved') Object.assign(j, { status: 'rejected', sys: 1, gone: Date.now() }); }); // हिंदी page मिल गया, English की नकल हटे
      // जिले ने सूचना हटा ली: कम से कम 3 घंटे के फ़ासले पर दो बार न दिखे तो website से भी हटती है; फिर दिखे तो लौट आती है
      if (s.dist) d.jobs.forEach(j => { if (j.source !== s.id || !j.auto || j.status !== 'approved' || j.lang !== lang) return; if (here.has(j.id)) { j.miss = 0; return; } if (!j.miss) { j.miss = Date.now(); return; } if (Date.now() - j.miss >= gapMs) { j.status = 'rejected'; j.sys = 1; j.gone = Date.now(); } });
      d.sources[s.id] = { ok: true, at: Date.now(), okAt: Date.now(), fails: 0, hi: hadHi || (lang === 'hi' && !!items.length), count: items.length, skipped: first ? skipped : d.sources[s.id]?.skipped || 0, error: '' };
      return n;
    });
    return { name: s.name, ok: true, added };
  } catch (e) {
    console.error('[bharti]', s.id, e.message);
    store.update(d => { const x = d.sources[s.id]; d.sources[s.id] = { ...x, ok: false, at: Date.now(), fails: (x?.fails || 0) + 1, error: String(e.message).slice(0, 200) }; });
    return { name: s.name, ok: false, added: 0, error: e.message };
  }
}
async function run(store, { fetchFn = fetch, sources = SOURCES, wait, lanes = 4, gapMs } = {}) {
  const report = [], q = [...sources];
  await Promise.all(Array.from({ length: lanes }, async () => { for (let s; (s = q.shift());) report.push(await one(store, s, fetchFn, wait, gapMs)); }));
  store.update(d => { d.lastRun = Date.now(); });
  return report;
}
module.exports = { run, SOURCES, kind, sort, look, titleDate, dueList, HOLD, gov };
