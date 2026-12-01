#!/usr/bin/env node
/* go.js 补丁 4: Sleep/After 真实定时器兜底 (虚拟泵 + 双触发幂等) */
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

rep(`    const vSleep = (d) => new Promise((res) => {
      const at = (iv.vclock || 0) + Math.max(0, d);
      iv.vtimers.push({at, res});
    });`,
`    const vSleep = (d) => new Promise((res) => {
      let done = false;
      const fire = () => { if(!done){ done = true; res(); } };
      const at = (iv.vclock || 0) + Math.max(0, d);
      iv.vtimers.push({at, res: fire});
      // 真实定时器兜底: 主协程阻塞期间虚拟泵不可达时仍能唤醒
      setTimeout(fire, Math.min(Math.max(0, d) / 1000000, 5000));
    });`, 'sleep-fallback');

rep(`    N('After', (a) => {
      const ch = new GChan(1);
      const d = iv.toNum(a[0]);
      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch});
      return ch;
    });`,
`    N('After', (a) => {
      const ch = new GChan(1);
      const d = iv.toNum(a[0]);
      let sent = false;
      const fire = () => { if(!sent){ sent = true; try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} } };
      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch, res: fire});
      setTimeout(fire, Math.min(Math.max(0, d) / 1000000, 5000));
      return ch;
    });`, 'after-fallback');

rep(`    N('Tick', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      const arm = () => iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm});
      arm();
      return ch;
    });`,
`    N('Tick', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      let stopped = false;
      const arm = () => { if(!stopped) iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm}); };
      const realTick = () => { if(!stopped){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realTick, Math.min(d / 1000000, 5000)); } };
      arm(); setTimeout(realTick, Math.min(d / 1000000, 5000));
      return ch;
    });`, 'tick-fallback');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
