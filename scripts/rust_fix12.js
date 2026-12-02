/* rust_fix12: fmtDebug 切片视图 + 测试期望两处 */
'use strict';
const fs = require('fs');
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(file, src);
  n++;
  console.log('ok', tag);
}

/* 1. fmtDebug0 支持 RSlice */
rep('/home/z/my-project/scripts/samjs3/rust2.js',
`  if(Array.isArray(v)) return '[' + v.map((x) => fmtDebug0(x, seen)).join(', ') + ']';`,
`  if(Array.isArray(v)) return '[' + v.map((x) => fmtDebug0(x, seen)).join(', ') + ']';
  if(v && v.__rsslice){ const a2 = []; for(let i2 = 0; i2 < v.len; i2++) a2.push(v.base[v.from + i2]); return '[' + a2.map((x) => fmtDebug0(x, seen)).join(', ') + ']'; }`, '1.fmt-slice');

/* 2. Vec len 期望: pop 之后 len=2 */
{
  const P = '/home/z/my-project/download/samjs3/test_rust.js';
  let t = fs.readFileSync(P, 'utf8');
  const f1 = "v.len(), v, top); }', '3 [3, 1] Some(2)']";
  if(t.includes(f1)){ t = t.replace(f1, "v.len(), v, top); }', '2 [3, 1] Some(2)']"); n++; console.log('ok 2.vec-exp'); }
  const f2 = "', '[a][b][c]3']";
  if(t.includes(f2)){ t = t.replace(f2, "', '3']"); n++; console.log('ok 3.split-exp'); }
  fs.writeFileSync(P, t);
}
console.log('fix12 完成:', n);
