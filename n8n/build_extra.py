"""Builds the helper workflows:

  ck_reel_errors.json     Error Trigger -> Telegram alert (set as error workflow on the others)
  ck_reel_publish.json    approved reel -> Instagram Reel + Facebook Page Reel (resumable upload)
  ck_reel_topics.json     daily: Claude + web search suggests 3 topics -> Telegram pick -> Generate
  ck_reel_monitor.json    daily report: renderer health, disk, month spend vs budget

IDs of already-imported workflows come from env: ERR_WF, PUB_WF, GEN_WF.
"""
import os

from n8nlib import CLAUDE, META, RCRED, TG, chain, code, http, if_node, link, node, save, tg_send

ERR_WF = os.environ.get("ERR_WF", "")
PUB_WF = os.environ.get("PUB_WF", "")
GEN_WF = os.environ.get("GEN_WF", "")
CHAT_ID = "8603561676"
RENDERER = "http://ck-renderer:8000"
FILE_KEY = os.environ.get("FILE_KEY", "__SET_FILE_KEY__")  # secret for the public reel link (not committed)
PUBLIC = "https://ckreel.ckonline.cloud"
BUDGET = 5  # USD per month for Claude (scripts + topic ideas + web search)

# ------------------------------------------------------------------ errors
nodes = [
    node("Workflow failed", "n8n-nodes-base.errorTrigger", 1, [0, 0], {}),
    code("Alert text", [220, 0], r"""
const e = $json.execution || {}, w = $json.workflow || {}, t = $json.trigger || {};
const msg = (e.error && e.error.message) || (t.error && t.error.message) || 'unknown error';
const lines = ['🚨 गड़बड़ी: ' + (w.name || 'workflow'),
  'Node: ' + (e.lastNodeExecuted || (t.error && t.error.node && t.error.node.name) || '-'),
  'Error: ' + String(msg).slice(0, 800)];
if (e.url) lines.push(e.url);
return [{ json: { text: lines.join('\n') } }];
"""),
    tg_send("Telegram: alert", [440, 0], CHAT_ID, "={{ $json.text }}"),
]
conn = {}
chain(conn, ["Workflow failed", "Alert text", "Telegram: alert"])
save("CK Reel – Errors (Telegram alert)", nodes, conn, "ck_reel_errors.json")

# ------------------------------------------------------------------ publish
PCFG = r"""
const i = $json;
const now = new Date(Date.now() + 5.5 * 3600e3);           // IST clock
let wait = 0;
if (/^\d{1,2}$/.test(String(i.when || ''))) {               // publish at HH:00 IST
  const h = Number(i.when); const t = new Date(now); t.setUTCHours(h, 0, 0, 0);
  if (t <= now) t.setUTCDate(t.getUTCDate() + 1);
  wait = Math.round((t - now) / 1000);
}
const tags = (i.hashtags || []).slice(0, 25).join(' ');
const caption = [i.caption || i.title || '', tags].filter(Boolean).join('\n\n').slice(0, 2150);
return [{ json: {
  job_id: i.job_id, title: i.title || '', caption,
  fb_description: [i.facebook_description || i.caption || i.title || '', tags].filter(Boolean).join('\n\n').slice(0, 2150),
  wait_seconds: wait,
  // ---- editable settings ----
  graph: 'https://graph.facebook.com/v26.0',
  page_id: '173576194212005',  // CK Online Service Mainpur (खाली = token से जुड़ा पहला Page)
  publish_instagram: true,
  publish_facebook: true,
  renderer: 'http://ck-renderer:8000',
  telegram_chat_id: '8603561676',
  video_url: '__PUBLIC__/webhook/ck-reel-file?job=' + i.job_id + '&k=__FILE_KEY__',
}}];
"""

PCFG = PCFG.replace("__PUBLIC__", PUBLIC).replace("__FILE_KEY__", FILE_KEY)

PICK_PAGE = r"""
const c = $('Publish config').first().json;
const pages = $json.data || [];
if (!pages.length) throw new Error('Meta token से कोई Facebook Page नहीं मिला। System user को Page assign करें।');
const p = c.page_id ? pages.find(x => x.id === c.page_id) : pages[0];
if (!p) throw new Error('Page ' + c.page_id + ' token से जुड़ा नहीं है');
const ig = p.instagram_business_account && p.instagram_business_account.id;
if (c.publish_instagram && !ig) throw new Error('Page "' + p.name + '" से कोई Instagram professional account जुड़ा नहीं है');
return [{ json: { page_id: p.id, page_name: p.name, page_token: p.access_token, ig_id: ig || '',
  ig_username: (p.instagram_business_account || {}).username || '' } }];
"""

