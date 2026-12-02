#!/usr/bin/env node
/* cpp_patch14: NTTP 提取改为过滤 t==='num' 节点 (targs 里有 ',' 字符串占位, 非 targ 过滤会取到逗号) */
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
rep(`      if(!args.length && ty && ty.args){
        const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
        const n2 = litOf(ty.args.filter((x) => !(x && x.t === 'targ'))[0]);`,
`      if(!args.length && ty && ty.args){
        const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
        const n2 = litOf(ty.args.filter((x) => x && x.t === 'num')[0]);`, '14a.array-nttp-num');
rep(`      const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
      const outerN = litOf(type.args.filter((x) => !(x && x.t === 'targ'))[0]);
      const innerT = type.args.find((x) => x && x.t === 'targ');
      const innerN = innerT && innerT.type && innerT.type.args ? litOf(innerT.type.args.filter((x) => !(x && x.t === 'targ'))[0]) : null;`,
`      const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
      const outerN = litOf(type.args.filter((x) => x && x.t === 'num')[0]);
      const innerT = type.args.find((x) => x && x.t === 'targ');
      const innerN = innerT && innerT.type && innerT.type.args ? litOf(innerT.type.args.filter((x) => x && x.t === 'num')[0]) : null;`, '14b.brace-chunk-num');
fs.writeFileSync(P, src);
console.log('补丁完成:', n);
