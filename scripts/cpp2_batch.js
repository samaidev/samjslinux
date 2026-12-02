/* 扩展语料批测 — 每文件 20s deadline, 汇总通过/失败 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8'));
(async () => {
  const dir = '/tmp/realcode/cpp2';
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.cpp')).sort();
  let pass = 0;
  const fails = [];
  for(const f of files){
    const src = fs.readFileSync(dir + '/' + f, 'utf8');
    const cap = [];
    const t0 = Date.now();
    let r;
    try {
      r = await Promise.race([
        Cpp.run({code: src, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: '', deadline: Date.now() + 20000}),
        new Promise((res) => setTimeout(() => res({ok: false, error: 'WALLCLOCK'}), 25000)),
      ]);
    } catch(e){ r = {ok: false, error: String(e && e.message || e)}; }
    const el = Math.round(Date.now() - t0);
    if(r.ok){ pass++; fs.writeSync(1, 'ok   ' + f + ' ' + el + 'ms\n'); }
    else {
      fails.push(f);
      fs.writeSync(1, 'FAIL ' + f + ' ' + el + 'ms :: ' + String(r.error || cap.join('')).split('\n')[0].slice(0, 110) + '\n');
    }
  }
  fs.writeSync(1, '==== cpp2 汇总: ' + pass + '/' + files.length + ' ====\n');
  if(fails.length) fs.writeSync(1, '失败: ' + fails.join(' | ') + '\n');
})();
