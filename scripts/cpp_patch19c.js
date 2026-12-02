#!/usr/bin/env node
/* cpp_patch19c: evalCall 作用域解析修正 — 局部变量(非 globals)才让位; ns 候选优先于全局同名原生 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && this.nsPrefix && !env.cell(e.f.name)){
      // 命名空间内裸调用: s::p::f 体里的 reverse → 先找 s::p::reverse (C++ 作用域查找)
      const qn = this.nsPrefix + '::' + e.f.name;
      const qc = this.globals.cell(qn);
      f = qc ? qc.v : await this.eval(e.f, env);
    } else f = await this.eval(e.f, env);`;
const to = `    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && this.nsPrefix){
      // 命名空间内裸调用: s::p::f 体里的 reverse → 先找 s::p::reverse (C++ 作用域查找; 局部变量除外)
      let hasLocal = false;
      { let e9 = env; while(e9 && e9.parent){ if(e9.v.has(e.f.name)){ hasLocal = true; break; } e9 = e9.parent; } }
      const qn = this.nsPrefix + '::' + e.f.name;
      const qc = this.globals.cell(qn);
      if(qc && !hasLocal) f = qc.v;
      else f = await this.eval(e.f, env);
    } else f = await this.eval(e.f, env);`;
if(!src.includes(from)){ console.log('MISS 19c'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok 19c');
