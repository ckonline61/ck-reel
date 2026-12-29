'use strict';
const S = require('./site'), { services, groups, small, bySlug } = require('./services'), D = require('./districts'), O = require('./orders'), { LIST } = require('./photos');
const { esc, hiDate, hiTime, istToday } = require('./util');
const V = require('crypto').randomBytes(4).toString('hex');
let PH = { img: () => '' }; const usePhotos = p => { PH = p; };
const wa = t => `https://wa.me/91${S.phone}?text=${encodeURIComponent(t)}`, tel = `tel:+91${S.phone}`;
const LOANSET = [['project-report', 'नया काम, नई मशीन, PMEGP या Mudra loan के लिए'], ['cma-data', 'CC limit, OD या चालू काम का loan बढ़ाने के लिए'], ['balance-sheet', 'दुकान का सालाना हिसाब, provisional और projected'], ['itr', 'आय का प्रमाण, जो bank अक्सर माँगता है'], ['udyam', 'MSME का प्रमाण पत्र']];
const HELLO = 'नमस्ते, मुझे एक काम के बारे में पूछना है।';
const icon = {
  wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 20l1.3-4.1A8.2 8.2 0 1 1 8.4 19z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M8.5 10.5h7M8.5 13.7h4.5"/></svg>',
  call: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 4h4l1.6 4.2-2.2 1.6a12 12 0 0 0 5.8 5.8l1.6-2.2L20 15v4a1.6 1.6 0 0 1-1.7 1.6C10.7 20 4 13.3 3.4 5.7A1.6 1.6 0 0 1 5 4z"/></svg>',
};
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const business = {
  '@context': 'https://schema.org', '@type': 'LocalBusiness', '@id': S.origin + '/#business', name: S.name, alternateName: 'CK Online and Choice Center', url: S.origin + '/', logo: S.origin + '/img/icon-192.png', image: S.origin + '/img/og.png', telephone: '+91' + S.phone, email: S.email,
  address: { '@type': 'PostalAddress', streetAddress: 'Main Road, Bus Stand, Mainpur', addressLocality: 'Mainpur', addressRegion: 'Chhattisgarh', postalCode: '493888', addressCountry: 'IN' },
  geo: { '@type': 'GeoCoordinates', latitude: S.lat, longitude: S.lng }, hasMap: S.mapUrl, areaServed: { '@type': 'State', name: 'Chhattisgarh' }, sameAs: [S.instagram, S.mapUrl],
  openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '09:00', closes: '19:00' }],
};
const crumbs = (...x) => ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: x.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: S.origin + u })) });
const faqLd = f => ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: f.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqs = f => `<div class="faq">${f.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;

function layout({ title, desc, path, body, head = '', admin = false, noindex = false, dock = true }) {
  const nav = [['/sewayen', 'सेवाएँ'], ['/ghar-baithe', 'घर बैठे'], ['/bharti', 'भर्तियाँ'], ['/resume', 'Resume'], ['/order-status', 'Order स्थिति'], ['/sampark', 'संपर्क']];
  return `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc || '')}">${admin || noindex ? '<meta name="robots" content="noindex,nofollow">' : `<meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="${S.origin}${path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${S.name}"><meta property="og:locale" content="hi_IN"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${S.origin}${path}"><meta property="og:image" content="${S.origin}/img/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`}
<meta name="theme-color" content="#0D3B5C"><link rel="icon" href="/img/favicon.png"><link rel="apple-touch-icon" href="/img/apple.png">
<link rel="preload" href="/fonts/anek-deva.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css?v=${V}"><script src="/app.js?v=${V}" defer></script>${head}</head>
<body${admin ? ' class="admin"' : dock ? '' : ' class="nodock"'}><a class="skip" href="#main">सीधे जानकारी पर जाएँ</a>
${admin ? '' : `<div class="util"><div class="wrap"><span>${S.hours}</span><span><a href="${tel}">${S.phoneShow}</a></span></div></div>`}
<header class="top"><div class="wrap"><a class="brand" href="/"><img src="/img/logo.webp" width="56" height="56" alt=""><span><b>${S.name}</b><small>मैनपुर, छत्तीसगढ़</small></span></a>
${admin ? '<a href="/" class="tlink">Website देखें</a>' : `<nav class="main" aria-label="मुख्य menu">${nav.map(([h, t]) => `<a href="${h}"${path.startsWith(h) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><a class="btn small topcta" href="/order">Order दें</a>`}</div></header>
<main id="main">${body}</main>
${admin ? '' : `<footer><div class="wrap fgrid"><div><b class="fname">${S.name}</b><p>${S.address}</p><p>${S.hours}</p><p><a href="${tel}">${S.phoneShow}</a><br><a href="mailto:${S.email}">${S.email}</a><br><a href="${S.instagram}" rel="noopener" target="_blank">Instagram</a></p></div>
<div><b>सेवाएँ</b><ul>${['project-report', 'cma-data', 'balance-sheet', 'itr', 'gst', 'udyam', 'pan-card', 'rojgar-panjiyan'].map(k => bySlug[k]).map(s => `<li><a href="/sewayen/${s.slug}">${esc(s.name)}</a></li>`).join('')}</ul></div>
<div><b>काम के links</b><ul><li><a href="/order">Order दें</a></li><li><a href="/order-status">Order की स्थिति</a></li><li><a href="/ghar-baithe">घर बैठे काम</a></li><li><a href="/bharti">चालू भर्तियाँ</a></li><li><a href="/khabar">भर्ती की खबर</a></li><li><a href="/resume">मुफ़्त resume</a></li><li><a href="/sampark">संपर्क और map</a></li><li><a href="/privacy">Privacy और सुरक्षा</a></li><li><a href="https://wa.me/?text=${encodeURIComponent('Loan के कागज़, PAN, ITR, GST, उद्यम और भर्ती के फॉर्म घर बैठे: ' + S.origin)}" target="_blank" rel="noopener">दोस्त को WhatsApp पर भेजें</a></li></ul></div></div>
<div class="wrap legal"><p>${S.name} एक निजी सेवा केंद्र है। यह किसी सरकारी विभाग की website नहीं है। आवेदन की मंज़ूरी संबंधित विभाग देता है।</p><p>लोगों और जगहों की तस्वीरें सिर्फ़ दिखाने के लिए हैं: ${[...new Set(Object.values(LIST).map(x => x.by))].filter(x => x !== 'Unsplash').join(', ')} और अन्य, Unsplash से।</p></div></footer>
${dock ? `<div class="dock"><a href="${wa(HELLO)}">${icon.wa}WhatsApp</a><a class="p" href="/order">Order दें</a></div>` : ''}`}</body></html>`;
}

const options = sel => groups.map(g => `<optgroup label="${g.name}">${services.filter(s => s.group === g.id).map(s => `<option value="${s.slug}"${s.slug === sel ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('') + `<option value="other"${sel === 'other' ? ' selected' : ''}>कोई दूसरा काम</option>`;
const docList = s => s.docs.map(d => `<li><label><input type="checkbox"><span>${esc(d)}</span></label></li>`).join('');
const tag = s => `<span class="tag ${s.mode}">${s.label}</span>`;
const svcRow = s => `<li data-k="${esc((s.name + ' ' + s.line + ' ' + s.slug + ' ' + s.title + ' ' + s.kw).toLowerCase())}"><a href="/sewayen/${s.slug}"><b>${esc(s.name)}</b><span>${esc(s.line)}</span>${s.price ? `<span class="fee">${esc(s.price)}</span>` : ''}${tag(s)}</a></li>`;
const directory = lvl => groups.map(g => `<section class="dir"><${lvl}>${g.name}</${lvl}><ul>${services.filter(s => s.group === g.id).map(svcRow).join('')}</ul></section>`).join('')
  + `<section class="dir"><${lvl}>दुकान पर होने वाले दूसरे काम</${lvl}><ul class="plain">${small.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
const live = (jobs, today = istToday()) => jobs.filter(j => j.status === 'approved' && j.last >= today).sort((a, b) => a.last.localeCompare(b.last));
function jobRow(j, today = istToday()) {
  const left = Math.round((Date.parse(j.last) - Date.parse(today)) / 864e5);
  const when = left === 0 ? 'आज आखिरी दिन' : left === 1 ? 'कल आखिरी दिन' : `${left} दिन बाकी`;
  return `<li class="job"><div><h3>${esc(j.title)}</h3><p>${esc(j.sourceName)}${j.note ? `<br>${esc(j.note)}` : ''}</p></div>
<div class="jdate"><span>आखिरी तारीख</span><b>${hiDate(j.last)}</b><span class="${left <= 3 ? 'soon' : ''}">${when}</span></div>
<div class="jact"><a class="btn small" href="/order?s=bharti-form&amp;j=${j.id}">फॉर्म भरवाएँ</a><a href="${esc(j.url)}" target="_blank" rel="noopener nofollow">Official सूचना</a></div></li>`;
}
const STUDENT = '<div class="stud"><div><h3>भर्ती की खबर Telegram पर</h3><p>आपकी पढ़ाई और उम्र से मिलती भर्ती की खबर, मुफ़्त।</p><a class="btn small" href="/khabar">खबर चालू करें</a></div><div><h3>मुफ़्त resume बनाइए</h3><p>Mobile से resume भरें और PDF download करें। Login नहीं चाहिए।</p><a class="btn small ghost" href="/resume">Resume बनाएँ</a></div></div>';
const emptyJobs = `<div class="empty"><p>अभी इस सूची में कोई भर्ती नहीं है। किसी खास भर्ती के बारे में WhatsApp पर पूछ सकते हैं।</p><a class="btn ghost" href="${wa('नमस्ते, अभी कौन सी सरकारी भर्ती चल रही है?')}">${icon.wa}भर्ती के बारे में पूछें</a></div>`;
const steps = `<ol class="flow"><li><b>Order दें</b><span>काम चुनें और नाम, mobile, जिला लिखें। Order number मिल जाएगा।</span></li><li><b>WhatsApp पर कागज़ भेजें</b><span>सूची देखकर साफ़ फोटो या PDF भेजें।</span></li><li><b>Charge जानकर हाँ करें</b><span>कागज़ देखकर पूरा charge बताया जाएगा। आपकी हाँ के बाद ही काम शुरू होगा।</span></li><li><b>रसीद पाएँ</b><span>आवेदन जमा होने पर रसीद WhatsApp पर आ जाएगी।</span></li></ol>`;
const loanSteps = steps.replace('<li><b>रसीद पाएँ</b><span>आवेदन जमा होने पर रसीद WhatsApp पर आ जाएगी।</span></li>', '<li><b>रिपोर्ट पाएँ</b><span>तैयार होने पर PDF WhatsApp पर आ जाएगी। जो आँकड़ा गलत लगे, वह बता दें।</span></li>');
const districts = `<div class="dist">${D.divisions.map(([n, l]) => `<div><h3>${n}</h3><p>${l.join(', ')}</p></div>`).join('')}</div>`;
const GENERAL = [
  ['क्या सच में मैनपुर आए बिना काम हो जाएगा?', 'Project report, CMA data, PAN, ITR, GST, उद्यम, food licence, रोजगार पंजीयन और भर्ती के फॉर्म घर बैठे हो जाते हैं। Driving test जैसे काम में आपको खुद जाना होता है। हर सेवा पर यह साफ़ लिखा है।'],
  ['Charge कितना लगेगा?', 'PAN कार्ड ₹300 से, ITR ₹600 से, GST registration ₹1,000 से, उद्यम ₹150 से, project report ₹1,500 से और CMA data ₹1,000 से शुरू है। बाकी काम का charge पूछ लें। कागज़ देखकर WhatsApp पर सरकारी शुल्क और सेवा का charge बता दिया जाएगा। आपकी हाँ के बिना काम शुरू नहीं होता।'],
  ['मेरे कागज़ कहाँ जाते हैं?', 'कागज़ सीधे हमारे WhatsApp पर आते हैं, इस website पर जमा नहीं होते। Website पर सिर्फ़ आपका नाम, mobile, जिला और काम लिखा जाता है।'],
  ['OTP माँगा जाए तो क्या करूँ?', 'कुछ सरकारी फॉर्म आधार से जुड़े mobile पर OTP भेजते हैं। पहले call पर पूछिए कि OTP किस काम का है और message में लिखा काम मिलाइए। Bank OTP, UPI PIN या ATM PIN कभी किसी को न दें, हमें भी नहीं।'],
  ['काम कितने दिन में होगा?', 'फॉर्म जमा होने के बाद समय विभाग पर निर्भर करता है। Order number से आप स्थिति कभी भी देख सकते हैं।'],
];
function contactBlock(h) {
  return `<section class="band navy"><div class="wrap cgrid"><div><${h}>मैनपुर बस स्टैंड पर हमारी दुकान</${h}><dl><dt>पता</dt><dd>${S.address}</dd><dt>समय</dt><dd>${S.hours}</dd><dt>Call और WhatsApp</dt><dd><a href="${tel}">${S.phoneShow}</a></dd><dt>Email</dt><dd><a href="mailto:${S.email}">${S.email}</a></dd></dl>
<a class="btn" href="${S.mapUrl}" target="_blank" rel="noopener">Google Maps पर रास्ता देखें</a></div>
<div class="map"><iframe src="${esc(S.mapEmbed)}" title="CK Online Center का map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div></div></section>`;
}
const cta = (t, slug) => `<section class="band ctab"><div class="wrap"><h2>${t}</h2><div class="acts"><a class="btn" href="/order${slug ? '?s=' + slug : ''}">Order दें</a><a class="btn line" href="${wa(HELLO)}">${icon.wa}पहले WhatsApp पर पूछें</a></div></div></section>`;

function home(jobs) {
  const j = live(jobs).slice(0, 4), p = services[0], hero = PH.img('phone', '(max-width:860px) 100vw, 50vw', true);
  const data = Object.fromEntries(services.map(s => [s.slug, { d: s.docs, x: s.extra || '' }]));
  const pic = (k, g, h, t) => { const im = PH.img(k, '(max-width:860px) 100vw, 45vw'); return `<div class="feat${im ? '' : ' nop'}">${im}<div><h3>${h}</h3><p>${t}</p><ul>${services.filter(s => g.includes(s.group)).map(s => `<li><a href="/sewayen/${s.slug}">${esc(s.name)}</a></li>`).join('')}</ul></div></div>`; };
  return layout({ path: '/', title: 'CK Online Center छत्तीसगढ़: Loan के कागज़, ITR, GST, PAN घर बैठे',
    desc: 'छत्तीसगढ़ के किसी भी जिले से घर बैठे project report, CMA data, ITR, GST, उद्यम, PAN कार्ड, रोजगार पंजीयन और भर्ती के फॉर्म करवाएँ। Order दें, कागज़ WhatsApp पर भेजें।', head: ld(business) + ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: S.name, url: S.origin + '/', inLanguage: 'hi' }) + faqLd(GENERAL), body: `
<section class="hero${hero ? '' : ' nop'}"><div class="hcopy"><div><h1>घर बैठे सरकारी फॉर्म भरवाइए, छत्तीसगढ़ के किसी भी जिले से</h1>
<p class="lead">काम चुनिए, कागज़ WhatsApp पर भेजिए। फॉर्म हम भरते हैं और रसीद आपके phone पर आती है।</p>
<form class="start" action="/order" method="get"><label for="hs">कौन सा काम करवाना है?</label><div><select id="hs" name="s">${options()}</select><button class="btn">Order शुरू करें</button></div></form>
<p class="alt">या सीधे <a href="${wa(HELLO)}">WhatsApp पर पूछें</a>, या <a href="${tel}">${S.phoneShow}</a> पर call करें</p><p class="open" id="open">${S.hours}</p></div></div>${hero ? `<div class="hpic">${hero}</div>` : ''}</section>
<section class="facts" aria-label="हमारे बारे में"><div class="wrap"><p><b>5 साल से</b>मैनपुर में यही काम</p><p><b>CSC और चॉइस सेंटर</b>बस स्टैंड पर असली दुकान</p><p><b>पहले charge, फिर काम</b>आपकी हाँ के बाद ही शुरू</p><p><b>Order number</b>स्थिति कभी भी देखें</p></div></section>
<section class="band"><div class="wrap"><h2>घर बैठे काम चार कदम में</h2>${steps}</div></section>
<section class="band loan"><div class="wrap split"><div><h2>Bank loan के कागज़ एक ही जगह</h2><p>दुकान बढ़ानी हो, मशीन लेनी हो या नया काम शुरू करना हो, project report, CMA data, balance sheet और ITR यहाँ तैयार होते हैं।</p><p>जहाँ bank CA के हस्ताक्षर माँगे, वहाँ उसकी भी व्यवस्था हो सकती है।</p><div class="acts"><a class="btn" href="/order?s=project-report">Loan के कागज़ बनवाएँ</a><a class="btn ghost" href="${wa('नमस्ते, मुझे bank loan के कागज़ बनवाने हैं। मेरा काम और loan की रकम: ')}">${icon.wa}WhatsApp पर पूछें</a></div><p class="dim">Loan देने का फ़ैसला bank करता है।</p></div>
<ul class="papers">${LOANSET.map(([k, t]) => `<li><a href="/sewayen/${k}"><b>${esc(bySlug[k].name)}</b><span>${t}${bySlug[k].price ? `<span class="fee">${esc(bySlug[k].price.match(/₹.*/)[0])}</span>` : ''}</span></a></li>`).join('')}</ul></div></section>
<section class="band"><div class="wrap"><div class="hrow"><h2>घर बैठे होने वाले मुख्य काम</h2><a href="/sewayen">सभी सेवाएँ देखें</a></div><div class="feats">${pic('form', ['tax', 'business'], 'Tax और व्यापार के कागज़', 'नया PAN, हर साल की return, या दुकान के लिए GST, उद्यम और food licence।')}${pic('student', ['job'], 'नौकरी और भर्ती के फॉर्म', 'फोटो और हस्ताक्षर सही size में, और जमा होने से पहले पूरा फॉर्म आपको दिखाकर।')}</div>
<p class="more">इसके अलावा: ${services.filter(s => ['cert', 'vehicle'].includes(s.group)).map(s => `<a href="/sewayen/${s.slug}">${esc(s.name)}</a>`).join(', ')}</p></div></section>
<section class="band"><div class="wrap split chk"><div><h2>पहले देख लें, कौन से कागज़ लगेंगे</h2><p>काम चुनिए और जो कागज़ आपके पास हैं उन पर निशान लगाइए। एक भी कागज़ कम हो तो order देने से पहले पूछ लीजिए।</p><p>यह निशान सिर्फ़ आपके phone पर रहते हैं।</p></div>
<form class="sheet" id="sheet" autocomplete="off"><div class="shead"><h3>कागज़ की सूची</h3><span class="photo" aria-hidden="true">फोटो</span></div>
<label class="pick" for="svc">काम</label><select id="svc">${services.map(s => `<option value="${s.slug}">${esc(s.name)}</option>`).join('')}</select>
<ul class="docs" id="docs" aria-live="polite">${docList(p)}</ul><p class="extra" id="extra">${esc(p.extra)}</p>
<div class="sfoot"><a class="btn" id="ask" href="/order?s=${p.slug}">इस काम का order दें</a><a id="more" href="/sewayen/${p.slug}">पूरी जानकारी</a></div></form>
<script type="application/json" id="svcdata">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></div></section>
<section class="cg">${PH.img('cg', '100vw')}<div class="wrap"><div class="cgbox"><h2>रायपुर हो या सुकमा, order घर से</h2><p>सभी 33 जिलों से order लेते हैं। आपको सिर्फ़ phone और साफ़ कागज़ चाहिए।</p><a href="/ghar-baithe">जिलों की सूची और घर बैठे होने वाले काम</a></div></div></section>
<section class="band"><div class="wrap"><div class="hrow"><h2>चालू भर्तियाँ</h2><a href="/bharti">सभी भर्तियाँ देखें</a></div>${j.length ? `<ul class="jobs">${j.map(x => jobRow(x)).join('')}</ul>` : emptyJobs}${STUDENT}</div></section>
<section class="band tint"><div class="wrap split"><div><h2>लोग अक्सर यह पूछते हैं</h2><p>और कुछ पूछना हो तो <a href="${wa(HELLO)}">WhatsApp करें</a>।</p></div>${faqs(GENERAL)}</div></section>
${contactBlock('h2')}` });
}
const servicesPage = () => layout({ path: '/sewayen', title: 'सभी सेवाएँ: Loan के कागज़, PAN, ITR, GST, उद्यम, भर्ती फॉर्म | CK Online Center', desc: 'कौन सा काम घर बैठे होगा, कौन से कागज़ लगेंगे और order कैसे दें। Project report, CMA data, PAN, ITR, GST, उद्यम, food licence, driving licence, प्रमाण पत्र और भर्ती फॉर्म, छत्तीसगढ़।', head: crumbs(['Home', '/'], ['सेवाएँ', '/sewayen']),
  body: `<section class="phead"><div class="wrap"><h1>सभी सेवाएँ</h1><p class="lead">काम पर दबाइए। कागज़ की सूची और order का button वहीं मिलेगा।</p><div class="search" hidden><label for="q">सेवा खोजें</label><input id="q" type="search" placeholder="जैसे: PAN, loan, भर्ती" autocomplete="off"></div></div></section><section class="band"><div class="wrap"><div class="dirs">${directory('h2')}</div><p class="none" id="none" hidden>इस नाम की सेवा सूची में नहीं है। <a href="/order?s=other">अपना काम लिखकर order दें</a>।</p></div></section>` });

function servicePage(s) {
  const rel = services.filter(x => x.group === s.group && x !== s), img = PH.img(s.group === 'job' ? 'student' : 'form', '(max-width:860px) 100vw, 40vw');
  return layout({ path: '/sewayen/' + s.slug, title: s.title + ' | CK Online Center', desc: `${s.about} कागज़ की सूची देखें और order दें। Call ${S.phoneShow}।`,
    head: ld({ '@context': 'https://schema.org', '@type': 'Service', name: s.title, serviceType: s.name, description: s.about, url: `${S.origin}/sewayen/${s.slug}`, areaServed: { '@type': 'State', name: 'Chhattisgarh' }, provider: { '@type': 'LocalBusiness', '@id': S.origin + '/#business', name: S.name, telephone: '+91' + S.phone } }) + crumbs(['Home', '/'], ['सेवाएँ', '/sewayen'], [s.name, '/sewayen/' + s.slug]) + faqLd(s.faq),
    body: `<section class="phead pic${img ? '' : ' nop'}"><div class="wrap"><div><p class="crumb"><a href="/sewayen">सभी सेवाएँ</a></p><h1>${esc(s.name)}</h1><p class="lead">${esc(s.about)}</p>${s.price ? `<p class="price">${esc(s.price)}</p>` : ''}${tag(s)}<div class="acts"><a class="btn" href="/order?s=${s.slug}">Order दें</a><a class="btn line" href="${wa(`नमस्ते, मुझे "${s.name}" के बारे में पूछना है।`)}">${icon.wa}WhatsApp पर पूछें</a></div></div>${img}</div></section>
<section class="band"><div class="wrap split wide"><div class="sheet still"><h2>लगने वाले कागज़</h2><ul class="docs">${docList(s)}</ul>${s.extra ? `<p class="extra">${esc(s.extra)}</p>` : ''}</div>
<div class="side"><h2>ध्यान रखें</h2><p>${esc(s.note)}</p>${s.how ? `<p>${esc(s.how)}</p>` : ''}<p>कुछ मामलों में इससे अलग कागज़ लग सकता है। ऐसा हुआ तो WhatsApp पर बता दिया जाएगा।</p>
${s.official ? `<p class="off">${s.offText || 'खुद करना चाहें तो official website'}: <a href="${s.official[1]}" target="_blank" rel="noopener">${esc(s.official[0])}</a></p>` : ''}
${rel.length ? `<h3>इससे जुड़े काम</h3><ul class="rel">${rel.map(r => `<li><a href="/sewayen/${r.slug}">${esc(r.name)}</a></li>`).join('')}</ul>` : ''}</div></div></section>
${s.mode === 'visit' ? '' : `<section class="band tint"><div class="wrap"><h2>घर बैठे कैसे होगा</h2>${s.group === 'loan' ? loanSteps : steps}</div></section>`}
<section class="band"><div class="wrap split"><h2>${esc(s.name)}: आम सवाल</h2>${faqs(s.faq)}</div></section>${s.mode === 'visit' ? contactBlock('h2') : cta('कागज़ तैयार हैं? अभी order दें', s.slug)}` });
}
const remotePage = () => layout({ path: '/ghar-baithe', title: 'घर बैठे Online फॉर्म, पूरे छत्तीसगढ़ में: PAN, GST, ITR, उद्यम | CK Online Center', desc: 'रायपुर, बिलासपुर, दुर्ग, बस्तर, सरगुजा सहित छत्तीसगढ़ के सभी 33 जिलों से WhatsApp पर कागज़ भेजकर PAN, ITR, GST, उद्यम और भर्ती के फॉर्म भरवाएँ।', head: crumbs(['Home', '/'], ['घर बैठे काम', '/ghar-baithe']),
  body: `<section class="phead"><div class="wrap"><h1>पूरे छत्तीसगढ़ से घर बैठे order दीजिए</h1><p class="lead">दुकान मैनपुर में है, पर ज़्यादातर काम online होते हैं। इसलिए दूरी से फ़र्क नहीं पड़ता।</p><div class="acts"><a class="btn" href="/order">Order दें</a></div></div></section>
<section class="band"><div class="wrap"><h2>चार कदम</h2>${steps}</div></section>
<section class="band tint"><div class="wrap split even"><div><h2>घर बैठे पूरा होने वाले काम</h2><ul class="rel big">${services.filter(s => s.mode === 'home').map(s => `<li><a href="/sewayen/${s.slug}">${esc(s.name)}</a></li>`).join('')}</ul></div><div><h2>जिनमें आपको कहीं जाना होगा</h2>${services.filter(s => s.mode !== 'home').map(s => `<h3><a href="/sewayen/${s.slug}">${esc(s.name)}</a></h3><p>${esc(s.how)}</p>`).join('')}</div></div></section>
<section class="band"><div class="wrap split"><div><h2>कागज़ की फोटो कैसे भेजें</h2><p>साफ़ फोटो हो तो काम पहली बार में हो जाता है।</p></div><ul class="ticks"><li>कागज़ को समतल जगह पर रखकर दिन की रोशनी में फोटो लें।</li><li>चारों कोने दिखें और अक्षर पढ़े जा सकें।</li><li>WhatsApp में "Document" चुनकर भेजें, इससे फोटो धुंधली नहीं होती।</li><li>आधार के आगे और पीछे, दोनों की फोटो भेजें।</li><li>Message में अपना order number लिखें।</li></ul></div></section>
<section class="band tint"><div class="wrap"><h2>इन सभी जिलों से order लेते हैं</h2>${districts}</div></section>
<section class="band"><div class="wrap split"><h2>आम सवाल</h2>${faqs(GENERAL)}</div></section>${cta('अपना काम अभी शुरू कराइए')}` });

function orderPage(v = {}, err = '', job = null) {
  const s = bySlug[v.service];
  return layout({ dock: false, path: '/order', title: 'घर बैठे Order दें | CK Online Center छत्तीसगढ़', desc: 'काम चुनें, नाम और mobile लिखें, और कागज़ WhatsApp पर भेजें। Loan के कागज़, PAN, ITR, GST, उद्यम और भर्ती के फॉर्म।',
    body: `<section class="phead slim"><div class="wrap"><h1>Order दें</h1><p class="lead">बस 4 बातें लिखनी हैं। कागज़ अगले कदम में WhatsApp पर भेजेंगे।</p></div></section>
<section class="band"><div class="wrap split wide"><form class="oform" method="post" action="/order">${err ? `<p class="msg bad" role="alert">${esc(err)}</p>` : ''}
<label for="service">कौन सा काम?</label><select id="service" name="service" required><option value="">काम चुनें</option>${options(v.service)}</select>
<label for="name">आपका नाम</label><input id="name" name="name" maxlength="80" autocomplete="name" value="${esc(v.name)}" required>
<label for="phone">WhatsApp वाला mobile number</label><input id="phone" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" value="${esc(v.rawPhone || v.phone)}" required>
<label for="district">जिला</label><select id="district" name="district" required><option value="">जिला चुनें</option>${D.divisions.map(([n, l]) => `<optgroup label="${n}">${l.map(x => `<option${x === v.district ? ' selected' : ''}>${x}</option>`).join('')}</optgroup>`).join('')}<option${v.district === D.OTHER ? ' selected' : ''}>${D.OTHER}</option></select>
<label for="msg">और कुछ बताना है? (ज़रूरी नहीं)</label><textarea id="msg" name="msg" rows="3" maxlength="500" placeholder="जैसे: PAN में पिता का नाम गलत है, या किराना दुकान के लिए 5 लाख का loan">${esc(v.msg || (job ? 'भर्ती: ' + job.title : ''))}</textarea>
<p class="warn">यहाँ आधार number, PAN number, password या OTP न लिखें।</p>
<div class="hp" aria-hidden="true"><label>इसे खाली छोड़ें<input name="website" tabindex="-1" autocomplete="off"></label></div>
<button class="btn wide">Order दर्ज करें</button><p class="dim">इससे कोई पैसा नहीं कटता। Charge पहले बताया जाएगा।</p></form>
<div class="side"><h2>इसके बाद क्या होगा</h2><ul class="ticks"><li>आपको order number मिलेगा।</li><li>एक button से WhatsApp खुलेगा, वहाँ कागज़ भेज दें।</li><li>कागज़ देखकर charge बताया जाएगा।</li><li>आपकी हाँ के बाद ही फॉर्म भरा जाएगा।</li></ul><h3>आपकी जानकारी</h3><p>नाम, mobile, जिला और काम सिर्फ़ आपका order पूरा करने के लिए रखे जाते हैं। काम पूरा होने के 90 दिन बाद website से हट जाते हैं। <a href="/privacy">पूरी जानकारी</a></p>${s && s.how ? `<h3>${esc(s.name)}</h3><p>${esc(s.how)}</p>` : ''}</div></div></section>` });
}
const orderWa = o => wa(`नमस्ते, मैंने website से order दिया है।\nOrder: ${o.id}\nकाम: ${O.nameOf(o)}\nनाम: ${o.name}\nजिला: ${o.district}${o.msg ? '\nबात: ' + o.msg : ''}\nमैं कागज़ इसी chat में भेज रहा/रही हूँ।`);
function orderView(o, fresh) {
  const s = bySlug[o.service], list = Object.keys(O.STATUS).filter(k => k !== 'cancel'), at = list.indexOf(o.status);
  return layout({ dock: false, noindex: true, path: '/order-status', title: `Order ${o.id} | CK Online Center`, desc: '', body: `<section class="phead slim"><div class="wrap"><h1>${fresh ? 'Order दर्ज हो गया' : 'आपका order'}</h1><p class="onum">${o.id}</p><p class="lead">${esc(O.nameOf(o))}, ${esc(o.district)}। ${fresh && o.status === 'new' ? 'बस एक कदम बाकी है: WhatsApp पर message भेजें। काम उसके बाद आगे बढ़ेगा।' : 'यह number सँभालकर रखें।'}</p></div></section>
<section class="band"><div class="wrap split wide"><div>${o.status === 'new' ? `<div class="sheet still next"><h2>अब कागज़ WhatsApp पर भेजें</h2><p>नीचे का button दबाएँ, message भेजें, फिर उसी chat में कागज़ की फोटो भेजें।</p>${s ? `<ul class="docs">${docList(s)}</ul>${s.extra ? `<p class="extra">${esc(s.extra)}</p>` : ''}` : ''}<div class="sfoot"><a class="btn wide" href="${esc(orderWa(o))}">${icon.wa}WhatsApp पर कागज़ भेजें</a></div></div>` : ''}
${o.status === 'cancel' ? `<div class="sheet still"><h2>यह order रद्द है</h2><p>दोबारा करवाना हो तो नया order दें या call करें।</p></div>` : `<h2 class="sth">काम कहाँ तक पहुँचा</h2><ol class="track">${list.map((k, i) => `<li class="${i < at ? 'ok' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${O.statusOf(o, k)}</li>`).join('')}</ol>`}${o.note ? `<p class="msg">${esc(o.note)}</p>` : ''}${(o.msg + o.name).includes(O.CUT) ? '<p class="note0">आपकी सुरक्षा के लिए लिखी हुई बात में से आधार, PAN या OTP जैसा number हटा दिया गया है। कागज़ WhatsApp पर भेजें।</p>' : ''}<p class="dim">आखिरी बदलाव: ${hiTime(o.upd)}</p></div>
<div class="side"><h2>मदद चाहिए?</h2><p>Order number बताकर पूछें।</p><div class="acts"><a class="btn ghost" href="${wa(`नमस्ते, order ${o.id} के बारे में पूछना है।`)}">${icon.wa}WhatsApp करें</a><a class="btn ghost" href="${tel}">${icon.call}${S.phoneShow}</a></div><h3>सावधान रहें</h3><p>हमारा number सिर्फ़ ${S.phoneShow} है। Bank OTP, UPI PIN या ATM PIN कभी किसी को न दें।</p></div></div></section>` });
}
const statusPage = (v = {}, err = '') => layout({ path: '/order-status', title: 'Order की स्थिति देखें | CK Online Center', desc: 'अपना order number और mobile number लिखकर देखें कि काम कहाँ तक पहुँचा।', body: `<section class="phead slim"><div class="wrap"><h1>Order की स्थिति</h1><p class="lead">Order number और वही mobile number लिखें जो order में दिया था।</p></div></section><section class="band"><div class="wrap"><form class="oform narrow" method="post" action="/order-status">${err ? `<p class="msg bad" role="alert">${esc(err)}</p>` : ''}<label for="id">Order number</label><input id="id" name="id" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="जैसे: CK7F3K9Q" value="${esc(v.id)}" required><label for="ph">Mobile number</label><input id="ph" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" value="${esc(v.phone)}" required><button class="btn wide">स्थिति देखें</button><p class="dim">Order number भूल गए? <a href="${wa('नमस्ते, मुझे अपना order number चाहिए।')}">WhatsApp पर पूछें</a>।</p></form></div></section>` });
function orderFail(v) {
  const t = `नमस्ते, मुझे यह काम करवाना है।\nकाम: ${bySlug[v.service]?.name || 'दूसरा काम'}\nनाम: ${v.name}\nजिला: ${v.district}${v.msg ? '\nबात: ' + v.msg : ''}`;
  return layout({ noindex: true, path: '/order', title: 'Order | CK Online Center', desc: '', body: `<section class="phead tall"><div class="wrap"><h1>Order website पर दर्ज नहीं हो पाया</h1><p class="lead">आपका लिखा हुआ खोया नहीं है। नीचे का button दबाएँ, वही जानकारी WhatsApp पर पहुँच जाएगी।</p><div class="acts"><a class="btn" href="${esc(wa(t))}">${icon.wa}WhatsApp पर order भेजें</a><a class="btn line" href="${tel}">${icon.call}${S.phoneShow}</a></div></div></section>` });
}
const JOBFAQ = [
  ['CG Vyapam और CGSSB एक ही हैं क्या?', 'हाँ। CG Vyapam का नाम बदलकर छत्तीसगढ़ कर्मचारी चयन मंडल (CGSSB) हो गया है। नई सूचनाएँ इसी नाम से आती हैं।'],
  ['12वीं या 10वीं पास के लिए कौन सी भर्ती है, कैसे पता करें?', 'हर भर्ती की योग्यता उसकी official सूचना में लिखी होती है। अपनी पढ़ाई और उम्र WhatsApp पर भेजकर भी पूछ सकते हैं।'],
  ['फॉर्म भरने से पहले क्या तैयार रखें?', 'Marksheet, आधार, जाति और निवास प्रमाण पत्र, फोटो, हस्ताक्षर, और जहाँ माँगा जाए वहाँ चालू रोजगार पंजीयन।'],
];
function jobsPage(jobs) {
  const j = live(jobs), L = [['CGSSB (पहले CG Vyapam)', 'https://cgssb.cgstate.gov.in/'], ['CGPSC', 'https://psc.cg.gov.in/'], ['SSC', 'https://ssc.gov.in/'], ['CG e-Rojgar', 'https://erojgar.cg.gov.in/'], ['जिला गरियाबंद', 'https://gariaband.gov.in/']];
  const t = istToday(), y = +t.slice(0, 4), yr = +t.slice(5, 7) >= 11 ? `${y}-${String(y + 1).slice(2)}` : y;
  return layout({ path: '/bharti', title: `CG Vacancy ${yr}: छत्तीसगढ़ सरकारी भर्ती, CG Vyapam (CGSSB) | CK Online Center`, desc: 'छत्तीसगढ़ की चालू सरकारी भर्तियाँ, आखिरी तारीख और official सूचना के साथ। CG Vyapam (अब CGSSB), CGPSC और दूसरे फॉर्म घर बैठे भरवाएँ।', head: crumbs(['Home', '/'], ['भर्तियाँ', '/bharti']) + faqLd(JOBFAQ),
    body: `<section class="phead"><div class="wrap"><h1>चालू सरकारी भर्तियाँ</h1><p class="lead">आखिरी तारीख निकलते ही भर्ती इस सूची से हट जाती है।</p></div></section>
<section class="band"><div class="wrap">${j.length ? `<ul class="jobs">${j.map(x => jobRow(x)).join('')}</ul>` : emptyJobs}${STUDENT}
<div class="note"><p>यह सूची मदद के लिए है और इसमें हर भर्ती नहीं होती। आवेदन से पहले तारीख और योग्यता official सूचना में ज़रूर मिला लें।</p><p class="links">${L.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join('')}</p></div>
<div class="acts"><a class="btn ghost" href="/sewayen/bharti-form">भर्ती फॉर्म के कागज़ देखें</a><a class="btn ghost" href="/sewayen/rojgar-panjiyan">रोजगार पंजीयन के कागज़ देखें</a></div></div></section><section class="band tint"><div class="wrap split"><h2>भर्ती के फॉर्म: आम सवाल</h2>${faqs(JOBFAQ)}</div></section>` });
}
const contactPage = () => layout({ path: '/sampark', title: 'Choice Center और CSC मैनपुर, गरियाबंद: पता और phone | CK Online Center', desc: `${S.address}। ${S.hours}। Call और WhatsApp ${S.phoneShow}।`, head: ld(business), body: contactBlock('h1') });
const privacyPage = () => layout({ path: '/privacy', title: 'Privacy और सुरक्षा | CK Online Center', desc: 'यह website आपसे कौन सी जानकारी लेती है, कितने दिन रखती है और कौन सी कभी नहीं माँगती।',
  body: `<section class="phead"><div class="wrap"><h1>Privacy और सुरक्षा</h1></div></section><section class="band"><div class="wrap prose"><h2>Order देने पर क्या लिया जाता है</h2><p>आपका नाम, mobile number, जिला, काम और आपकी लिखी बात। यह सिर्फ़ आपका काम करने और आपसे संपर्क करने के लिए है। इसे किसी को बेचा नहीं जाता। नए order की खबर, इसी जानकारी के साथ, दुकान के मालिक की निजी Telegram chat पर भी जाती है।</p>
<h2>कितने दिन रहता है</h2><p>काम पूरा या रद्द होने के 90 दिन बाद order website से अपने आप हट जाता है। जिस order पर कुछ नहीं हुआ, वह 180 दिन बाद हटता है। पहले हटवाना हो, या WhatsApp और Telegram से भी हटवाना हो, तो ${S.phoneShow} पर बताएँ।</p>
<h2>भर्ती की खबर और resume</h2><p>Resume आपके phone या computer में ही बनता है। उसमें लिखी जानकारी और फोटो website पर नहीं आती।</p><p>भर्ती की खबर चालू करने पर आपका नाम, mobile number, जिला, पढ़ाई, जन्म का साल और Telegram की chat id रखी जाती है। इससे मिलती हुई भर्ती की खबर भेजी जाती है और भर्ती के बारे में आपसे संपर्क किया जा सकता है। यह सेवा 18 साल या उससे बड़ों के लिए है। Telegram पर /stop भेजते ही यह जानकारी website से हट जाती है। Start नहीं दबाया तो 30 दिन बाद, और चालू रहने पर 2 साल बाद यह अपने आप हटती है।</p>
<h2>कागज़ website पर नहीं लिए जाते</h2><p>आधार, PAN या कोई और कागज़ इस website पर upload नहीं होता। वे WhatsApp पर भेजे जाते हैं और आपके आवेदन के लिए इस्तेमाल होते हैं। इसलिए order के फॉर्म में आधार number, PAN number या OTP न लिखें। कोई गलती से लिख दे, तो उसे save करने से पहले हटाने की कोशिश की जाती है।</p>
<h2>OTP और PIN</h2><p>कुछ सरकारी फॉर्म आपके mobile पर OTP भेजते हैं। पहले call पर पूछें कि OTP किस काम का है, और message में लिखा काम मिलाएँ। Bank OTP, UPI PIN, ATM PIN या password हम कभी नहीं माँगते। हमारे नाम से कोई माँगे तो न दें और ${S.phoneShow} पर बताएँ।</p>
<h2>Cookies, WhatsApp और Google Maps</h2><p>हम विज्ञापन या अपनी tracking cookies नहीं लगाते। WhatsApp का button उसी app में खुलता है। पते वाले हिस्से का map Google से आता है, इसलिए उस पर Google के privacy नियम और cookies लागू हो सकते हैं।</p><h2>सवाल</h2><p><a href="mailto:${S.email}">${S.email}</a></p></div></section>` });
const errorPage = (h, p) => layout({ noindex: true, path: '/404', title: h + ' | CK Online Center', desc: '', body: `<section class="phead tall"><div class="wrap"><h1>${esc(h)}</h1><p class="lead">${esc(p)}</p><div class="acts"><a class="btn" href="/sewayen">सभी सेवाएँ देखें</a><a class="btn line" href="/">पहले page पर जाएँ</a></div></div></section>` });
const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/sewayen', ...services.map(s => '/sewayen/' + s.slug), '/ghar-baithe', '/order', '/bharti', '/khabar', '/resume', '/sampark', '/privacy'].map(p => `<url><loc>${S.origin}${p}</loc></url>`).join('')}</urlset>`;
const llms = () => `# ${S.name}\n\n> छत्तीसगढ़ के मैनपुर (जिला गरियाबंद) का CSC और चॉइस सेंटर। पूरे छत्तीसगढ़ से WhatsApp पर कागज़ लेकर सरकारी फॉर्म भरता है। यह सरकारी website नहीं है।\n\n- Call और WhatsApp: +91 ${S.phone}\n- पता: ${S.address}\n- समय: ${S.hours}\n- Order: ${S.origin}/order\n\n## सेवाएँ\n${services.map(s => `- [${s.name}](${S.origin}/sewayen/${s.slug}): ${s.line}. ${s.label}.`).join('\n')}\n`;
module.exports = { layout, wa, tel, icon, crumbs, faqLd, faqs, usePhotos, home, servicesPage, servicePage, remotePage, orderPage, orderView, orderFail, statusPage, jobsPage, contactPage, privacyPage, errorPage, sitemap, llms, live };
