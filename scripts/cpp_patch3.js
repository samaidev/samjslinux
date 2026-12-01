#!/usr/bin/env node
/* cpp.js 补丁 3: memset/shuffle/标准异常构造器 全局注册 (干净版) */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/cpp.js';
let s = fs.readFileSync(F, 'utf8');
let n = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok  ', tag);
};

rep(`  G('make_pair', N('make_pair', (a) => new CppPair(iv.refGet(a[0]), iv.refGet(a[1]))));`,
`  G('make_pair', N('make_pair', (a) => new CppPair(iv.refGet(a[0]), iv.refGet(a[1]))));
  G('memset', N('memset', (a) => {
    const v = iv.refGet(a[0]);
    if(Array.isArray(v) && iv.toInt(a[1]) === 0) v.fill(0);
    return v;
  }));
  G('memcpy', N('memcpy', (a) => iv.refGet(a[0])));
  /* std::shuffle(first, last, eng) — Fisher-Yates, eng 为可调用 RNG */
  G('shuffle', N('shuffle', (a) => {
    const arr = a[0] && a[0].__iter ? a[0].v : (Array.isArray(a[0]) ? a[0] : null);
    const start = a[0] && a[0].__iter ? a[0].pos : 0;
    const end = a[1] && a[1].__iter ? a[1].pos : (arr ? arr.length : 0);
    if(!arr) return undefined;
    const rand32 = () => {
      const eng = a[2];
      if(eng && eng.__native) return iv.toInt(eng.fn([])) >>> 0;
      if(typeof eng === 'function') return iv.toInt(eng()) >>> 0;
      return (Date.now() * 2654435761) >>> 0;
    };
    for(let i = end - 1; i > start; i--){
      const j = start + (rand32() % (i - start + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return undefined;
  }));
  /* 标准异常类: throw std::domain_error("msg") → {__cppexc} 对象; catch 按名字/家族匹配 */
  const EXC_DEF = {
    domain_error: ['logic_error', 'exception'],
    invalid_argument: ['logic_error', 'exception'],
    length_error: ['logic_error', 'exception'],
    out_of_range: ['logic_error', 'exception'],
    logic_error: ['exception'],
    runtime_error: ['exception'],
    range_error: ['runtime_error', 'exception'],
    overflow_error: ['runtime_error', 'exception'],
    underflow_error: ['runtime_error', 'exception'],
  };
  for(const [en, fam] of Object.entries(EXC_DEF)){
    const ctor = N(en, (a) => ({__cppexc: true, excName: en, excFamily: fam, msg: a.length ? iv.toStr(a[0]) : en}));
    this.globals.declare(en, ctor);
  }`, 'globals-extras');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
