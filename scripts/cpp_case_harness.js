#!/usr/bin/env node
/* C++ 特性单例测试架 — 每例独立子进程 + 超时 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const DIR = '/home/z/my-project/download/samjs3';

const CASES = [
  ['array-nested', 'int main(){ std::array<std::array<int, 2>, 2> g{{{1,2},{3,4}}}; std::cout << g[1][0]; return 0; }'],
  ['array-nested-eq', 'int main(){ std::array<std::array<int, 2>, 2> g = {{{1,2},{3,4}}}; std::cout << g[1][0]; return 0; }'],
  ['rng', 'int main(){ std::mt19937 gen(42); std::cout << (gen() > 0); return 0; }'],
  ['rng-rd', 'int main(){ std::random_device rd; std::mt19937 g2(rd()); std::cout << (g2() > 0); return 0; }'],
  ['domain', 'int main(){ try { throw std::domain_error("boom"); } catch (const std::domain_error &e) { std::cout << e.what(); } return 0; }'],
  ['erase-loop', 'int main(){ std::list<int> lst{1,2,3,4}; for(auto it = lst.begin(); it != lst.end(); ){ if(*it == 2) it = lst.erase(it); else it++; } std::cout << lst.size(); return 0; }'],
];

const runner = `
const fs = require('fs');
eval(fs.readFileSync('${DIR}/cpp.js','utf8'));
(async () => {
  const code = process.argv[2];
  const cap = [];
  try {
    const r = await globalThis.Cpp.run({code, out:(s)=>cap.push(s), err:(s)=>cap.push(s), stdin:''});
    console.log('RESULT ' + (r.ok ? 'ok' : 'FAIL') + ' :: ' + String(r.error||'').slice(0,200) + ' :: OUT ' + cap.join(' ').slice(0,100));
  } catch(e){ console.log('THROW :: ' + String(e && e.message || e).slice(0,200)); }
})();
`;

const runnerPath = '/tmp/cpp_one_test.js';
fs.writeFileSync(runnerPath, runner);
for(const [name, code] of CASES){
  const r = spawnSync('node', [runnerPath, code], {timeout: 6000, encoding: 'utf8'});
  if(r.status === null && r.signal === 'SIGTERM') console.log(name, 'HARD-TIMEOUT');
  else console.log(name, (r.stdout || '').trim() || ('stderr: ' + (r.stderr || '').slice(0, 160)));
}
