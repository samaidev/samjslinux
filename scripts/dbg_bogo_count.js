/* 调试15: bogo 内 shuffle/is_sorted 计数 + 当前函数名 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
// 计数 shuffle
const ms = "let __shuffleCalls = 0;";
if (!src.includes(ms)) { console.log('MISS shuffle counter'); process.exit(1); }
src = src.replace(ms, ms + "\nglobalThis.__shuffles = 0;");
src = src.replace("    const salt = (++__shuffleCalls) * 0x9E3779B9;", "    globalThis.__shuffles++;\n    const salt = (++__shuffleCalls) * 0x9E3779B9;");
// callValue 记录当前函数
const mv = '  async callValue(f, args){';
src = src.replace(mv, mv + ' if(f) globalThis.__curFn = f.name || (f.__overloads && f.list[0] ? f.list[0].name : "?");');
const mf = '  async callFunc(f, args){';
src = src.replace(mf, mf + ' if(f) globalThis.__curFn = f.name || "?";');
eval(src);
(async () => {
  const srcf = fs.readFileSync('/tmp/realcode/cpp/bogo_sort.cpp', 'utf8');
  const cap = [];
  const t0 = Date.now();
  const iv0 = globalThis.Cpp;
  const r = await Cpp.run({code: srcf, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: '', deadline: Date.now() + 8000});
  console.log('shuffles:', globalThis.__shuffles, 'elapsed:', Math.round(Date.now() - t0), 'ms, lastFn:', globalThis.__curFn);
  console.log('OUT tail:', JSON.stringify(cap.join('').slice(-100)));
})();
