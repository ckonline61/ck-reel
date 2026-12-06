"""Builds n8n/workflows/ck_reel_generate.json (import into n8n by pasting on the canvas).

Flow: Form (topic + official URL) -> Config -> fetch official page -> Claude Haiku writes a
storyboard as JSON -> validate (banned money words, every claim must quote the source,
asset whitelist, cost cap) -> Gemini TTS per scene -> upload audio to renderer -> render
job -> poll -> download reel.mp4.  Approval + publishing are separate workflows.
"""
import json
from pathlib import Path

CFG = r"""
const f = $json;
const pick = (...keys) => { for (const k of keys) if (f[k] !== undefined) return String(f[k]).trim(); return ''; };
return [{ json: {
  topic: pick('Topic', 'topic'),
  source_url: pick('Official source URL', 'source_url'),
  notes: pick('Notes', 'notes'),
  // ---- editable settings ----
  claude_model: 'claude-haiku-5-5',
  price_in_per_mtok: 0.10,   // USD, Haiku 5.5, prompts up to 100k tokens (estimate only)
  price_out_per_mtok: 0.50,
  max_cost_per_reel_usd: 0.05,
  tts_url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
  tts_voice: 'Charon',
  tts_style: 'Read this aloud in Hindi with a warm, clear, friendly presenter voice at a natural pace:',
  renderer: 'http://ck-renderer:8000',
  telegram_chat_id: '8603561676',
  preset: '1080p',
  official_domains: ['.gov.in', '.nic.in'],
  closing_line: 'ऐसी ही उपयोगी जानकारी के लिए CK Online सेंटर, मैनपुर से जुड़े रहें।',
  banned: 'मुफ्त|मुफ़्त|फ्री|\\bfree\\b|खर्च|पैसा|पैसे|फीस|शुल्क|रुपय|रुपए|₹|चार्ज|\\bcharge|कीमत|लागत|सस्त|महंग|\\bprice|\\bcost|\\bfees?\\b',
  brand: { name: 'CK Online सेंटर', tagline: 'मैनपुर, छत्तीसगढ़', primary_color: '#0D4164', accent_color: '#E2650C', logo: 'brand/ck_logo.png' },
  music: { asset: 'music/soft_pad.wav', volume: 0.10, duck: true },
  assets: {
    characters: ['presenter', 'presenter_wave', 'farmer', 'shopkeeper', 'student', 'customer_woman', 'teacher', 'office_worker'],
    backgrounds: ['studio_blue', 'csc_office', 'village', 'shop'],
    icons: ['check', 'warning', 'document', 'id_card', 'phone', 'calendar', 'question'],
  },
}}];
"""

PREP = r"""
const c = $('Config').first().json;
if (!c.topic) throw new Error('Topic खाली है');
const html = String($json.html || $json.data || '');
let text = html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim();
if (text.length < 200) throw new Error('Official page से पढ़ने लायक text नहीं मिला (' + text.length + ' अक्षर). कोई दूसरा official URL दें.');
text = text.slice(0, 15000);
const host = ((String(c.source_url).match(/^https?:\/\/([^\/:?#]+)/i) || [])[1] || '').toLowerCase();
const official = c.official_domains.some(d => host.endsWith(d));

const system = `तुम CK Online सेंटर, मैनपुर (छत्तीसगढ़) के लिए 30-60 सेकंड की हिंदी educational comic reel की script लिखते हो।
सख़्त नियम:
1. सिर्फ़ नीचे दिए SOURCE TEXT में लिखे तथ्य इस्तेमाल करो। कोई नियम, तारीख, पात्रता या दस्तावेज़ अपनी तरफ़ से मत जोड़ो।
2. पैसे की कोई बात नहीं: फीस, शुल्क, खर्च, कीमत, रुपये, मुफ्त/फ्री, चार्ज, सस्ता/महंगा - कुछ भी नहीं।
3. आसान बोलचाल की हिंदी, देवनागरी में। अंग्रेज़ी सिर्फ़ नाम और वेबसाइट के लिए।
4. हर scene का tts_text 1-2 छोटे वाक्य (अधिकतम 200 अक्षर)। कुल 3 से 6 scenes, पहला scene एक hook सवाल।
5. Closing line मत लिखो, वह अपने-आप जुड़ेगी।
6. हर तथ्य के लिए claims में source_quote दो: SOURCE TEXT से बिल्कुल वैसा ही टुकड़ा (copy), 5-25 शब्द।
7. Characters, backgrounds, icons सिर्फ़ दी गई list से।
सिर्फ़ JSON लौटाओ, कोई markdown नहीं। Format:
{"title": "छोटा शीर्षक", "scenes": [{"tts_text": "...", "headline": "3-6 शब्द या null", "bubble": "किरदार का छोटा डायलॉग या null", "bubble_side": "left|right", "characters": [{"name": "presenter", "position": "left|center|right", "enter": "slide_left|slide_right|pop|fade|none"}], "background": "studio_blue", "icon": "check या null"}], "caption": "Instagram caption (हिंदी)", "hashtags": ["#..."], "facebook_description": "...", "claims": [{"claim": "...", "source_quote": "..."}], "uncertain": ["जो बात source से पक्की नहीं हुई"]}`;

const user = `TOPIC: ${c.topic}
${c.notes ? 'NOTES: ' + c.notes + '\n' : ''}SOURCE URL: ${c.source_url}
ALLOWED characters: ${c.assets.characters.join(', ')}
ALLOWED backgrounds: ${c.assets.backgrounds.join(', ')}
ALLOWED icons: ${c.assets.icons.join(', ')}

SOURCE TEXT:
${text}`;

return [{ json: {
  source_text: text, source_host: host, source_official: official,
  request: { model: c.claude_model, max_tokens: 8000, system, messages: [{ role: 'user', content: user }] },
}}];
"""

