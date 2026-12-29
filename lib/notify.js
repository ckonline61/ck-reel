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
function notify(report, pending, other = 0, env = process.env, fetchFn = fetch, wait) {
  const bad = report.filter(r => !r.ok), text = ['CK Website: भर्ती की आज की जाँच हो गई।',
    pending.length ? `मंज़ूरी के लिए ${pending.length} नई:\n` + pending.slice(0, 10).map(j => '- ' + j.title.slice(0, 120)).join('\n') : 'कोई नई भर्ती नहीं मिली।',
    other ? `दूसरी सूचनाएँ (result, सुधार): ${other}` : '', bad.length ? 'जाँच नहीं हो पाई: ' + bad.map(r => r.name).join(', ') + '. इन्हें खुद खोलकर देखें।' : '', 'https://ckonlinecenter.com/admin'].filter(Boolean).join('\n\n');
  return send(text, env, fetchFn, wait);
}
// ग्राहक का नाम और number Telegram पर नहीं भेजते, सिर्फ़ order number, काम और जिला
const notifyOrders = (list, env = process.env, fetchFn = fetch, wait) => send(`CK Website: ${list.length} नया order\n` + list.slice(0, 15).map(o => `- ${o.id}: ${o.name}, ${o.district}`).join('\n') + (list.length > 15 ? `\nऔर ${list.length - 15}` : '') + '\n\nhttps://ckonlinecenter.com/admin/orders', env, fetchFn, wait);
module.exports = { notify, notifyOrders, configured };
