/* dbg_http.js — 桥接网络直探 */
'use strict';
const fs = require('fs');
const cp = require('child_process');
// 1. 裸 curl
try {
  const out = cp.execFileSync('curl', ['-sS', '--compressed', '--max-time', '15', '-X', 'GET', '-D', '-', '-w', '\n@@@SAMJS_HTTP@@@%{http_code}', 'https://example.com'], {maxBuffer: 64 * 1024 * 1024, timeout: 20000});
  console.log('raw curl OK, len:', out.length, 'tail:', JSON.stringify(out.slice(-40)));
} catch(e){
  console.log('raw curl FAIL: stderr=' + JSON.stringify(String(e.stderr || '')), 'message=' + JSON.stringify(String(e.message || '').slice(0, 120)), 'status=' + e.status);
}
// 2. 引擎桥
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const r = Py.run({code: [
  'import pip',
  'pip.install("requests")',
  'import requests',
  'try:',
  '    r = requests.get("https://api.github.com/nonexistent-endpoint-xyz-9x", timeout=15)',
  '    print("status:", r.status_code, "len:", len(r.text), "url:", r.url[:60])',
  'except requests.RequestException as e:',
  '    print("EXC:", repr(e), "msg:", str(e))',
  'except BaseException as e:',
  '    print("BASE:", repr(e), "attrs:", [a for a in dir(e)][:8])',
].join('\n'), out: (s) => process.stdout.write(s)});
console.log('ok:' + r.ok, String(r.error || '').slice(0, 200));
process.exit(0);
