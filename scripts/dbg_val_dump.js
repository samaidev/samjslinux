/* 调试5: 检查排序后 vector 元素的实际 JS 值 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const sig = 'streamWrite(x, v){';
if (!src.includes(sig)) { console.log('MISS streamWrite sig'); process.exit(1); }
src = src.replace(sig, 'streamWrite(x, v){ try { if(v === null || typeof v === "object") console.error("[val]", Array.isArray(v) ? "arr[" + v.length + "] " + JSON.stringify(v).slice(0, 60) : (v && v.constructor ? v.constructor.name : typeof v), v && v.__ref ? "REF->" + JSON.stringify(v.get()).slice(0, 40) : ""); } catch (_e) {} return this.__origStreamWrite(x, v); }');
src = src.replace(sig, 'streamWrite(x, v){ if(globalThis.__dbgVal) try { if(v === null || typeof v === "object") console.error("[val]", Array.isArray(v) ? "arr[" + v.length + "] " + JSON.stringify(v).slice(0, 60) : (v && v.constructor ? v.constructor.name : typeof v), v && v.__ref ? "REF->" + JSON.stringify(v.get()).slice(0, 40) : ""); } catch (_e) {} return this.__origStreamWrite(x, v); } globalThis.__dbgVal = 1;\n  ' + sig);
eval(src);
const NS_DEF = 'template <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  while (start < end) { T temp = arr[start]; arr[start] = arr[end]; arr[end] = temp; start++; end--; }\n}\ntemplate <typename T>\nvoid pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; i--) {\n    int max_index = 0;\n    for (int j = 0; j < i; j++) if (arr[j] > arr[max_index]) max_index = j;\n    if (max_index == i - 1) continue;\n    reverse(arr, 0, max_index);\n    reverse(arr, 0, i - 1);\n  }\n}\n';
const c = NS_DEF + 'int main() { vector<int> v = {3, 1, 2}; pancakeSort(v, 3); cout << v[0] << v[1] << v[2]; return 0; }';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 30))));
