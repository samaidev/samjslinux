#!/usr/bin/env node
/* cpp_patch24: 扩展语料第 2 轮
 * a. 模板实参里 NAME[] (unique_ptr<T[]>) — 消耗 [] 对
 * b. NTTP 常量表达式 NUM_CHARS << 1 — 实参位置解析低层二元链 (不含 < > 消歧)
 * c. parseProgram 探测: NAME :: → parseFunc (类外方法 Queue_Array::enqueue)
 * d. ns 内限定调用: eval 抛 cnameerr 时回退相对解析 (selection_sort_recursive::findMinIndex)
 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* a. 模板实参 [] 对 */
rep(`        if(isTypeName(peek()) || at('int') || at('double') || at('string') || (peek().t === 'NAME' && toks[p+1] && toks[p+1].t === '<')){ const ty = parseType(); targs.push({t: 'targ', type: ty}); }
        else targs.push(parseUnary()); // 非类型实参: 一元/字面量即可, 严禁把闭合 '>' 当比较运算符`,
`        if(isTypeName(peek()) || at('int') || at('double') || at('string') || (peek().t === 'NAME' && toks[p+1] && toks[p+1].t === '<')){ const ty = parseType(); targs.push({t: 'targ', type: ty}); }
        else targs.push(parseUnary()); // 非类型实参: 一元/字面量即可, 严禁把闭合 '>' 当比较运算符
        if(at('[') && toks[p+1] && toks[p+1].t === ']'){ next(); next(); continue; } // unique_ptr<T[]> — 实参数组标记`, '24a.args-array');

/* b. NTTP 常量表达式: 实参后跟运算符时延展解析 (<< >> + - * / % & | ^) */
rep(`        if(at(',')){ next(); targs.push(','); continue; }
        // 实参: 类型或字面量`,
`        if(at(',')){ next(); targs.push(','); continue; }
        // NTTP 常量表达式延展: NUM_CHARS << 1 / N + 1 (不含 < > — 与模板闭合歧义)
        if(['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t) && targs.length && targs[targs.length-1] && !targs[targs.length-1].t){
          let ex = targs.pop();
          while(['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t)){
            const op9 = next().t;
            const rhs9 = parseUnary();
            ex = {t: 'bin', op: op9, l: ex, r: rhs9};
          }
          targs.push(ex);
          if(at('[') && toks[p+1] && toks[p+1].t === ']'){ next(); next(); }
          if(!at('<') && !at('>') && !at('>>') && !at(',')) break;
          continue;
        }
        // 实参: 类型或字面量`, '24b.nttp-expr');

/* c. parseProgram 探测 NAME :: → 函数 */
rep(`          const probe = parseType();
          if(at('NAME') || (peek().v && CKW.has(peek().t))){
            const nname = next().v;
            if(at('(')){
              p = save;
              const f = parseFunc();
              decls.push(f);
              continue;
            }
            p = save;`,
`          const probe = parseType();
          if(at('NAME') || (peek().v && CKW.has(peek().t))){
            const nname = next().v;
            if(at('(') || at('::')){
              // 函数或类外方法定义 Queue_Array::enqueue(...)
              p = save;
              const f = parseFunc();
              decls.push(f);
              continue;
            }
            p = save;`, '24c.probe-qualified');

/* d. 限定调用 cnameerr 回退相对解析 */
rep(`    } else f = await this.eval(e.f, env);
    if(!f && e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){`,
`    } else if(e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){
      try { f = await this.eval(e.f, env); }
      catch(e9){ if(e9 && e9.__cnameerr) f = null; else throw e9; }
    } else f = await this.eval(e.f, env);
    if(!f && e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){`, '24d.cnameerr-fallback');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
