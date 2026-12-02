#!/usr/bin/env node
/* cpp_patch18: bindNTTP 识别 targ 包裹的 NTTP 名 — parseType 把非类型实参 N 当作类型 targ{type:N} 记录 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `    const found = new Map();
    (f.params || []).forEach((pp, idx) => {
      if(idx >= args.length || !pp.type) return;
      const names = [];
      (function walk(ty, d){
        if(!ty || d > 4) return;
        if(ty.args) for(const ta of ty.args){
          if(ta && ta.t === 'targ') walk(ta.type, d + 1);
          else if(ta && ta.t === 'ident' && !found.has(ta.name) && !names.some((x) => x[0] === ta.name)) names.push([ta.name, d + 1]);
        }
      })(pp.type, 0);`;
const to = `    const found = new Map();
    const nonTypeNames = new Set(tps.filter((t) => t && t.nonType).map((t) => t.name));
    (f.params || []).forEach((pp, idx) => {
      if(idx >= args.length || !pp.type) return;
      const names = [];
      (function walk(ty, d){
        if(!ty || d > 4) return;
        if(ty.args) for(const ta of ty.args){
          if(ta && ta.t === 'targ'){
            // 非类型实参被 parseType 记为 targ{type:{name:N}} — 名字命中 NTTP 集合时按维度推导
            const tn = ta.type && ta.type.name;
            if(tn && nonTypeNames.has(tn) && !found.has(tn) && !names.some((x) => x[0] === tn)){ names.push([tn, d + 1]); continue; }
            walk(ta.type, d + 1);
          }
          else if(ta && ta.t === 'ident' && !found.has(ta.name) && !names.some((x) => x[0] === ta.name)) names.push([ta.name, d + 1]);
        }
      })(pp.type, 0);`;
if(!src.includes(from)){ console.log('MISS patch18'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch18');
