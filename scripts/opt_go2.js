/* opt_go2.js — 修复跨 IIFE 作用域: GSLOW/分析器经 globalThis 桥接 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  console.log('ok', tag);
}
rep(`class GEnv {`,
`globalThis.__gSyncSlow = GSLOW;
globalThis.__gSyncableFn = gSyncable;
globalThis.__gStmtSyncableFn = gStmtSyncable;
class GEnv {`, '1.chunk2-export');
rep(`const GoInterp = globalThis.__goInterp;`,
`const GoInterp = globalThis.__goInterp;
const GSLOW = globalThis.__gSyncSlow;
const gSyncable = globalThis.__gSyncableFn;
const gStmtSyncable = globalThis.__gStmtSyncableFn;`, '2.chunk3-import');
fs.writeFileSync(P, s);
console.log('done');
