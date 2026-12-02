'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/go.js', 'utf8'));
(async () => {
  /* 1. 顺序运行: Map → Marshal → Unmarshal, 验证状态污染 */
  const cap = [];
  const r1 = await Go3.run({code: 'package main\nimport ( "fmt"; "strings" )\nfunc main() {\n  up := func(r int) int { return r - 32 }\n  fmt.Println(strings.Map(up, "abc"))\n}', out: (s) => cap.push(s), err: (s) => cap.push(s)});
  console.log('map-first-run:', 'ok=' + r1.ok, JSON.stringify(cap.join('')));
  const cap2 = [];
  const r2 = await Go3.run({code: 'package main\nimport ( "encoding/json"; "fmt" )\ntype P struct { Name string; Age int }\nfunc main() {\n  b, e := json.Marshal(P{Name: "sam", Age: 7})\n  fmt.Println(e == nil, string(b))\n}', out: (s) => cap2.push(s), err: (s) => cap2.push(s)});
  console.log('marshal-after-map:', 'ok=' + r2.ok, JSON.stringify(cap2.join('')));
  const cap3 = [];
  const r3 = await Go3.run({code: 'package main\nimport ( "encoding/json"; "fmt" )\nfunc main() {\n  var m map[string]int\n  err := json.Unmarshal([]byte("{\\"x\\": 4, \\"y\\": 9}"), &m)\n  fmt.Println(err == nil, m["x"], m["y"])\n}', out: (s) => cap3.push(s), err: (s) => cap3.push(s)});
  console.log('unmarshal-after-marshal:', 'ok=' + r3.ok, JSON.stringify(cap3.join('')), r3.ok ? '' : (r3.error || '').slice(-90));
  process.exit(0);
})();
