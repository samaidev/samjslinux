'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/go.js', 'utf8'));
(async () => {
  const t = async (tag, code) => {
    const cap = [];
    const r = await Go3.run({code, out: (s) => cap.push(s), err: (s) => cap.push(s)});
    console.log(tag, 'ok=' + r.ok, JSON.stringify(cap.join('')), r.ok ? '' : (r.error || '').slice(-90));
  };
  await t('w1', 'package main\nimport "fmt"\nfunc main() {\n  err := 1\n  m := map[string]int{"x": 4}\n  fmt.Println(err == nil, m["x"])\n}');
  await t('w2', 'package main\nimport "fmt"\nfunc main() {\n  m := map[string]int{"x": 4}\n  fmt.Println(1 == 1, m["x"], m["y"])\n}');
  await t('w3', 'package main\nimport "fmt"\nfunc main() {\n  m := map[string]int{"x": 4}\n  fmt.Println(m["x"], m["y"])\n}');
  await t('w4', 'package main\nimport "fmt"\nfunc main() {\n  err := 1\n  fmt.Println(err == nil)\n}');
  await t('w5', 'package main\nimport "fmt"\nfunc main() {\n  err := 1\n  m := map[string]int{"x": 4}\n  fmt.Println(err == nil, m["x"], m["y"])\n}');
})();
