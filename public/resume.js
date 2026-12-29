// Resume पूरी तरह browser में बनता है। इस file से server पर कुछ नहीं जाता।
(function () {
  var $ = function (i) { return document.getElementById(i); }, form = $('rform'); if (!form) return;
  var W = 1654, H = 2339, M = 130, KEY = 'ckresume', photo = null, timer, busy = false;
  var T = {
    en: { obj: 'Career Objective', edu: 'Education', exp: 'Work Experience', skills: 'Skills', langs: 'Languages', per: 'Personal Details', father: "Father's name", dob: 'Date of birth', addr: 'Address', dec: 'Declaration', decT: 'I declare that the information given above is true to the best of my knowledge.', place: 'Place', date: 'Date', sign: 'Signature', cols: ['Course', 'School / Board / University', 'Year', 'Marks'], name: 'Your Name', sample: 'To work in a responsible position where I can use my skills, learn new things and grow with the organisation.' },
    hi: { obj: 'नौकरी का मकसद', edu: 'पढ़ाई', exp: 'काम का अनुभव', skills: 'योग्यता और हुनर', langs: 'भाषाएँ', per: 'निजी जानकारी', father: 'पिता का नाम', dob: 'जन्म तारीख', addr: 'पता', dec: 'घोषणा', decT: 'मैं घोषणा करता/करती हूँ कि ऊपर दी गई जानकारी मेरी जानकारी के अनुसार सही है।', place: 'स्थान', date: 'दिनांक', sign: 'हस्ताक्षर', cols: ['कक्षा / course', 'School / board / university', 'साल', 'अंक'], name: 'आपका नाम', sample: 'ऐसी जगह काम करना जहाँ मैं मेहनत और ईमानदारी से अपना हुनर काम में ला सकूँ और नया सीख सकूँ।' }
  };
  var HI = { 'Hindi typing': 'हिंदी typing', 'English typing': 'English typing', 'Internet & Email': 'Internet और email', Driving: 'गाड़ी चलाना', 'Customer handling': 'ग्राहक से बातचीत', 'Team work': 'टीम में काम', Hindi: 'हिंदी', English: 'अंग्रेज़ी', Chhattisgarhi: 'छत्तीसगढ़ी' };
  var FE = [['course', 'कक्षा या course', 'जैसे: 12th (Science)', 50], ['board', 'School, board या university', 'जैसे: CGBSE', 80], ['year', 'साल', 'जैसे: 2024', 12], ['marks', 'अंक या %', 'जैसे: 72%', 15]];
  var FX = [['post', 'काम या पद', 'जैसे: Computer Operator', 60], ['org', 'दुकान या company', 'जैसे: ABC Traders, Raipur', 80], ['time', 'कब से कब तक', 'जैसे: 2023 से 2025', 40], ['work', 'क्या काम किया', 'एक लाइन में', 160]];
  function el(t, a, p) { var e = document.createElement(t); for (var k in a) if (k === 'text') e.textContent = a[k]; else e.setAttribute(k, a[k]); if (p) p.append(e); return e; }
  var uid = 0;
  function addRow(box, F, v) {
    if (box.children.length >= 6) return;
    var d = el('div', { class: 'rrow' }, box);
    F.forEach(function (f) { var id = 'q' + (++uid), w = el('div', {}, d); el('label', { for: id, text: f[1] }, w); var i = el('input', { id: id, 'data-f': f[0], placeholder: f[2], maxlength: f[3] }, w); i.value = (v && v[f[0]]) || ''; });
    el('button', { type: 'button', class: 'lnk', text: 'यह हटाएँ' }, d).addEventListener('click', function () { d.remove(); change(); });
  }
  function rows(box) { return [].map.call(box.children, function (d) { var o = {}; d.querySelectorAll('[data-f]').forEach(function (i) { o[i.dataset.f] = i.value.trim(); }); return o; }); }
  var full = function (l) { return l.filter(function (o) { return Object.keys(o).some(function (k) { return o[k]; }); }); };
  function read() {
    var o = { lang: form.lang.value };
    form.querySelectorAll('[data-r]').forEach(function (i) { o[i.dataset.r] = i.value.trim(); });
    form.querySelectorAll('[data-c]').forEach(function (b) { o[b.dataset.c] = [].filter.call(b.querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; }); });
    o.edu = rows($('edu')); o.exp = rows($('exp')); return o;
  }
  function fill(o) {
    form.lang.value = o.lang || 'en';
    form.querySelectorAll('[data-r]').forEach(function (i) { i.value = o[i.dataset.r] || ''; });
    form.querySelectorAll('[data-c]').forEach(function (b) { b.querySelectorAll('input').forEach(function (i) { i.checked = (o[b.dataset.c] || []).indexOf(i.value) > -1; }); });
    $('edu').textContent = ''; $('exp').textContent = '';
    (o.edu && o.edu.length ? o.edu : [{}, {}]).forEach(function (v) { addRow($('edu'), FE, v); }); (o.exp || []).forEach(function (v) { addRow($('exp'), FX, v); });
  }
  /* ---------- A4 page बनाना ---------- */
  // एक page में न आए तो अक्षर थोड़े छोटे; फिर भी न आए तो सामान्य size में दो page
  function draw(o, S) { var p = 0; [1, 0.93, 0.86, 0.8].some(function (z) { if (paint(o, z, 0).length === 1) { p = z; return true; } }); return paint(o, p || 1, S); }
  // S = 0: सिर्फ़ नाप, कोई बड़ी तस्वीर नहीं बनती, ताकि कम memory वाले phone पर भी चले
  var tiny = document.createElement('canvas'); tiny.width = tiny.height = 1;
  function paint(o, Z, S) {
    var t = T[o.lang] || T.en, pages = [], c, y, hi = function (x) { return o.lang === 'hi' && HI[x] || x; };
    function page() { var k = S ? document.createElement('canvas') : tiny; if (S) { k.width = Math.round(W * S); k.height = Math.round(H * S); } c = k.getContext('2d'); if (!c) throw new Error('canvas'); if (S) c.scale(S, S); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.textBaseline = 'alphabetic'; pages.push(k); y = Z < 1 ? 100 : M; }
    function font(px, w) { c.font = (w || 400) + ' ' + px * Z + 'px Anek, "Noto Sans Devanagari", sans-serif'; }
    function wrap(s, w) {
      var out = [], cur = '';
      String(s).split(/\s+/).filter(Boolean).forEach(function (x) {
        if (c.measureText(cur ? cur + ' ' + x : x).width <= w) { cur = cur ? cur + ' ' + x : x; return; }
        if (cur) out.push(cur); cur = '';
        var g = window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter('hi').segment(x), function (q) { return q.segment; }) : Array.from(x);
        g.forEach(function (q) { if (cur && c.measureText(cur + q).width > w) { out.push(cur); cur = ''; } cur += q; });
      });
      if (cur) out.push(cur); return out;
    }
    function need(h) { if (y + h * Z > H - (Z < 1 ? 90 : M)) page(); }
    function text(s, px, w, col, x, width, lh) { font(px, w); wrap(s, width || W - 2 * M).forEach(function (l) { need(px * (lh || 1.45)); font(px, w); c.fillStyle = col || '#13212C'; c.fillText(l, x || M, y + px * Z); y += px * Z * (lh || 1.45); }); }
    function head(s) { need(170); y += 34 * Z; font(38, 700); c.fillStyle = '#0D3B5C'; c.fillText(s, M, y + 38 * Z); y += 56 * Z; c.fillRect(M, y, W - 2 * M, 4); y += 18 * Z; }
    page();
    var pw = photo ? 290 : 0, ph = 360, tw = W - 2 * M - (pw ? pw + 50 : 0), top = y;
    if (photo) { var r = Math.max(pw / photo.width, ph / photo.height), sw = pw / r, sh = ph / r; c.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 3, sw, sh, W - M - pw, y, pw, ph); c.strokeStyle = '#C6D3DC'; c.lineWidth = 3; c.strokeRect(W - M - pw, y, pw, ph); }
    text(o.name || t.name, 78, 700, '#0D3B5C', M, tw, 1.25); y += 14;
    [o.phone, o.email, o.addr].filter(Boolean).forEach(function (x) { text(x, 34, 400, '#33475A', M, tw, 1.4); });
    if (photo) y = Math.max(y, top + ph + 10);
    if (o.obj) { head(t.obj); text(o.obj, 34); }
    var ed = full(o.edu || []);
    if (ed.length) {
      head(t.edu); var X = [M, M + 400, M + 1000, M + 1190], Wd = [380, 580, 170, W - 2 * M - 1190];
      var line = function (cells, w, col) { font(32, w); var ls = cells.map(function (s, i) { return wrap(s || '', Wd[i]); }), n = Math.max.apply(null, ls.map(function (l) { return l.length; })) || 1, h = n * 44 + 22; need(h); h *= Z; font(32, w); c.fillStyle = col; ls.forEach(function (l, i) { l.forEach(function (s, k) { c.fillText(s, X[i], y + (38 + k * 44) * Z); }); }); y += h; c.fillStyle = '#C6D3DC'; c.fillRect(M, y - 4, W - 2 * M, 2); };
      line(t.cols, 650, '#33475A'); ed.forEach(function (e) { line([e.course, e.board, e.year, e.marks], 400, '#13212C'); });
    }
    var ex = full(o.exp || []);
    if (ex.length) { head(t.exp); ex.forEach(function (e) { need(120); text([e.post, e.org].filter(Boolean).join(', ') || e.time || e.work, 35, 650); if (e.time && (e.post || e.org)) text(e.time, 31, 400, '#4A5D6B'); if (e.work && (e.post || e.org || e.time)) text(e.work, 33); y += 14; }); }
    var sk = (o.skills || []).map(hi).concat((o.more || '').split(/[,،\n]/).map(function (x) { return x.trim(); }).filter(Boolean));
    if (sk.length) { head(t.skills); text(sk.join(', '), 34); }
    if ((o.langs || []).length) { head(t.langs); text(o.langs.map(hi).join(', '), 34); }
    var pr = [[t.father, o.father], [t.dob, o.dob]].filter(function (x) { return x[1]; });
    if (pr.length) { head(t.per); pr.forEach(function (x) { text(x[0] + ': ' + x[1], 34); }); }
    head(t.dec); need(230); text(t.decT, 32); y += 50 * Z; font(32); c.fillStyle = '#13212C'; c.fillText(t.place + ': ____________', M, y + 32 * Z); c.fillText(t.date + ': ____________', M, y + 92 * Z);
    var sg = t.sign + ': __________________'; c.fillText(sg, W - M - c.measureText(sg).width, y + 92 * Z);
    return pages;
  }
  /* ---------- PDF: हर page एक JPEG ---------- */
  function jpg(k) { return new Promise(function (ok, no) { k.toBlob(function (b) { b ? b.arrayBuffer().then(function (a) { ok(new Uint8Array(a)); }, no) : no(new Error('image')); }, 'image/jpeg', 0.92); }); }
  function build(pages) {
    return Promise.all(pages.map(jpg)).then(function (im) {
      var out = [], len = 0, off = [], enc = new TextEncoder(), n = im.length;
      var put = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); len += b.length; };
      var obj = function (i, s) { off[i] = len; put(i + ' 0 obj\n' + s + '\nendobj\n'); };
      put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
      obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, '<</Type/Pages/Count ' + n + '/Kids[' + im.map(function (_, i) { return (3 + i * 3) + ' 0 R'; }).join(' ') + ']>>');
      im.forEach(function (b, i) {
        var p = 3 + i * 3, s = 'q 595 0 0 842 0 0 cm /I Do Q';
        obj(p, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ' + (p + 1) + ' 0 R/Resources<</XObject<</I ' + (p + 2) + ' 0 R>>>>>>'); obj(p + 1, '<</Length ' + s.length + '>>stream\n' + s + '\nendstream');
        off[p + 2] = len; put((p + 2) + ' 0 obj\n<</Type/XObject/Subtype/Image/Width ' + W + '/Height ' + H + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + b.length + '>>stream\n'); put(b); put('\nendstream\nendobj\n');
      });
      var x = len, N = 3 + n * 3; put('xref\n0 ' + N + '\n0000000000 65535 f \n'); for (var i = 1; i < N; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
      put('trailer\n<</Size ' + N + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF');
      return new Blob(out, { type: 'application/pdf' });
    });
  }
  var ready = document.fonts && document.fonts.load ? Promise.race([Promise.all(['400', '650', '700'].map(function (w) { return document.fonts.load(w + ' 30px Anek', 'अA'); })), new Promise(function (r) { setTimeout(r, 6000); })]).catch(function () {}) : Promise.resolve();
  function show() { ready.then(function () { var v = $('view'); free([].slice.call(v.children)); v.textContent = ''; draw(read(), 0.5).forEach(function (k) { v.append(k); }); }).catch(function () { err('नमूना नहीं दिख पाया। दूसरे tab बंद करके या Chrome में खोलकर देखें।'); }); }
  function free(l) { l.forEach(function (k) { k.width = k.height = 0; }); }
  function save() { try { var o = read(); o.photo = !!photo; sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  function change() { $('rerr').hidden = true; $('rok').textContent = ''; clearTimeout(timer); timer = setTimeout(function () { save(); show(); }, 300); }
  function err(m) { $('rerr').textContent = m; $('rerr').hidden = false; }
  // 12 अंक का आधार पकड़ना; mobile number (+91...) और तीन साल (2022 2023 2024) उसमें नहीं गिने जाते
  function hasId(o) {
    var t = JSON.stringify(Object.assign({}, o, { phone: '' })).replace(/[०-९]/g, function (c) { return c.charCodeAt(0) - 0x966; }), m = t.match(/(?:^|[^\d+])[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g) || [];
    return m.some(function (x) { return !/^91[6-9]/.test(x.replace(/\D/g, '')) && !/(?:19|20)\d\d[\s-](?:19|20)\d\d[\s-](?:19|20)\d\d$/.test(x); });
  }
  function make(done) {
    var o = read(); if (busy) return;
    if (!o.name) { err('पहले अपना नाम लिखें।'); $('r-name').focus(); return; }
    if (hasId(o)) { err('Resume में आधार number न लिखें। उसे हटाकर फिर कोशिश करें।'); return; }
    busy = true; save();
    ready.then(function () { var p = draw(o, 1); return build(p).then(function (b) { free(p); return b; }); }).then(function (b) { var n = 'Resume-' + (o.name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'CK') + '.pdf'; return done(b, n); }).catch(function (e) { if (e && e.name !== 'AbortError') err('PDF नहीं बन पाई। Page को Chrome में खोलकर फिर कोशिश करें।'); }).then(function () { busy = false; });
  }
  $('pdf').addEventListener('click', function () { make(function (b, n) { var u = URL.createObjectURL(b), a = el('a', { href: u, download: n }, document.body); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); $('rok').textContent = 'PDF बन गई। Phone के Downloads में "' + n + '" देखें। वहाँ न मिले तो यह page Chrome में खोलकर फिर बनाएँ।'; }); });
  try { if (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] })) $('share').hidden = false; } catch (e) {}
  $('share').addEventListener('click', function () { make(function (b, n) { return navigator.share({ files: [new File([b], n, { type: 'application/pdf' })] }); }); });
  $('addedu').addEventListener('click', function () { addRow($('edu'), FE); }); $('addexp').addEventListener('click', function () { addRow($('exp'), FX); });
  $('objfill').addEventListener('click', function () { $('r-obj').value = T[form.lang.value].sample; change(); });
  $('wipe').addEventListener('click', function () { photo = null; $('r-photo').value = ''; $('nophoto').hidden = true; try { sessionStorage.removeItem(KEY); } catch (e) {} fill({}); change(); });
  $('nophoto').addEventListener('click', function () { photo = null; $('r-photo').value = ''; $('nophoto').hidden = true; change(); });
  $('r-photo').addEventListener('change', function () { var f = this.files[0]; if (!f) return; var bad = function () { change(); err('यह फोटो नहीं खुली। JPG या PNG फोटो चुनें।'); }, r = new FileReader(), im = new Image();
    // बड़ी फोटो को तुरंत छोटी कर देते हैं
    im.onload = function () { try { var z = Math.min(1, 900 / Math.max(im.width, im.height)), k = document.createElement('canvas'); k.width = Math.max(1, Math.round(im.width * z)); k.height = Math.max(1, Math.round(im.height * z)); k.getContext('2d').drawImage(im, 0, 0, k.width, k.height); photo = k; $('nophoto').hidden = false; change(); } catch (e) { bad(); } };
    im.onerror = r.onerror = bad; r.onload = function () { im.src = r.result; }; r.readAsDataURL(f); });
  form.addEventListener('input', change); form.addEventListener('submit', function (e) { e.preventDefault(); });
  var old = {}; try { old = JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  fill(old); show(); if (old.photo) err('Page दोबारा खुला है, इसलिए फोटो फिर से चुनें। बाकी जानकारी बची हुई है।');
})();
