/* 调试3: 追踪函数调用序列 — 找无限递归源 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m1 = '  async callValue(f, args){';
if (!src.includes(m1)) { console.log('MISS callValue marker'); process.exit(1); }
src = src.replace(m1, '  async callValue(f, args){ if(f && f.name && f.__cppfunc) console.error("[callValue]", f.name, "d=" + this.depth);');
const m2 = '  async callFunc(f, args){';
if (!src.includes(m2)) { console.log('MISS callFunc marker'); process.exit(1); }
src = src.replace(m2, '  async callFunc(f, args){ if(f && f.name && f.__cppfunc) console.error("[callFunc]", f.name, "d=" + this.depth);');
eval(src);
const NS_DEF = 'template <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  while (start < end) { T temp = arr[start]; arr[start] = arr[end]; arr[end] = temp; start++; end--; }\n}\ntemplate <typename T>\nvoid pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; i--) {\n    int max_index = 0;\n    for (int j = 0; j < i; j++) if (arr[j] > arr[max_index]) max_index = j;\n    if (max_index == i - 1) continue;\n    reverse(arr, 0, max_index);\n    reverse(arr, 0, i - 1);\n  }\n}\n';
const c = NS_DEF + 'int main() { vector<int> v = {3, 1, 2}; pancakeSort(v, 3); cout << v[0]; return 0; }';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 30))));
