#!/usr/bin/env node
/* cpp.js 补丁 9: parseType 末端段 classSet 匹配 + Go 运行时大补丁 */
const fs = require('fs');
let n = 0;
const rep = (F, from, to, tag) => {
  let s = fs.readFileSync(F, 'utf8');
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  fs.writeFileSync(F, s);
  n++;
  console.log('ok  ', tag);
};

const CPP = '/home/z/my-project/download/samjs3/cpp.js';
rep(CPP, `      if(BUILTIN_TYPES.has(qual) || classSet.has(qual)){
        base = qual;
      } else { p = save5; }`,
`      const lastSeg = qual.split('::').pop();
      if(BUILTIN_TYPES.has(qual) || classSet.has(qual) || (lastSeg && classSet.has(lastSeg))){
        base = qual;
      } else { p = save5; }`, 'parseType-lastseg');

/* ---------- Go 运行时大补丁: 虚拟时钟调度器 + time/sync/atomic/math/rand ---------- */
const GO = '/home/z/my-project/download/samjs3/go.js';

/* 1. 构造器: 虚拟时钟 + 定时器队列 */
rep(GO, `    this.goroutines = new Set();
    this.modules = new Map();`,
`    this.goroutines = new Set();
    this.vclock = 0;            // 虚拟时钟(纳秒) — time.Sleep/After/Ticker 的确定性时间源
    this.vtimers = [];          // {at, res, ch} 定时器队列
    this.modules = new Map();`, 'go-vclock-init');

/* 2. runTop 等待环: 全员阻塞且有定时器时推进虚拟时间 */
rep(GO, `      let spins = 0;
      while(this.goroutines.size && spins < 3000){
        await new Promise((res) => setTimeout(res, 8));
        spins++;
        let allBlocked = true;
        for(const g of this.goroutines){ if(!g.__blocked){ allBlocked = false; break; } }
        if(allBlocked && this.goroutines.size > 0){
          await new Promise((res) => setTimeout(res, 30));
          allBlocked = true;
          for(const g of this.goroutines){ if(!g.__blocked){ allBlocked = false; break; } }
          if(allBlocked){
            this.errOut('fatal error: all goroutines are asleep - deadlock!\\n');
            return {ok: false, code: 2, deadlock: true};
          }
        }
      }
      return {ok: true, code: 0};`,
`      let spins = 0;
      while(this.goroutines.size && spins < 30000){
        // 虚拟时钟泵: 所有协程阻塞且有未决定时器 → 推进到最早到期
        let allBlocked = true;
        for(const g of this.goroutines){ if(!g.__blocked){ allBlocked = false; break; } }
        if(allBlocked && this.vtimers.length){
          this.vtimers.sort((x, y) => x.at - y.at);
          const due = this.vtimers.filter(t => t.at <= this.vtimers[0].at + 0);
          const now = this.vtimers[0].at;
          this.vclock = Math.max(this.vclock, now);
          this.vtimers = this.vtimers.filter(t => t.at > now);
          for(const t of due){
            if(t.ch && t.ch.__chan){ try { this.chanSendDirect(t.ch, t.at); } catch(e2){} }
            if(t.res) t.res();
          }
          await new Promise((res) => setTimeout(res, 1));
          spins++;
          continue;
        }
        await new Promise((res) => setTimeout(res, 8));
        spins++;
        allBlocked = true;
        for(const g of this.goroutines){ if(!g.__blocked){ allBlocked = false; break; } }
        if(allBlocked && this.goroutines.size > 0){
          await new Promise((res) => setTimeout(res, 30));
          allBlocked = true;
          for(const g of this.goroutines){ if(!g.__blocked){ allBlocked = false; break; } }
          if(allBlocked){
            this.errOut('fatal error: all goroutines are asleep - deadlock!\\n');
            return {ok: false, code: 2, deadlock: true};
          }
        }
      }
      return {ok: true, code: 0};`, 'go-vclock-pump');

