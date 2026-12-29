'use strict';
// Telegram चुनने पर ही चलता है: TELEGRAM_BOT_TOKEN और TELEGRAM_CHAT_ID server की environment में डालें।
const configured = (env = process.env) => !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
async function send(text, env, fetchFn) {
  const { TELEGRAM_BOT_TOKEN: t, TELEGRAM_CHAT_ID: c } = env; if (!t || !c) return false;
  for (let i = 0; i < 3; i++) {
    try { const r = await fetchFn(`https://api.telegram.org/bot${t}/sendMessage`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: c, text, disable_web_page_preview: true }) }); if (r.ok) return true; console.error('[telegram] HTTP', r.status); }
    catch (e) { console.error('[telegram]', e.name); }
  }
  return false;
}
function notify(report, pending, other = 0, env = process.env, fetchFn = fetch) {
  const bad = report.filter(r => !r.ok), text = ['CK Website: भर्ती की आज की जाँच हो गई।',
    pending.length ? `मंज़ूरी के लिए ${pending.length} नई:\n` + pending.slice(0, 10).map(j => '- ' + j.title.slice(0, 120)).join('\n') : 'कोई नई भर्ती नहीं मिली।',
    other ? `दूसरी सूचनाएँ (result, सुधार): ${other}` : '', bad.length ? 'जाँच नहीं हो पाई: ' + bad.map(r => r.name).join(', ') + '. इन्हें खुद खोलकर देखें।' : '', 'https://ckonlinecenter.com/admin'].filter(Boolean).join('\n\n');
  return send(text, env, fetchFn);
}
// ग्राहक का नाम और number Telegram पर नहीं भेजते, सिर्फ़ order number, काम और जिला
const notifyOrders = (list, env = process.env, fetchFn = fetch) => send(`CK Website: ${list.length} नया order\n` + list.slice(0, 15).map(o => `- ${o.id}: ${o.name}, ${o.district}`).join('\n') + (list.length > 15 ? `\nऔर ${list.length - 15}` : '') + '\n\nhttps://ckonlinecenter.com/admin/orders', env, fetchFn);
module.exports = { notify, notifyOrders, configured };
