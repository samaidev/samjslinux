#!/usr/bin/env node
/* cpp_patch12b: 修正补丁位置 — __vtype 记录应在 constructContainer(有 ty 参数), 还原 makeContainer */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
// 还原 makeContainer 里误加的分支 (无 ty 参数)
const bad = `  makeContainer(name){
    if(name === 'vector') return [];
    if(name === 'map'){
      const mp = new CppMap();
      // 记录值类型: m[k] 自动创建时用 mapValueType → std::map<T, std::list<T>> 等容器值默认构造
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }`;
const good = `  makeContainer(name){
    if(name === 'vector') return [];
    if(name === 'map') return new CppMap();`;
if(!src.includes(bad)){ console.log('MISS revert'); process.exit(1); }
src = src.replace(bad, good);
// 应用到 constructContainer 的 map 分支 (有 ty)
const from = `    if(name === 'map') return new CppMap();
    if(name === 'set') return new CppSet();`;
const to = `    if(name === 'map'){
      const mp = new CppMap();
      // 记录值类型: m[k] 自动创建时用 mapValueType → std::map<T, std::list<T>> 等容器值默认构造
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }
    if(name === 'set') return new CppSet();`;
if(!src.includes(from)){ console.log('MISS constructContainer map'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch12b');