REEL_SIZE = r"""
// right after download: the reel is on the input item, so its bytes can be read here
const buf = await this.helpers.getBinaryDataBuffer(0, 'reel');
return [{ json: { file_size: buf.length }, binary: $input.first().binary }];
"""

ATTACH = r"""
// carry the downloaded reel + its byte size along with the API response
const r = $('Reel size').first();
return [{ json: { ...$json, file_size: r.json.file_size }, binary: r.binary }];
"""

UPLOAD = r"""
// send the whole file in one request (rupload needs the full body + offset/file_size headers)
const buf = await this.helpers.getBinaryDataBuffer(0, 'reel');
const url = $json.uri || $json.upload_url;
if (!url) throw new Error('Meta ने upload URL नहीं दिया: ' + JSON.stringify($json).slice(0, 300));
const tok = $('Pick page').first().json.page_token;
let res;
try {
  res = await this.helpers.httpRequest({ method: 'POST', url, body: buf, json: false, timeout: 300000,
    headers: { Authorization: 'OAuth ' + tok, offset: '0', file_size: String(buf.length), 'Content-Type': 'application/octet-stream' } });
} catch (e) {
  const body = (e.response && (e.response.body || e.response.data)) || e.description || '';
  throw new Error('Video upload failed: ' + e.message + ' ' + String(typeof body === 'string' ? body : JSON.stringify(body)).slice(0, 500));
}
if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = { raw: res }; } }
return [{ json: { ...res, bytes: buf.length } }];
"""

IG_STATUS = r"""
const s = $json.status_code;
if (s === 'ERROR' || s === 'EXPIRED') throw new Error('Instagram processing failed: ' + ($json.status || s));
if (s !== 'FINISHED' && $runIndex >= 40) throw new Error('Instagram processing 10 मिनट में पूरा नहीं हुआ');
return [{ json: { ready: s === 'FINISHED' ? 'yes' : 'no', status_code: s } }];
"""

REPORT = r"""
const c = $('Publish config').first().json, p = $('Pick page').first().json;
const get = (n, f) => { try { return f($(n).first().json); } catch (e) { return null; } };
const ig = get('IG: permalink', j => j.permalink);
const fbId = get('FB: start', j => j.video_id);
const fbOk = get('FB: finish', j => j.success);
const lines = ['📣 Publish: ' + c.title];
if (c.publish_instagram) lines.push('Instagram: ' + (ig || 'हो गया'));
if (c.publish_facebook) lines.push('Facebook: ' + (fbOk ? 'https://www.facebook.com/reel/' + fbId : 'पता नहीं'));
return [{ json: { text: lines.join('\n'),
  ledger: { kind: 'published', usd: 0, title: c.title, job_id: c.job_id,
            extra: { instagram: ig, facebook_video_id: fbId, page: p.page_name } } } }];
"""