VALIDATE = r"""
const c = $('Config').first().json;
const prep = $('Prepare prompt').first().json;
const usage = $json.usage || {};
const raw = (($json.content || []).find(p => p.type === 'text') || {}).text || '';
let d;
try { d = JSON.parse(raw.replace(/^```(json)?/m, '').replace(/```\s*$/m, '').trim()); }
catch (e) { throw new Error('Claude ने valid JSON नहीं लौटाया (stop_reason=' + $json.stop_reason + '): ' + raw.slice(-200)); }

const cost = (usage.input_tokens || 0) / 1e6 * c.price_in_per_mtok + (usage.output_tokens || 0) / 1e6 * c.price_out_per_mtok;
if (cost > c.max_cost_per_reel_usd) throw new Error('Script cost estimate $' + cost.toFixed(4) + ' > limit');

const okChar = n => c.assets.characters.includes(n) ? `characters/${n}.png` : null;
const okBg = n => c.assets.backgrounds.includes(n) ? `backgrounds/${n}.png` : 'backgrounds/csc_office.png';
const okIcon = n => n && c.assets.icons.includes(n) ? `icons/${n}.png` : null;
const cut = (s, n) => (s == null || s === 'null') ? null : String(s).trim().slice(0, n) || null;

const scenes = (d.scenes || []).slice(0, 6).map((s, i) => ({
  id: 's' + (i + 1),
  tts_text: cut(s.tts_text, 220),
  subtitle: cut(s.tts_text, 220),
  headline: cut(s.headline, 40),
  bubble: cut(s.bubble, 60) ? { text: cut(s.bubble, 60), side: s.bubble_side === 'right' ? 'right' : 'left', delay: 0.5 } : null,
  characters: (s.characters || []).slice(0, 2).map(ch => ({
    asset: okChar(ch.name), position: ['left', 'center', 'right'].includes(ch.position) ? ch.position : 'left',
    enter: ['slide_left', 'slide_right', 'pop', 'fade', 'none'].includes(ch.enter) ? ch.enter : 'slide_left',
  })).filter(ch => ch.asset),
  background: okBg(s.background),
  icon: okIcon(s.icon),
  camera: { zoom_from: 1.0, zoom_to: i % 2 ? 1.0 : 1.07, pan_x: i % 2 ? -0.02 : 0 },
})).filter(s => s.tts_text);
if (scenes.length < 3) throw new Error('Script में 3 से कम scenes हैं');
// presenter always opens the reel
if (!scenes[0].characters.some(ch => ch.asset.includes('presenter')))
  scenes[0].characters.unshift({ asset: 'characters/presenter.png', position: 'left', enter: 'slide_left' });
scenes.push({ id: 'closing', tts_text: c.closing_line, subtitle: c.closing_line, headline: 'CK Online सेंटर, मैनपुर',
  bubble: null, characters: [{ asset: 'characters/presenter_wave.png', position: 'center', enter: 'pop' }],
  background: 'backgrounds/studio_blue.png', icon: null, tail_pad: 0.8, camera: { zoom_from: 1.0, zoom_to: 1.04 } });

// rule: no money talk anywhere
const banned = new RegExp(c.banned, 'i');
const texts = [d.title, d.caption, d.facebook_description, ...(d.hashtags || []),
  ...scenes.flatMap(s => [s.tts_text, s.headline, s.bubble && s.bubble.text])].filter(Boolean);
const moneyHits = texts.filter(t => banned.test(t));
if (moneyHits.length) throw new Error('पैसे से जुड़ा शब्द मिला, draft रोका गया: ' + moneyHits.join(' | ').slice(0, 300));

// fact check: every claim must quote the official text
const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const src = norm(prep.source_text);
const claims = (d.claims || []).map(cl => ({ ...cl, verified: !!cl.source_quote && src.includes(norm(cl.source_quote)) }));
const unverified = claims.filter(cl => !cl.verified);
const needs_review = !prep.source_official || unverified.length > 0 || (d.uncertain || []).length > 0 || claims.length === 0;

return [{ json: {
  title: cut(d.title, 80) || c.topic,
  scenes, caption: d.caption || '', hashtags: d.hashtags || [], facebook_description: d.facebook_description || '',
  sources: [{ url: c.source_url, host: prep.source_host, official: prep.source_official, checked_at: new Date().toISOString() }],
  claims, unverified_claims: unverified, uncertain: d.uncertain || [], needs_review,
  usage: { claude_input_tokens: usage.input_tokens || 0, claude_output_tokens: usage.output_tokens || 0,
           claude_cost_usd_estimate: Number(cost.toFixed(5)) },
}}];
"""

