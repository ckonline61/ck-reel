'use strict';
// Unsplash (मुफ़्त license) की तस्वीरें एक बार server पर लाकर वहीं से दिखाई जाती हैं।
// कोई तस्वीर न आ पाए तो page उसके बिना भी पूरा दिखता है, और हर घंटे फिर कोशिश होती है।
const fs = require('fs'), path = require('path');
const U = 'https://images.unsplash.com/photo-';
const LIST = {
  phone: { id: '1766716946030-5869da2a0ead', r: 0.8, alt: 'अपनी दुकान के बाहर phone पर बात करते दुकानदार', by: 'Ramneek Singh' },
  form: { id: '1450101499163-c8848c66ca85', r: 0.62, alt: 'कागज़ पर फॉर्म भरते हाथ', by: 'Scott Graham' },
  student: { id: '1675664535418-959dd68004fd', r: 0.62, alt: 'Laptop पर online फॉर्म देखती छात्रा', by: 'Sanket Mishra' },
  cg: { id: '1673462107499-97848ff888b9', r: 0.75, alt: 'चित्रकोट जलप्रपात, बस्तर, छत्तीसगढ़', by: 'Unsplash' },
};
const SIZES = [640, 1200];
class Photos {
  constructor(dir, fetchFn = fetch) { this.dir = path.join(dir, 'photos'); this.fetchFn = fetchFn; this.mem = {}; fs.mkdirSync(this.dir, { recursive: true }); this.load(); }
  names() { return Object.keys(LIST).flatMap(k => SIZES.map(w => [k, w, `${k}-${w}.webp`])); }
  load() { for (const [, , f] of this.names()) { const p = path.join(this.dir, f); if (!this.mem[f] && fs.existsSync(p)) this.mem[f] = fs.readFileSync(p); } }
  async sync() {
    for (const [k, w, f] of this.names()) {
      if (this.mem[f]) continue;
      try {
        const x = LIST[k], r = await this.fetchFn(`${U}${x.id}?w=${w}&h=${Math.round(w * x.r)}&fit=crop&crop=faces,entropy&fm=webp&q=68`, { signal: AbortSignal.timeout(30000) });
        if (Number(r.headers.get('content-length')) > 1.5e6) throw new Error('तस्वीर बहुत बड़ी है');
        const b = Buffer.from(await r.arrayBuffer());
        if (!r.ok || b.length < 2000 || b.length > 1.5e6 || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('HTTP ' + r.status + ', ' + b.length + ' bytes');
        fs.writeFileSync(path.join(this.dir, f + '.tmp'), b); fs.renameSync(path.join(this.dir, f + '.tmp'), path.join(this.dir, f)); this.mem[f] = b;
      } catch (e) { console.error('[photo]', f, e.message); }
    }
  }
  get(f) { return Object.hasOwn(this.mem, f) ? this.mem[f] : null; }
  img(k, sizes, eager) {
    if (!SIZES.every(w => this.mem[`${k}-${w}.webp`])) return '';
    const x = LIST[k], w = 1200;
    return `<img src="/photo/${k}-1200.webp" srcset="/photo/${k}-640.webp 640w, /photo/${k}-1200.webp 1200w" sizes="${sizes}" width="${w}" height="${Math.round(w * x.r)}" alt="${x.alt}" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>`;
  }
}
module.exports = { Photos, LIST };
