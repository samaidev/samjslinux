/* 调试11: ns+real-body pancake 调用序列 */
'use strict';
const fs = require('fs');
let src = fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8');
const m1 = '  async callValue(f, args){';
src = src.replace(m1, m1 + ' if(f) console.error("[CV]", f.name || (f.__overloads && f.list[0] ? f.list[0].name : "?"), "d=" + this.depth);');
eval(src);
const c = '#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\nnamespace sorting {\nnamespace pancake_sort {\ntemplate <typename T>\nvoid reverse(std::vector<T> &arr, int start, int end) {\n  T temp;\n  while (start <= end) {\n    temp = arr[start];\n    arr[start] = arr[end];\n    arr[end] = temp;\n    start++;\n    end--;\n  }\n}\ntemplate <typename T>\nint pancakeSort(std::vector<T> &arr, int size) {\n  for (int i = size; i > 1; --i) {\n    int max_index = 0, j = 0;\n    T max_value = 0;\n    for (j = 0; j < i; j++) {\n      if (arr[j] >= max_value) {\n        max_value = arr[j];\n        max_index = j;\n      }\n    }\n    if (max_index != i - 1) {\n      reverse(arr, 0, max_index);\n      reverse(arr, 0, i - 1);\n    }\n  }\n  return 0;\n}\n}\n}\nint main() {\n  vector<int> arr1 = {23, 10, 20, 11, 12, 6, 7};\n  sorting::pancake_sort::pancakeSort(arr1, 7);\n  for (int i = 0; i < 7; i++) cout << arr1[i] << ",";\n  cout << endl;\n  return 0;\n}';
const cap = [];
Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''}).then((r) => console.log('ok:', r.ok, 'OUT:', JSON.stringify(cap.join('').slice(0, 60))));