SPLIT = r"""
// ONE Gemini request for the whole reel (free tier allows ~10 TTS requests a day).
// Scenes are separate paragraphs; the renderer cuts the audio at the pauses.
const c = $('Config').first().json;
const text = $json.scenes.map(s => s.tts_text).join('\n\n');
return [{ json: {
  scene_ids: $json.scenes.map(s => s.id),
  tts_request: {
    contents: [{ parts: [{ text: c.tts_style + ' Leave a clear pause of about one second between paragraphs.\n\n' + text }] }],
    generationConfig: { responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.tts_voice } } } },
  },
}}];
"""

PREP_UPLOAD = r"""
const parts = ((($json.candidates || [])[0] || {}).content || {}).parts || [];
const part = parts.find(p => p.inlineData && p.inlineData.data);
if (!part) throw new Error('Gemini ने आवाज़ नहीं लौटाई: ' + JSON.stringify($json).slice(0, 300));
const mime = part.inlineData.mimeType || '';
let format = 'pcm_s16le_24000';
if (/wav/i.test(mime)) format = 'wav';
else if (/mpeg|mp3/i.test(mime)) format = 'mp3';
else if (/rate=(\d+)/.test(mime) && RegExp.$1 !== '24000') throw new Error('Unexpected audio rate: ' + mime);
return { json: { upload: { filename: 'narration.audio', format, content_base64: part.inlineData.data } } };
"""

BUILD = r"""
const c = $('Config').first().json;
const draft = $('Validate script').first().json;
const ref = $input.first().json.ref;
if (!ref) throw new Error('Audio upload failed: ' + JSON.stringify($input.first().json).slice(0, 200));
const scenes = draft.scenes.map(s => {
  const { tts_text, ...rest } = s;
  for (const k of ['headline', 'bubble', 'icon']) if (rest[k] == null) delete rest[k];
  return rest;
});
return [{ json: { storyboard: { title: draft.title, preset: c.preset, fps: 30, brand: c.brand, music: c.music,
                                narration_audio: ref, scenes } } }];
"""

DONE = r"""
const draft = $('Validate script').first().json;
const job = $('Check job').first().json;
return [{
  json: {
    status: draft.needs_review ? 'NEEDS_REVIEW' : 'READY_FOR_APPROVAL',
    title: draft.title, job_id: job.id, duration_s: job.result && job.result.duration_s,
    caption: draft.caption, hashtags: draft.hashtags, facebook_description: draft.facebook_description,
    script: draft.scenes.map(s => s.tts_text),
    sources: draft.sources, claims: draft.claims, unverified_claims: draft.unverified_claims, uncertain: draft.uncertain,
    usage: draft.usage,
  },
  binary: $input.first().binary,
}];
"""


