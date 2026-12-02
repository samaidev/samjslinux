#!/usr/bin/env node
/* cpp_patch20: std::shuffle 洗牌调用序号混入 — 固定 LCG 序列下避免排列循环 (bogo_sort 死循环根因) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `  G('shuffle', N('shuffle', (a) => {
    const arr = a[0] && a[0].__iter ? a[0].v : (Array.isArray(a[0]) ? a[0] : null);
    const start = a[0] && a[0].__iter ? a[0].pos : 0;
    const end = a[1] && a[1].__iter ? a[1].pos : (arr ? arr.length : 0);
    if(!arr) return undefined;
    const rand32 = () => {
      const eng = a[2];
      if(eng && eng.__native) return iv.toInt(eng.fn([])) >>> 0;
      if(typeof eng === 'function') return iv.toInt(eng()) >>> 0;
      return (Date.now() * 2654435761) >>> 0;
    };
    for(let i = end - 1; i > start; i--){
      const j = start + (rand32() % (i - start + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return undefined;
  }));`;
const to = `  let __shuffleCalls = 0;
  G('shuffle', N('shuffle', (a) => {
    const arr = a[0] && a[0].__iter ? a[0].v : (Array.isArray(a[0]) ? a[0] : null);
    const start = a[0] && a[0].__iter ? a[0].pos : 0;
    const end = a[1] && a[1].__iter ? a[1].pos : (arr ? arr.length : 0);
    if(!arr) return undefined;
    const salt = (++__shuffleCalls) * 0x9E3779B9;
    const rand32 = () => {
      const eng = a[2];
      let raw;
      if(eng && eng.__native) raw = iv.toInt(eng.fn([])) >>> 0;
      else if(typeof eng === 'function') raw = iv.toInt(eng()) >>> 0;
      else raw = (Date.now() * 2654435761) >>> 0;
      return (raw ^ salt) >>> 0;   // 混入调用序号: 同一引擎序列的相邻 shuffle 互不相同, 避免排列循环
    };
    for(let i = end - 1; i > start; i--){
      const j = start + (rand32() % (i - start + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return undefined;
  }));`;
if(!src.includes(from)){ console.log('MISS patch20'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch20');
