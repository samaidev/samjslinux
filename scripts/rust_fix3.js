#!/usr/bin/env node
/* rust_fix3: 六聚类修复
 * A. 赋值表达式 (= += -= *= /= %= &= |= ^= <<= >>=) — parseAssign + eval assignexpr (async/sync)
 * B. evalCall: ident 先查 funcs/环境, 再标记路径 — fn fib(...) 可被调用
 * C. 模式范围 1..=3 / 1..5 (parsePattern)
 * D. 结构体字面量字段简写 Rect { w, h }
 * E. vec![x; n] fill 形态 (宏参数 ; 分隔)
 * F. evalMethod: 路径变体值 Op::Add.apply(...) 先构值再派发
 */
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

/* A1. parseExpr → parseAssign 层 */
rep('rust1.js',
`  function parseExpr(){ return parseRange(); }`,
`  const ASSIGN_OPS = ['=','+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='];
  function parseExpr(){
    const l = parseRange();
    if(ASSIGN_OPS.includes(peek().t)){
      const op = next().t;
      const r = parseExpr();
      return {t: 'assignexpr', op, l, r};
    }
    return l;
  }`, 'A1.parse-assign');

/* A2. eval assignexpr (async) */
rep('rust2.js',
`      case 'bin': return await this.evalBin(e, env);`,
`      case 'bin': return await this.evalBin(e, env);
      case 'assignexpr': {
        const rv0 = derefVal(await this.eval(e.r, env));
        if(e.op === '='){ await this.assignTo(e.l, rv0, env); return null; }
        const cur = derefVal(await this.eval(e.l, env));
        const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
        await this.assignTo(e.l, nv0, env);
        return null;
      }`, 'A2.eval-assign');

/* A3. evalSync assignexpr */
rep('rust2.js',
`    case 'bin': {
      const op = e.op;
      if(op === '&&') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? U.truthy(U.derefVal(this.evalSync(e.r, env))) : false;`,
`    case 'assignexpr': {
      const rv0 = U.derefVal(this.evalSync(e.r, env));
      if(e.op === '='){ this.assignSync(e.l, rv0, env); return null; }
      const cur = U.derefVal(this.evalSync(e.l, env));
      const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
      this.assignSync(e.l, nv0, env);
      return null;
    }
    case 'bin': {
      const op = e.op;
      if(op === '&&') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? U.truthy(U.derefVal(this.evalSync(e.r, env))) : false;`, 'A3.sync-assign');

/* B. evalCall: ident 先查 funcs/环境 */
rep('rust2.js',
`    let f = await this.eval(e.f, env);
    if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};`,
`    let f;
    if(e.f.t === 'ident' && !e.f.name.includes('::')){
      const lv = env.lookup(e.f.name);
      const fd = lv !== undefined ? lv : this.funcs.get(e.f.name);
      f = fd !== undefined ? fd : {t: 'fnpath', name: e.f.name};
    } else {
      f = await this.eval(e.f, env);
    }
    if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};`, 'B.call-ident-funcs');

/* C. 模式范围 */
rep('rust1.js',
`    if(t0.t === 'INT' || t0.t === 'FLOAT'){ const neg = false; next(); return {p: 'lit', v: t0.v}; }`,
`    if(t0.t === 'INT' || t0.t === 'FLOAT'){
      next();
      if(at('..')){
        next();
        let incl = false;
        if(at('=')){ next(); incl = true; }
        const to = expect('INT').v;
        return {p: 'range', from: t0.v, to, incl};
      }
      return {p: 'lit', v: t0.v};
    }`, 'C.pattern-range');

/* D. 结构体字面量字段简写 */
rep('rust1.js',
`          while(!at('}')){
            if(at('_')){ // Name { x, y: 1, ..base }
              const idt = next().v;
              if(at(':')){ next(); fields.push({name: idt, v: parseExpr()}); }
              else fields.push({name: idt, v: {t: 'ident', name: idt}});
            } else {
              const fn = next().v;
              expect(':');
              fields.push({name: fn, v: parseExpr()});
            }
            if(at(',')) next();
          }`,
`          while(!at('}')){
            const idt = next().v;
            if(at(':')){ next(); fields.push({name: idt, v: parseExpr()}); }
            else fields.push({name: idt, v: {t: 'ident', name: idt}});   // 简写 Rect { w, h }
            if(at(',')) next();
          }`, 'D.shorthand');

/* E. vec![x; n] fill 形态 */
rep('rust1.js',
`        next();
        const margs = [];
        while(!at(style === '(' ? ')' : style === '[' ? ']' : '}')){
          margs.push(parseExpr());
          if(at(',')) next();
        }
        expect(style === '(' ? ')' : style === '[' ? ']' : '}');`,
`        next();
        const margs = [];
        while(!at(style === '(' ? ')' : style === '[' ? ']' : '}')){
          margs.push(parseExpr());
          if(at(';')){ // vec![x; n] fill
            next();
            margs.push({t: 'str', v: ';'});
            margs.push(parseExpr());
            break;
          }
          if(at(',')) next();
        }
        expect(style === '(' ? ')' : style === '[' ? ']' : '}');`, 'E.macro-fill');

/* F. evalMethod: 路径变体先构值 */
rep('rust2.js',
`  async evalMethod(e, env){
    const x = await this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    const args = [];`,
`  async evalMethod(e, env){
    let x = await this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, []);
      if(vi) x = vi;
    }
    const args = [];`, 'F.method-path');

/* 同步路径同样处理 */
rep('rust2.js',
`    case 'method': {
      const x = this.evalSync(e.x, env);
      const args = e.args.map((a) => this.evalSync(a, env));
      return this.invokeMethodSync(x, e.name, args);
    }`,
`    case 'method': {
      let x = this.evalSync(e.x, env);
      if(x && x.__rspath){
        const vi = this.resolveVariant(x.__rspath, []);
        if(vi) x = vi;
      }
      const args = e.args.map((a) => this.evalSync(a, env));
      return this.invokeMethodSync(x, e.name, args);
    }`, 'F2.sync-method-path');

fs.writeFileSync(D + 'rust_fix3_done', '1');
console.log('fix3 完成:', n);
