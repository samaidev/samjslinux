#!/usr/bin/env node
/* cpp_patch19: 命名空间作用域内裸函数调用解析 — 当前函数 ns 前缀(s::p::)优先于全局/std 同名原生 */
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

/* nsStack 字段 */
rep(`    this.funcTemplates = new Map();
    this.classTemplates = new Map();
    this.depth = 0;`,
`    this.funcTemplates = new Map();
    this.classTemplates = new Map();
    this.nsStack = [];   // 当前执行函数的命名空间前缀栈 (s::p::f 内裸调用 reverse → s::p::reverse 优先)
    this.depth = 0;`, '19a.nsStack');

/* callFunc: 推入/恢复 ns 前缀 */
rep(`  async callFunc(f, args){
    if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
    this.depth++;
    try {
      f = this.pickOverloadFns(f, args) || f;
      const env = new CppEnv(f.env);`,
`  async callFunc(f, args){
    if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
    this.depth++;
    const prevNs = this.nsPrefix;
    if(f && f.name && f.name.includes('::') && !f.name.startsWith('<')) this.nsPrefix = f.name.replace(/::[^:]+$/, '');
    try {
      f = this.pickOverloadFns(f, args) || f;
      const env = new CppEnv(f.env);`, '19b.callFunc-push');

rep(`      } finally {
        while(env.dtors.length) await this.runDtor(env.dtors.pop());
      }
    } finally { this.depth--; }
  }
  async callValue(f, args){`,
`      } finally {
        while(env.dtors.length) await this.runDtor(env.dtors.pop());
      }
    } finally { this.depth--; this.nsPrefix = prevNs; }
  }
  async callValue(f, args){`, '19c.callFunc-restore');

/* callValue: 推入/恢复 ns 前缀 */
rep(`      if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
      this.depth++;
      try {
        const env = new CppEnv(f.env);`,
`      if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
      this.depth++;
      const prevNs = this.nsPrefix;
      if(f && f.name && f.name.includes('::') && !f.name.startsWith('<')) this.nsPrefix = f.name.replace(/::[^:]+$/, '');
      try {
        const env = new CppEnv(f.env);`, '19d.callValue-push');

/* callValue finally 恢复 — 定位其 depth-- */
const mRestore = src.match(/          if\(e2 instanceof RetSig\) return e2\.v;\n          throw e2;\n        \} finally \{\n(\s*)while\(env\.dtors\.length\) await this\.runDtor\(env\.dtors\.pop\(\)\);\n(\s*)\}\n(\s*)\} finally \{ this\.depth--;\}/);
if(mRestore){
  src = src.replace(/          if\(e2 instanceof RetSig\) return e2\.v;\n          throw e2;\n        \} finally \{\n(\s*)while\(env\.dtors\.length\) await this\.runDtor\(env\.dtors\.pop\(\)\);\n(\s*)\}\n(\s*)\} finally \{ this\.depth--;\}/,
    (mm) => mm.replace('} finally { this.depth--;', '} finally { this.depth--; this.nsPrefix = prevNs; }'));
  n++;
  console.log('ok 19e.callValue-restore');
} else { console.log('MISS 19e'); process.exitCode = 1; }

/* evalCall: 裸名优先按 ns 前缀解析 */
rep(`  async evalCall(e, env){
    let f = await this.eval(e.f, env);`,
`  async evalCall(e, env){
    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && this.nsPrefix && !env.cell(e.f.name)){
      // 命名空间内裸调用: s::p::f 体里的 reverse → 先找 s::p::reverse (C++ 作用域查找)
      const qn = this.nsPrefix + '::' + e.f.name;
      const qc = this.globals.cell(qn);
      f = qc ? qc.v : await this.eval(e.f, env);
    } else f = await this.eval(e.f, env);`, '19f.evalCall-scoped');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
