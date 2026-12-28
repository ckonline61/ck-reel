'use strict';
const S = require('./site'), { services, groups, small } = require('./services');
const { esc, hiDate, hiTime, istToday } = require('./util');
const V = require('crypto').randomBytes(4).toString('hex');
const wa = t => `https://wa.me/91${S.phone}?text=${encodeURIComponent(t)}`;
const tel = `tel:+91${S.phone}`;
const icon = {
  wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 20l1.3-4.1A8.2 8.2 0 1 1 8.4 19z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M8.5 10.5h7M8.5 13.7h4.5"/></svg>',
  call: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 4h4l1.6 4.2-2.2 1.6a12 12 0 0 0 5.8 5.8l1.6-2.2L20 15v4a1.6 1.6 0 0 1-1.7 1.6C10.7 20 4 13.3 3.4 5.7A1.6 1.6 0 0 1 5 4z"/></svg>',
};

const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const business = {
  '@context': 'https://schema.org', '@type': 'LocalBusiness', name: S.name, url: S.origin + '/', image: S.origin + '/img/og.png', telephone: '+91' + S.phone, email: S.email,
  address: { '@type': 'PostalAddress', streetAddress: 'Main Road, Bus Stand, Mainpur', addressLocality: 'Mainpur', addressRegion: 'Chhattisgarh', postalCode: '493888', addressCountry: 'IN' },
  geo: { '@type': 'GeoCoordinates', latitude: S.lat, longitude: S.lng }, hasMap: S.mapUrl,
  openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '09:00', closes: '19:00' }],
};

