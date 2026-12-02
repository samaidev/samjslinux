#!/usr/bin/env node
/* cpp_patch22: std:: 限定名标记 — 词法层剥 std:: 时留 stdq 标记, 命名空间作用域解析不得劫持 std:: 调用 */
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

/* lexer: std::X → 带 stdq 标记 */
rep(`      if(s === 'std' && src[i] === ':' && src[i+1] === ':'){
        i += 2;
        let s2 = '';
        while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s2 += src[i]; i++; }
        toks.push({t: 'NAME', v: s2, line});
        continue;
      }`,
`      if(s === 'std' && src[i] === ':' && src[i+1] === ':'){
        i += 2;
        let s2 = '';
        while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s2 += src[i]; i++; }
        toks.push({t: 'NAME', v: s2, line, stdq: true});   // std:: 限定标记: 防止 ns 作用域解析劫持 std 调用
        continue;
      }`, '22a.lexer-stdq');

/* parsePrimary: ident 节点携带 stdq */
rep(`      case 'NAME':
      case 'cout': case 'cin': case 'cerr': case 'std':
      case 'string': case 'vector': case 'map': case 'set': case 'pair':
      case 'stack': case 'queue': case 'priority_queue': case 'deque': case 'size_t': case 'auto': {
        next();
        let e = {t: 'ident', name: t.v};`,
`      case 'NAME':
      case 'cout': case 'cin': case 'cerr': case 'std':
      case 'string': case 'vector': case 'map': case 'set': case 'pair':
      case 'stack': case 'queue': case 'priority_queue': case 'deque': case 'size_t': case 'auto': {
        next();
        let e = {t: 'ident', name: t.v, stdq: t.stdq};`, '22b.ident-stdq');

/* evalCall: stdq 名不做 ns 作用域解析 */
rep(`    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && this.nsPrefix){`,
`    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && !e.f.stdq && this.nsPrefix){`, '22c.evalCall-skip-stdq');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
