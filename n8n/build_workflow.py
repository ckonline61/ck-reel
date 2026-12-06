"""Builds n8n/workflows/ck_reel_generate.json (import into n8n by pasting on the canvas).

Flow: Form (topic + official URL) -> Config -> fetch official page -> Claude Haiku writes a
storyboard as JSON -> validate (banned money words, every claim must quote the source,
asset whitelist, cost cap) -> Gemini TTS per scene -> upload audio to renderer -> render
job -> poll -> download reel.mp4.  Approval + publishing are separate workflows.
"""
import json
import os
from pathlib import Path

PUB_WF = os.environ.get("PUB_WF", "")
ERR_WF = os.environ.get("ERR_WF", "")

CFG = r"""
const f = $json;
const pick = (...keys) => { for (const k of keys) if (f[k] !== undefined) return String(f[k]).trim(); return ''; };
return [{ json: {
  topic: pick('Topic', 'topic'),
  source_url: pick('Source URL (optional)', 'Official source URL', 'source_url'),
  owner_facts: pick('पक्की जानकारी (मेरी तरफ़ से)', 'owner_facts'),
  owner_script: pick('पूरी script (मेरी लिखी)', 'owner_script'),
  notes: pick('Notes', 'notes'),
  // ---- editable settings ----
  claude_model: 'claude-haiku-5-5',
  price_in_per_mtok: 0.10,   // USD, Haiku 5.5, prompts up to 100k tokens (estimate only)
  price_out_per_mtok: 0.50,
  max_cost_per_reel_usd: 0.15,
  monthly_budget_usd: 5,        // Claude का महीने का अधिकतम खर्च (scripts + topic ideas)
  web_search_max_uses: 4,
  price_per_web_search: 0.01,   // USD ($10 per 1,000 searches)
  tts_url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
  tts_voice: 'Charon',
  tts_style: 'Read this aloud in Hindi with a warm, clear, friendly presenter voice at a natural pace:',
  renderer: 'http://ck-renderer:8000',
  telegram_chat_id: '8603561676',
  publish_workflow_id: '__PUB_WF__',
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
if (!c.topic && !c.owner_script) throw new Error('Topic या script में से कुछ तो दें');
const html = String($json.html || $json.data || '');
let text = html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim().slice(0, 12000);
const host = ((String(c.source_url).match(/^https?:\/\/([^\/:?#]+)/i) || [])[1] || '').toLowerCase();
const official = !!host && c.official_domains.some(d => host.endsWith(d));

const system = `तुम CK Online सेंटर, मैनपुर (छत्तीसगढ़) के लिए 30-60 सेकंड की हिंदी educational comic reel की script लिखते हो।
काम का तरीका:
1. OWNER FACTS (मालिक की दी हुई जानकारी) पक्की मानो। उन्हें script में ज़रूर इस्तेमाल करो, उन पर सवाल मत उठाओ, उन्हें छोड़ो मत।
2. बाकी जानकारी के लिए web_search से अलग-अलग भरोसेमंद sources देखो (सरकारी site हो तो पहले वही, फिर अख़बार/जानी-मानी sites)। Sources आपस में टकराएँ तो नई और सरकारी जानकारी को तरजीह दो और uncertain में लिखो।
3. पैसे की कोई बात नहीं (फीस, शुल्क, खर्च, कीमत, रुपये, मुफ्त/फ्री, चार्ज, सस्ता/महंगा) - सिवाय तब जब OWNER FACTS में खुद पैसे की बात हो।
4. आसान बोलचाल की हिंदी, देवनागरी में। अंग्रेज़ी सिर्फ़ नाम और वेबसाइट के लिए।
5. हर scene का tts_text 1-2 छोटे वाक्य (अधिकतम 200 अक्षर)। कुल 3 से 6 scenes, पहला scene एक hook सवाल। Closing line मत लिखो, वह अपने-आप जुड़ेगी।
6. claims में हर तथ्य का source दो: "owner" (मालिक की जानकारी) या उस page का URL।
7. Characters, backgrounds, icons सिर्फ़ दी गई list से।
सबसे आख़िर में सिर्फ़ यह JSON लौटाओ (कोई markdown नहीं):
{"title": "छोटा शीर्षक", "scenes": [{"tts_text": "...", "headline": "3-6 शब्द या null", "bubble": "किरदार का छोटा डायलॉग या null", "bubble_side": "left|right", "characters": [{"name": "presenter", "position": "left|center|right", "enter": "slide_left|slide_right|pop|fade|none"}], "background": "studio_blue", "icon": "check या null"}], "caption": "Instagram caption (हिंदी)", "hashtags": ["#..."], "facebook_description": "...", "claims": [{"claim": "...", "source": "owner या URL"}], "sources": [{"url": "...", "title": "..."}], "uncertain": ["जो बात पक्की नहीं हुई या sources में टकराव"]}`;

const scriptSystem = `तुम CK Online सेंटर, मैनपुर (छत्तीसगढ़) की हिंदी educational comic reel के लिए storyboard बनाते हो।
मालिक ने पूरी SCRIPT खुद लिखी है। नियम:
1. SCRIPT के शब्द ही बोले जाएँगे। शब्द, क्रम और तथ्य मत बदलो, कुछ नया मत जोड़ो, कुछ मत छोड़ो। सिर्फ़ वर्तनी/विराम-चिह्न ठीक कर सकते हो और अंग्रेज़ी में लिखे हिंदी शब्दों को देवनागरी में लिख सकते हो।
2. SCRIPT को क्रम से 3 से 10 scenes में बाँटो; हर scene का tts_text 1-2 वाक्य (अधिकतम 250 अक्षर)।
3. Closing line ("ऐसी ही उपयोगी जानकारी के लिए CK Online सेंटर...") मत जोड़ो, वह अपने-आप जुड़ेगी; अगर SCRIPT के आख़िर में ऐसी ही line है तो उसे हटा दो।
4. headline, bubble, characters, background, icon, caption, hashtags तुम चुनो (characters/backgrounds/icons सिर्फ़ दी गई list से)। caption में SCRIPT से बाहर का कोई तथ्य मत डालो।
5. claims में हर तथ्य का source "owner" लिखो।
सिर्फ़ यह JSON लौटाओ (कोई markdown नहीं):
{"title": "छोटा शीर्षक", "scenes": [{"tts_text": "...", "headline": "3-6 शब्द या null", "bubble": "छोटा डायलॉग या null", "bubble_side": "left|right", "characters": [{"name": "presenter", "position": "left|center|right", "enter": "slide_left|slide_right|pop|fade|none"}], "background": "studio_blue", "icon": "check या null"}], "caption": "...", "hashtags": ["#..."], "facebook_description": "...", "claims": [{"claim": "...", "source": "owner"}], "sources": [], "uncertain": []}`;
const scriptUser = `${c.topic ? 'TOPIC: ' + c.topic + '\n' : ''}SCRIPT:\n${c.owner_script}\n\nALLOWED characters: ${c.assets.characters.join(', ')}
ALLOWED backgrounds: ${c.assets.backgrounds.join(', ')}
ALLOWED icons: ${c.assets.icons.join(', ')}`;
if (c.owner_script) {
  return [{ json: { source_text: '', source_host: '', source_official: false, mode: 'script',
    request: { model: c.claude_model, max_tokens: 8000, system: scriptSystem, messages: [{ role: 'user', content: scriptUser }] } } }];
}

const user = `TOPIC: ${c.topic}
${c.owner_facts ? 'OWNER FACTS (पक्की जानकारी, ज़रूर इस्तेमाल करो):\n' + c.owner_facts + '\n' : ''}${c.notes ? 'NOTES: ' + c.notes + '\n' : ''}${c.source_url ? 'SOURCE URL: ' + c.source_url + '\n' : ''}ALLOWED characters: ${c.assets.characters.join(', ')}
ALLOWED backgrounds: ${c.assets.backgrounds.join(', ')}
ALLOWED icons: ${c.assets.icons.join(', ')}
${text ? '\nSOURCE PAGE TEXT:\n' + text : '\n(कोई source page नहीं दिया गया - web_search से जानकारी लो।)'}`;

return [{ json: {
  source_text: text, source_host: host, source_official: official,
  request: { model: c.claude_model, max_tokens: 8000, system,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: c.web_search_max_uses,
              user_location: { type: 'approximate', country: 'IN', region: 'Chhattisgarh' } }],
    messages: [{ role: 'user', content: user }] },
}}];
"""

