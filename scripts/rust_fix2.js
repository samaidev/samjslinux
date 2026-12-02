#!/usr/bin/env node
/* rust_fix2: 路径调用修复 — ident 未命中时返回 {__rspath}, evalCall 解析 Type::fn */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/scripts/samjs3/rust2.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}
rep(`        throw new PanicSig('未定义的标识符: ' + e.name);
      }
      case 'un': {`,
`        if(e.name.includes('::')) return {__rspath: e.name};   // Type::fn 路径 — 由 evalCall 解析
        throw new PanicSig('未定义的标识符: ' + e.name);
      }
      case 'un': {`, '2a.ident-path');
rep(`    const f = await this.eval(e.f, env);
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    if(f && f.__rsclosure){`,
`    let f = await this.eval(e.f, env);
    if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    if(f && f.__rsclosure){`, '2b.call-mark');
rep(`    // 路径调用 Type::new() / variant 构造
    if(e.f.t === 'ident'){
      const name = e.f.name;`,
`    // 路径调用 Type::new() / variant 构造
    if(e.f.t === 'ident' || (f && f.t === 'fnpath')){
      const name = f.t === 'fnpath' ? f.name : e.f.name;`, '2c.path-name');
fs.writeFileSync(P, s);
console.log('完成:', n);
