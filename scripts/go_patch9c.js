#!/usr/bin/env node
/* go_patch9c.js — sort.Slice/SliceStable/SliceIsSorted 改为索引语义
 * Go 闭包 func(i, j int) 收到的是索引; 旧实现传元素值, 闭包内 xs[i] 取 undefined
 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(F, 'utf8');
const log = [];
const fail = (t) => { fs.writeFileSync(F, s); console.log(log.join('\n') + '\nMISS ' + t); process.exit(1); };
const repOnce = (from, to, tag) => {
  if(s.includes(to)){ log.push('skip ' + tag); return; }
  if(!s.includes(from)) fail(tag);
  s = s.split(from).join(to);
  log.push('ok   ' + tag);
};

repOnce(
  `    N('Slice', (a) => { const arr = a[0]; const less = a[1]; arr.sort((x, y) => { const lv = iv.callSync2 ? null : null; return iv.truthyLess(less, x, y); }); return null; });`,
  `    N('Slice', (a) => { const arr = a[0]; const less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, ia, ib)) return -1; if(iv.truthyLess(less, ib, ia)) return 1; return 0; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });`,
  'slice-idx'
);
repOnce(
  `    N('SliceIsSorted', (a) => { const arr = a[0], less = a[1]; for(let i = 1; i < arr.length; i++) if(iv.truthy2(less, arr[i], arr[i-1])) return false; return true; });`,
  `    N('SliceIsSorted', (a) => { const arr = a[0], less = a[1]; for(let i = 1; i < arr.length; i++) if(iv.truthyLess(less, i, i - 1)) return false; return true; });`,
  'sliceissorted-idx'
);
repOnce(
  `    N('SliceStable', (a) => { const arr = a[0], less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, arr[ia], arr[ib])) return -1; if(iv.truthyLess(less, arr[ib], arr[ia])) return 1; return ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });`,
  `    N('SliceStable', (a) => { const arr = a[0], less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, ia, ib)) return -1; if(iv.truthyLess(less, ib, ia)) return 1; return ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });`,
  'slicestable-idx'
);

fs.writeFileSync(F, s);
console.log(log.join('\n') + '\ngo_patch9c done');
