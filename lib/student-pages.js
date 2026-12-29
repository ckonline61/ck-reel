'use strict';
const { layout, wa, tel, icon, crumbs, faqLd, faqs } = require('./pages'), D = require('./districts'), S = require('./site'), U = require('./subs'), { esc, hiDate } = require('./util');
const RFAQ = [
  ['क्या यह resume सच में मुफ़्त है?', 'हाँ। कोई login नहीं, कोई पैसा नहीं और PDF पर कोई watermark नहीं।'],
  ['मेरी जानकारी कहाँ जाती है?', 'Resume आपके phone या computer में ही बनता है। नाम, फोटो या पढ़ाई हमारे server पर नहीं भेजी जाती। Browser बंद करने पर लिखा हुआ मिट जाता है, इसलिए PDF save कर लें।'],
  ['PDF download नहीं हो रही, क्या करूँ?', 'Page WhatsApp, Facebook या Instagram के अंदर खुला हो तो download रुक सकता है। ऊपर के तीन बिंदु दबाकर Chrome में खोलें।'],
  ['Resume में क्या न लिखें?', 'आधार number, PAN number या bank की जानकारी resume में न लिखें। नौकरी देने वाले को शुरू में इनकी ज़रूरत नहीं होती।'],
];
const row = (n, l, a = '') => `<label for="r-${n}">${l}</label><input id="r-${n}" data-r="${n}" ${a}>`;
const checks = (n, list) => `<div class="cks" data-c="${n}">${list.map(x => `<label><input type="checkbox" value="${esc(x)}"><span>${esc(x)}</span></label>`).join('')}</div>`;
const resumePage = () => layout({ dock: false, path: '/resume', title: 'Free Resume Maker: हिंदी और English में Resume बनाएँ, PDF Download | CK Online Center', desc: 'Mobile से 5 मिनट में मुफ़्त resume या biodata बनाएँ और PDF download करें। Login नहीं, watermark नहीं, और जानकारी आपके phone में ही रहती है।', head: `<script src="/resume.js?v=5" defer></script>` + crumbs(['Home', '/'], ['Resume', '/resume']) + faqLd(RFAQ), body: `
<section class="phead slim"><div class="wrap"><h1>मुफ़्त resume बनाइए</h1><p class="lead">जानकारी भरिए, resume साथ-साथ बनता जाएगा। PDF आपके phone में ही बनती है, हमारे पास नहीं आती।</p></div></section>
<section class="band"><div class="wrap rgrid"><noscript><p class="msg bad">Resume बनाने के लिए browser में JavaScript चालू होना चाहिए।</p></noscript>
<form id="rform" class="oform" autocomplete="on"><fieldset><legend>Resume की भाषा</legend><div class="cks two2"><label><input type="radio" name="lang" value="en" checked><span>English</span></label><label><input type="radio" name="lang" value="hi"><span>हिंदी</span></label></div><p class="hint">Company की नौकरी के लिए English में भरना अच्छा रहता है।</p></fieldset>
<fieldset><legend>आपका परिचय</legend>${row('name', 'पूरा नाम', 'maxlength="60" autocomplete="name"')}${row('phone', 'Mobile number', 'maxlength="20" type="tel" autocomplete="tel"')}${row('email', 'Email (अगर हो)', 'maxlength="80" type="email" autocomplete="email"')}${row('addr', 'पता: गाँव या शहर, जिला', 'maxlength="120"')}${row('father', 'पिता का नाम (ज़रूरी नहीं)', 'maxlength="60"')}${row('dob', 'जन्म तारीख (ज़रूरी नहीं)', 'maxlength="20" placeholder="15/08/2004"')}
<label for="r-photo">फोटो (ज़रूरी नहीं)</label><input type="file" id="r-photo" accept="image/*"><button type="button" class="lnk" id="nophoto" hidden>फोटो हटाएँ</button></fieldset>
<fieldset><legend>किस तरह का काम चाहिए</legend><label for="r-obj">नौकरी का मकसद, 1-2 लाइन</label><textarea id="r-obj" data-r="obj" rows="3" maxlength="300"></textarea><p class="hint"><button type="button" class="lnk" id="objfill">नमूना लिख दें</button></p></fieldset>
<fieldset><legend>पढ़ाई</legend><div id="edu"></div><button type="button" class="btn small ghost" id="addedu">पढ़ाई जोड़ें</button></fieldset>
<fieldset><legend>काम का अनुभव (न हो तो खाली छोड़ें)</legend><div id="exp"></div><button type="button" class="btn small ghost" id="addexp">अनुभव जोड़ें</button></fieldset>
<fieldset><legend>क्या-क्या आता है</legend>${checks('skills', ['MS Word', 'MS Excel', 'Hindi typing', 'English typing', 'Tally', 'Internet & Email', 'Driving', 'Customer handling', 'Team work'])}<label for="r-more">और कुछ (comma लगाकर)</label><input id="r-more" data-r="more" maxlength="200" placeholder="जैसे: Welding, Photoshop"></fieldset>
<fieldset><legend>भाषाएँ</legend>${checks('langs', ['Hindi', 'English', 'Chhattisgarhi'])}</fieldset>
<button type="button" class="lnk" id="wipe">सब मिटाकर नया शुरू करें</button></form>
<div class="rside"><div class="rview" id="view" aria-label="Resume का नमूना"></div><p class="msg bad" id="rerr" role="alert" hidden></p><button type="button" class="btn wide" id="pdf">PDF download करें</button><button type="button" class="btn wide ghost" id="share" hidden>PDF WhatsApp या email पर भेजें</button><p class="dim" id="rok" role="status"></p>
<div class="kbox"><h2>भर्ती निकले तो खबर चाहिए?</h2><p>आपकी पढ़ाई और उम्र से मिलती सरकारी भर्ती की खबर Telegram पर, मुफ़्त।</p><a class="btn ghost" href="/khabar">भर्ती की खबर चालू करें</a></div></div></div></section>
<section class="band tint"><div class="wrap split"><h2>Resume: आम सवाल</h2>${faqs(RFAQ)}</div></section>` });

