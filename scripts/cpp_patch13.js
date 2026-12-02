#!/usr/bin/env node
/* cpp_patch13: defaultOf → makeContainer 传 ty (成员字段 map<T,list<T>> 的 __vtype); makeContainer(name, ty) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from1 = `    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(n)) return this.makeContainer(n);
    if(ty.ptr || ty.ref) return null;`;
const to1 = `    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(n)) return this.makeContainer(n, ty);
    if(ty.ptr || ty.ref) return null;`;
if(!src.includes(from1)){ console.log('MISS defaultOf'); process.exit(1); }
src = src.replace(from1, to1);
const from2 = `  makeContainer(name){
    if(name === 'vector') return [];
    if(name === 'map') return new CppMap();`;
const to2 = `  makeContainer(name, ty){
    if(name === 'vector') return [];
    if(name === 'map'){
      const mp = new CppMap();
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }`;
if(!src.includes(from2)){ console.log('MISS makeContainer'); process.exit(1); }
src = src.replace(from2, to2);
fs.writeFileSync(P, src);
console.log('ok patch13');
