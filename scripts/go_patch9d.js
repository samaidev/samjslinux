#!/usr/bin/env node
/* go_patch9d.js — GTuple 数组返回值包装修复
 * new GTuple(arr, null) 构造器只收一个参数, 直接传数组会把元素当多返回值
 * Marshal/MarshalIndent/ReadFile 返回 (bytes, err) 需 [[bytes], null]
 */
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
  `    N('Marshal', (a) => { try { return new GTuple([...JSON.stringify(toPlain(a[0]))].map(c => c.charCodeAt(0)), null); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });`,
  `    N('Marshal', (a) => { try { const bs = [...JSON.stringify(toPlain(a[0]))].map((c) => c.charCodeAt(0)); return new GTuple([bs, null]); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });`,
  'marshal-wrap'
);
repOnce(
  `    N('MarshalIndent', (a) => { try { const ind = a.length > 2 ? String(a[2]) : '  '; return new GTuple([...JSON.stringify(toPlain(a[0]), null, ind)].map(c => c.charCodeAt(0)), null); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });`,
  `    N('MarshalIndent', (a) => { try { const ind = a.length > 2 ? String(a[2]) : '  '; const bs = [...JSON.stringify(toPlain(a[0]), null, ind)].map((c) => c.charCodeAt(0)); return new GTuple([bs, null]); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });`,
  'marshalindent-wrap'
);
repOnce(
  `      if(content === undefined) return new GTuple([null, new GError('open ' + name + ': no such file or directory')]);
      return new GTuple([...String(content)].map(c => c.charCodeAt(0)), null);`,
  `      if(content === undefined) return new GTuple([null, new GError('open ' + name + ': no such file or directory')]);
      const bs = [...String(content)].map((c) => c.charCodeAt(0));
      return new GTuple([bs, null]);`,
  'readfile-wrap'
);

fs.writeFileSync(F, s);
console.log(log.join('\n') + '\ngo_patch9d done');
