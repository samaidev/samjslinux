#!/usr/bin/env node
/* go.js 补丁 6: NewTimer/NewTicker 真实兜底 + wg.Go 垫片 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(F, 'utf8');
let n = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok  ', tag);
};

rep(`      iv.vtimers.push({at: t.__at, ch});
      return t;`,
`      let fired2 = false;
      const fire2 = () => { if(!fired2){ fired2 = true; try { iv.chanSendDirect(ch, t.__at); } catch(e2){} } };
      iv.vtimers.push({at: t.__at, ch, res: fire2});
      setTimeout(fire2, Math.min(Math.max(0, iv.toNum(a[0])) / 1000000, 5000));
      return t;`, 'timer-fallback');

rep(`      const arm = () => iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm});
      arm();
      return tk;`,
`      let stopped2 = false;
      const realArm = () => { if(!stopped2){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realArm, Math.min(d / 1000000, 5000)); } };
      const arm = () => { if(!stopped2) iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm}); };
      arm(); setTimeout(realArm, Math.min(d / 1000000, 5000));
      return tk;`, 'ticker-fallback');

rep(`      Done(){ this.Add(-1); },`,
`      Done(){ this.Add(-1); },
      Go(fn){ this.Add(1); iv.spawnGoroutinePre(fn, []); return null; },`, 'wg-go-shim');

fs.writeFileSync(F, s);
console.log('total', n);
