/* rust_fix8: lexer — 移除前导点浮点 (Rust 无 .5 字面量; .0 会吃掉元组索引 t.0) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/scripts/samjs3/rust1.js';
let s = fs.readFileSync(P, 'utf8');
const from = "    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){";
const to = "    if(/[0-9]/.test(c)){";
if(!s.includes(from)){ console.log('MISS'); process.exit(1); }
s = s.replace(from, to);
fs.writeFileSync(P, s);
console.log('ok no-leading-dot-float');
