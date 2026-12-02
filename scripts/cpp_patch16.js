#!/usr/bin/env node
/* cpp_patch16: cppEq 补容器结构相等 (数组/CppMap/CppSet) — assert(returned_map == expected_map) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `    if(a && a.__iter && b && b.__iter) return a.v === b.v && a.pos === b.pos;
    if(a && a.__pair && b && b.__pair) return this.cppEq(a.first, b.first) && this.cppEq(a.second, b.second);`;
const to = `    if(a && a.__iter && b && b.__iter) return a.v === b.v && a.pos === b.pos;
    if(a && a.__pair && b && b.__pair) return this.cppEq(a.first, b.first) && this.cppEq(a.second, b.second);
    if(Array.isArray(a) && Array.isArray(b)){
      if(a.length !== b.length) return false;
      return a.every((x, i) => this.cppEq(x, b[i]));
    }
    if(a && a.__cppmap && b && b.__cppmap){
      if(a.m.size !== b.m.size) return false;
      for(const [h, kv] of a.m){
        if(!b.m.has(h)) return false;
        if(!this.cppEq(kv[1], b.m.get(h)[1])) return false;
      }
      return true;
    }
    if(a && a.__cppset && b && b.__cppset){
      if(a.s.size !== b.s.size) return false;
      for(const h of a.s){ if(!b.s.has(h)) return false; }
      return true;
    }`;
if(!src.includes(from)){ console.log('MISS patch16'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch16');
