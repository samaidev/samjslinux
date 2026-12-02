/* 调试13: pancake — evalCall 解析到的函数名 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m = '    } else f = await this.eval(e.f, env);\n    if(f && f.__emptyctor) return [];';
if (!src.includes(m)) { console.log('MISS evalCall tail'); process.exit(1); }
src = src.replace(m, '    } else f = await this.eval(e.f, env);\n    if(globalThis.__traceCalls && e.f && e.f.name) console.error("[call]", e.f.name, "->", f && (f.name || (f.__overloads && f.list[0] ? f.list[0].name : (f.__native ? "native:" + f.name : typeof f))), "nsPrefix=" + this.nsPrefix);\n    if(f && f.__emptyctor) return [];');
eval(src);
globalThis.__traceCalls = 1;
const c = fs.readFileSync('/tmp/realcode/cpp/pancake_sort.cpp', 'utf8');
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 60))));
