#!/usr/bin/env node
/* py_patch8e.js — excIsSub 改为基于 globalThis.__pyExcParents 的稳健实现
 * 旧实现闭包引用的 PARENT_OF 在多套引导副本下状态不一致(实测 TypeError→Exception 返回 false)。
 * 新实现直接读已验证填充正确的 __pyExcParents(值可能为数组), 带环保护。
 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(F, 'utf8');
const from = `function excIsSub(child, parent){
  if(child === parent) return true;
  const P = (typeof PARENT_OF !== 'undefined' && PARENT_OF && PARENT_OF['Exception'] === 'BaseException') ? PARENT_OF : globalThis.__pyExcParents;
  if(!P) return false;`;
const to = `function excIsSub(child, parent){
  if(child === parent) return true;
  const P = globalThis.__pyExcParents;
  if(!P) return false;
  let c = child;
  let guard = 0;
  while(c && guard < 12){
    const pv = P[c];
    if(pv === undefined || pv === null) return false;
    const arr = Array.isArray(pv) ? pv : [pv];
    for(const nx of arr){ if(nx === parent) return true; }
    if(arr.length === 0) return false;
    c = arr[0];
    guard++;
  }
  return false;
}`;
if(!s.includes(from)){ console.log('MISS excIsSub'); process.exit(1); }
s = s.split(from).join(to);
fs.writeFileSync(F, s);
console.log('ok   excIsSub-robust\npy_patch8e done');
