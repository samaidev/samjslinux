/* 调试10: bindNTTP 内部打印 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m = '    for(const tp of tps){\n      if(tp && tp.nonType) env.declare(tp.name, found.has(tp.name) ? found.get(tp.name) : 0);\n    }';
if (!src.includes(m)) { console.log('MISS bindNTTP tail'); process.exit(1); }
src = src.replace(m, '    console.error("[nttp] fn=", f.name, "tps=", JSON.stringify(tps), "names=", JSON.stringify([...found.entries()]));\n' + m);
const m2 = '      const names = [];\n      (function walk(ty, d){';
if (!src.includes(m2)) { console.log('MISS walk'); process.exit(1); }
src = src.replace(m2, '      console.error("[nttp-walk] param=", pp.name, "ty=", JSON.stringify(pp.type));\n      const names = [];\n      (function walk(ty, d){');
eval(src);
const c = '#include <iostream>\n#include <array>\nusing namespace std;\ntemplate <typename T, std::size_t N>\nvoid first(std::array<T, N> &a) { cout << a[0] << " N=" << N << endl; }\nint main() { std::array<int, 3> a; a[0] = 7; first(a); return 0; }';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 40))));
