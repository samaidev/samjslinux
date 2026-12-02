#!/usr/bin/env node
/* py_patch8b.js — 解析器补 matmul 二元运算层级(parseMm) */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(F, 'utf8');
const log = [];
const fail = (t) => { console.log(log.join('\n') + '\nMISS ' + t); process.exit(1); };

  const from = `  function parseTerm(){
    let e = parseFactor();
    while(at('*') || at('/') || at('//') || at('%')){
      const op = next().t;
      e = {t:'binop', op, l:e, r:parseFactor(), line: e.line};
    }
    return e;
  }`;
  const to = `  function parseTerm(){
    let e = parseMm();
    while(at('*') || at('/') || at('//') || at('%')){
      const op = next().t;
      e = {t:'binop', op, l:e, r:parseMm(), line: e.line};
    }
    return e;
  }
  function parseMm(){ // matmul: 紧度介于 * 与一元之间 (x @ W)
    let e = parseFactor();
    while(at('@')){
      const line = next().line;
      e = {t:'binop', op: '@', l:e, r:parseFactor(), line};
    }
    return e;
  }`;
if(!s.includes(from)) fail('parseTerm');
s = s.replace(from, to);
log.push('ok   parseMm');

fs.writeFileSync(F, s);
console.log(log.join('\n') + '\npy_patch8b done');