APPROVAL_TEXT = r"""
const d = $('Draft ready').first().json;
const lines = [];
lines.push((d.status === 'NEEDS_REVIEW' ? '⚠️ ध्यान से जाँचें (NEEDS REVIEW)' : '✅ Draft तैयार') + ' — ' + d.title);
lines.push('अवधि: ' + d.duration_s + ' सेकंड | Claude खर्च (अनुमान): $' + d.usage.claude_cost_usd_estimate);
lines.push('');
lines.push('📜 Script:');
d.script.forEach((s, i) => lines.push((i + 1) + '. ' + s));
lines.push('');
lines.push('🔗 Source: ' + d.sources.map(s => s.url + (s.official ? ' (official)' : ' (⚠️ non-official)')).join(', '));
if (d.unverified_claims.length) {
  lines.push('⚠️ Source में न मिले दावे:');
  d.unverified_claims.forEach(c => lines.push('• ' + c.claim));
}
if (d.uncertain.length) { lines.push('❓ अनिश्चित:'); d.uncertain.forEach(u => lines.push('• ' + u)); }
lines.push('');
lines.push('📝 Caption: ' + d.caption);
lines.push(d.hashtags.join(' '));
return [{ json: { text: lines.join('\n').slice(0, 3900), caption: (d.title + ' | ' + d.status).slice(0, 900) }, binary: $('Draft ready').first().binary }];
"""

DECISION = r"""
const r = $json.data || $json;
const pick = (...k) => { for (const x of k) if (r[x] !== undefined) return String(r[x]); return ''; };
const decision = pick('Decision', 'decision', 'फैसला').toLowerCase();
const note = pick('Note', 'note');
const cfg = $('Config').first().json;
const d = $('Draft ready').first().json;
return [{ json: { decision, note, job_id: d.job_id, title: d.title,
  topic: cfg.topic, source_url: cfg.source_url,
  notes: [cfg.notes, note ? 'पिछले draft पर फीडबैक: ' + note : ''].filter(Boolean).join('\n') } }];
"""

R = "={{ $('Config').first().json.renderer }}"
RCRED = {"httpHeaderAuth": {"id": "", "name": "CK Renderer"}}


def node(name, typ, ver, pos, params, **extra):
    n = {"parameters": params, "name": name, "type": typ, "typeVersion": ver, "position": pos}
    n.update(extra)
    return n


def http(name, pos, method, url, *, body=None, cred=None, auth=None, headers=None, options=None, **extra):
    p = {"method": method, "url": url, "options": options or {}}
    if auth == "header":
        p.update(authentication="genericCredentialType", genericAuthType="httpHeaderAuth")
    elif auth:
        p.update(authentication="predefinedCredentialType", nodeCredentialType=auth)
    if headers:
        p.update(sendHeaders=True, headerParameters={"parameters": [{"name": k, "value": v} for k, v in headers.items()]})
    if body:
        p.update(sendBody=True, specifyBody="json", jsonBody=body)
    n = node(name, "n8n-nodes-base.httpRequest", 4.2, pos, p, **extra)
    if cred:
        n["credentials"] = cred
    return n


def code(name, pos, js, mode=None):
    p = {"jsCode": js.strip()}
    if mode:
        p["mode"] = mode
    return node(name, "n8n-nodes-base.code", 2, pos, p)


def if_node(name, pos, left, op, right):
    return node(name, "n8n-nodes-base.if", 2, pos, {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
            "conditions": [{"id": name.replace(" ", "_"), "leftValue": left, "rightValue": right,
                            "operator": {"type": "string", "operation": op}}],
            "combinator": "and"},
        "options": {}})


