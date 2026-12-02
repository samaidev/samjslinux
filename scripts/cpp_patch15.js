#!/usr/bin/env node
/* cpp_patch15: bindNTTP 维度映射修正 — 类型树中深度 d 的 NTTP 对应值的第 d 层长度 (v.length 为 1 层) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `      const dimAt = (vv, d) => { let x = vv; for(let k = 0; k < d; k++){ if(Array.isArray(x)) x = x[0]; else return null; } return Array.isArray(x) ? x.length : null; };`;
const to = `      const dimAt = (vv, d) => { let x = vv; for(let k = 0; k < d - 1; k++){ if(Array.isArray(x)) x = x[0]; else return null; } return Array.isArray(x) ? x.length : null; };`;
if(!src.includes(from)){ console.log('MISS patch15'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch15');
