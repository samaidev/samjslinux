#!/usr/bin/env node
/* cpp_patch21: 引擎 deadline 机制 — Cpp.run({deadline}) 超时抛 __cppdeadline, 防忙循环挂死进程/页面 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* deadline 字段 + 检查方法 */
rep(`    this.nsStack = [];   // 当前执行函数的命名空间前缀栈 (s::p::f 内裸调用 reverse → s::p::reverse 优先)
    this.depth = 0;`,
`    this.nsStack = [];   // 当前执行函数的命名空间前缀栈 (s::p::f 内裸调用 reverse → s::p::reverse 优先)
    this.deadline = o.deadline || 0;   // 时间戳(ms); 超时抛 __cppdeadline
    this.depth = 0;`, '21a.deadline-field');

rep(`  async callFunc(f, args){
    if(this.depth > 800){`,
`  checkDeadline(){
    if(this.deadline && Date.now() > this.deadline){
      const e2 = new Error('执行超时 (busy loop?)');
      e2.__cppdeadline = true;
      throw e2;
    }
  }
  async callFunc(f, args){
    if(this.depth > 800){`, '21b.checkDeadline');

/* while / dowhile / for 循环检查 */
rep(`      case 'while': {
        while(this.truthy(await this.eval(st.cond, env))){
          try { await this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return;
      }`,
`      case 'while': {
        this.checkDeadline();
        while(this.truthy(await this.eval(st.cond, env))){
          try { await this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          this.checkDeadline();
        }
        return;
      }`, '21c.while');

rep(`      case 'dowhile': {
        do {
          try { await this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        } while(this.truthy(await this.eval(st.cond, env)));
        return;
      }`,
`      case 'dowhile': {
        do {
          try { await this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          this.checkDeadline();
        } while(this.truthy(await this.eval(st.cond, env)));
        return;
      }`, '21d.dowhile');

rep(`      case 'for': {
        const fe = new CppEnv(env);
        if(st.init) await this.exec(st.init, fe);
        while(st.cond === null || this.truthy(await this.eval(st.cond, fe))){
          try {
            await this.exec(st.body, fe);
            if(st.post) await this.eval(st.post, fe);
          } catch(e){
            if(e instanceof BreakSig) break;
            if(e instanceof ContSig){ if(st.post) await this.eval(st.post, fe); continue; }
            throw e;
          }
        }
        return;
      }`,
`      case 'for': {
        const fe = new CppEnv(env);
        if(st.init) await this.exec(st.init, fe);
        this.checkDeadline();
        while(st.cond === null || this.truthy(await this.eval(st.cond, fe))){
          try {
            await this.exec(st.body, fe);
            if(st.post) await this.eval(st.post, fe);
          } catch(e){
            if(e instanceof BreakSig) break;
            if(e instanceof ContSig){ if(st.post) await this.eval(st.post, fe); continue; }
            throw e;
          }
          this.checkDeadline();
        }
        return;
      }`, '21e.for');

/* deadline 信号处理 (runTop/formatErr) */
rep(`  formatErr(e){
    if(e && e.__throw){`,
`  formatErr(e){
    if(e && e.__cppdeadline) return {ok: false, code: 124, error: e.message + '\\n'};
    if(e && e.__throw){`, '21f.formatErr-deadline');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
