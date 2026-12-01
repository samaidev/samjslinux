#!/usr/bin/env node
/* go.js 补丁 3: watchdog 内联虚拟泵 + atomic 用 ptrGet/ptrSet */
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

/* 1. watchdog 轮询内联虚拟泵 (主协程阻塞在虚拟定时器上时也能推进) */
rep(`      const watchdog = new Promise((res) => {
        const check = setInterval(() => {
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          }
        }, 1500);
        setTimeout(() => clearInterval(check), 60000);
      });`,
`      const pumpV = () => {
        // 虚拟时钟泵: 推进到最早到期并触发 (tick 计数停滞时)
        if(!this.vtimers.length) return false;
        this.vtimers.sort((x, y) => x.at - y.at);
        const now = this.vtimers[0].at;
        this.vclock = Math.max(this.vclock, now);
        const due = this.vtimers.filter(t => t.at <= now);
        this.vtimers = this.vtimers.filter(t => t.at > now);
        for(const t of due){
          if(t.ch && t.ch.__chan){ try { this.chanSendDirect(t.ch, t.at); } catch(e2){} }
          if(t.tick) t.tick();
          if(t.res) t.res();
        }
        return true;
      };
      const watchdog = new Promise((res) => {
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
      });`, 'watchdog-pump');

/* 2. atomic: __ptr 指针语义 */
rep(`    const cellOf = (p) => {
      if(p && p.__ref) return p;
      if(p && typeof p === 'object' && '__argcell' in p) return p.__argcell;
      return null;
    };
    const rd = (p) => { const c = cellOf(p); if(c) return iv.toNum(c.v && c.v.__ref ? c.v.get() : c.v); return iv.toNum(p && p.v !== undefined ? p.v : p); };
    const wr = (p, val) => { const c = cellOf(p); if(c){ if(c.v && c.v.__ref) c.v.set(val); else c.v = val; } else if(p && typeof p === 'object' && 'v' in p){ p.v = val; } return val; };`,
`    const rd = (p) => {
      if(p && p.__ptr) return iv.toNum(ptrGet(p));
      if(p && p.__ref) return iv.toNum(p.get());
      return iv.toNum(p && typeof p === 'object' && 'v' in p ? p.v : p);
    };
    const wr = (p, val) => {
      if(p && p.__ptr) ptrSet(p, val);
      else if(p && p.__ref) p.set(val);
      else if(p && typeof p === 'object' && 'v' in p) p.v = val;
      return val;
    };`, 'atomic-ptr');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
