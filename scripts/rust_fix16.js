/* rust_fix16: 参数 mut 前缀 + &/&mut 环境槽引用语义 (RRef 到 env cell / 数组元素 / 字段) */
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

/* 1. 参数通用 mut 消费 (fix7 遗漏项) */
rep('rust1.js',
`      if(at('mut') && toks[p+1] && toks[p+1].v === 'self'){ next(); next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; }
      if(at('self')){ next(); if(at(':')){ next(); parseType(); } params.push({name: 'self', self: true}); if(at(',')) next(); continue; }
      let pname = next().v;
      if(at(':')){ next(); parseType(); }
      params.push({name: pname});
      if(at(',')) next();
    }
    expect(')');
    let ret = null;`,
`      if(at('mut') && toks[p+1] && toks[p+1].v === 'self'){ next(); next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; }
      if(at('mut')) next();   // mut x: T
      if(at('self')){ next(); if(at(':')){ next(); parseType(); } params.push({name: 'self', self: true}); if(at(',')) next(); continue; }
      let pname = next().v;
      if(at(':')){ next(); parseType(); }
      params.push({name: pname});
      if(at(',')) next();
    }
    expect(')');
    let ret = null;`, '1.param-mut');

/* 2. parser: &expr → ref 节点 */
rep('rust1.js',
`    if(at('&')){ next(); if(at('mut')) next(); if(at('mut')) next(); return {t: 'un', op: '&', e: parseUnary()}; }`,
`    if(at('&')){ next(); if(at('mut')) next(); if(at('mut')) next(); return {t: 'ref', e: parseUnary()}; }`, '2.parser-ref');

/* 3. async eval: ref 节点 — ident→env 槽 RRef; index→元素 RRef; field→字段 RRef; 其他透明 */
rep('rust2.js',
`      case 'macro': return await this.evalMacro(e, env);
      case 'breake': {`,
`      case 'ref': {
        // &x / &mut x — 左值引用: ident/索引/字段可写穿, 其他透明
        const lv = e.e;
        if(lv.t === 'ident'){
          let e9 = env;
          while(e9){
            if(e9.v.has(lv.name)){
              const cell = e9;
              const nm = lv.name;
              return new RRef(() => cell.v.get(nm), (nv) => cell.v.set(nm, nv));
            }
            e9 = e9.parent;
          }
          return derefVal(await this.eval(lv, env));
        }
        if(lv.t === 'index'){
          const arr = derefVal(await this.eval(lv.x, env));
          const i = Math.trunc(derefVal(await this.eval(lv.i, env)));
          return new RRef(() => arrGet(arr, i), (nv) => arrSet(arr, i, nv));
        }
        if(lv.t === 'field'){
          const o = derefVal(await this.eval(lv.x, env));
          if(o && o.__rsobj) return new RRef(() => o.f.get(lv.name), (nv) => o.f.set(lv.name, nv));
          return derefVal(await this.eval(lv, env));
        }
        return await this.eval(lv, env);
      }
      case 'macro': return await this.evalMacro(e, env);
      case 'breake': {`, '3.eval-ref');

/* 4. sync eval: ref 节点镜像 */
rep('rust3.js',
`    case 'assignexpr': {
      const rv0 = U.derefVal(this.evalSync(e.r, env));
      if(e.op === '='){ this.assignSync(e.l, rv0, env); return null; }`,
`    case 'ref': {
      const lv = e.e;
      if(lv.t === 'ident'){
        let e9 = env;
        while(e9){
          if(e9.v.has(lv.name)){
            const cell = e9;
            const nm = lv.name;
            return new RRef(() => cell.v.get(nm), (nv) => cell.v.set(nm, nv));
          }
          e9 = e9.parent;
        }
        return U.derefVal(this.evalSync(lv, env));
      }
      if(lv.t === 'index'){
        const arr = U.derefVal(this.evalSync(lv.x, env));
        const i = Math.trunc(U.derefVal(this.evalSync(lv.i, env)));
        return new RRef(() => U.arrGet(arr, i), (nv) => U.arrSet(arr, i, nv));
      }
      if(lv.t === 'field'){
        const o = U.derefVal(this.evalSync(lv.x, env));
        if(o && o.__rsobj) return new RRef(() => o.f.get(lv.name), (nv) => o.f.set(lv.name, nv));
        return U.derefVal(this.evalSync(lv, env));
      }
      return this.evalSync(lv, env);
    }
    case 'assignexpr': {
      const rv0 = U.derefVal(this.evalSync(e.r, env));
      if(e.op === '='){ this.assignSync(e.l, rv0, env); return null; }`, '4.sync-ref');

console.log('fix16 完成:', n);
