'use strict';
/* cpp_bisect.js — 对照旧/新引擎跑 quick_sort.cpp, 二分定位回归 hunk */
const fs = require('fs');
const path = require('path');

async function runEngine(enginePath, srcPath, stdin){
  const code = fs.readFileSync(enginePath, 'utf8');
  const cap = [];
  const fn = new Function('fs', 'cap', 'src', 'stdin', `
    return (async () => {
      eval(code);
      const r = await Cpp.run({code: src, out: (s) => cap.push(s), stdin});
      return r;
    })();
  `);
  // 用参绑定避免字符串拼接
  const run = new Function('code', 'cap', 'src', 'stdin', 'return (async()=>{ eval(code); const r = await Cpp.run({code: src, out:(s)=>cap.push(s), stdin: stdin}); return r; })()');
  return run(code, cap, fs.readFileSync(srcPath, 'utf8'), stdin);
}

(async () => {
  const src = '/home/z/my-project/scripts/realcode_corpus/cpp/quick_sort.cpp';
  const stdin = '1\n2\n5\n9 3 1 7 5\n0\n';
  for(const [name, engine] of [['OLD', '/tmp/cpp_old.js'], ['NEW', '/home/z/my-project/download/samjs3/cpp.js']]){
    try {
      const r = await runEngine(engine, src, stdin);
      console.log(name, '→ ok:' + r.ok, JSON.stringify(String(r.out || '').slice(0, 0)), (r.error || '').split('\n').slice(-2).join('|').slice(0, 140));
    } catch(e){
      console.log(name, '→ LOAD/RUN EXC:', String(e.message).slice(0, 120));
    }
  }
  // 输出捕获: 用全局 cap — 改为直接跑并打印
  for(const [name, engine] of [['OLD', '/tmp/cpp_old.js'], ['NEW', '/home/z/my-project/download/samjs3/cpp.js']]){
    const code = fs.readFileSync(engine, 'utf8');
    const cap = [];
    const run = new Function('code', 'cap', 'src', 'stdin', 'return (async()=>{ eval(code); const r = await Cpp.run({code: src, out:(s)=>cap.push(s), stdin: stdin}); return {ok: r.ok, err: r.error}; })()');
    const r = await run(code, cap, fs.readFileSync(src, 'utf8'), stdin);
    console.log(name, 'OUT tail:', JSON.stringify(cap.join('').slice(-70)), 'ok:' + r.ok);
  }
})();