nodes = [
    node("नया Reel topic", "n8n-nodes-base.formTrigger", 2.2, [0, 300], {
        "formTitle": "CK Online – नया Reel",
        "formDescription": "Topic और उसका official सरकारी link डालें। Script सिर्फ़ उसी page के तथ्यों से बनेगी।",
        "formFields": {"values": [
            {"fieldLabel": "Topic", "placeholder": "जैसे: उद्यम रजिस्ट्रेशन की ज़रूरी बातें", "requiredField": True},
            {"fieldLabel": "Official source URL", "placeholder": "https://....gov.in/...", "requiredField": True},
            {"fieldLabel": "Notes", "fieldType": "textarea", "placeholder": "कोई ख़ास बात जो reel में चाहिए (optional)"},
        ]},
        "responseMode": "onReceived",
        "options": {"respondWithOptions": {"values": {"formSubmittedText": "Reel बनना शुरू हो गया। 3-6 मिनट में approval के लिए तैयार होगी।"}}},
    }, webhookId="ck-reel-new-topic"),
    code("Config", [220, 300], CFG),
    http("Fetch official page", [440, 300], "GET", "={{ $json.source_url }}",
         headers={"User-Agent": "Mozilla/5.0 (CK Online reel bot)"},
         options={"timeout": 30000, "response": {"response": {"responseFormat": "text", "outputPropertyName": "html"}}},
         retryOnFail=True, maxTries=2, waitBetweenTries=3000),
    code("Prepare prompt", [660, 300], PREP),
    http("Claude: script", [880, 300], "POST", "https://api.anthropic.com/v1/messages",
         auth="anthropicApi", cred={"anthropicApi": {"id": "", "name": "Claude API"}},
         headers={"anthropic-version": "2023-06-01"},
         body="={{ JSON.stringify($json.request) }}", options={"timeout": 120000},
         retryOnFail=True, maxTries=2, waitBetweenTries=5000),
    code("Validate script", [1100, 300], VALIDATE),
    code("Split scenes", [1320, 300], SPLIT),
    http("Gemini TTS", [1540, 300], "POST", "={{ $('Config').first().json.tts_url }}",
         auth="header", cred={"httpHeaderAuth": {"id": "", "name": "Gemini API"}},
         body="={{ JSON.stringify($json.tts_request) }}",
         options={"timeout": 120000, "batching": {"batch": {"batchSize": 1, "batchInterval": 8000}}},
         retryOnFail=True, maxTries=3, waitBetweenTries=5000),
    code("Prepare upload", [1760, 300], PREP_UPLOAD, mode="runOnceForEachItem"),
    http("Upload audio", [1980, 300], "POST", R + "/uploads", auth="header", cred=RCRED,
         body="={{ JSON.stringify($json.upload) }}", options={"timeout": 60000}),
    code("Build storyboard", [2200, 300], BUILD),
    http("Start render", [2420, 300], "POST", R + "/jobs", auth="header", cred=RCRED,
         body="={{ JSON.stringify($json.storyboard) }}"),
    node("Wait 20s", "n8n-nodes-base.wait", 1.1, [2640, 300], {"amount": 20}, webhookId="ck-reel-wait-render"),
    http("Check job", [2860, 300], "GET", R + "/jobs/{{ $('Start render').first().json.job_id }}",
         auth="header", cred=RCRED),
    if_node("Done?", [3080, 300], "={{ $json.status }}", "equals", "done"),
    http("Download reel", [3300, 200], "GET", R + "/jobs/{{ $json.id }}/files/reel.mp4",
         auth="header", cred=RCRED, options={"response": {"response": {"responseFormat": "file", "outputPropertyName": "reel"}}}),
    code("Draft ready", [3520, 200], DONE),
    if_node("Failed?", [3300, 420], "={{ ['failed','cancelled'].includes($json.status) ? 'yes' : 'no' }}", "equals", "yes"),
    node("Render failed", "n8n-nodes-base.stopAndError", 1, [3520, 420],
         {"errorMessage": "={{ 'Render failed: ' + ($json.error || $json.status) }}"}),
]

chain = ["नया Reel topic", "Config", "Fetch official page", "Prepare prompt", "Claude: script", "Validate script",
         "Split scenes", "Gemini TTS", "Prepare upload", "Upload audio", "Build storyboard", "Start render",
         "Wait 20s", "Check job", "Done?"]
conn = {}
for a, b in zip(chain, chain[1:]):
    conn[a] = {"main": [[{"node": b, "type": "main", "index": 0}]]}
conn["Done?"] = {"main": [[{"node": "Download reel", "type": "main", "index": 0}],
                          [{"node": "Failed?", "type": "main", "index": 0}]]}
