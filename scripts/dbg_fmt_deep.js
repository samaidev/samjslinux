/* 调试9: fmtStream 打印元素真实结构 — 探测 vector 内容损坏 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m = "if(Array.isArray(x)) return '[' + x.map(v2 => this.fmtStream(v2, stream)).join(', ') + ']';";
if (!src.includes(m)) { console.log('MISS fmtStream arr'); process.exit(1); }
src = src.replace(m, "if(Array.isArray(x)){ globalThis.__fmtDepth = (globalThis.__fmtDepth || 0) + 1; if(globalThis.__fmtDepth > 6){ console.error('[fmt-deep] elem0=', JSON.stringify(x[0]).slice(0, 60), 'elem1=', JSON.stringify(x[1]).slice(0, 60), 'same-as-x:', x[1] === x, 'x1isarr:', Array.isArray(x[1]), 'x1len:', Array.isArray(x[1]) ? x[1].length : '-', 'x1ref:', !!(x[1] && x[1].__ref)); globalThis.__fmtDepth = 0; return '[?]'; } const r = '[' + x.map(v2 => this.fmtStream(v2, stream)).join(', ') + ']'; globalThis.__fmtDepth--; return r; }");
eval(src);
const NS_DEF = 'template <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  while (start < end) { T temp = arr[start]; arr[start] = arr[end]; arr[end] = temp; start++; end--; }\n}\ntemplate <typename T>\nvoid pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; i--) {\n    int max_index = 0;\n    for (int j = 0; j < i; j++) if (arr[j] > arr[max_index]) max_index = j;\n    if (max_index == i - 1) continue;\n    reverse(arr, 0, max_index);\n    reverse(arr, 0, i - 1);\n  }\n}\n';
const c = NS_DEF + 'int main() { vector<int> v = {3, 1, 2}; pancakeSort(v, 3); cout << v[1]; return 0; }';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 40))));
