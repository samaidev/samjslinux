/* 调试2: qualified 分支逐路径追踪 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
src = src.replace(
  '      const after5 = peek();\n      if(BUILTIN_TYPES.has(lastSeg)){',
  '      const after5 = peek();\n      console.error("[qual p=" + p + "] qual=" + qual + " hasLast=" + classSet.has(lastSeg) + " hasQual=" + classSet.has(qual) + " after5=" + after5.t);\n      if(BUILTIN_TYPES.has(lastSeg)){'
);
src = src.replace(
  '      } else { p = save5; }\n    }\n    if(base === undefined && t0.t === \'NAME\'',
  '      } else { console.error("[qual BACKTRACK p=" + p + "]"); p = save5; }\n    }\n    if(base === undefined && t0.t === \'NAME\''
);
eval(src);
try {
  globalThis.__cppParse('namespace graph {\ntemplate <typename T>\nclass Graph {\npublic:\n  void addNode(T v) {}\n};\n}\nint main() { graph::Graph<int> g; g.addNode(5); return 0; }');
  console.log('parse OK');
} catch (e) {
  console.log('ERR @' + e.line, e.msg || e.message);
}
