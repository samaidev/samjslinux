/* rust_fix7: 字段访问 vs 方法区分 + 参数 &mut/[..] 形态 */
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

/* 1. postfix .name: 无 ( → field; 有 ( → method */
rep('rust1.js',
`        const name = next().v;
        if(at('<') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === '>')){ // turbofish collect::<Vec<_>>()
          skipAngle();
        }
        const args = [];
        if(at('(')){
          next();
          while(!at(')')){ args.push(parseExpr()); if(at(',')) next(); }
          expect(')');
        }
        e = {t: 'method', x: e, name, args};
        continue;`,
`        const name = next().v;
        if(at('<') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === '>')){ // turbofish collect::<Vec<_>>()
          skipAngle();
        }
        if(!at('(')){ // 字段访问 .field — 无括号
          e = {t: 'field', x: e, name};
          continue;
        }
        next();
        const args = [];
        while(!at(')')){ args.push(parseExpr()); if(at(',')) next(); }
        expect(')');
        e = {t: 'method', x: e, name, args};
        continue;`, '1.field-vs-method');

/* 2. fn 参数: 通用 & / &mut / mut 前缀 (非 self) */
rep('rust1.js',
`    while(!at(')')){
      // &mut self / &self / self / mut self
      if(at('&')){ next(); while(at('mut') || at('LIFE')) next(); if(atv('IDENT','self') || at('self')){ next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; } }
      if(at('mut') && toks[p+1] && toks[p+1].v === 'self'){ next(); next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; }
      if(at('self')){ next(); if(at(':')){ next(); parseType(); } params.push({name: 'self', self: true}); if(at(',')) next(); continue; }
      let pname = next().v;
      if(at(':')){ next(); parseType(); }
      params.push({name: pname});
      if(at(',')) next();
    }`,
`    while(!at(')')){
      // &mut self / &self / self / mut self
      if(at('&')){
        next();
        while(at('mut') || at('LIFE')) next();
        if(atv('IDENT','self') || at('self')){
          next();
          params.push({name: 'self', self: true, mut: true});
          if(at(',')) next();
          continue;
        }
        // 非自引用引用参数 &T — 继续读名
        if(at('mut')) next();
      }
      if(at('mut') && toks[p+1] && toks[p+1].v === 'self'){ next(); next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; }
      if(at('mut')) next();   // mut x: T
      if(at('self')){ next(); if(at(':')){ next(); parseType(); } params.push({name: 'self', self: true}); if(at(',')) next(); continue; }
      let pname = next().v;
      if(at(':')){ next(); parseType(); }
      params.push({name: pname});
      if(at(',')) next();
    }`, '2.fn-params');

fs.writeFileSync(D + 'rust_fix7_done', '1');
console.log('fix7 完成:', n);
