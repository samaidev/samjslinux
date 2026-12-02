/* rust_fix6: ..= 词法 + entry or_insert + iter_mut 引用化 */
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

/* 1. parseRange 处理 '..=' 单 token */
rep('rust1.js',
`  function parseRange(){
    // 0..n / 0..=n / a..  (范围优先级低 — 仅在特定上下文用; 此处宽松处理赋值右侧)
    const from = parseOr();
    if(at('..')){
      next();
      let incl = false;
      if(at('=')){ next(); incl = true; }`,
`  function parseRange(){
    // 0..n / 0..=n / a..  (范围优先级低 — 仅在特定上下文用; 此处宽松处理赋值右侧)
    const from = parseOr();
    if(at('..') || at('..=')){
      const inclTok = at('..=');
      next();
      let incl = inclTok;
      if(!inclTok && at('=')){ next(); incl = true; }`, '1.range-incl');

/* 2. 模式范围 '..=' */
rep('rust1.js',
`    if(t0.t === 'INT' || t0.t === 'FLOAT'){
      next();
      if(at('..')){
        next();
        let incl = false;
        if(at('=')){ next(); incl = true; }
        const to = expect('INT').v;
        return {p: 'range', from: t0.v, to, incl};
      }
      return {p: 'lit', v: t0.v};
    }`,
`    if(t0.t === 'INT' || t0.t === 'FLOAT'){
      next();
      if(at('..') || at('..=')){
        const inclTok = at('..=');
        next();
        let incl = inclTok;
        if(!inclTok && at('=')){ next(); incl = true; }
        const to = expect('INT').v;
        return {p: 'range', from: t0.v, to, incl};
      }
      return {p: 'lit', v: t0.v};
    }`, '2.pattern-incl');

/* 3. invokeMethod: __rsentry or_insert 派发 (async + sync) */
rep('rust2.js',
`  async invokeMethod(x, name, args, e){
    const recv = derefVal(x);`,
`  async invokeMethod(x, name, args, e){
    let xr = x;
    if(xr && xr.__rspath){
      const vi = this.resolveVariant(xr.__rspath, args);
      if(vi) xr = vi;
    }
    if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
    const recv = derefVal(xr);`, '3.entry-async');

rep('rust3.js',
`RustInterp.prototype.invokeMethodSync = function(x, name, args){
  const recv = U.derefVal(x);`,
`RustInterp.prototype.invokeMethodSync = function(x, name, args){
  let xr = x;
  if(xr && xr.__rspath){
    const vi = this.resolveVariant(xr.__rspath, args);
    if(vi) xr = vi;
  }
  if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
  const recv = U.derefVal(xr);`, '3b.entry-sync');

/* 4. iter_mut 返回元素引用 */
rep('rust3.js',
`      case 'iter': case 'iter_mut': case 'into_iter': return iterOf(v);`,
`      case 'iter': case 'into_iter': return iterOf(v);
      case 'iter_mut': {
        const n2 = arrLen(v);
        const refs = [];
        for(let i = 0; i < n2; i++) refs.push(new RRef(() => U.arrGet(v, i), (nv) => U.arrSet(v, i, nv)));
        return new RIter(refs);
      }`, '4.iter_mut-refs');

/* 5. 方法接收者 __rspath 变体派发 (async evalMethod 已有; rust2 invokeMethod 顶部兜底) */
rep('rust2.js',
`    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, []);
      if(vi) x = vi;
    }`,
`    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, args);
      if(vi) x = vi;
    }`, '5.method-path-args');

fs.writeFileSync(D + 'rust_fix6_done', '1');
console.log('fix6 完成:', n);
