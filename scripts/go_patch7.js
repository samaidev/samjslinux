#!/usr/bin/env node
/* go.js 补丁 7: 死锁判定修正
 * 1. Go 语义: main 返回即程序退出 — 不再等残余 goroutine/判死锁(根治 240s 自旋与泄漏误报)
 * 2. 虚拟定时器挂起即不算死锁(watchdog 双重保险)
 * 3. Ticker.Stop 同时停真实定时器链
 * 4. __done 终止标志: runTop 返回后所有真实兜底定时器停止重排(node 进程可退出)
 */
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

/* 1. watchdog goroutine-0 死锁判定: 显式排除定时器挂起 */
rep(`          stalled++;
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          } else if(stalled > 300){
            // 15s 无任何进展 → 收敛为 deadlock, 交给主循环判定
            clearInterval(check);
            res('deadlock');
          }`,
`          stalled++;
          // 虚拟定时器挂起即不算死锁: pumpV 已推进, 若仍有定时器等待则继续等
          if(this.vtimers.length) return;
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          } else if(stalled > 300){
            // 15s 无任何进展(无定时器可推进) → 真·死锁
            clearInterval(check);
            res('deadlock');
          }`, 'watchdog-timer-guard');

/* 2. main 返回即退出: 替换自旋/死锁尾循环 */
rep(`      let spins = 0;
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
      return {ok: true, code: 0};`,
`      // Go 语义: main 返回即程序退出 — 残余 goroutine 一并终止(泄漏不判死锁)
      this.__done = true;
      this.vtimers = [];
      this.goroutines.clear();
      return {ok: true, code: 0};`, 'main-exit');

/* 3. 死锁返回路径也置 __done(终止兜底定时器链) */
rep(`      if(raced === 'deadlock'){
        this.errOut('fatal error: all goroutines are asleep - deadlock!\\n');
        return {ok: false, code: 2, deadlock: true};
      }`,
`      if(raced === 'deadlock'){
        this.__done = true;
        this.vtimers = [];
        this.errOut('fatal error: all goroutines are asleep - deadlock!\\n');
        return {ok: false, code: 2, deadlock: true};
      }`, 'deadlock-done');

/* 4. catch 路径置 __done */
rep(`      return {ok: true, code: 0};
    } catch(e){
      return this.formatErr(e);
    }
  }`,
`      return {ok: true, code: 0};
    } catch(e){
      this.__done = true;
      this.vtimers = [];
      this.goroutines.clear();
      return this.formatErr(e);
    }
  }`, 'catch-done');

/* 5. Ticker.Stop 停真实定时器链 */
rep(`      const tk = {C: ch, Stop(){ iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); }, Reset(d2){ /* 简化 */ }};`,
`      const tk = {C: ch, Stop(){ stopped2 = true; iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); }, Reset(d2){ /* 简化 */ }};`, 'ticker-stop');

/* 6. Sleep 兜底检查 __done */
rep(`      iv.vtimers.push({at, res: fire});
      // 真实定时器兜底: 主协程阻塞期间虚拟泵不可达时仍能唤醒
      setTimeout(fire, Math.min(Math.max(0, d) / 1000000, 5000));`,
`      iv.vtimers.push({at, res: fire});
      // 真实定时器兜底: 主协程阻塞期间虚拟泵不可达时仍能唤醒
      const ms2 = Math.min(Math.max(0, d) / 1000000, 5000);
      setTimeout(() => { if(!iv.__done) fire(); }, ms2);`, 'sleep-done-guard');

/* 7. After 兜底检查 __done */
rep(`      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch, res: fire});
      setTimeout(fire, Math.min(Math.max(0, d) / 1000000, 5000));
      return ch;`,
`      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch, res: fire});
      setTimeout(() => { if(!iv.__done) fire(); }, Math.min(Math.max(0, d) / 1000000, 5000));
      return ch;`, 'after-done-guard');

/* 8. Tick 兜底链: __done 停止重排 */
rep(`      const realTick = () => { if(!stopped){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realTick, Math.min(d / 1000000, 5000)); } };`,
`      const realTick = () => { if(!stopped && !iv.__done){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realTick, Math.min(d / 1000000, 5000)); } };`, 'tick-done-guard');

/* 9. NewTimer 兜底检查 __done */
rep(`      iv.vtimers.push({at: t.__at, ch, res: fire2});
      setTimeout(fire2, Math.min(Math.max(0, iv.toNum(a[0])) / 1000000, 5000));`,
`      iv.vtimers.push({at: t.__at, ch, res: fire2});
      setTimeout(() => { if(!iv.__done) fire2(); }, Math.min(Math.max(0, iv.toNum(a[0])) / 1000000, 5000));`, 'timer-done-guard');

/* 10. NewTicker 真实链: __done 停止重排 */
rep(`      const realArm = () => { if(!stopped2){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realArm, Math.min(d / 1000000, 5000)); } };`,
`      const realArm = () => { if(!stopped2 && !iv.__done){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realArm, Math.min(d / 1000000, 5000)); } };`, 'ticker-done-guard');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