VALIDATE = r"""
const c = $('Config').first().json;
const prep = $('Prepare prompt').first().json;
const resp = $('Claude: script').first().json;
const usage = resp.usage || {};
const blocks = resp.content || [];
const cited = [];
for (const b of blocks) for (const ci of (b.citations || [])) if (ci.url) cited.push({ url: ci.url, title: ci.title || '' });
// with web search the answer can be split over several text blocks: join them, take the outer JSON
const raw = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
const i0 = raw.indexOf('{'), i1 = raw.lastIndexOf('}');
let d;
try { d = JSON.parse(raw.slice(i0, i1 + 1)); }
catch (e) { throw new Error('Claude ने valid JSON नहीं लौटाया (stop_reason=' + resp.stop_reason + '): ' + raw.slice(-200)); }

const searches = (usage.server_tool_use || {}).web_search_requests || 0;
const cost = (usage.input_tokens || 0) / 1e6 * c.price_in_per_mtok + (usage.output_tokens || 0) / 1e6 * c.price_out_per_mtok
           + searches * c.price_per_web_search;
if (cost > c.max_cost_per_reel_usd) throw new Error('Script cost estimate $' + cost.toFixed(4) + ' > limit');

const okChar = n => c.assets.characters.includes(n) ? `characters/${n}.png` : null;
const okBg = n => c.assets.backgrounds.includes(n) ? `backgrounds/${n}.png` : 'backgrounds/csc_office.png';
const okIcon = n => n && c.assets.icons.includes(n) ? `icons/${n}.png` : null;
const cut = (s, n) => (s == null || s === 'null') ? null : String(s).trim().slice(0, n) || null;

const scriptMode = !!c.owner_script;
const maxChars = scriptMode ? 300 : 220;
const scenes = (d.scenes || []).slice(0, scriptMode ? 10 : 6).map((s, i) => ({
  id: 's' + (i + 1),
  tts_text: cut(s.tts_text, maxChars),
  subtitle: cut(s.tts_text, maxChars),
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
if (!scenes[0].characters.some(ch => ch.asset.includes('presenter')))
  scenes[0].characters.unshift({ asset: 'characters/presenter.png', position: 'left', enter: 'slide_left' });
scenes.push({ id: 'closing', tts_text: c.closing_line, subtitle: c.closing_line, headline: 'CK Online सेंटर, मैनपुर',
  bubble: null, characters: [{ asset: 'characters/presenter_wave.png', position: 'center', enter: 'pop' }],
  background: 'backgrounds/studio_blue.png', icon: null, tail_pad: 0.8, camera: { zoom_from: 1.0, zoom_to: 1.04 } });

// money rule (owner's standing rule) - relaxed only when the owner's own facts talk about money
const banned = new RegExp(c.banned, 'i');
if (!banned.test((c.owner_facts || '') + ' ' + (c.owner_script || ''))) {
  const texts = [d.title, d.caption, d.facebook_description, ...(d.hashtags || []),
    ...scenes.flatMap(s => [s.tts_text, s.headline, s.bubble && s.bubble.text])].filter(Boolean);
  const moneyHits = texts.filter(t => banned.test(t));
  if (moneyHits.length) throw new Error('पैसे से जुड़ा शब्द मिला, draft रोका गया: ' + moneyHits.join(' | ').slice(0, 300));
}

// sources: owner facts count as confirmed; everything else must name a source (informational flag only)
const claims = (d.claims || []).map(cl => ({ ...cl, owner: String(cl.source || '').trim().toLowerCase() === 'owner' }));
const unsourced = claims.filter(cl => !cl.owner && !/^https?:\/\//i.test(String(cl.source || '')));
const seen = new Set();
const sources = [...(c.source_url ? [{ url: c.source_url, title: 'दिया गया link' }] : []), ...(d.sources || []), ...cited]
  .filter(s => s && s.url && !seen.has(s.url) && seen.add(s.url))
  .map(s => ({ url: s.url, title: s.title || '', official: /\.(gov|nic)\.in(\/|$)/i.test(s.url), checked_at: new Date().toISOString() }));
const needs_review = !scriptMode && (unsourced.length > 0 || (d.uncertain || []).length > 0);

return [{ json: {
  title: cut(d.title, 80) || c.topic,
  scenes, caption: d.caption || '', hashtags: d.hashtags || [], facebook_description: d.facebook_description || '',
  owner_facts: c.owner_facts || '', owner_script: c.owner_script || '',
  sources, claims, unverified_claims: unsourced, uncertain: d.uncertain || [], needs_review,
  usage: { claude_input_tokens: usage.input_tokens || 0, claude_output_tokens: usage.output_tokens || 0,
           web_searches: searches, claude_cost_usd_estimate: Number(cost.toFixed(5)) },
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
    owner_facts: draft.owner_facts, owner_script: draft.owner_script, usage: draft.usage,
  },
  binary: $input.first().binary,
}];
"""


