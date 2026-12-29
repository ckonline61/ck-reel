'use strict';
// खबर दो में से एक रास्ते से जाती है, जो server की environment में हो:
// 1. ALERT_WEBHOOK: n8n का webhook, जो Telegram पर भेजता है (token n8n में ही रहता है)
// 2. TELEGRAM_BOT_TOKEN और TELEGRAM_CHAT_ID: सीधे Telegram
const configured = (env = process.env) => !!(/^https:\/\//.test(env.ALERT_WEBHOOK || '') || (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID));
async function send(text, env, fetchFn, wait = 3000) {
  if (!configured(env)) return false;
  const hook = /^https:\/\//.test(env.ALERT_WEBHOOK || '');
  const url = hook ? env.ALERT_WEBHOOK : `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const body = JSON.stringify(hook ? { text } : { chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true });
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, wait * i));
    try {
      const r = await fetchFn(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body });
      // n8n का 200 काफ़ी नहीं: Telegram का message_id वापस आए, तभी "पहुँचा" मानते हैं
      const t = await r.text(); if (r.ok && (!hook || /"message_id"\s*:\s*\d+/.test(t))) return true;
      console.error('[खबर] नहीं पहुँची: HTTP', r.status);
    } catch (e) { console.error('[खबर] नहीं पहुँची:', e.name); }
  }
  return false;
}
// मालिक को दिन में दो बार सार: क्या अपने आप जुड़ा, क्या नहीं पढ़ा गया, कौन सी site बंद है
function notify(g, env = process.env, fetchFn = fetch, wait) {
  const text = [`CK Website: भर्ती का सार${g.when ? ', ' + g.when : ''}`,
    g.list.length ? `${g.list.length} नई भर्ती website पर अपने आप आई:\n` + g.list.slice(0, 10).map(j => `- ${cut(j.title, 110)}${j.dist ? ` (${j.dist})` : ''}`).join('\n') + (g.list.length > 10 ? `\nऔर ${g.list.length - 10}` : '') : 'कोई नई भर्ती नहीं आई।',
    g.notes ? `सूची, result और दूसरी सूचनाएँ: ${g.notes}` : '', g.sent ? `छात्रों को ${g.sent} खबर पहुँची।` : '',
    g.unread ? `${g.unread} भर्ती की PDF अभी पढ़ी नहीं गई, इसलिए उनकी खबर छात्रों को नहीं गई।` : '', g.ask ? `${g.ask} भर्ती की खबर छात्रों को अपने आप नहीं गई (योग्यता खास है, या PDF साफ़ नहीं)। चाहें तो admin से खुद भेजें।` : '',
    g.bad.length ? 'ये site नहीं खुलीं: ' + g.bad.slice(0, 12).join(', ') : '', 'https://ckonlinecenter.com/admin'].filter(Boolean).join('\n\n');
  return send(text, env, fetchFn, wait);
}
// मालिक की निजी chat में ग्राहक का नाम, number और बात। लंबी सूची में 8 की पूरी जानकारी और बाकी की गिनती,
// ताकि message n8n की 3500 अक्षर की सीमा में रहे और फ़र्ज़ी orders की बाढ़ Telegram न भर दे।
const cut = (s, n) => { const a = Array.from(s || ''); return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };
const orderText = list => `CK Website: ${list.length} नया order\n\n` + list.slice(0, 8).map(o => [`${o.name}, ${o.district}`, `ग्राहक: ${cut(o.customer, 50)}`, `Mobile: +91${o.phone}`, `WhatsApp: https://wa.me/91${o.phone}`, o.msg && `बात: ${cut(o.msg, 150)}`, `Order: ${o.id}`].filter(Boolean).join('\n')).join('\n\n') + (list.length > 8 ? `\n\nऔर ${list.length - 8} order, नीचे के page पर देखें।` : '') + '\n\nhttps://ckonlinecenter.com/admin/orders';
const notifyOrders = (list, env = process.env, fetchFn = fetch, wait) => send(orderText(list), env, fetchFn, wait);
module.exports = { notify, notifyOrders, orderText, configured };
