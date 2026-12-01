#!/usr/bin/env node
/* go.js 补丁 5: watchdog 15s 停滞收敛上限 */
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

rep(`      const watchdog = new Promise((res) => {
        let lastT = -1;
        const check = setInterval(() => {
          if(this._ticks !== lastT){ lastT = this._ticks; return; }
          if(pumpV()){ lastT = -1; return; }
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          }
        }, 50);
        setTimeout(() => clearInterval(check), 60000);
      });`,
`      const watchdog = new Promise((res) => {
        let lastT = -1;
        let stalled = 0;
        const check = setInterval(() => {
          if(this._ticks !== lastT){ lastT = this._ticks; stalled = 0; return; }
          if(pumpV()){ lastT = -1; stalled = 0; return; }
          stalled++;
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          } else if(stalled > 300){
            // 15s 无任何进展 → 收敛为 deadlock, 交给主循环判定
            clearInterval(check);
            res('deadlock');
          }
        }, 50);
        setTimeout(() => clearInterval(check), 60000);
      });`, 'watchdog-cap');

fs.writeFileSync(F, s);
console.log('total', n);
