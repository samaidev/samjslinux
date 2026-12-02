/* opt_cpp_rust2.js — 微优化: cpp cell 单查 + cpp/rust evalBin 算术快路径(纯子表达式) */
'use strict';
const fs = require('fs');
function rep(file, from, to, tag){
  let s = fs.readFileSync(file, 'utf8');
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  fs.writeFileSync(file, s);
  console.log('ok', tag);
}
const CPP = '/home/z/my-project/download/samjs3/cpp.js';
const RUST = '/home/z/my-project/download/samjs3/rust.js';

/* 1. cpp CppEnv.cell 单次 Map 查找 */
rep(CPP, `  cell(n, create){
    let e = this;
    while(e){ if(e.v.has(n)) return e.v.get(n); e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;
  }`,
`  cell(n, create){
    let e = this;
    while(e){ const c = e.v.get(n); if(c !== undefined) return c; e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;
  }`, '1.cpp-cell');

/* 2. cpp evalBin 算术快路径: 两侧均为纯子表达式(ident/字面量)且都是数 */
rep(CPP, `  evalBin(e, env){`,
`  evalBin(e, env){
    {
      const op = e.op;
      if(op === '+' || op === '-' || op === '*' || op === '%'){
        const lt = e.l.t, rt = e.r.t;
        if((lt === 'ident' || lt === 'int' || lt === 'float' || lt === 'char') && (rt === 'ident' || rt === 'int' || rt === 'float' || rt === 'char')){
          const a = this.eval(e.l, env);
          const b = this.eval(e.r, env);
          if(typeof a === 'number' && typeof b === 'number' && !(op === '%' && b === 0)){
            if(op === '+') return a + b;
            if(op === '-') return a - b;
            if(op === '*') return a * b;
            return a % b;
          }
          /* 非数值或除零: 落回通用路径 (子表达式纯, 重算安全) */
        }
      }
    }`, '2.cpp-evalbin-fastpath');

/* 3. rust evalBin 算术快路径 */
rep(RUST, `  evalBin(e, env){`,
`  evalBin(e, env){
    {
      const op = e.op;
      if(op === '+' || op === '-' || op === '*' || op === '%'){
        const lt = e.l.t, rt = e.r.t;
        if((lt === 'ident' || lt === 'int' || lt === 'float' || lt === 'char') && (rt === 'ident' || rt === 'int' || rt === 'float' || rt === 'char')){
          const a = this.eval(e.l, env);
          const b = this.eval(e.r, env);
          if(typeof a === 'number' && typeof b === 'number' && !(op === '%' && b === 0)){
            if(op === '+') return a + b;
            if(op === '-') return a - b;
            if(op === '*') return a * b;
            return a % b;
          }
        }
      }
    }`, '3.rust-evalbin-fastpath');
console.log('done');
