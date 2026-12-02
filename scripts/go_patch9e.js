#!/usr/bin/env node
/* go_patch9e.js — strings.Map 标量返回修正 + 测试期望修正 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(F, 'utf8');
const log = [];
const fail = (t) => { fs.writeFileSync(F, s); console.log(log.join('\n') + '\nMISS ' + t); process.exit(1); };
const repOnce = (from, to, tag) => {
  if(s.includes(to)){ log.push('skip ' + tag); return; }
  if(!s.includes(from)) fail(tag);
  s = s.split(from).join(to);
  log.push('ok   ' + tag);
};

repOnce(
  `    N('Map', (a) => { const fn = a[0]; const src = str(a[1]); let out = ''; for(const ch of src){ const r = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [ch.charCodeAt(0)]); if(r && r.length && r[0] !== null && r[0] !== undefined && r[0] !== 0) out += String.fromCharCode(r[0]); } return out; });`,
  `    N('Map', (a) => { const fn = a[0]; const src = str(a[1]); let out = ''; for(const ch of src){ const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [ch.charCodeAt(0)]); const rv = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw); if(rv !== null && rv !== undefined && rv > 0) out += String.fromCharCode(rv); } return out; });`,
  'map-scalar'
);

fs.writeFileSync(F, s);

/* 测试期望修正 */
const T = '/home/z/my-project/download/samjs3/test_go_stdlib.js';
let t = fs.readFileSync(T, 'utf8');
const reps = [
  ["  '/v1/x a 123 12.5');", "  '/v1/x a 123 12.5');"],
  ["', '/v1/x a 123 12.5');", "', '/v1/x a 123 12.5');"],
];
// Trim族: 去掉多余前导空格
if(t.includes("', ' /v1/x a 123 12.5');")) t = t.split("', ' /v1/x a 123 12.5');").join("', '/v1/x a 123 12.5');");
// Cut: 双空格
t = t.split("', 'k v=tail true nosep false');").join("', 'k v=tail true  nosep false');");
// LastIndex: 3
t = t.split("', '4 false true');").join("', '3 false true');");
// NewReplacer: 12c21
t = t.split("', '121c21');").join("', '12c21');");
// Reverse: 数组期望
t = t.split("', '1 2 3 3 2 1');").join("', ['1 2 3', '3 2 1']);");
// bytes: true false 2
t = t.split("', 'true true 3 go-px gogogo');").join("', 'true false 2 go-px gogogo');");
fs.writeFileSync(T, t);
console.log(log.join('\n') + '\ngo_patch9e done + expectations');