conn["Download reel"] = {"main": [[{"node": "Draft ready", "type": "main", "index": 0}]]}
conn["Failed?"] = {"main": [[{"node": "Render failed", "type": "main", "index": 0}],
                            [{"node": "Wait 20s", "type": "main", "index": 0}]]}


TG = {"telegramApi": {"id": "", "name": "CK Reel Bot"}}
CHAT = "={{ $('Config').first().json.telegram_chat_id }}"
nodes += [
    node("Called again (regenerate)", "n8n-nodes-base.executeWorkflowTrigger", 1.1, [0, 520], {"inputSource": "passthrough"}),
    code("Approval text", [3740, 200], APPROVAL_TEXT),
    node("Telegram: video", "n8n-nodes-base.telegram", 1.2, [3960, 200], {
        "operation": "sendVideo", "chatId": CHAT, "binaryData": True, "binaryPropertyName": "reel",
        "additionalFields": {"caption": "={{ $json.caption }}"}}, credentials=TG),
    node("Telegram: approve?", "n8n-nodes-base.telegram", 1.2, [4180, 200], {
        "operation": "sendAndWait", "chatId": CHAT,
        "message": "={{ $('Approval text').first().json.text }}",
        "responseType": "customForm",
        "formFields": {"values": [
            {"fieldLabel": "Decision", "fieldType": "dropdown", "requiredField": True,
             "fieldOptions": {"values": [{"option": "Approve"}, {"option": "Reject"}, {"option": "Regenerate"}]}},
            {"fieldLabel": "Note", "fieldType": "textarea", "placeholder": "Regenerate के लिए: क्या बदलना है?"}]},
        "options": {"limitWaitTime": {"values": {"limitType": "afterTimeInterval", "resumeAmount": 2, "resumeUnit": "days"}}}},
        credentials=TG, webhookId="ck-reel-approval"),
    code("Decision", [4400, 200], DECISION),
    if_node("Approved?", [4620, 200], "={{ $json.decision }}", "equals", "approve"),
    node("Telegram: approved", "n8n-nodes-base.telegram", 1.2, [4840, 100], {
        "chatId": CHAT, "text": "=✅ Approved: {{ $json.title }} (job {{ $json.job_id }}). Publishing setup होने के बाद यह अपने-आप schedule होगी.",
        "additionalFields": {"appendAttribution": False}}, credentials=TG),
    if_node("Regenerate?", [4840, 320], "={{ $json.decision }}", "equals", "regenerate"),
    node("Regenerate draft", "n8n-nodes-base.executeWorkflow", 1.2, [5060, 260], {
        "workflowId": {"__rl": True, "value": "={{ $workflow.id }}", "mode": "id"},
        "options": {"waitForSubWorkflow": False}}),
    node("Telegram: rejected", "n8n-nodes-base.telegram", 1.2, [5060, 420], {
        "chatId": CHAT, "text": "=❌ Rejected: {{ $json.title }}. {{ $json.note }}",
        "additionalFields": {"appendAttribution": False}}, credentials=TG),
]
conn["Called again (regenerate)"] = {"main": [[{"node": "Config", "type": "main", "index": 0}]]}
conn["Draft ready"] = {"main": [[{"node": "Approval text", "type": "main", "index": 0}]]}
conn["Approval text"] = {"main": [[{"node": "Telegram: video", "type": "main", "index": 0}]]}
conn["Telegram: video"] = {"main": [[{"node": "Telegram: approve?", "type": "main", "index": 0}]]}
conn["Telegram: approve?"] = {"main": [[{"node": "Decision", "type": "main", "index": 0}]]}
conn["Decision"] = {"main": [[{"node": "Approved?", "type": "main", "index": 0}]]}
conn["Approved?"] = {"main": [[{"node": "Telegram: approved", "type": "main", "index": 0}],
                              [{"node": "Regenerate?", "type": "main", "index": 0}]]}
conn["Regenerate?"] = {"main": [[{"node": "Regenerate draft", "type": "main", "index": 0}],
                                [{"node": "Telegram: rejected", "type": "main", "index": 0}]]}

wf = {"name": "CK Reel – Generate (topic → reel)", "nodes": nodes, "connections": conn,
      "settings": {"executionOrder": "v1", "saveManualExecutions": True}, "pinData": {}}
out = Path(__file__).parent / "workflows" / "ck_reel_generate.json"
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8")
print(out, len(nodes), "nodes")
