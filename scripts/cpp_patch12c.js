#!/usr/bin/env node
/* cpp_patch12c: 修正 — __vtype 块落到 makeContainer 重复, 移到 constructContainer (唯一上下文定位) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const VB = `    if(name === 'map'){
      const mp = new CppMap();
      // 记录值类型: m[k] 自动创建时用 mapValueType → std::map<T, std::list<T>> 等容器值默认构造
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }
`;
// 1) 从 makeContainer 移除重复块
const badMc = `  makeContainer(name){
    if(name === 'vector') return [];
` + VB;
const goodMc = `  makeContainer(name){
    if(name === 'vector') return [];
    if(name === 'map') return new CppMap();
`;
if(src.includes(badMc)){
  src = src.replace(badMc, goodMc);
  console.log('ok: makeContainer 还原');
} else console.log('makeContainer 已还原或形态不同');
// 2) constructContainer: 唯一上下文 (array 分支的 return []; 结尾) 后插入
const fromCc = `      return [];
    }
    if(name === 'map') return new CppMap();
    if(name === 'set') return new CppSet();
    if(name === 'pair') return new CppPair(args[0], args[1]);`;
const toCc = `      return [];
    }
` + VB + `    if(name === 'set') return new CppSet();
    if(name === 'pair') return new CppPair(args[0], args[1]);`;
if(!src.includes(fromCc)){ console.log('MISS constructContainer context'); process.exit(1); }
src = src.replace(fromCc, toCc);
fs.writeFileSync(P, src);
console.log('ok patch12c');
