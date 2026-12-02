/* real_rust: Rust 真实仓语料驱动器 (带超时保护, 供 real_probe 慢速全量前快速验证) */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/rust.js', 'utf8'));
(async () => {
  const dir = '/home/z/my-project/scripts/realcode_corpus/rust';
  let okN = 0, n = 0;
  for(const f of fs.readdirSync(dir)){
    const base = f.replace('.rs', '');
    let src = fs.readFileSync(dir + '/' + f, 'utf8');
    const drv = '/home/z/my-project/download/samjs3/rust_drivers/' + base + '.driver.txt';
    if(fs.existsSync(drv)) src += '\n\n' + fs.readFileSync(drv, 'utf8');
    const cap = [];
    n++;
    process.stdout.write(base + ' ... ');
    try {
      const r = await Promise.race([
        Rust.run({code: src, out: (s) => cap.push(s), stdin: ''}).then(r => r),
        new Promise(res => setTimeout(() => res({hang: true}), 10000)),
      ]);
      if(r.ok) okN++;
      fs.writeSync(1, (r.hang ? 'HANG' : 'ok:' + r.ok) + ' ' + JSON.stringify(cap.join('').slice(0, 45)) + (r.ok ? '' : ' ERR:' + String(r.error || '').split('\n')[0].slice(0, 80)) + '\n');
    } catch(e){ fs.writeSync(1, 'THROW ' + String(e).slice(0, 70) + '\n'); }
  }
  fs.writeSync(1, '==== REAL RUST ' + okN + '/' + n + ' ====\n');
  process.exit(0);
})();