G = "={{ $('Publish config').first().json.graph }}"
PT = "$('Pick page').first().json.page_token"
nodes = [
    node("Approved reel", "n8n-nodes-base.executeWorkflowTrigger", 1.1, [0, 300], {"inputSource": "passthrough"}),
    code("Publish config", [220, 300], PCFG),
    if_node("Scheduled?", [440, 300], "={{ $json.wait_seconds > 0 ? 'yes' : 'no' }}", "equals", "yes"),
    node("Wait till slot", "n8n-nodes-base.wait", 1.1, [660, 200],
         {"resume": "timeInterval", "amount": "={{ $json.wait_seconds }}", "unit": "seconds"},
         webhookId="ck-reel-publish-slot"),
    http("Meta pages", [880, 300], "GET",
         G + "/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}",
         auth="header", cred=META),
    code("Pick page", [1100, 300], PICK_PAGE),
    if_node("Instagram on?", [1540, 300], "={{ $('Publish config').first().json.publish_instagram }}", "equals", "true"),
    # --- Instagram: container -> upload -> wait FINISHED -> publish
    # Instagram steps all use the system-user token (Meta credential, "OAuth <token>")
    http("IG: container", [1760, 200], "POST", G + "/{{ $('Pick page').first().json.ig_id }}/media",
         auth="header", cred=META,
         body="={{ JSON.stringify({ media_type: 'REELS', video_url: $('Publish config').first().json.video_url, share_to_feed: true, "
              "caption: $('Publish config').first().json.caption }) }}"),
    node("IG: wait 15s", "n8n-nodes-base.wait", 1.1, [2420, 200], {"resume": "timeInterval", "amount": 15, "unit": "seconds"},
         webhookId="ck-reel-ig-wait"),
    http("IG: status", [2640, 200], "GET",
         G + "/{{ $('IG: container').first().json.id }}?fields=status_code,status", auth="header", cred=META),
    code("IG: ready?", [2860, 200], IG_STATUS),
    if_node("IG: finished?", [3080, 200], "={{ $json.ready }}", "equals", "yes"),
    http("IG: publish", [3300, 100], "POST", G + "/{{ $('Pick page').first().json.ig_id }}/media_publish",
         auth="header", cred=META, body="={{ JSON.stringify({ creation_id: $('IG: container').first().json.id }) }}",
         retryOnFail=True, maxTries=3, waitBetweenTries=5000),
    http("IG: permalink", [3520, 100], "GET",
         G + "/{{ $json.id }}?fields=permalink", auth="header", cred=META, onError="continueRegularOutput"),
    # --- Facebook Page Reel: start -> upload -> finish
    if_node("Facebook on?", [3740, 300], "={{ $('Publish config').first().json.publish_facebook }}", "equals", "true"),
    http("FB: start", [3960, 200], "POST", G + "/{{ $('Pick page').first().json.page_id }}/video_reels",
         body="={{ JSON.stringify({ upload_phase: 'start', access_token: " + PT + " }) }}"),
    http("FB: upload", [4400, 200], "POST", "={{ $json.upload_url }}",
         headers={"Authorization": "=OAuth {{ " + PT + " }}", "file_url": "={{ $('Publish config').first().json.video_url }}"},
         options={"timeout": 300000}),
    http("FB: finish", [4620, 200], "POST", G + "/{{ $('Pick page').first().json.page_id }}/video_reels",
         body="={{ JSON.stringify({ upload_phase: 'finish', video_state: 'PUBLISHED', video_id: $('FB: start').first().json.video_id, "
              "description: $('Publish config').first().json.fb_description, access_token: " + PT + " }) }}"),
    code("Report", [4840, 300], REPORT),
    http("Log publish", [5060, 300], "POST", "={{ $('Publish config').first().json.renderer }}/ledger", auth="header",
         cred=RCRED, body="={{ JSON.stringify($json.ledger) }}", onError="continueRegularOutput"),
    tg_send("Telegram: published", [5280, 300], "={{ $('Publish config').first().json.telegram_chat_id }}",
            "={{ $('Report').first().json.text }}"),
]
conn = {}
link(conn, "Approved reel", ["Publish config"])
link(conn, "Publish config", ["Scheduled?"])
link(conn, "Scheduled?", ["Wait till slot"], ["Meta pages"])
link(conn, "Wait till slot", ["Meta pages"])
chain(conn, ["Meta pages", "Pick page", "Instagram on?"])
link(conn, "Instagram on?", ["IG: container"], ["Facebook on?"])
chain(conn, ["IG: container", "IG: wait 15s", "IG: status", "IG: ready?", "IG: finished?"])
link(conn, "IG: finished?", ["IG: publish"], ["IG: wait 15s"])
chain(conn, ["IG: publish", "IG: permalink", "Facebook on?"])
link(conn, "Facebook on?", ["FB: start"], ["Report"])
chain(conn, ["FB: start", "FB: upload", "FB: finish", "Report", "Log publish", "Telegram: published"])
save("CK Reel – Publish (Instagram + Facebook)", nodes, conn, "ck_reel_publish.json", ERR_WF)

