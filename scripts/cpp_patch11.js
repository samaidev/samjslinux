#!/usr/bin/env node
/* cpp_patch11: parseType 限定名分支设定 base 后, 原 if/else-if 链必须整体跳过 (否则落到 fall-through 报错) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
const from = `    if(base === undefined && t0.t === 'NAME' && (BUILTIN_TYPES.has(t0.v) || classSet.has(t0.v)) || isTypeName(t0)){
      next();
      base = t0.v;
    } else if(t0.t === 'auto'){`;
const to = `    if(base !== undefined){ /* 限定名分支已确定类型 */ }
    else if((t0.t === 'NAME' && (BUILTIN_TYPES.has(t0.v) || classSet.has(t0.v))) || isTypeName(t0)){
      next();
      base = t0.v;
    } else if(t0.t === 'auto'){`;
if(!src.includes(from)){ console.log('MISS patch11'); process.exit(1); }
src = src.replace(from, to);
fs.writeFileSync(P, src);
console.log('ok patch11');