/* 3. time 包: Sleep 虚拟化 + After/NewTimer/NewTicker/Tick/Now */
rep(GO, `  // ---- time ----
  reg('time', () => {
    const {m, N} = mkMod('time');
    m.ns.set('Second', 1000000000);
    m.ns.set('Millisecond', 1000000);
    m.ns.set('Minute', 60000000000);
    m.ns.set('Hour', 3600000000000);
    N('Now', () => ({__gtime: true, ns: Date.now() * 1000000, Unix(){ return Math.floor(Date.now() / 1000); }, UnixMilli(){ return Date.now(); }}));
    N('Since', () => 0);
    N('Sleep', (a) => new Promise((res) => {
      const ns = iv.toNum(a[0]);
      const ms = ns >= 1000000 ? ns / 1000000 : ns / 1000000;
      setTimeout(res, Math.min(ms, 5000));
    }));
    N('Duration', () => 0);
    return m;
  });`,
`  // ---- time (虚拟时钟版: 确定性 + 零真实等待) ----
  reg('time', () => {
    const {m, N} = mkMod('time');
    m.ns.set('Second', 1000000000);
    m.ns.set('Millisecond', 1000000);
    m.ns.set('Minute', 60000000000);
    m.ns.set('Hour', 3600000000000);
    N('Now', () => ({__gtime: true, ns: iv.vclock || Date.now() * 1000000, Unix(){ return Math.floor((iv.vclock || Date.now() * 1000000) / 1e9); }, UnixMilli(){ return Math.floor((iv.vclock || Date.now() * 1000000) / 1e6); }}));
    N('Since', (a) => (iv.vclock || 0));
    N('Until', (a) => 0);
    const vSleep = (d) => new Promise((res) => {
      const at = (iv.vclock || 0) + Math.max(0, d);
      iv.vtimers.push({at, res});
    });
    N('Sleep', (a) => vSleep(iv.toNum(a[0])));
    N('After', (a) => {
      const ch = new GChan(1);
      const d = iv.toNum(a[0]);
      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch});
      return ch;
    });
    N('Tick', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      const arm = () => iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm});
      arm();
      return ch;
    });
    N('NewTimer', (a) => {
      const ch = new GChan(1);
      const t = {C: ch, __at: (iv.vclock || 0) + Math.max(0, iv.toNum(a[0])), __armed: true,
        Stop(){ this.__armed = false; iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); return false; },
        Reset(d2){ this.Stop(); this.__at = (iv.vclock || 0) + Math.max(0, iv.toNum(d2)); this.__armed = true; iv.vtimers.push({at: this.__at, ch}); return true; }};
      iv.vtimers.push({at: t.__at, ch});
      return t;
    });
    N('NewTicker', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      const tk = {C: ch, Stop(){ iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); }, Reset(d2){ /* 简化 */ }};
      const arm = () => iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm});
      arm();
      return tk;
    });
    N('Duration', () => 0);
    N('ParseDuration', () => 0);
    return m;
  });`, 'go-time-vclock');