# ------------------------------------------------------------------ public reel link for Meta
FILECHECK = r"""
const q = $json.query || {};
if (q.k !== '__FILE_KEY__' || !/^[a-f0-9]{12}$/.test(String(q.job || ''))) throw new Error('forbidden');
return [{ json: { job: q.job } }];
""".replace("__FILE_KEY__", FILE_KEY)
nodes = [
    node("Reel link", "n8n-nodes-base.webhook", 2, [0, 300],
         {"httpMethod": "GET", "path": "ck-reel-file", "responseMode": "responseNode", "options": {}},
         webhookId="5b1f3c2e-8d4a-4f0e-9c6b-2a7e1d9f4c3b"),
    code("Check key", [220, 300], FILECHECK),
    http("Get reel", [440, 300], "GET", "=" + RENDERER + "/jobs/{{ $json.job }}/files/reel.mp4", auth="header", cred=RCRED,
         options={"response": {"response": {"responseFormat": "file", "outputPropertyName": "data"}}}),
    node("Send video", "n8n-nodes-base.respondToWebhook", 1.1, [660, 300], {
        "respondWith": "binary", "inputDataFieldName": "data",
        "options": {"responseHeaders": {"entries": [{"name": "Content-Type", "value": "video/mp4"}]}}}),
]
conn = {}
chain(conn, ["Reel link", "Check key", "Get reel", "Send video"])
save("CK Reel – Reel link (for Meta)", nodes, conn, "ck_reel_file.json", ERR_WF)

# ------------------------------------------------------------------ Telegram bot: "reel ..." / "script ..."
TPARSE_MSG = r"""
const m = $json.message || {};
const chat = String((m.chat || {}).id || '');
const text = String(m.text || '').trim();
const HELP = [
  'नई reel बनवाने के दो तरीके:',
  '',
  '1️⃣ सिर्फ़ topic (Claude script लिखेगा):',
  'reel PAN कार्ड correction',
  'हमारे सेंटर पर PAN कार्ड correction होता है   ← (optional) नीचे की lines = पक्की जानकारी',
  '',
  '2️⃣ पूरी script (उसी के शब्दों से reel):',
  'script',
  'क्या आपका PAN कार्ड खो गया है? ...पूरी script...',
  '',
  'Script 60-70 सेकंड (लगभग 150-180 शब्द) से छोटी रखें।',
].join('\n');
if (chat !== '__CHAT__') return [{ json: { action: 'ignore', chat } }];
const lines = text.split(/\r?\n/);
const first = lines[0].trim();
const word = (first.split(/\s+/)[0] || '').toLowerCase().replace(/[:：]$/, '');
const restFirst = first.slice(first.split(/\s+/)[0].length).replace(/^[\s:：-]+/, '').trim();
const rest = lines.slice(1).join('\n').trim();
if (['reel', 'रील', '/reel'].includes(word)) {
  const topic = restFirst || lines[1] || '';
  const facts = restFirst ? rest : lines.slice(2).join('\n').trim();
  if (!topic) return [{ json: { action: 'reply', chat, text: 'Topic लिखना रह गया।\n\n' + HELP } }];
  return [{ json: { action: 'make', chat, topic: topic.slice(0, 200), owner_facts: facts.slice(0, 2000), owner_script: '', mode: 'topic' } }];
}
if (['script', 'स्क्रिप्ट', '/script'].includes(word)) {
  const script = [restFirst, rest].filter(Boolean).join('\n').trim();
  if (script.length < 40) return [{ json: { action: 'reply', chat, text: 'Script बहुत छोटी है या खाली है।\n\n' + HELP } }];
  if (script.length > 1500) return [{ json: { action: 'reply', chat, text: 'Script बहुत लंबी है (' + script.length + ' अक्षर)। Reel 90 सेकंड से छोटी रहती है, इसलिए लगभग 1000 अक्षर तक रखें।' } }];
  return [{ json: { action: 'make', chat, topic: '', owner_facts: '', owner_script: script, mode: 'script' } }];
}
return [{ json: { action: 'reply', chat, text: HELP } }];
""".replace("__CHAT__", CHAT_ID)

