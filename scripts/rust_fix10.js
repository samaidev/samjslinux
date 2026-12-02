/* rust_fix10: 切片边界层级 + lexer 字符字面量 + map 索引不截断 */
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

/* 1. postfix '[': 边界用 parseOr (不含范围层), '..'/'..=' 由 '[' 自查 */
rep('rust1.js',
`      if(at('[')){ // 索引或切片
        next();
        let from = null, to = null, isSlice = false;
        if(at('..')){ isSlice = true; next(); if(at('=')){ next(); } if(!at(']')) to = parseExpr(); }
        else { from = parseExpr(); if(at('..')){ isSlice = true; next(); if(at('=')) next(); if(!at(']')) to = parseExpr(); } }
        expect(']');`,
`      if(at('[')){ // 索引或切片
        next();
        let from = null, to = null, isSlice = false;
        if(at('..')){ isSlice = true; next(); if(at('=')){ next(); } if(!at(']')) to = parseOr(); }
        else {
          from = parseOr();
          if(at('..') || at('..=')){ isSlice = true; next(); if(at('=')) next(); if(!at(']')) to = parseOr(); }
        }
        expect(']');`, '1.slice-levels');

/* 2. lexer 字符/生命周期: 修 match(null)[0] 崩溃 */
rep('rust1.js',
`    if(c === "'"){
      // 生命周期 'a / 字符 'x'
      if(/[A-Za-z_]/.test(src[i+1] || '') && src[i+2] === "'"){
        push('CHR', src[i+1]); i += 3; continue;
      }
      if(/[A-Za-z_][0-9]*/.test(src.slice(i+1, i+8).match(/^[A-Za-z_][A-Za-z0-9_]*/)[0] || '')){
        const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i+1))[0];
        if(src[i+1+m.length] === "'"){ push('LIFE', m); i += 1 + m.length + 1; continue; }
      }
      rerr2('无法识别的字符/生命周期', line);
    }`,
`    if(c === "'"){
      // 生命周期 'a / 字符 'x'
      if(/[A-Za-z_]/.test(src[i+1] || '') && src[i+2] === "'"){
        push('CHR', src[i+1]); i += 3; continue;
      }
      const m8 = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i+1, i+10));
      if(m8 && src[i+1+m8[0].length] === "'"){
        push('LIFE', m8[0]); i += 1 + m8[0].length + 1; continue;
      }
      rerr2('无法识别的字符/生命周期', line);
    }`, '2.char-literal');

/* 3. map 索引: __rsmap 分支不 Math.trunc (async + sync) */
rep('rust2.js',
`      case 'index': {
        const x = derefVal(await this.eval(e.x, env));
        const i = Math.trunc(derefVal(await this.eval(e.i, env)));
        if(Array.isArray(x) || (x && x.__rsslice)){
          if(i < 0 || i >= arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + arrLen(x) + ' but the index is ' + i);
          return arrGet(x, i);
        }
        if(x && x.__rsmap) return x.m.has(i) ? x.m.get(i) : null;
        if(typeof x === 'string') return x[i];
        return undefined;
      }`,
`      case 'index': {
        const x = derefVal(await this.eval(e.x, env));
        if(x && x.__rsmap){
          const k0 = derefVal(await this.eval(e.i, env));
          const kk = this.mapKey(k0);
          return x.m.has(kk) ? x.m.get(kk) : null;
        }
        const i = Math.trunc(derefVal(await this.eval(e.i, env)));
        if(Array.isArray(x) || (x && x.__rsslice)){
          if(i < 0 || i >= arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + arrLen(x) + ' but the index is ' + i);
          return arrGet(x, i);
        }
        if(typeof x === 'string') return x[i];
        return undefined;
      }`, '3.map-index-async');

rep('rust3.js',
`    case 'index': {
      const x = U.derefVal(this.evalSync(e.x, env));
      const i = Math.trunc(U.derefVal(this.evalSync(e.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){
        if(i < 0 || i >= U.arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + U.arrLen(x) + ' but the index is ' + i);
        return U.arrGet(x, i);
      }
      if(x && x.__rsmap){ const k = this.mapKey(i); return x.m.has(k) ? x.m.get(k) : null; }
      if(typeof x === 'string') return x[i];
      return undefined;
    }`,
`    case 'index': {
      const x = U.derefVal(this.evalSync(e.x, env));
      if(x && x.__rsmap){
        const k0 = U.derefVal(this.evalSync(e.i, env));
        const kk = this.mapKey(k0);
        return x.m.has(kk) ? x.m.get(kk) : null;
      }
      const i = Math.trunc(U.derefVal(this.evalSync(e.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){
        if(i < 0 || i >= U.arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + U.arrLen(x) + ' but the index is ' + i);
        return U.arrGet(x, i);
      }
      if(typeof x === 'string') return x[i];
      return undefined;
    }`, '3b.map-index-sync');

console.log('fix10 完成:', n);