APPROVAL_TEXT = r"""
const d = $('Draft ready').first().json;
const lines = [];
lines.push((d.status === 'NEEDS_REVIEW' ? '⚠️ ध्यान से जाँचें' : '✅ Draft तैयार') + ' — ' + d.title);
lines.push('अवधि: ' + d.duration_s + ' सेकंड | web searches: ' + d.usage.web_searches + ' | Claude खर्च (अनुमान): $' + d.usage.claude_cost_usd_estimate);
lines.push('');
lines.push('📜 Script:');
d.script.forEach((s, i) => lines.push((i + 1) + '. ' + s));
if (d.owner_script) { lines.push(''); lines.push('✍️ आपकी script से बनी (शब्द वही रखे गए)'); }
if (d.owner_facts) { lines.push(''); lines.push('👤 आपकी दी हुई जानकारी (पक्की मानी गई):'); lines.push(d.owner_facts.slice(0, 500)); }
lines.push('');
lines.push('🔗 Sources:');
d.sources.slice(0, 6).forEach(s => lines.push('• ' + (s.official ? '[सरकारी] ' : '') + s.url));
if (d.unverified_claims.length) { lines.push('⚠️ बिना source के दावे:'); d.unverified_claims.forEach(c => lines.push('• ' + c.claim)); }
if (d.uncertain.length) { lines.push('❓ पक्का नहीं / sources में टकराव:'); d.uncertain.forEach(u => lines.push('• ' + u)); }
lines.push('');
lines.push('📝 Caption: ' + d.caption);
lines.push(d.hashtags.join(' '));
return [{ json: { text: lines.join('\n').slice(0, 3900), caption: (d.title + ' | ' + d.status).slice(0, 900) }, binary: $('Draft ready').first().binary }];
"""

