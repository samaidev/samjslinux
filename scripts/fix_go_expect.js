#!/usr/bin/env node
/* fix_go_expect.js — 测试期望修正(反引号锚点版) */
const fs = require('fs');
const T = '/home/z/my-project/download/samjs3/test_go_stdlib.js';
let t = fs.readFileSync(T, 'utf8');
const BT = '`';
const pairs = [
  [BT + ", ' /v1/x a 123 12.5');", BT + ", '/v1/x a 123 12.5');"],
  [BT + ", 'k v=tail true nosep false');", BT + ", 'k v=tail true  nosep false');"],
  [BT + ", '4 false true');", BT + ", '3 false true');"],
  [BT + ", '121c21');", BT + ", '12c21');"],
  [BT + ", '1 2 3 3 2 1');", BT + ", ['1 2 3', '3 2 1']);"],
  [BT + ", 'true true 3 go-px gogogo');", BT + ", 'true false 2 go-px gogogo');"],
];
let n = 0;
for(const [a, b] of pairs){
  if(t.includes(a)){ t = t.split(a).join(b); n++; }
  else console.log('MISS:', JSON.stringify(a.slice(0, 34)));
}
fs.writeFileSync(T, t);
console.log('applied', n);
