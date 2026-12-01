#!/usr/bin/env node
/* go.js 补丁 2: 斜杠包短名注册 + 裸 for range + tick 进展泵 + exec 计数 */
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

/* 1. reg: 斜杠路径同时注册短名 */
rep(`  const reg = (name, factory) => this.modules.set(name, factory());`,
`  const reg = (name, factory) => {
    const mod = factory();
    this.modules.set(name, mod);
    const short = name.split('/').pop();
    if(short && short !== name && !this.modules.has(short)) this.modules.set(short, mod);
  };`, 'reg-shortname');

/* 2. 裸 for range x {} 语法 */
rep(`    const save = p;
    // range 探测: for k, v := range x / for v = range ch
    if(at('NAME') || at('_') || at(',')){`,
`    if(at('range')){
      // 裸 range: for range ch { }
      next();
      const iter = parseExpr();
      complitOff--;
      return {t: 'range', key: null, val: null, iter, body: parseBlock(), decl: false};
    }
    const save = p;
    // range 探测: for k, v := range x / for v = range ch
    if(at('NAME') || at('_') || at(',')){`, 'bare-range');

/* 3. 构造器加 tick 计数 */
rep(`    this.vclock = 0;            // 虚拟时钟(纳秒) — time.Sleep/After/Ticker 的确定性时间源
    this.vtimers = [];          // {at, res, ch} 定时器队列`,
`    this.vclock = 0;            // 虚拟时钟(纳秒) — time.Sleep/After/Ticker 的确定性时间源
    this.vtimers = [];          // {at, res, ch} 定时器队列
    this._ticks = 0;            // 语句执行计数 — 调度泵的进展探测`, 'ticks-init');

/* 4. exec 入口计数 */
rep(`  /* ---------- 语句 ---------- */
  async exec(st, env){
    switch(st.t){`,
`  /* ---------- 语句 ---------- */
  async exec(st, env){
    this._ticks = (this._ticks || 0) + 1;
    switch(st.t){`, 'exec-tick');

/* 5. 泵: 改为 tick 进展检测 (替换 vclock-pump 版本的整块) */
rep(`      let spins = 0;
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
      return {ok: true, code: 0};`,
`      let spins = 0;
      let lastTicks = -1;
      while(this.goroutines.size && spins < 30000){
        await new Promise((res) => setTimeout(res, 8));
        spins++;
        if(this._ticks !== lastTicks){ lastTicks = this._ticks; continue; }
        // 无进展: 有未决定时器 → 推进虚拟时钟到最早到期; 无 → 死锁
        if(this.vtimers.length){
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
          lastTicks = -1;
          continue;
        }
        await new Promise((res) => setTimeout(res, 30));
        if(this._ticks !== lastTicks){ lastTicks = this._ticks; continue; }
        this.errOut('fatal error: all goroutines are asleep - deadlock!\\n');
        return {ok: false, code: 2, deadlock: true};
      }
      return {ok: true, code: 0};`, 'pump-ticks');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