DECISION = r"""
const r = $json.data || $json;
const pick = (...k) => { for (const x of k) if (r[x] !== undefined) return String(r[x]); return ''; };
const raw = pick('Decision', 'decision', 'फैसला').toLowerCase();
const decision = raw.startsWith('approve') ? 'approve' : raw.startsWith('regen') ? 'regenerate' : 'reject';
const when = raw.includes('6') ? '18' : 'now';
const note = pick('Note', 'note');
const cfg = $('Config').first().json;
const d = $('Draft ready').first().json;
return [{ json: { decision, when, note, job_id: d.job_id, title: d.title,
  caption: d.caption, hashtags: d.hashtags, facebook_description: d.facebook_description,
  topic: cfg.topic, source_url: cfg.source_url, owner_facts: cfg.owner_facts, owner_script: cfg.owner_script,
  notes: [cfg.notes, note ? 'पिछले draft पर फीडबैक: ' + note : ''].filter(Boolean).join('\n') } }];
"""

BUDGET_OK = r"""
const c = $('Config').first().json;
if ($json.usd_total >= c.monthly_budget_usd)
  throw new Error('इस महीने का Claude budget ($' + c.monthly_budget_usd + ') पूरा हो गया: $' + $json.usd_total + '. Config में monthly_budget_usd बढ़ाएँ।');
return [{ json: { ...c, month_spend_usd: $json.usd_total } }];
"""

