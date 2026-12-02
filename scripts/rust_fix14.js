/* rust_fix14: 结构体字面量校验回退 + cfg(test) mod 整体跳过 */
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

/* 1. structlit 字段校验: 简写字段后必须 , 或 }; 否则回退为路径表达式 (Ordering::Greater { ... } 是 match 块) */
rep('rust1.js',
`          while(!at('}')){
            const idt = next().v;
            if(at(':')){ next(); fields.push({name: idt, v: parseExpr()}); }
            else fields.push({name: idt, v: {t: 'ident', name: idt}});   // 简写 Rect { w, h }
            if(at(',')) next();
          }
          expect('}');
        } catch(e){ if(!e || !e.__rlexerr) throw e; p = save; }`,
`          let ok = true;
          while(!at('}')){
            const idt = next().v;
            if(at(':')){
              next();
              fields.push({name: idt, v: parseExpr()});
            } else {
              // 简写字段: 后面必须是 , 或 } — 否则不是结构体字面量
              if(!at(',') && !at('}')){ ok = false; break; }
              fields.push({name: idt, v: {t: 'ident', name: idt}});
            }
            if(at(',')) next();
            else if(!at('}')){ ok = false; break; }
          }
          if(ok) expect('}');
          else ok = false;
        } catch(e){ ok = false; }
        if(!ok) p = save;
        if(p !== save){
          return {t: 'structlit', name, fields, base};
        }`, '1.structlit-validate');

/* 2. cfg(test) mod: 大括号平衡跳过, 不解析体内 (use/macro_rules! 等块内语法) */
rep('rust1.js',
`    if(at('mod')){
      // #[cfg(test)] mod 跳过; 普通 mod 展开其项
      const isTest = attrs.some((a) => a.includes('cfg(test'));
      next();
      expect('IDENT');
      if(at(';')){ next(); return null; }
      const body = parseBlock();
      if(isTest) return null;
      return {t: 'mod', body};
    }`,
`    if(at('mod')){
      // #[cfg(test)] mod 跳过 (大括号平衡, 不解析体内 use/macro_rules!); 普通 mod 展开其项
      const isTest = attrs.some((a) => a.includes('cfg(test'));
      next();
      expect('IDENT');
      if(at(';')){ next(); return null; }
      if(isTest){
        if(at('{')){
          next();
          let d = 1;
          while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '{') d++; else if(t.t === '}') d--; }
        }
        return null;
      }
      const body = parseBlock();
      return {t: 'mod', body};
    }`, '2.skip-test-mod');

console.log('fix14 完成:', n);
