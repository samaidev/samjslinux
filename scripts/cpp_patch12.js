#!/usr/bin/env node
/* cpp_patch12: constructContainer('map') 记录值类型 __vtype → adj[k].push_back(x) 等自动默认构造生效 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `    if(name === 'map') return new CppMap();`;
const to = `    if(name === 'map'){
      const mp = new CppMap();
      // 记录值类型: m[k] 自动创建时用 mapValueType → std::map<T, std::list<T>> 等容器值默认构造
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }`;
if(!src.includes(from)){ console.log('MISS patch12'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch12');