COST = r"""
const c = $('Config').first().json;
const u = $json.usage || {};
const searches = (u.server_tool_use || {}).web_search_requests || 0;
const usd = (u.input_tokens || 0) / 1e6 * c.price_in_per_mtok + (u.output_tokens || 0) / 1e6 * c.price_out_per_mtok + searches * c.price_per_web_search;
return [{ json: { kind: 'script', usd: Number(usd.toFixed(5)), topic: c.topic,
  extra: { input_tokens: u.input_tokens || 0, output_tokens: u.output_tokens || 0, web_searches: searches } } }];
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
        "formDescription": "Topic डालें। Claude web पर अलग-अलग sources देखेगा। आपकी लिखी 'पक्की जानकारी' ज़रूर reel में जाएगी।",
        "formFields": {"values": [
            {"fieldLabel": "Topic", "placeholder": "जैसे: उद्यम रजिस्ट्रेशन की ज़रूरी बातें (script दें तो optional)"},
            {"fieldLabel": "पूरी script (मेरी लिखी)", "fieldType": "textarea", "placeholder": "अपनी script दें तो reel उसी के शब्दों से बनेगी (optional)"},
            {"fieldLabel": "पक्की जानकारी (मेरी तरफ़ से)", "fieldType": "textarea", "placeholder": "जो बात आप पक्का reel में चाहते हैं (optional)"},
            {"fieldLabel": "Source URL (optional)", "placeholder": "कोई ख़ास link हो तो (optional)"},
            {"fieldLabel": "Notes", "fieldType": "textarea", "placeholder": "कोई ख़ास बात जो reel में चाहिए (optional)"},
        ]},
        "responseMode": "onReceived",
        "options": {"respondWithOptions": {"values": {"formSubmittedText": "Reel बनना शुरू हो गया। 3-6 मिनट में approval के लिए तैयार होगी।"}}},
    }, webhookId="ck-reel-new-topic"),
    code("Config", [220, 300], CFG),
    http("Spend so far", [330, 460], "GET", R + "/ledger/summary", auth="header", cred=RCRED),
    code("Budget OK?", [440, 460], BUDGET_OK),
    http("Fetch official page", [440, 300], "GET", "={{ $('Config').first().json.source_url || 'https://example.invalid/' }}",
         headers={"User-Agent": "Mozilla/5.0 (CK Online reel bot)"},
         options={"timeout": 30000, "response": {"response": {"responseFormat": "text", "outputPropertyName": "html"}}},
         retryOnFail=False, onError="continueRegularOutput", alwaysOutputData=True),
    code("Prepare prompt", [660, 300], PREP),
    http("Claude: script", [880, 300], "POST", "https://api.anthropic.com/v1/messages",
         auth="anthropicApi", cred={"anthropicApi": {"id": "", "name": "Claude API"}},
         headers={"anthropic-version": "2023-06-01"},
         body="={{ JSON.stringify($json.request) }}", options={"timeout": 120000},
         retryOnFail=True, maxTries=2, waitBetweenTries=5000),
    code("Script cost", [990, 460], COST),
    http("Log cost", [1100, 460], "POST", R + "/ledger", auth="header", cred=RCRED,
         body="={{ JSON.stringify($json) }}", onError="continueRegularOutput"),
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

chain = ["नया Reel topic", "Config", "Spend so far", "Budget OK?", "Fetch official page", "Prepare prompt",
         "Claude: script", "Script cost", "Log cost", "Validate script",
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
    http("Log draft", [3630, 60], "POST", R + "/ledger", auth="header", cred=RCRED,
         body="={{ JSON.stringify({ kind: 'draft', usd: 0, topic: $('Config').first().json.topic, title: $json.title, job_id: $json.job_id, note: $json.status }) }}",
         onError="continueRegularOutput"),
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
             "fieldOptions": {"values": [{"option": "Approve – अभी publish"}, {"option": "Approve – शाम 6 बजे publish"},
                                         {"option": "Regenerate"}, {"option": "Reject"}]}},
            {"fieldLabel": "Note", "fieldType": "textarea", "placeholder": "Regenerate के लिए: क्या बदलना है?"}]},
        "options": {"limitWaitTime": {"values": {"limitType": "afterTimeInterval", "resumeAmount": 2, "resumeUnit": "days"}}}},
        credentials=TG, webhookId="ck-reel-approval"),
    code("Decision", [4400, 200], DECISION),
    if_node("Approved?", [4620, 200], "={{ $json.decision }}", "equals", "approve"),
    node("Publish reel", "n8n-nodes-base.executeWorkflow", 1.2, [4840, 100], {
        "workflowId": {"__rl": True, "value": "={{ $('Config').first().json.publish_workflow_id }}", "mode": "id"},
        "options": {"waitForSubWorkflow": False}}),
    node("Telegram: approved", "n8n-nodes-base.telegram", 1.2, [5060, 100], {
        "chatId": CHAT, "text": "={{ '✅ Approved: ' + $('Decision').first().json.title + ($('Decision').first().json.when === 'now' ? '\nअभी publish हो रही है, link थोड़ी देर में आएगा।' : '\nशाम 6 बजे publish होगी।') }}",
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
conn["Draft ready"] = {"main": [[{"node": "Log draft", "type": "main", "index": 0}]]}
conn["Log draft"] = {"main": [[{"node": "Approval text", "type": "main", "index": 0}]]}
conn["Approval text"] = {"main": [[{"node": "Telegram: video", "type": "main", "index": 0}]]}
conn["Telegram: video"] = {"main": [[{"node": "Telegram: approve?", "type": "main", "index": 0}]]}
conn["Telegram: approve?"] = {"main": [[{"node": "Decision", "type": "main", "index": 0}]]}
conn["Decision"] = {"main": [[{"node": "Approved?", "type": "main", "index": 0}]]}
conn["Publish reel"] = {"main": [[{"node": "Telegram: approved", "type": "main", "index": 0}]]}
conn["Approved?"] = {"main": [[{"node": "Publish reel", "type": "main", "index": 0}],
                              [{"node": "Regenerate?", "type": "main", "index": 0}]]}
conn["Regenerate?"] = {"main": [[{"node": "Regenerate draft", "type": "main", "index": 0}],
                                [{"node": "Telegram: rejected", "type": "main", "index": 0}]]}

wf = {"name": "CK Reel – Generate (topic → reel)", "nodes": nodes, "connections": conn,
      "settings": {"executionOrder": "v1", "saveManualExecutions": True, "timezone": "Asia/Kolkata",
                   **({"errorWorkflow": ERR_WF} if ERR_WF else {})}, "pinData": {}}
for n in nodes:
    if n["name"] == "Config":
        n["parameters"]["jsCode"] = n["parameters"]["jsCode"].replace("__PUB_WF__", PUB_WF)
out = Path(__file__).parent / "workflows" / "ck_reel_generate.json"
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8")
print(out, len(nodes), "nodes")
