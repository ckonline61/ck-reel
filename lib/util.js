'use strict';
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#039': "'" };
const decode = s => String(s ?? '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (ENT[e]) return ENT[e];
  if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return m;
});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const istToday = (t = Date.now()) => new Date(t + 198e5).toISOString().slice(0, 10);
const M = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const hiDate = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? `${+m[3]} ${M[m[2] - 1]} ${m[1]}` : ''; };
const hiTime = t => t ? `${hiDate(istToday(t))}, ${new Date(t + 198e5).toISOString().slice(11, 16)}` : 'अभी तक नहीं';
const validDate = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
module.exports = { esc, decode, istToday, hiDate, hiTime, validDate };