const opt = (list, sel) => list.map(([v, t]) => `<option value="${v}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
const eduOpt = sel => opt(['8', '10', '12', 'grad', 'pg'].map(k => [k, U.EDU[k][0]]), sel);
const distOpt = sel => D.divisions.map(([n, l]) => `<optgroup label="${n}">${opt(l.map(x => [x, x]), sel)}</optgroup>`).join('');
function khabarPage(v = {}, err = '', on = true) {
  const Y = U.thisYear(), years = Array.from({ length: 48 }, (_, i) => [Y - 18 - i, Y - 18 - i]);
  return layout({ dock: false, path: '/khabar', title: 'CG भर्ती Alert Telegram पर: पढ़ाई और उम्र के हिसाब से | CK Online Center', desc: 'छत्तीसगढ़ की सरकारी भर्ती की खबर आपकी पढ़ाई और उम्र के हिसाब से Telegram पर, मुफ़्त। जब चाहें बंद करें।', head: crumbs(['Home', '/'], ['भर्ती की खबर', '/khabar']), body: `
<section class="phead slim"><div class="wrap"><h1>भर्ती की खबर Telegram पर</h1><p class="lead">जो भर्ती आपकी पढ़ाई और उम्र से मिलती है, सिर्फ़ उसकी खबर। मुफ़्त है।</p></div></section>
<section class="band"><div class="wrap split wide">${on ? `<form class="oform" method="post" action="/khabar" id="kform">${err ? `<p class="msg bad" role="alert">${esc(err)}</p>` : ''}
<label for="name">आपका नाम</label><input id="name" name="name" maxlength="60" autocomplete="name" value="${esc(v.name)}" required>
<label for="phone">Mobile number</label><input id="phone" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" value="${esc(v.rawPhone || v.phone)}" required>
<label for="district">जिला</label><select id="district" name="district" required><option value="">जिला चुनें</option>${distOpt(v.district)}<option${v.district === D.OTHER ? ' selected' : ''}>${D.OTHER}</option></select>
<label for="edu">सबसे ऊँची पढ़ाई जो पूरी हो चुकी है</label><select id="edu" name="edu" required><option value="">चुनें</option>${eduOpt(v.edu)}</select>
<fieldset><legend>इनमें से कुछ किया है?</legend><div class="cks">${Object.entries(U.EX).map(([k, t]) => `<label><input type="checkbox" name="x" value="${k}"${v.ex?.includes(k) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>
<label for="year">जन्म का साल</label><select id="year" name="year" required><option value="">साल चुनें</option>${opt(years, v.year)}</select>
<label class="agree"><input type="checkbox" name="ok" value="1" required><span>मैं 18 साल या उससे बड़ा/बड़ी हूँ। भर्ती की खबर भेजने और भर्ती के बारे में मुझसे संपर्क करने के लिए CK Online Center मेरी यह जानकारी रख सकता है। <a href="/privacy">Privacy</a></span></label>
<div class="hp" aria-hidden="true"><label>इसे खाली छोड़ें<input name="website" tabindex="-1" autocomplete="off"></label></div>
<button class="btn wide">आगे बढ़ें</button></form>` : `<div class="empty"><p>भर्ती की खबर वाली सेवा जल्द चालू होगी। तब तक चालू भर्तियाँ website पर देखें।</p><a class="btn ghost" href="/bharti">चालू भर्तियाँ देखें</a></div>`}
<div class="side"><h2>कैसे काम करता है</h2><ul class="ticks"><li>यह फॉर्म एक बार भरें।</li><li>अगले page पर Telegram का button दबाकर Start करें।</li><li>आपके जिले और पूरे राज्य की भर्ती देखी जाती है। Computer सरकारी PDF पढ़कर आपकी पढ़ाई और उम्र से मिलाता है।</li><li>मिलने पर पद, योग्यता, आखिरी तारीख और official link के साथ message आता है।</li><li>फॉर्म खुद भरें या हमसे भरवाएँ, आपकी मर्ज़ी।</li></ul><h3>बंद करना हो</h3><p>Telegram पर /stop भेजें। खबर बंद हो जाएगी और आपकी जानकारी हट जाएगी।</p><h3>Telegram नहीं है?</h3><p>Play Store से Telegram app लगा लें, या <a href="/bharti">चालू भर्तियाँ</a> यहीं देखते रहें।</p></div></div></section>` });
}
function subView(s) {
  const link = `https://t.me/${U.BOT}?start=${s.key}`;
  return layout({ dock: false, noindex: true, path: '/khabar', title: 'भर्ती की खबर | CK Online Center', desc: '', body: `<section class="phead slim"><div class="wrap"><h1>${s.chat ? 'खबर चालू है' : 'बस एक कदम बाकी है'}</h1><p class="lead">${s.chat ? `${esc(s.name)}, मिलती हुई भर्ती आएगी तो Telegram पर message आएगा।` : `${esc(s.name)}, Telegram खोलकर नीचे वाला Start button दबाएँ। इसके बिना खबर नहीं आएगी।`}</p></div></section>
<section class="band"><div class="wrap split wide"><div>${s.chat ? `<a class="btn" href="/bharti">चालू भर्तियाँ देखें</a>` : `<a class="btn wide" href="${link}" rel="noopener">Telegram खोलें और Start दबाएँ</a><p class="dim">Start दबाने के बाद Telegram पर "भर्ती की खबर चालू हो गई" लिखा आएगा। न आए तो यह button फिर दबाएँ।</p>`}</div>
<div class="side"><h2>आपने यह लिखा है</h2><p>${esc(s.district)}, ${esc([U.EDU[s.edu][0], ...s.ex.map(x => U.EX[x])].join(', '))}, जन्म का साल ${s.year}</p><p><a href="/khabar">गलत है तो फॉर्म दोबारा भरें</a></p><form method="post" action="/khabar-hatao"><input type="hidden" name="id" value="${s.id}"><input type="hidden" name="k" value="${s.key}"><button class="lnk">मेरी जानकारी हटा दें</button></form></div></div></section>` });
}
const goneView = () => layout({ dock: false, noindex: true, path: '/khabar', title: 'जानकारी हटा दी गई | CK Online Center', desc: '', body: `<section class="phead tall"><div class="wrap"><h1>आपकी जानकारी हटा दी गई</h1><p class="lead">अब भर्ती की खबर नहीं आएगी।</p><div class="acts"><a class="btn" href="/bharti">चालू भर्तियाँ देखें</a></div></div></section>` });
const failView = () => layout({ dock: false, noindex: true, path: '/khabar', title: 'भर्ती की खबर | CK Online Center', desc: '', body: `<section class="phead tall"><div class="wrap"><h1>अभी दर्ज नहीं हो पाया</h1><p class="lead">थोड़ी देर बाद फिर कोशिश करें, या WhatsApp पर बता दें।</p><div class="acts"><a class="btn" href="${wa('नमस्ते, मुझे भर्ती की खबर Telegram पर चाहिए।')}">${icon.wa}WhatsApp करें</a><a class="btn line" href="/khabar">फिर कोशिश करें</a></div></div></section>` });
module.exports = { resumePage, khabarPage, subView, goneView, failView, eduOpt, distOpt, opt };
