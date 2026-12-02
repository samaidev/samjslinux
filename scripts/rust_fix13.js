/* rust_fix13: Ordering/cmp/fn类型/clamp/is_multiple_of — 真实仓语料缺口 */
'use strict';
const fs = require('fs');
const D = '/home/z/my-project/scripts/samjs3/';
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(D + file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(D + file, src);
  n++;
  console.log('ok', tag);
}

/* 1. parseType: fn(&T, &T) -> Ordering 函数指针类型 */
rep('rust1.js',
`  function parseType(){
    if(at('&')){ next(); while(at('mut') || at('LIFE')) next(); return parseType(); }`,
`  function parseType(){
    if(at('&')){ next(); while(at('mut') || at('LIFE')) next(); return parseType(); }
    if(at('fn')){ // 函数指针类型 fn(&T, &T) -> Ordering
      next();
      if(at('(')){ let d = 1; next(); while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '(') d++; else if(t.t === ')') d--; } }
      if(at('->')){ next(); parseType(); }
      return {name: 'fn'};
    }`, '1.fn-type');

/* 2. Ordering 变体预注册 */
rep('rust2.js',
`    this.enumAliases.set('Err', {enum: 'Result', variant: 'Err'});
    this.deadline = o.deadline || 0;`,
`    this.enumAliases.set('Err', {enum: 'Result', variant: 'Err'});
    this.enumAliases.set('Less', {enum: 'Ordering', variant: 'Less'});
    this.enumAliases.set('Equal', {enum: 'Ordering', variant: 'Equal'});
    this.enumAliases.set('Greater', {enum: 'Ordering', variant: 'Greater'});
    this.knownVariants.add('Less');
    this.knownVariants.add('Equal');
    this.knownVariants.add('Greater');
    this.deadline = o.deadline || 0;`, '2.ordering-preseed');

/* 3. .cmp 内建 (number/string) → Ordering 枚举 */
rep('rust3.js',
`      case 'pow': { const e = A(0); const r = Math.pow(n, e); return Number.isInteger(n) && Number.isInteger(e) && Math.abs(r) < 1e15 ? Math.round(r) : r; }`,
`      case 'cmp': { const c = U.rustCmp(n, A(0)); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'clamp': { const lo = A(0), hi = A(1); return Math.min(Math.max(n, lo), hi); }
      case 'is_multiple_of': return A(0) !== 0 && n % A(0) === 0;
      case 'pow': { const e = A(0); const r = Math.pow(n, e); return Number.isInteger(n) && Number.isInteger(e) && Math.abs(r) < 1e15 ? Math.round(r) : r; }`, '3.num-cmp');

rep('rust3.js',
`      case 'eq': return s === A(0);`,
`      case 'cmp': { const c = U.rustCmp(s, String(A(0))); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'eq': return s === A(0);`, '3b.str-cmp');

console.log('fix13 完成:', n);
