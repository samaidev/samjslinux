/* 调试14: deadline 位置栈 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const needle = "if(e && e.__cppdeadline) return {ok: false, code: 124, error: e.message + '\\n'};";
if (!src.includes(needle)) { console.log('MISS deadline fmt'); process.exit(1); }
src = src.replace(needle, "if(e && e.__cppdeadline) return {ok: false, code: 124, error: e.message + ' [at] ' + String(e.stack || '').split('\\n').slice(1, 7).map((x) => x.trim().replace(/^at /, '').slice(0, 90)).join(' <- ') + '\\n'};");
globalThis.__cppTraceName = null;
eval(src);
(async () => {
  const srcf = fs.readFileSync('/tmp/realcode/cpp/bogo_sort.cpp', 'utf8');
  const cap = [];
  const r = await Cpp.run({code: srcf, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: '', deadline: Date.now() + 8000});
  console.log('ERR:', String(r.error || '').slice(0, 600));
})();
