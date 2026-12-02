/* 调试: cerr2 带栈 + parseType 追踪 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
src = src.replace(
  'function cerr2(msg, line){ throw new CLexErr(msg, line || 0); }',
  'function cerr2(msg, line){ const e9 = new CLexErr(msg, line || 0); e9.jsstack = new Error().stack.split("\\n").slice(2, 8).map((s) => s.trim().slice(0, 110)).join(" | "); throw e9; }'
);
eval(src);
try {
  globalThis.__cppParse('namespace graph {\ntemplate <typename T>\nclass Graph {\npublic:\n  void addNode(T v) {}\n};\n}\nint main() { graph::Graph<int> g; g.addNode(5); return 0; }');
  console.log('parse OK');
} catch (e) {
  console.log('ERR @' + e.line, '\n' + (e.jsstack || 'nostack'));
}
