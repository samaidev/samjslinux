#!/usr/bin/env node
/* cpp_patch25:
 * a. 模板实参后置 break 允许运算符延展 (<< 等) — NTTP 表达式
 * b. looksLikeDecl: NAME 形式的内建类型名(array/vector 等)后必须跟声明符 — 变量名叫 array 不再误判
 * c. 构造初始化列表接受 CKW 名: Stack(int size) : stack(new T[size]) — stack 是关键字 token
 */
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

/* a. post-arg break 放行运算符 */
rep(`        // 内层类型可能已消耗 >> — 外层若见非模板标记则结束
        if(!at('<') && !at('>') && !at('>>') && !at(',')) break;`,
`        // 内层类型可能已消耗 >> — 外层若见非模板标记则结束 (运算符延展 NTTP 表达式除外)
        if(!at('<') && !at('>') && !at('>>') && !at(',') && !['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t)) break;`, '25a.postarg-ops');

/* b. looksLikeDecl NAME-内建名守卫 */
rep(`    if(t.t === 'NAME' && (BUILTIN_TYPES.has(t.v) || classSet.has(t.v))) return true;
    if(t.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){`,
`    if(t.t === 'NAME' && (BUILTIN_TYPES.has(t.v) || classSet.has(t.v))){
      // 内建容器名做变量名 (int* array = ...) — 后跟声明符才算声明
      const nb = toks[p+1];
      if(nb && (nb.t === 'NAME' || (nb.v && CKW.has(nb.t)) || nb.t === '<' || nb.t === '*' || nb.t === '&' || nb.t === '::' || nb.t === '(')) return true;
      return false;
    }
    if(t.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){`, '25b.lookslike-guard');

/* c. 构造初始化列表 CKW 名 */
rep(`        while(!at('{')){
          const iname = expect('NAME').v;`,
`        while(!at('{')){
          const it9 = peek();
          if(it9.t !== 'NAME' && !(it9.v && CKW.has(it9.t))) cerr2('语法错误: 需要 NAME 但遇到 ' + tokDesc(it9), it9.line);
          const iname = next().v;`, '25c.ctorinit-ckw');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
