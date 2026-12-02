'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/go.js', 'utf8'));
const orig = 'package main\nimport ( "encoding/json"; "fmt" )\nfunc main() {\n  var m map[string]int\n  err := json.Unmarshal([]byte("{\\"x\\": 4, \\"y\\": 9}"), &m)\n  fmt.Println(err == nil, m["x"], m["y"])\n}';
console.log('--- Go 源码 (引擎实际收到):');
console.log(orig.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
try { globalThis.__goParse(orig); console.log('__goParse: OK'); } catch(e){ console.log('__goParse ERR:', e.msg || e.message, '@line', e.line); }
(async () => {
  const cap = [];
  const r = await Go3.run({code: orig, out: (s) => cap.push(s), err: (s) => cap.push(s)});
  console.log('run ok=' + r.ok, JSON.stringify(cap.join('')), r.ok ? '' : (r.error || '').slice(-90));
})();