nodes = [
    node("Telegram message", "n8n-nodes-base.telegramTrigger", 1.2, [0, 300],
         {"updates": ["message"], "additionalFields": {}}, credentials=TG,
         webhookId="7c2d9e41-3b6a-4f58-a0d1-9e8b5c4f2a17"),
    code("Read message", [220, 300], TPARSE_MSG),
    node("What to do?", "n8n-nodes-base.switch", 3.2, [440, 300], {
        "rules": {"values": [
            {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
                            "conditions": [{"leftValue": "={{ $json.action }}", "rightValue": "make",
                                            "operator": {"type": "string", "operation": "equals"}}],
                            "combinator": "and"}, "renameOutput": True, "outputKey": "make"},
            {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
                            "conditions": [{"leftValue": "={{ $json.action }}", "rightValue": "reply",
                                            "operator": {"type": "string", "operation": "equals"}}],
                            "combinator": "and"}, "renameOutput": True, "outputKey": "reply"}]},
        "options": {}}),
    code("Generate input", [660, 200], "const c = $('Read message').first().json;\n"
         "return [{ json: { topic: c.topic, owner_facts: c.owner_facts, owner_script: c.owner_script, notes: '' } }];"),
    node("Run Generate", "n8n-nodes-base.executeWorkflow", 1.2, [880, 200], {
        "workflowId": {"__rl": True, "value": GEN_WF, "mode": "id"}, "options": {"waitForSubWorkflow": False}}),
    tg_send("Telegram: started", [1100, 200], "={{ $('Read message').first().json.chat }}",
            "={{ $('Read message').first().json.mode === 'script' ? '🎬 आपकी script से reel बन रही है। 5-6 मिनट में approval के लिए आएगी।' : '🎬 Reel बन रही है: ' + $('Read message').first().json.topic + '\\n5-6 मिनट में approval के लिए आएगी।' }}"),
    tg_send("Telegram: help", [660, 400], "={{ $json.chat }}", "={{ $json.text }}"),
]
conn = {}
link(conn, "Telegram message", ["Read message"])
link(conn, "Read message", ["What to do?"])
link(conn, "What to do?", ["Generate input"], ["Telegram: help"])
chain(conn, ["Generate input", "Run Generate", "Telegram: started"])
save("CK Reel – Telegram bot (reel / script)", nodes, conn, "ck_reel_telegram_bot.json", ERR_WF)

# ------------------------------------------------------------------ topic scheduler
TCFG = r"""
return [{ json: {
  // ---- editable settings ----
  claude_model: 'claude-haiku-5-5', price_in_per_mtok: 0.10, price_out_per_mtok: 0.50, price_per_web_search: 0.01,
  monthly_budget_usd: %(budget)s,
  renderer: 'http://ck-renderer:8000',
  telegram_chat_id: '8603561676',
  generate_workflow_id: '%(gen)s',
  services: 'आधार, PAN कार्ड (नया और correction), वोटर ID, आय/जाति/निवास प्रमाण पत्र, राशन कार्ड, आयुष्मान कार्ड, ' +
            'PM-Kisan, e-Shram, उद्यम/MSME रजिस्ट्रेशन, GST, income tax return, scholarship, पेंशन, सरकारी भर्ती के online form',
}}];
""" % {"budget": BUDGET, "gen": GEN_WF}

TPROMPT = r"""
const c = $('Topic config').first().json;
const s = $json;
if (s.usd_total >= c.monthly_budget_usd)
  throw new Error('इस महीने का Claude budget ($' + c.monthly_budget_usd + ') पूरा हो गया: $' + s.usd_total);
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const system = `तुम CK Online सेंटर, मैनपुर (ज़िला गरियाबंद, छत्तीसगढ़) के लिए Instagram/Facebook reel के topic सुझाते हो।
सेंटर की सेवाएँ: ${c.services}।
web_search से देखो कि अभी (आज ${today}) कौन-सी सरकारी योजना, आख़िरी तारीख़, नया नियम या मौसमी काम लोगों के लिए काम का है - ख़ासकर छत्तीसगढ़ और गाँव के लोगों के लिए।
नियम: 3 अलग-अलग topic, हर एक सेंटर की किसी सेवा से जुड़ा हो; पैसे/फीस की बात topic में नहीं; नीचे दिए पुराने topics दोहराना नहीं।
सिर्फ़ यह JSON लौटाओ: {"topics": [{"topic": "छोटा साफ़ topic (हिंदी)", "why": "अभी क्यों काम का है - 1 वाक्य", "source": "URL"}]}`;
const user = 'पिछले topics (दोहराना नहीं):\n' + ((s.recent_topics || []).slice(0, 40).join('\n') || '(कोई नहीं)');
return [{ json: { request: { model: c.claude_model, max_tokens: 6000, system,
  tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3,
            user_location: { type: 'approximate', country: 'IN', region: 'Chhattisgarh' } }],
  messages: [{ role: 'user', content: user }] } } }];
"""

