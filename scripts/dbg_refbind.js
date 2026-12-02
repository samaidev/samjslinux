/* 调试12: 打印 ref 形参绑定走的分支 + 对象同一性 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m = `          if(pp.type && pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;`;
if (!src.includes(m)) { console.log('MISS ref bind'); process.exit(1); }
src = src.replace(m, `          if(pp.type && pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            console.error("[refbind]", f.name || "?", pp.name, "argkind:", a && a.__ref ? "ref" : a && a.__argcell ? (a.__argcell.v && a.__argcell.v.__ref ? "argcell->ref" : "argcell") : a && a.__cppobj ? "cppobj" : "COPY-CELL", "valIsArr:", Array.isArray(a && (a.__argcell ? a.__argcell.v : a)));
            if(a && a.__ref) v = a;`);
eval(src);
const c = '#include <iostream>\n#include <vector>\nusing namespace std;\nnamespace s {\nnamespace p {\ntemplate <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  T temp;\n  while (start <= end) {\n    temp = arr[start];\n    arr[start] = arr[end];\n    arr[end] = temp;\n    start++;\n    end--;\n  }\n}\ntemplate <typename T>\nint pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; --i) {\n    int max_index = 0, j = 0;\n    T max_value = 0;\n    for (j = 0; j < i; j++) {\n      if (arr[j] >= max_value) {\n        max_value = arr[j];\n        max_index = j;\n      }\n    }\n    if (max_index != i - 1) {\n      reverse(arr, 0, max_index);\n      reverse(arr, 0, i - 1);\n    }\n  }\n  return 0;\n}\n}\n}\nint main() {\n  vector<int> arr1 = {3, 1, 2};\n  s::p::pancakeSort(arr1, 3);\n  cout << arr1[0] << arr1[1] << arr1[2] << endl;\n  return 0;\n}';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 40))));
