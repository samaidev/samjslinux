#!/usr/bin/env node
/* py_patch8c.js — 修复默认参数索引: defIdx 只统计当前参数之前带默认值的形参
 * 旧逻辑 reduce 遍历全部形参, 后置默认值形参会把索引推过头 (如 children=() 排在 bwd=None 前 → 绑到 null)
 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(F, 'utf8');
const from = `        const defIdx = params.reduce((acc, q) => q === pp ? acc : (q.def ? acc + 1 : acc), 0);`;
const to = `        const pidx2 = params.indexOf(pp);
        let defIdx = 0;
        for(let qi2 = 0; qi2 < pidx2; qi2++) if(params[qi2].def) defIdx++;`;
if(!s.includes(from)){ console.log('MISS defIdx'); process.exit(1); }
s = s.replace(from, to);
fs.writeFileSync(F, s);
console.log('ok   defIdx-fix\npy_patch8c done');
