#!/usr/bin/env node
/* go_patch9b.js — || 运算符解析修复 + bytes natives fromCharCode 修复 + ParseUint/ReadString 修正 */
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

/* 1. || 解析: parseExpr 从 level 0 起 (BIN_LEVELS[0] = ['||'] 此前不可达) */
repOnce(
  `  function parseExpr(){ return parseBinary(1); }`,
  `  function parseExpr(){ return parseBinary(0); }`,
  'or-parse'
);

/* 2. bytes natives: map(String.fromCharCode) 回调 bug (fromCharCode 收到 idx/arr 多参) */
repOnce(
  `    N('Contains', (a) => { const hay = a[0] || [], needle = a[1] || []; const hs = hay.map(String.fromCharCode).join(''), ns = needle.map(String.fromCharCode).join(''); return hs.includes(ns); });
    N('Equal', (a) => JSON.stringify(a[0] || []) === JSON.stringify(a[1] || []));
    N('Index', (a) => { const hs = (a[0] || []).map(String.fromCharCode).join(''), ns = (a[1] || []).map(String.fromCharCode).join(''); return hs.indexOf(ns); });
    N('Join', (a) => { const arr = a[0] || []; const sep = Array.isArray(a[1]) ? a[1].map(String.fromCharCode).join('') : String(a[1]); return arr.map(p => Array.isArray(p) ? p : []).reduce((acc, p, i) => acc.concat(i ? sep : [], p), []); });
    N('Repeat', (a) => { const b = a[0] || []; const n = iv.toNum(a[1]); const out = []; for(let i = 0; i < n; i++) out.push(...b); return out; });
    N('TrimSpace', (a) => { const s2 = (a[0] || []).map(String.fromCharCode).join('').trim(); return [...s2].map(c => c.charCodeAt(0)); });
    N('ToUpper', (a) => (a[0] || []).map(String.fromCharCode).join('').toUpperCase().split('').map(c => c.charCodeAt(0)));`,
  `    const bstr = (arr) => (arr || []).map((x) => String.fromCharCode(iv.toNum(x))).join('');
    N('Contains', (a) => bstr(a[0]).includes(bstr(a[1])));
    N('Equal', (a) => JSON.stringify(a[0] || []) === JSON.stringify(a[1] || []));
    N('Index', (a) => bstr(a[0]).indexOf(bstr(a[1])));
    N('Join', (a) => { const arr = a[0] || []; const sep = Array.isArray(a[1]) ? bstr(a[1]) : String(a[1]); return arr.map(p => Array.isArray(p) ? p : []).reduce((acc, p, i) => acc.concat(i ? sep : [], p), []); });
    N('Repeat', (a) => { const b = a[0] || []; const n = iv.toNum(a[1]); const out = []; for(let i = 0; i < n; i++) out.push(...b); return out; });
    N('TrimSpace', (a) => [...bstr(a[0]).trim()].map((c) => c.charCodeAt(0)));
    N('ToUpper', (a) => bstr(a[0]).toUpperCase().split('').map((c) => c.charCodeAt(0)));`,
  'bytes-fromchar'
);

/* 3. ParseUint: 十六进制等进制校验修正 */
repOnce(
  `    N('ParseUint', (a) => { const s2 = String(a[0]).trim(); const base = iv.toNum(a[1]) || 10; const n = parseInt(s2, base); if(isNaN(n) || !/^\\d+$/.test(s2) || n < 0) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });`,
  `    N('ParseUint', (a) => { const s2 = String(a[0]).trim(); const base = iv.toNum(a[1]) || 10; if(!/^[0-9a-zA-Z]+$/.test(s2)) return new GTuple([0, new GError('invalid syntax')]); const n = parseInt(s2, base); if(isNaN(n) || n < 0) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });`,
  'parseuint'
);

/* 4. bufio ReadString: rune 数字分隔符归一化 */
repOnce(
  `      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const i = s3.indexOf(String(d), this.pos);`,
  `      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const dl = typeof d === 'number' ? String.fromCharCode(d) : String(d); const i = s3.indexOf(dl, this.pos);`,
  'bufio-delim'
);
repOnce(
  `      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const dl = typeof d === 'number' ? String.fromCharCode(d) : String(d); const i = s3.indexOf(dl, this.pos); if(i < 0){ const out = s3.slice(this.pos); this.pos = s3.length; return new GTuple([out, null]); } const out = s3.slice(this.pos, i + String(d).length); this.pos = i + String(d).length; return new GTuple([out, null]); },`,
  `      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const dl = typeof d === 'number' ? String.fromCharCode(d) : String(d); const i = s3.indexOf(dl, this.pos); if(i < 0){ const out = s3.slice(this.pos); this.pos = s3.length; return new GTuple([out, null]); } const out = s3.slice(this.pos, i + dl.length); this.pos = i + dl.length; return new GTuple([out, null]); },`,
  'bufio-delim2'
);

fs.writeFileSync(F, s);
console.log(log.join('\n') + '\ngo_patch9b done');
