'use strict';
const { services } = require('./services'), O = require('./orders');
const { esc, hiDate, hiTime, istToday } = require('./util');
const { layout, live } = require('./pages');
const tabs = (on, d) => { const n = d.orders.filter(o => o.status === 'new').length, j = d.jobs.filter(x => x.status === 'pending' && x.kind !== 'other').length; return `<nav class="tabs" aria-label="Admin"><a href="/admin/orders"${on === 'o' ? ' aria-current="page"' : ''}>Orders${n ? ` (${n} नए)` : ''}</a><a href="/admin"${on === 'j' ? ' aria-current="page"' : ''}>भर्तियाँ${j ? ` (${j} मंज़ूरी बाकी)` : ''}</a></nav>`; };
/* ---------- Admin ---------- */
const A = (title, body) => layout({ admin: true, path: '/admin', title, body: `<div class="wrap adm">${body}</div>` });
const msg = (m, bad) => m ? `<p class="msg${bad ? ' bad' : ''}" role="status">${esc(m)}</p>` : '';
const loginPage = (m) => A('Login', `<form method="post" action="/admin/login" class="box"><h1>CK Online Center: Login</h1>${msg(m, true)}<label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label><button class="btn">Login करें</button></form>`);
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
  return A('भर्तियाँ', `${tabs('j', d)}<div class="hrow"><h1>भर्तियाँ</h1><form method="post" action="/admin/logout">${hid}<button class="lnk">Logout</button></form></div>${msg(m, bad)}${draft ? `<section class="stat warn"><h2>इसे ठीक करके दोबारा save करें</h2><form method="post" action="${esc(draft.action)}">${fields(draft, csrf)}<button class="btn">Website पर दिखाएँ</button></form></section>` : ''}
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

const PER = 50;
function ordersPage(d, csrf, m, bad, { q = '', show = '', page = 1, notifyOn = false } = {}) {
  const hid = `<input type="hidden" name="csrf" value="${csrf}">`, k = q.trim().toLowerCase(), num = O.phone(q) || k.replace(/\D/g, ''), L = O.load(d);
  let list = d.orders.slice().reverse();
  if (k) list = list.filter(o => o.id.toLowerCase().includes(k) || o.name.toLowerCase().includes(k) || (num.length > 3 && o.phone.includes(num)));
  else if (show === 'new') list = list.filter(o => o.status === 'new'); else if (show !== 'all') list = list.filter(o => O.OPEN.includes(o.status));
  const pages = Math.max(1, Math.ceil(list.length / PER)); page = Math.min(page, pages);
  const qs = p => `/admin/orders?${new URLSearchParams({ ...(k ? { q } : {}), ...(show ? { show } : {}), page: p })}`.replace(/&/g, '&amp;');
  const wa = o => `https://wa.me/91${o.phone}?text=${encodeURIComponent(`नमस्ते ${o.name}, CK Online Center से। आपका order ${o.id} (${O.nameOf(o)}) मिला है। `)}`;
  const row = o => `<li class="pend order st-${o.status}"><p class="ptitle"><b>${esc(O.nameOf(o))}</b><span>${esc(o.name)}, ${esc(o.district)}. ${o.id}, ${hiTime(o.at)}</span>${o.msg ? `<span class="omsg">${esc(o.msg)}</span>` : ''}</p>
<div class="acts"><a class="btn small" href="${esc(wa(o))}" target="_blank" rel="noopener">WhatsApp करें</a><a class="btn small ghost" href="tel:+91${o.phone}">Call ${o.phone}</a></div>
<form method="post" action="/admin/order" class="ost">${hid}<input type="hidden" name="id" value="${o.id}"><label>स्थिति<select name="status">${Object.entries(O.STATUS).map(([v, t]) => `<option value="${v}"${v === o.status ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>ग्राहक को दिखने वाली बात (ज़रूरी नहीं)<input name="note" maxlength="200" value="${esc(o.note)}" placeholder="जैसे: रसीद WhatsApp पर भेज दी है"></label><button class="btn small">Save करें</button></form>
<label class="pickrow"><input type="checkbox" name="ids" value="${o.id}" form="del"> हटाने के लिए चुनें</label></li>`;
  const warn = [L.open > L.max * .8 && `चालू orders ${L.open} हो गए हैं। ${L.max} के बाद website नए order नहीं लेगी। फ़र्ज़ी या पुराने order हटाएँ।`, L.hour > 60 && `पिछले एक घंटे में ${L.hour} order आए हैं। इनमें फ़र्ज़ी order हो सकते हैं।`, notifyOn && d.notifyFail && `Telegram पर खबर नहीं पहुँच रही (${hiTime(d.notifyFail)})। यह page खुद देखते रहें।`].filter(Boolean);
  return A('Orders', `${tabs('o', d)}<div class="hrow"><h1>Orders</h1><form method="post" action="/admin/logout">${hid}<button class="lnk">Logout</button></form></div>${msg(m, bad)}${warn.map(w => msg(w, true)).join('')}
${notifyOn ? '' : '<p class="note0"><b>नए order की खबर phone पर नहीं आती।</b> ग्राहक WhatsApp message न भेजे तो order सिर्फ़ यहीं दिखेगा, इसलिए यह page दिन में दो-तीन बार खोलें।</p>'}
<form class="find" method="get" action="/admin/orders"><label>Order number, नाम या mobile से खोजें<input name="q" value="${esc(q)}"></label><button class="btn small">खोजें</button></form>
<p class="filters">${[['', 'सभी चालू'], ['new', 'सिर्फ़ नए'], ['all', 'पूरे और रद्द भी']].map(([v, t]) => `<a href="/admin/orders${v ? '?show=' + v : ''}"${!k && show === v ? ' aria-current="page"' : ''}>${t}</a>`).join('')}<span>${list.length} order</span></p>
${list.length ? `<ul class="pends">${list.slice((page - 1) * PER, page * PER).map(row).join('')}</ul>${pages > 1 ? `<p class="filters">${page > 1 ? `<a href="${qs(page - 1)}">नए वाले</a>` : ''}<span>Page ${page} / ${pages}</span>${page < pages ? `<a href="${qs(page + 1)}">पुराने वाले</a>` : ''}</p>` : ''}
<form id="del" method="post" action="/admin/orders-delete" class="del">${hid}<button type="button" class="lnk" id="allsel" hidden>इस page के सभी चुनें</button><details><summary class="btn small ghost">चुने हुए हटाएँ</summary><p>हटाए हुए order वापस नहीं आएँगे।</p><button class="btn small">हाँ, हमेशा के लिए हटाएँ</button></details></form>` : '<p>यहाँ अभी कोई order नहीं है।</p>'}
<p class="dim">पूरे या रद्द हुए order 90 दिन बाद अपने आप हट जाते हैं। ग्राहक पहले हटवाना चाहे तो उसे चुनकर हटा दें।</p>`);
}
module.exports = { loginPage, setupPage, adminPage, ordersPage };
