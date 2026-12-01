#!/usr/bin/env node
/* cpp.js 补丁 2: 迭代器解引用/赋值、=default、memset/shuffle/异常类、callSync 暴露 */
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

/* 1. 右值解引用: *it → 元素 */
rep(`        if(e.op === '*'){
          const v = derefRef(await this.eval(e.e, env));
          if(v && v.__ref) return v.get();
          if(v && v.__boxed) return v.cell.v;
          return v;
        }`,
`        if(e.op === '*'){
          const v = derefRef(await this.eval(e.e, env));
          if(v && v.__iter) return v.v[v.pos];
          if(v && v.__ref) return v.get();
          if(v && v.__boxed) return v.cell.v;
          return v;
        }`, 'deref-rvalue');

/* 2. 左值解引用赋值: *it = val */
rep(`    if(lhs.t === 'un' && lhs.op === '*'){
      const p = await this.eval(lhs.e, env);
      if(p && p.__boxed){ p.cell.v = val; return; }
      if(p && p.__ref){ p.set(val); return; }
      throw new ThrowSig('无效的解引用赋值');
    }`,
`    if(lhs.t === 'un' && lhs.op === '*'){
      const p = await this.eval(lhs.e, env);
      if(p && p.__iter){ p.v[p.pos] = val; return; }
      if(p && p.__boxed){ p.cell.v = val; return; }
      if(p && p.__ref){ p.set(val); return; }
      throw new ThrowSig('无效的解引用赋值');
    }`, 'deref-assign');

/* 3. callSync 暴露给类方法 (list.sort 比较器) */
rep(`  function callSync(f, args){
    // 同步调用 CppFunc(用于 sort 比较器等回调)`,
`  globalThis.__cppCallSync = callSync;
  function callSync(f, args){
    // 同步调用 CppFunc(用于 sort 比较器等回调)`, 'callSync-expose');

/* 4. sortArrInPlace 修正 callSync 引用 */
rep(`  sortArrInPlace(arr, cmp){
    if(cmp && (cmp.__cppfunc || cmp.__native)){
      arr.sort((x, y) => { const r = cmp.__cppfunc ? this.callSyncFn(cmp, [x, y]) : cmp.fn([x, y]); return this.truthy(r) ? -1 : 1; });
      return;
    }`,
`  sortArrInPlace(arr, cmp){
    if(cmp && (cmp.__cppfunc || cmp.__native)){
      const syncFn = globalThis.__cppCallSync;
      arr.sort((x, y) => { const r = cmp.__cppfunc ? (syncFn ? syncFn(cmp, [x, y]) : null) : cmp.fn([x, y]); return this.truthy(r) ? -1 : 1; });
      return;
    }`, 'sortArrInPlace-fix');

/* 5. catchMatches 支持 __cppexc 标准异常 */
rep(`  catchMatches(v, ctype){
    if(!ctype) return true; // catch(...)
    const n = ctype.name;`,
`  catchMatches(v, ctype){
    if(!ctype) return true; // catch(...)
    const n = ctype.name;
    if(v && v.__cppexc) return n === v.excName || n === 'exception' || (v.excFamily || []).includes(n) || n === 'std::exception';`, 'catchMatches-exc');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
