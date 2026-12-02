/* rust_fix17: ident 路径先解析变体值 (Ordering::Greater == c) */
'use strict';
const fs = require('fs');
const D = '/home/z/my-project/scripts/samjs3/';
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(D + file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(D + file, src);
  n++;
  console.log('ok', tag);
}

rep('rust2.js',
`        if(e.name.includes('::')) return {__rspath: e.name};   // Type::fn 路径 — 由 evalCall 解析
        throw new PanicSig('未定义的标识符: ' + e.name);`,
`        if(e.name.includes('::')){
          const vi = this.resolveVariant(e.name, []);
          if(vi) return vi;   // Ordering::Greater 等枚举变体值
          return {__rspath: e.name};   // Type::fn 路径 — 由 evalCall 解析
        }
        throw new PanicSig('未定义的标识符: ' + e.name);`, '1.async-variant-ident');

rep('rust3.js',
`      if(e.name.includes('::')) return {__rspath: e.name};
      throw new PanicSig('未定义的标识符: ' + e.name);`,
`      if(e.name.includes('::')){
        const vi = this.resolveVariant(e.name, []);
        if(vi) return vi;
        return {__rspath: e.name};
      }
      throw new PanicSig('未定义的标识符: ' + e.name);`, '2.sync-variant-ident');

console.log('fix17 完成:', n);