TPARSE = r"""
const c = $('Topic config').first().json;
const u = $json.usage || {};
const searches = (u.server_tool_use || {}).web_search_requests || 0;
const usd = (u.input_tokens || 0) / 1e6 * c.price_in_per_mtok + (u.output_tokens || 0) / 1e6 * c.price_out_per_mtok + searches * c.price_per_web_search;
const raw = ($json.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
let topics = [];
try { topics = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)).topics || []; } catch (e) {}
topics = topics.filter(t => t && t.topic).slice(0, 3);
if (!topics.length) throw new Error('Claude से topics नहीं मिले: ' + raw.slice(-200));
const msg = ['🗓️ आज के reel topics:', ''];
topics.forEach((t, i) => { msg.push((i + 1) + '. ' + t.topic); if (t.why) msg.push('   ' + t.why); });
msg.push('', 'एक चुनें, या "अपना topic" में लिखें। सेंटर से जुड़ी पक्की बात भी लिख सकते हैं।');
return [{ json: { topics, text: msg.join('\n').slice(0, 3800),
  ledger: { kind: 'topics', usd: Number(usd.toFixed(5)), note: topics.map(t => t.topic).join(' | ') } } }];
"""

TPICK = r"""
const r = $json.data || $json;
const pick = (...k) => { for (const x of k) if (r[x] !== undefined && r[x] !== null) return String(r[x]).trim(); return ''; };
const choice = pick('Topic', 'topic');
const topics = $('Parse topics').first().json.topics;
let topic = '';
if (/^[123]/.test(choice)) topic = (topics[Number(choice[0]) - 1] || {}).topic || '';
else if (choice.startsWith('अपना')) topic = pick('अपना topic');
const go = topic ? 'yes' : 'no';
return [{ json: { go, topic, owner_facts: pick('पक्की जानकारी'), notes: '',
  ledger: { kind: 'topic_pick', usd: 0, topic: topic || '(skip)' } } }];
"""

R = "={{ $('Topic config').first().json.renderer }}"
nodes = [
    node("Every day 10 AM", "n8n-nodes-base.scheduleTrigger", 1.2, [0, 300],
         {"rule": {"interval": [{"field": "cronExpression", "expression": "0 10 * * *"}]}}),
    code("Topic config", [220, 300], TCFG),
    http("Spend so far", [440, 300], "GET", R + "/ledger/summary", auth="header", cred=RCRED),
    code("Topic prompt", [660, 300], TPROMPT),
    http("Claude: topics", [880, 300], "POST", "https://api.anthropic.com/v1/messages", auth="anthropicApi", cred=CLAUDE,
         headers={"anthropic-version": "2023-06-01"}, body="={{ JSON.stringify($json.request) }}",
         options={"timeout": 120000}, retryOnFail=True, maxTries=2, waitBetweenTries=5000),
    code("Parse topics", [1100, 300], TPARSE),
    http("Log cost", [1320, 300], "POST", R + "/ledger", auth="header", cred=RCRED,
         body="={{ JSON.stringify($json.ledger) }}", onError="continueRegularOutput"),
    node("Telegram: pick topic", "n8n-nodes-base.telegram", 1.2, [1540, 300], {
        "operation": "sendAndWait", "chatId": "={{ $('Topic config').first().json.telegram_chat_id }}",
        "message": "={{ $('Parse topics').first().json.text }}",
        "responseType": "customForm",
        "formFields": {"values": [
            {"fieldLabel": "Topic", "fieldType": "dropdown", "requiredField": True,
             "fieldOptions": {"values": [{"option": "1"}, {"option": "2"}, {"option": "3"},
                                         {"option": "अपना topic"}, {"option": "आज नहीं"}]}},
            {"fieldLabel": "अपना topic", "placeholder": "अगर ऊपर 'अपना topic' चुना है"},
            {"fieldLabel": "पक्की जानकारी", "fieldType": "textarea",
             "placeholder": "जैसे: यह काम हमारे सेंटर पर होता है (optional)"}]},
        "options": {"limitWaitTime": {"values": {"limitType": "afterTimeInterval", "resumeAmount": 12, "resumeUnit": "hours"}}}},
        credentials=TG, webhookId="ck-reel-topic-pick"),
    code("Choice", [1760, 300], TPICK),
    if_node("Make reel?", [1980, 300], "={{ $json.go }}", "equals", "yes"),
    http("Log pick", [2200, 200], "POST", R + "/ledger", auth="header", cred=RCRED,
         body="={{ JSON.stringify($('Choice').first().json.ledger) }}", onError="continueRegularOutput"),
    code("Generate input", [2420, 200], "const c = $('Choice').first().json;\n"
         "return [{ json: { topic: c.topic, owner_facts: c.owner_facts, notes: c.notes } }];"),
    node("Run Generate", "n8n-nodes-base.executeWorkflow", 1.2, [2640, 200], {
        "workflowId": {"__rl": True, "value": "={{ $('Topic config').first().json.generate_workflow_id }}", "mode": "id"},
        "options": {"waitForSubWorkflow": False}}),
    tg_send("Telegram: started", [2860, 200], "={{ $('Topic config').first().json.telegram_chat_id }}",
            "=🎬 Reel बन रही है: {{ $('Choice').first().json.topic }}\n5-6 मिनट में approval के लिए आएगी।"),
]
conn = {}
chain(conn, ["Every day 10 AM", "Topic config", "Spend so far", "Topic prompt", "Claude: topics", "Parse topics",
             "Log cost", "Telegram: pick topic", "Choice", "Make reel?"])
