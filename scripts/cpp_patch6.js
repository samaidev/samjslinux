#!/usr/bin/env node
/* cpp.js 补丁 6: convert 调用可构造类型(异常类)+ decl 无初始化 RNG */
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

/* 1. convert: 若类型名是已注册的可调用类型(标准异常类构造器), 真正调用它 */
rep(`      case 'convert': {
        // T(x, ...) — 直接取实参求值, 不把 T 当变量
        if(e.e && e.e.t === 'call'){
          const vals3 = [];
          for(const a of e.e.args) vals3.push(await this.eval(a, env));
          return this.convertTo(vals3[0], e.type);
        }
        const v = await this.eval(e.e, env);
        return this.convertTo(v, e.type);
      }`,
`      case 'convert': {
        // T(x, ...) — 若 T 是注册过的可调用类型(标准异常类等), 真正调用其构造器
        if(e.e && e.e.t === 'call' && e.type && e.type.name){
          const ctorCell = env.cell(e.type.name);
          if(ctorCell && ctorCell.v && ctorCell.v.__native){
            const args4 = [];
            for(const a of e.e.args) args4.push(await this.eval(a, env));
            return this.callValue(ctorCell.v, args4);
          }
          const vals3 = [];
          for(const a of e.e.args) vals3.push(await this.eval(a, env));
          return this.convertTo(vals3[0], e.type);
        }
        const v = await this.eval(e.e, env);
        return this.convertTo(v, e.type);
      }`, 'convert-ctor');

/* 2. decl 无初始化分支: RNG 类型走 constructContainer */
rep(`} else if(st.type && !st.type.ptr && !st.type.ref && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(st.type.name)){
            v = this.constructContainer(st.type.name, [], st.type);`,
`} else if(st.type && !st.type.ptr && !st.type.ref && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','mt19937','default_random_engine','random_device','minstd_rand'].includes(st.type.name)){
            v = this.constructContainer(st.type.name, [], st.type);`, 'decl-noinit-rng');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
