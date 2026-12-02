/* 调试7: derefRef 递归探测 + get 链打印 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m = 'function derefRef(v){ if(v && v.__ref) return v.get(); return v; }';
if (!src.includes(m)) { console.log('MISS derefRef'); process.exit(1); }
src = src.replace(m, 'let __dd = 0;\nfunction derefRef(v){ if(v && v.__ref){ if(++__dd > 50) { console.error("[derefRef deep] depth=" + __dd); throw new Error("deref loop"); } const r = v.get(); __dd--; return r; } return v; }');
eval(src);
const NS_DEF = 'template <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  while (start < end) { T temp = arr[start]; arr[start] = arr[end]; arr[end] = temp; start++; end--; }\n}\ntemplate <typename T>\nvoid pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; i--) {\n    int max_index = 0;\n    for (int j = 0; j < i; j++) if (arr[j] > arr[max_index]) max_index = j;\n    if (max_index == i - 1) continue;\n    reverse(arr, 0, max_index);\n    reverse(arr, 0, i - 1);\n  }\n}\n';
const c = NS_DEF + 'int main() { vector<int> v = {3, 1, 2}; pancakeSort(v, 3); cout << v[1]; return 0; }';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 30)))).catch((e) => console.log('THROW', String(e).slice(0, 100)));
