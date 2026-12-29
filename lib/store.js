'use strict';
// एक JSON file में सारा data। हर बदलाव पहले disk पर पक्का लिखा जाता है, तभी memory में माना जाता है।
const fs = require('fs'), path = require('path');
const empty = () => ({ version: 1, orders: [], subs: [], jobs: [], seen: {}, sources: {}, auth: null, lastRun: null, lastNotify: null });

class Store {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'data.json');
    fs.mkdirSync(dir, { recursive: true });
    this.data = this.load();
  }
  load() {
    for (const f of [this.file, this.file + '.bak']) {
      if (!fs.existsSync(f)) continue;
      try { return { ...empty(), ...JSON.parse(fs.readFileSync(f, 'utf8')) }; }
      catch (e) { console.error('[store] खराब file:', f, e.message); try { fs.copyFileSync(f, f + '.corrupt-' + Date.now()); } catch {} }
    }
    return empty();
  }
  // fn draft को बदलता है; लिखना fail हुआ तो memory पुरानी ही रहती है और error ऊपर जाता है।
  // wipe: हटाई गई निजी जानकारी .bak में भी न बचे
  update(fn, wipe) {
    const draft = structuredClone(this.data);
    const out = fn(draft);
    const tmp = this.file + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(draft)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(tmp, this.file);
    if (wipe) try { fs.copyFileSync(this.file, this.file + '.bak'); } catch (e) { console.error('[store] bak:', e.message); }
    this.data = draft;
    return out;
  }
}
module.exports = { Store };