function layout({ title, desc, path, body, head = '', admin = false }) {
  const nav = [['/sewayen', 'सेवाएँ'], ['/bharti', 'भर्तियाँ'], ['/sampark', 'पता और संपर्क']];
  return `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc || '')}">${admin ? '<meta name="robots" content="noindex,nofollow">' : `<link rel="canonical" href="${S.origin}${path}">
<meta property="og:type" content="website"><meta property="og:locale" content="hi_IN"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${S.origin}${path}"><meta property="og:image" content="${S.origin}/img/og.png"><meta name="twitter:card" content="summary_large_image">`}
<meta name="theme-color" content="#0D3B5C"><link rel="icon" href="/img/favicon.png"><link rel="apple-touch-icon" href="/img/apple.png">
<link rel="preload" href="/fonts/anek-deva.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css?v=${V}"><script src="/app.js?v=${V}" defer></script>${head}</head>
<body${admin ? ' class="admin"' : ''}><a class="skip" href="#main">सीधे जानकारी पर जाएँ</a>
<header class="top"><div class="wrap"><a class="brand" href="/"><img src="/img/logo.webp" width="56" height="56" alt=""><span><b>${S.name}</b><small>मैनपुर, छत्तीसगढ़</small></span></a>
${admin ? '<a href="/" class="tlink">Website देखें</a>' : `<nav aria-label="मुख्य menu">${nav.map(([h, t]) => `<a href="${h}"${path.startsWith(h) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><a class="btn small topcall" href="${tel}">${icon.call}${S.phoneShow}</a>`}</div></header>
<main id="main">${body}</main>
${admin ? '' : `<footer><div class="wrap fgrid"><div><b class="fname">${S.name}</b><p>${S.address}</p><p>${S.hours}</p></div>
<div><p><a href="${tel}">${S.phoneShow}</a></p><p><a href="mailto:${S.email}">${S.email}</a></p><p><a href="${S.instagram}" rel="noopener" target="_blank">Instagram</a></p></div>
<div><p><a href="/sewayen">सभी सेवाएँ</a></p><p><a href="/bharti">भर्तियाँ</a></p><p><a href="/privacy">Privacy</a></p></div></div>
<div class="wrap legal"><p>${S.name} एक निजी सेवा केंद्र है। यह किसी सरकारी विभाग की website नहीं है। आवेदन की मंज़ूरी संबंधित विभाग देता है।</p></div></footer>
<div class="dock"><a href="${tel}">${icon.call}Call करें</a><a class="p" href="${wa('नमस्ते, मुझे एक काम के बारे में पूछना है।')}">${icon.wa}WhatsApp करें</a></div>`}</body></html>`;
}

const waDocs = s => wa(`नमस्ते, मुझे "${s.name}" का काम करवाना है। कृपया बताएँ कि मेरे लिए कौन से कागज़ लगेंगे।`);
const docList = s => s.docs.map((d, i) => `<li><label><input type="checkbox"><span>${esc(d)}</span></label></li>`).join('');
const directory = lvl => groups.map(g => `<section class="dir"><${lvl}>${g.name}</${lvl}><ul>${services.filter(s => s.group === g.id).map(s => `<li><a href="/sewayen/${s.slug}"><b>${esc(s.name)}</b><span>${esc(s.line)}</span></a></li>`).join('')}</ul></section>`).join('')
  + `<section class="dir"><${lvl}>रोज़ के दूसरे काम</${lvl}><ul class="plain">${small.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;

const live = (jobs, today = istToday()) => jobs.filter(j => j.status === 'approved' && j.last >= today).sort((a, b) => a.last.localeCompare(b.last));
function jobRow(j, today = istToday()) {
  const left = Math.round((Date.parse(j.last) - Date.parse(today)) / 864e5);
  const when = left === 0 ? 'आज आखिरी दिन' : left === 1 ? 'कल आखिरी दिन' : `${left} दिन बाकी`;
  return `<li class="job"><div><h3>${esc(j.title)}</h3><p>${esc(j.sourceName)}${j.note ? `<br>${esc(j.note)}` : ''}</p></div>
<div class="jdate"><span>आखिरी तारीख</span><b>${hiDate(j.last)}</b><span class="${left <= 3 ? 'soon' : ''}">${when}</span></div>
<div class="jact"><a class="btn small" href="${esc(wa(`नमस्ते, मुझे यह फॉर्म भरवाना है: ${j.title}`))}">फॉर्म भरवाएँ</a><a href="${esc(j.url)}" target="_blank" rel="noopener nofollow">Official सूचना</a></div></li>`;
}
const emptyJobs = `<div class="empty"><p>अभी इस सूची में कोई भर्ती नहीं है। किसी खास भर्ती के बारे में WhatsApp पर पूछ सकते हैं।</p><a class="btn ghost" href="${wa('नमस्ते, अभी कौन सी सरकारी भर्ती चल रही है?')}">${icon.wa}भर्ती के बारे में पूछें</a></div>`;

function home(jobs) {
  const p = services[0], j = live(jobs).slice(0, 4);
  const data = Object.fromEntries(services.map(s => [s.slug, { n: s.name, d: s.docs, x: s.extra || '', w: waDocs(s) }]));
  return layout({ path: '/', title: 'CK Online Center मैनपुर: PAN, ITR, GST, उद्यम और सरकारी फॉर्म',
    desc: 'मैनपुर बस स्टैंड पर CSC और चॉइस सेंटर। PAN कार्ड, ITR, GST, उद्यम, food licence, driving licence, रोजगार पंजीयन और भर्ती के फॉर्म।', head: ld(business), body: `
<section class="hero"><div class="wrap hgrid"><div class="hcopy"><h1>सरकारी फॉर्म और online काम, सही कागज़ के साथ</h1>
<p class="lead">PAN, ITR, GST, उद्यम, licence और भर्ती के फॉर्म। मैनपुर बस स्टैंड पर 5 साल से CSC और चॉइस सेंटर।</p>
<div class="acts"><a class="btn" href="${wa('नमस्ते, मुझे एक काम के बारे में पूछना है।')}">${icon.wa}WhatsApp पर पूछें</a><a class="btn line" href="${tel}">${icon.call}${S.phoneShow}</a></div>
<p class="open" id="open">${S.hours}</p></div>
<form class="sheet" id="sheet" autocomplete="off"><div class="shead"><div><h2>क्या-क्या लाना है?</h2><p>अपना काम चुनें और कागज़ मिला लें</p></div><span class="photo" aria-hidden="true">फोटो</span></div>
<label class="pick" for="svc">काम</label><select id="svc">${services.map(s => `<option value="${s.slug}">${esc(s.name)}</option>`).join('')}</select>
<ul class="docs" id="docs" aria-live="polite">${docList(p)}</ul><p class="extra" id="extra">${esc(p.extra)}</p>
<div class="sfoot"><a class="btn" id="ask" href="${waDocs(p)}">${icon.wa}इस काम के लिए पूछें</a><a id="more" href="/sewayen/${p.slug}">पूरी जानकारी</a></div></form>
<script type="application/json" id="svcdata">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></div></section>
<section class="band"><div class="wrap"><h2>यहाँ होने वाले काम</h2><div class="dirs">${directory('h3')}</div></div></section>
<section class="band tint"><div class="wrap split"><div><h2>काम कैसे होता है</h2><p>दोबारा चक्कर न लगे, इसलिए पहले कागज़ तय होते हैं, फिर फॉर्म।</p></div>
<ol class="steps"><li><b>काम बताइए</b><span>Call या WhatsApp पर बताइए कि क्या करवाना है।</span></li><li><b>कागज़ लाइए</b><span>सूची से मिलाकर असली कागज़ और OTP वाला mobile साथ रखिए।</span></li><li><b>मिलाकर जमा कराइए</b><span>जमा होने से पहले नाम, जन्म तारीख और mobile number खुद पढ़कर देख लीजिए।</span></li></ol></div></section>
<section class="band"><div class="wrap"><div class="hrow"><h2>चालू भर्तियाँ</h2><a href="/bharti">सभी भर्तियाँ देखें</a></div>${j.length ? `<ul class="jobs">${j.map(x => jobRow(x)).join('')}</ul>` : emptyJobs}</div></section>
${contactBlock('h2')}` });
}
function contactBlock(h) {
  return `<section class="band navy"><div class="wrap cgrid"><div><${h}>बस स्टैंड, मैनपुर में मिलिए</${h}><dl><dt>पता</dt><dd>${S.address}</dd><dt>समय</dt><dd>${S.hours}</dd><dt>Call और WhatsApp</dt><dd><a href="${tel}">${S.phoneShow}</a></dd><dt>Email</dt><dd><a href="mailto:${S.email}">${S.email}</a></dd></dl>
<a class="btn" href="${S.mapUrl}" target="_blank" rel="noopener">Google Maps पर रास्ता देखें</a></div>
<div class="map"><iframe src="${esc(S.mapEmbed)}" title="CK Online Center का map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div></div></section>`;
}
const servicesPage = () => layout({ path: '/sewayen', title: 'सभी सेवाएँ | CK Online Center मैनपुर', desc: 'PAN, ITR, GST, उद्यम, food licence, driving licence, प्रमाण पत्र, रोजगार पंजीयन और भर्ती फॉर्म: कौन सा कागज़ लगेगा, यहाँ देखें।',
  body: `<section class="phead"><div class="wrap"><h1>सभी सेवाएँ</h1><p class="lead">किसी भी काम पर दबाइए, उसमें लगने वाले कागज़ दिख जाएँगे।</p></div></section><section class="band"><div class="wrap dirs">${directory('h2')}</div></section>` });

function servicePage(s) {
  const rel = services.filter(x => x.group === s.group && x !== s);
  return layout({ path: '/sewayen/' + s.slug, title: `${s.name} मैनपुर में: कौन से कागज़ लगेंगे | CK Online Center`, desc: `${s.about} मैनपुर बस स्टैंड, call ${S.phoneShow}।`,
    head: ld({ '@context': 'https://schema.org', '@type': 'Service', name: s.name, description: s.about, areaServed: 'Mainpur, Gariaband, Chhattisgarh', provider: { '@type': 'LocalBusiness', name: S.name, telephone: '+91' + S.phone, url: S.origin + '/' } }),
    body: `<section class="phead"><div class="wrap"><p class="crumb"><a href="/sewayen">सभी सेवाएँ</a></p><h1>${esc(s.name)}</h1><p class="lead">${esc(s.about)}</p></div></section>
<section class="band"><div class="wrap split wide"><div class="sheet still"><h2>साथ लाने वाले कागज़</h2><ul class="docs">${docList(s)}</ul>${s.extra ? `<p class="extra">${esc(s.extra)}</p>` : ''}</div>
<div class="side"><h2>ध्यान रखें</h2><p>${esc(s.note)}</p><p>कुछ मामलों में इससे अलग कागज़ लग सकता है। आने से पहले पूछ लेंगे तो दोबारा नहीं आना पड़ेगा।</p>
<div class="acts"><a class="btn" href="${waDocs(s)}">${icon.wa}WhatsApp पर पूछें</a><a class="btn ghost" href="${tel}">${icon.call}Call करें</a></div>
<p class="off">Official website: <a href="${s.official[1]}" target="_blank" rel="noopener">${esc(s.official[0])}</a></p>
${rel.length ? `<h3>इससे जुड़े काम</h3><ul class="rel">${rel.map(r => `<li><a href="/sewayen/${r.slug}">${esc(r.name)}</a></li>`).join('')}</ul>` : ''}</div></div></section>` });
}
function jobsPage(jobs) {
  const j = live(jobs);
  const L = [['CG Vyapam', 'https://vyapamcg.cgstate.gov.in/'], ['CGPSC', 'https://psc.cg.gov.in/'], ['SSC', 'https://ssc.gov.in/'], ['CG e-Rojgar', 'https://erojgar.cg.gov.in/'], ['जिला गरियाबंद', 'https://gariaband.gov.in/']];
  return layout({ path: '/bharti', title: 'चालू सरकारी भर्तियाँ, छत्तीसगढ़ | CK Online Center मैनपुर', desc: 'छत्तीसगढ़ और केंद्र की चालू सरकारी भर्तियाँ, आखिरी तारीख और official सूचना के साथ। फॉर्म मैनपुर में भरवाएँ।',
    body: `<section class="phead"><div class="wrap"><h1>चालू सरकारी भर्तियाँ</h1><p class="lead">आखिरी तारीख निकलते ही भर्ती इस सूची से हट जाती है।</p></div></section>
<section class="band"><div class="wrap">${j.length ? `<ul class="jobs">${j.map(x => jobRow(x)).join('')}</ul>` : emptyJobs}
<div class="note"><p>यह सूची मदद के लिए है और इसमें हर भर्ती नहीं होती। आवेदन से पहले तारीख और योग्यता official सूचना में ज़रूर मिला लें।</p><p class="links">${L.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join('')}</p></div>
<div class="acts"><a class="btn ghost" href="/sewayen/bharti-form">भर्ती फॉर्म के कागज़ देखें</a><a class="btn ghost" href="/sewayen/rojgar-panjiyan">रोजगार पंजीयन के कागज़ देखें</a></div></div></section>` });
}
const contactPage = () => layout({ path: '/sampark', title: 'पता, समय और phone number | CK Online Center मैनपुर', desc: `${S.address}। ${S.hours}। Call और WhatsApp ${S.phoneShow}।`, body: contactBlock('h1') });
const privacyPage = () => layout({ path: '/privacy', title: 'Privacy | CK Online Center', desc: 'यह website आपसे कौन सी जानकारी लेती है और कौन सी नहीं।',
  body: `<section class="phead"><div class="wrap"><h1>Privacy</h1></div></section><section class="band"><div class="wrap prose"><h2>यह website क्या लेती है</h2><p>इस website पर कोई फॉर्म भरकर नाम, आधार, PAN या OTP नहीं माँगा जाता। कागज़ वाली सूची के निशान सिर्फ़ आपके phone की screen पर रहते हैं, हमारे पास नहीं आते। हम इस पर विज्ञापन या अपनी tracking cookies नहीं लगाते।</p>
<h2>WhatsApp, call और Google Maps</h2><p>WhatsApp या call का button दबाने पर बातचीत उसी app में होती है। पते वाले हिस्से में Google Maps का map दिखता है। वह Google से आता है, इसलिए उस पर Google के privacy नियम और cookies लागू हो सकते हैं।</p>
<h2>OTP किसी को न बताएँ</h2><p>हमारे नाम से कोई phone पर OTP, ATM PIN या password माँगे तो न दें और ${S.phoneShow} पर हमें बताएँ।</p><h2>सवाल</h2><p><a href="mailto:${S.email}">${S.email}</a></p></div></section>` });
const errorPage = (h, p) => layout({ path: '/404', title: h + ' | CK Online Center', desc: '', body: `<section class="phead tall"><div class="wrap"><h1>${esc(h)}</h1><p class="lead">${esc(p)}</p><div class="acts"><a class="btn" href="/sewayen">सभी सेवाएँ देखें</a><a class="btn line" href="/">पहले page पर जाएँ</a></div></div></section>` });

/* ---------- Admin ---------- */
const A = (title, body) => layout({ admin: true, path: '/admin', title, body: `<div class="wrap adm">${body}</div>` });
const msg = (m, bad) => m ? `<p class="msg${bad ? ' bad' : ''}" role="status">${esc(m)}</p>` : '';
const loginPage = (m) => A('Login', `<form method="post" action="/admin/login" class="box"><h1>भर्ती वाला page</h1>${msg(m, true)}<label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label><button class="btn">Login करें</button></form>`);
const setupPage = (code, m) => A('Password बनाएँ', `<form method="post" action="/admin/setup" class="box"><h1>अपना password बनाएँ</h1><p>कम से कम 10 अक्षर। इसे किसी को न बताएँ।</p>${msg(m, true)}<label>Setup code<input name="code" value="${esc(code)}" autocomplete="off" required></label><label>नया password<input type="password" name="password" minlength="10" maxlength="200" autocomplete="new-password" required></label><label>Password दोबारा<input type="password" name="again" minlength="10" maxlength="200" autocomplete="new-password" required></label><button class="btn">Password बनाएँ</button></form>`);
const fields = (j, csrf) => `<input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="id" value="${esc(j.id || '')}">
<label>भर्ती का नाम (जैसा website पर दिखेगा)<textarea name="title" rows="2" maxlength="300" required>${esc(j.title || '')}</textarea></label>
<div class="two"><label>विभाग<input name="sourceName" maxlength="80" value="${esc(j.sourceName || '')}" required></label><label>आखिरी तारीख<input type="date" name="last" min="${istToday()}" value="${esc(j.last || '')}" required></label></div>
<label>Official link<input type="url" name="url" maxlength="1000" value="${esc(j.url || '')}" placeholder="https://" required></label>
<label>योग्यता या पद (ज़रूरी नहीं)<input name="note" maxlength="200" value="${esc(j.note || '')}" placeholder="जैसे: 12वीं पास, 250 पद"></label>`;
function adminPage(d, csrf, m, bad, running, sources, notifyOn, draft) {
  const gone = d.jobs.filter(j => j.status === 'rejected').reverse();
  const pend = d.jobs.filter(j => j.status === 'pending').reverse(), a = pend.filter(j => j.kind !== 'other'), o = pend.filter(j => j.kind === 'other'), on = live(d.jobs);
  const hid = `<input type="hidden" name="csrf" value="${csrf}">`;
  const card = j => `<li class="pend"><p class="ptitle"><b>${esc(j.title)}</b><span>${esc(j.sourceName)}, ${hiDate(j.found)} को मिली. <a href="${esc(j.url)}" target="_blank" rel="noopener">Official सूचना खोलें</a></span>${j.prev ? '<span><b>यह भर्ती website पर पहले से है, पर इसकी आखिरी तारीख बदली है।</b> डालने पर पुरानी की जगह आ जाएगी।</span>' : ''}</p>
<details><summary class="btn small">जाँचकर website पर डालें</summary><form method="post" action="/admin/approve">${fields(j, csrf)}<button class="btn">Website पर दिखाएँ</button></form></details>
<form method="post" action="/admin/reject">${hid}<input type="hidden" name="id" value="${j.id}"><button class="lnk">नहीं चाहिए</button></form></li>`;
  const stale = !d.lastRun || Date.now() - d.lastRun > 30 * 36e5;
  return A('भर्तियाँ', `<div class="hrow"><h1>भर्तियाँ</h1><form method="post" action="/admin/logout">${hid}<button class="lnk">Logout</button></form></div>${msg(m, bad)}${draft ? `<section class="stat warn"><h2>इसे ठीक करके दोबारा save करें</h2><form method="post" action="${esc(draft.action)}">${fields(draft, csrf)}<button class="btn">Website पर दिखाएँ</button></form></section>` : ''}
<section class="stat${stale || sources.some(s => d.sources[s.id]?.ok === false) ? ' warn' : ''}"><h2>अपने आप होने वाली जाँच</h2><p>${running ? 'अभी जाँच चल रही है। 1-2 मिनट में यह page दोबारा खोलें।' : `आखिरी जाँच: ${hiTime(d.lastRun)}. रोज़ सुबह 7:30 बजे होती है।`}</p>
<ul>${sources.map(s => { const x = d.sources[s.id]; return `<li><a href="${s.page}" target="_blank" rel="noopener">${s.name}</a>: ${!x ? 'अभी जाँची नहीं गई' : x.ok ? 'ठीक है' + (x.skipped ? `. शुरू में ${x.skipped} पुरानी सूचनाएँ छोड़ी गई थीं, एक बार खुद देख लें।` : '') : `<b>जाँच नहीं हो पाई।</b> खुद खोलकर देख लें। आखिरी सही जाँच: ${hiTime(x.okAt)} <small>(${esc(x.error)})</small>`}</li>`; }).join('')}
<li><a href="https://vyapamcg.cgstate.gov.in/Posts?tag=ONLINE%20APPLICATION" target="_blank" rel="noopener">CG Vyapam</a> और <a href="https://www.rrbapply.gov.in/" target="_blank" rel="noopener">Railway (RRB)</a>: इनकी जाँच अपने आप नहीं होती। खुद खोलकर देखें और नीचे से जोड़ें।</li></ul>
<form method="post" action="/admin/run">${hid}<button class="btn small ghost"${running ? ' disabled' : ''}>अभी जाँच करें</button></form>${notifyOn ? (d.notifyFail ? `<p><b>Telegram पर खबर नहीं पहुँच रही</b> (${hiTime(d.notifyFail)})। यह page खुद देखते रहें।</p>` : '') : '<p class="dim">Telegram पर खबर अभी चालू नहीं है, इसलिए नई भर्ती देखने के लिए यह page खोलें।</p>'}</section>
<section><h2>मंज़ूरी बाकी (${a.length})</h2>${a.length ? `<ul class="pends">${a.map(card).join('')}</ul>` : '<p>अभी कोई नई भर्ती मंज़ूरी के लिए नहीं है।</p>'}
${o.length ? `<details class="others"><summary>दूसरी सूचनाएँ: result, सुधार, admit card (${o.length})</summary><ul class="pends">${o.map(card).join('')}</ul><form method="post" action="/admin/clear-others">${hid}<input type="hidden" name="ids" value="${o.map(j => j.id).join(',')}"><button class="lnk">ये सब हटाएँ</button></form></details>` : ''}</section>
<section><h2>खुद भर्ती जोड़ें</h2><details><summary class="btn small">नई भर्ती लिखें</summary><form method="post" action="/admin/add">${fields({}, csrf)}<button class="btn">Website पर दिखाएँ</button></form></details></section>
<section><h2>Website पर चालू (${on.length})</h2>${on.length ? `<ul class="pends">${on.map(j => `<li class="pend"><p class="ptitle"><b>${esc(j.title)}</b><span>${esc(j.sourceName)}, आखिरी तारीख ${hiDate(j.last)}</span></p><details><summary class="btn small ghost">बदलें</summary><form method="post" action="/admin/approve">${fields(j, csrf)}<button class="btn">बदलाव save करें</button></form></details><form method="post" action="/admin/reject">${hid}<input type="hidden" name="id" value="${j.id}"><button class="lnk">Website से हटाएँ</button></form></li>`).join('')}</ul>` : '<p>अभी website पर कोई भर्ती नहीं दिख रही।</p>'}</section>
${gone.length ? `<section><details class="others"><summary>हटाई हुई, 14 दिन तक (${gone.length})</summary><ul class="pends">${gone.map(j => `<li class="pend"><p class="ptitle"><b>${esc(j.title)}</b><span>${esc(j.sourceName)}</span></p><form method="post" action="/admin/restore">${hid}<input type="hidden" name="id" value="${j.id}"><button class="lnk">वापस लाएँ</button></form></li>`).join('')}</ul></details></section>` : ''}`);
}
const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/sewayen', ...services.map(s => '/sewayen/' + s.slug), '/bharti', '/sampark', '/privacy'].map(p => `<url><loc>${S.origin}${p}</loc></url>`).join('')}</urlset>`;
module.exports = { home, servicesPage, servicePage, jobsPage, contactPage, privacyPage, errorPage, loginPage, setupPage, adminPage, sitemap, live };
