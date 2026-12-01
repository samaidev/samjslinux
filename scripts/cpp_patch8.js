#!/usr/bin/env node
/* cpp.js 补丁 8: 命名空间限定类型识别(graph::Graph<int> g) */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/cpp.js';
let s = fs.readFileSync(F, 'utf8');
let n = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok  ', tag);
};

/* 1. looksLikeDecl: 命名空间限定类型链 */
rep(`  function looksLikeDecl(){
    // 当前位置是否声明语句: 任何类型 token 开头
    const t = peek();
    if(t.t === 'const' || t.t === 'static' || t.t === 'constexpr' || t.t === 'inline') return true;
    if(t.t === 'NAME' && (BUILTIN_TYPES.has(t.v) || classSet.has(t.v))) return true;`,
`  function looksLikeDecl(){
    // 当前位置是否声明语句: 任何类型 token 开头
    const t = peek();
    if(t.t === 'const' || t.t === 'static' || t.t === 'constexpr' || t.t === 'inline') return true;
    if(t.t === 'NAME' && (BUILTIN_TYPES.has(t.v) || classSet.has(t.v))) return true;
    if(t.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){
      // 命名空间限定: graph::Graph<int> g — 链末端是类型名才算声明
      let i = p;
      while(toks[i] && toks[i].t === 'NAME' && toks[i+1] && toks[i+1].t === '::') i += 2;
      const last = toks[i];
      if(last && last.t === 'NAME' && (BUILTIN_TYPES.has(last.v) || classSet.has(last.v))) return true;
    }`, 'looksLikeDecl-qual');

/* 2. parseType: 命名空间前缀消费 */
rep(`    let base;
    const t0 = peek();
    if(t0.t === 'NAME' && (BUILTIN_TYPES.has(t0.v) || classSet.has(t0.v)) || isTypeName(t0)){`,
`    let base;
    const t0 = peek();
    if(t0.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){
      // 命名空间限定类型: graph::Graph — 消费前缀, 取末端类型名
      const save5 = p;
      let qual = t0.v; next();
      while(at('::') && toks[p+1] && toks[p+1].t === 'NAME'){ next(); qual += '::' + next().v; }
      if(BUILTIN_TYPES.has(qual) || classSet.has(qual)){
        base = qual;
      } else { p = save5; }
    }
    if(base === undefined && t0.t === 'NAME' && (BUILTIN_TYPES.has(t0.v) || classSet.has(t0.v)) || isTypeName(t0)){`, 'parseType-qual');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