link(conn, "Make reel?", ["Log pick"], [])
chain(conn, ["Log pick", "Generate input", "Run Generate", "Telegram: started"])
save("CK Reel – Daily topic ideas", nodes, conn, "ck_reel_topics.json", ERR_WF)

# ------------------------------------------------------------------ daily report / monitor
MREPORT = r"""
const budget = __BUDGET__;
const safe = n => { try { return $(n).first().json; } catch (e) { return {}; } };
const h = safe('Renderer health'), st = safe('Disk stats'), s = safe('Month spend');
const warn = [];
if (!h.ok) warn.push('Renderer ठीक नहीं: ' + JSON.stringify(h.checks || h.error || h).slice(0, 200));
if (st.disk_used_pct > 85) warn.push('Disk ' + st.disk_used_pct + '% भर गई');
if (s.usd_total >= budget * 0.8) warn.push('Budget का ' + Math.round(100 * s.usd_total / budget) + '% खर्च हो चुका');
const c = s.counts || {};
const lines = [(warn.length ? '⚠️' : '✅') + ' CK Reel दैनिक रिपोर्ट (' + (s.month || '') + ')',
  'Reels: draft ' + (c.draft || 0) + ' | publish ' + (c.published || 0),
  'Claude खर्च: $' + (s.usd_total || 0).toFixed(3) + ' / $' + budget + ' (आज $' + (s.usd_today || 0).toFixed(3) + ')',
  'Disk: ' + (st.disk_free_gb ?? '?') + ' GB खाली (' + (st.disk_used_pct ?? '?') + '% भरी), reels रखी: ' + (st.jobs_kept ?? '?'),
  'Renderer: ' + (h.ok ? 'ठीक' : 'गड़बड़') + ', queue ' + (h.queue ?? '?')];
if (warn.length) lines.push('', ...warn.map(w => '• ' + w));
return [{ json: { text: lines.join('\n') } }];
""".replace("__BUDGET__", str(BUDGET))

R = RENDERER
nodes = [
    node("Every day 9 PM", "n8n-nodes-base.scheduleTrigger", 1.2, [0, 300],
         {"rule": {"interval": [{"field": "cronExpression", "expression": "0 21 * * *"}]}}),
    http("Renderer health", [220, 300], "GET", R + "/health", onError="continueRegularOutput", alwaysOutputData=True),
    http("Disk stats", [440, 300], "GET", R + "/stats", auth="header", cred=RCRED,
         onError="continueRegularOutput", alwaysOutputData=True),
    http("Month spend", [660, 300], "GET", R + "/ledger/summary", auth="header", cred=RCRED,
         onError="continueRegularOutput", alwaysOutputData=True),
    code("Report text", [880, 300], MREPORT),
    tg_send("Telegram: report", [1100, 300], CHAT_ID, "={{ $json.text }}"),
]
conn = {}
chain(conn, ["Every day 9 PM", "Renderer health", "Disk stats", "Month spend", "Report text", "Telegram: report"])
save("CK Reel – Daily report", nodes, conn, "ck_reel_monitor.json", ERR_WF)