/* 4. sync: 真阻塞 Mutex/RWMutex + Once + 新包 sync/atomic + math/rand */
rep(GO, `  // ---- sync ----
  reg('sync', () => {
    const {m, N} = mkMod('sync');
    N('WaitGroup', () => ({__waitgroup: true, count: 0, waiters: [],
      Add(n){ this.count += iv.toNum(n); if(this.count <= 0){ this.count = 0; while(this.waiters.length) this.waiters.shift()(); } },
      Done(){ this.Add(-1); },
      Wait(){ if(this.count <= 0) return Promise.resolve(); return new Promise((res) => this.waiters.push(res)); },
    }));
    N('Mutex', () => ({__mutex: true,
      Lock(){ return Promise.resolve(); },
      Unlock(){ return null; },
    }));
    return m;
  });`,
`  // ---- sync (真阻塞互斥 + Once) ----
  reg('sync', () => {
    const {m, N} = mkMod('sync');
    N('WaitGroup', () => ({__waitgroup: true, count: 0, waiters: [],
      Add(n){ this.count += iv.toNum(n); if(this.count <= 0){ this.count = 0; while(this.waiters.length) this.waiters.shift()(); } },
      Done(){ this.Add(-1); },
      Wait(){ if(this.count <= 0) return Promise.resolve(); return new Promise((res) => this.waiters.push(res)); },
    }));
    N('Mutex', () => ({__mutex: true, held: false, q: [],
      Lock(){ if(!this.held){ this.held = true; return Promise.resolve(); } const self = this; return new Promise((res) => self.q.push(res)); },
      Unlock(){ const w = this.q.shift(); if(w){ w(); } else { this.held = false; } return null; },
      TryLock(){ if(this.held) return false; this.held = true; return true; },
    }));
    N('RWMutex', () => ({__mutex: true, held: false, q: [], rc: 0, wq: [],
      Lock(){ const f = this.Lock; return f.call(this); },
      Unlock(){ const w = this.q.shift(); if(w){ w(); } else { this.held = false; } return null; },
      RLock(){ if(!this.held){ this.rc++; return Promise.resolve(); } const self = this; return new Promise((res) => self.q.push(res)); },
      RUnlock(){ this.rc--; if(this.rc <= 0){ const w = this.q.shift(); if(w) w(); } return null; },
    }));
    N('Once', () => ({__once: true, done: false,
      Do(fn){ if(this.done) return null; this.done = true; const r = fn && fn.call ? fn.call({}) : iv.callFunc(fn, []); return r && r.then ? r : null; },
    }));
    N('NewCond', () => ({__cond: true, waiters: [],
      Wait(){ return new Promise((res) => this.waiters.push(res)); },
      Signal(){ const w = this.waiters.shift(); if(w) w(); return null; },
      Broadcast(){ while(this.waiters.length) this.waiters.shift()(); return null; },
    }));
    return m;
  });

  // ---- sync/atomic ----
  reg('sync/atomic', () => {
    const {m, N} = mkMod('sync/atomic');
    const cellOf = (p) => {
      if(p && p.__ref) return p;
      if(p && typeof p === 'object' && '__argcell' in p) return p.__argcell;
      return null;
    };
    const rd = (p) => { const c = cellOf(p); if(c) return iv.toNum(c.v && c.v.__ref ? c.v.get() : c.v); return iv.toNum(p && p.v !== undefined ? p.v : p); };
    const wr = (p, val) => { const c = cellOf(p); if(c){ if(c.v && c.v.__ref) c.v.set(val); else c.v = val; } else if(p && typeof p === 'object' && 'v' in p){ p.v = val; } return val; };
    const mkAdd = (w) => N(w, (a) => { const nv = rd(a[0]) + iv.toNum(a[1]); wr(a[0], nv); return nv; });
    mkAdd('AddInt64'); mkAdd('AddUint64'); mkAdd('AddInt32'); mkAdd('AddUint32');
    const mkLoad = (w) => N(w, (a) => rd(a[0]));
    mkLoad('LoadInt64'); mkLoad('LoadUint64'); mkLoad('LoadInt32'); mkLoad('LoadUint32'); mkLoad('LoadPointer');
    const mkStore = (w) => N(w, (a) => { wr(a[0], iv.toNum(a[1])); return null; });
    mkStore('StoreInt64'); mkStore('StoreUint64'); mkStore('StoreInt32'); mkStore('StoreUint32'); mkStore('StorePointer');
    N('CompareAndSwapInt64', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapUint64', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapInt32', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapUint32', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('SwapUint64', (a) => { const old = rd(a[0]); wr(a[0], iv.toNum(a[1])); return old; });
    N('SwapInt64', (a) => { const old = rd(a[0]); wr(a[0], iv.toNum(a[1])); return old; });
    return m;
  });

  // ---- math/rand (确定性 LCG) ----
  reg('math/rand', () => {
    const {m, N} = mkMod('math/rand');
    let st = 0x2f6e2b1 >>> 0;
    const nxt = () => { st = (Math.imul(st, 1103515245) + 12345) >>> 0; return st; };
    N('Seed', (a) => { st = (iv.toNum(a[0]) >>> 0) || 1; return null; });
    N('Int', () => nxt() >>> 1);
    N('Int63', () => nxt());
    N('Intn', (a) => { const n = iv.toNum(a[0]); if(n <= 0) throw new GPanic(null, 'invalid argument to Intn'); return nxt() % n; });
    N('Int63n', (a) => { const n = iv.toNum(a[0]); if(n <= 0) throw new GPanic(null, 'invalid argument to Int63n'); return nxt() % n; });
    N('Int31', () => nxt() >>> 1);
    N('Float64', () => nxt() / 4294967296);
    N('Float32', () => nxt() / 4294967296);
    N('Perm', (a) => { const n = iv.toNum(a[0]); const p = Array.from({length: n}, (_, i) => i); for(let i = n - 1; i > 0; i--){ const j = nxt() % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } return p; });
    N('Shuffle', (a) => { const arr = a[0]; const sw = a[1]; for(let i = arr.length - 1; i > 0; i--){ const j = nxt() % (i + 1); if(sw && sw.call) iv.callFunc(sw, [i, j]); } return null; });
    N('New', () => ({__rngobj: true, Intn(n2){ const n = iv.toNum(n2); return nxt() % n; }, Float64(){ return nxt() / 4294967296; }, Seed(s2){ st = (iv.toNum(s2) >>> 0) || 1; }}));
    return m;
  });`, 'go-sync-atomic-rand');

fs.writeFileSync('/tmp/patchlog.txt', String(n));
console.log('total', n, 'replacements');
