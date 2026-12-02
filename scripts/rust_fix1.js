#!/usr/bin/env node
/* rust_fix1: 五处修复
 * A. lexer: 0x/0b/0o 字面量 + 数字后缀严格匹配
 * B. parsePrimary: break/continue/return 作为表达式 (match 臂)
 * C. rust2 eval: 处理上述三节点
 * D. rust3: retOf 解包 __rsret (derefVal 不解包装)
 * E. rust2 evalCall async 路径: Type::new 关联函数回退
 */
'use strict';
const fs = require('fs');
const dir = '/home/z/my-project/scripts/samjs3/';
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(dir + file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(dir + file, src);
  n++;
  console.log('ok', tag);
}

/* A. hex/bin/oct + 后缀 */
rep('rust1.js',
`    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){
      let s = '', isFloat = false;
      while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }`,
`    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){
      let s = '', isFloat = false;
      if(c === '0' && /[xXbBoO]/.test(src[i+1] || '')){
        const radixMap = {x: 16, X: 16, b: 2, o: 8, B: 2, O: 8};
        const radix = radixMap[src[i+1]];
        i += 2;
        let hs = '';
        while(i < src.length && /[0-9a-fA-F_]/.test(src[i])){ hs += src[i]; i++; }
        while(/[iu](8|16|32|64|128|size)$/.test(src.slice(i, i + 6) + src.slice(i, i + 8)) && /[iu]/.test(src[i] || '')){ let suf = ''; while(/[a-z0-9]/.test(src[i] || '')){ suf += src[i]; i++; } if(!/^(i|u)(8|16|32|64|128|size)$/.test(suf)) break; }
        push('INT', parseInt(hs.replace(/_/g, ''), radix));
        continue;
      }
      while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }`, 'A.hex');

rep('rust1.js',
`      while(/[iu] (8|16|32|64|128|size)?$/.test('') || /[iu]/.test(src[i] || '')){
        // 数字后缀 u32/i64/usize 等
        let suf = '';
        while(/[a-z0-9]/.test(src[i] || '')){ suf += src[i]; i++; }
        if(!/^(i|u)(8|16|32|64|128|size)$/.test(suf)){ /* 非后缀, 回退不可能 — 字母已被吃 */ }
        break;
      }`,
`      if(/[iu]/.test(src[i] || '')){
        // 数字后缀 u32/i64/usize 等 — 严格匹配
        const m9 = /^(i|u)(8|16|32|64|128|size)/.exec(src.slice(i)) || /^(i|u)(8|16|32|64|128|size)$/.exec(src.slice(i, i + 6));
        if(m9){ i += m9[0].length; }
      }`, 'A.suffix');

/* B. match 臂里的 break/continue/return */
rep('rust1.js',
`      expect('=>');
      const body = at('{') ? parseBlock() : (at('if') ? parseIfExpr() : parseExpr());`,
`      expect('=>');
      const body = at('{') ? parseBlock() : (at('if') ? parseIfExpr() : (at('break') ? (next(), {t: 'breake', v: (!at(',') && !at('}')) ? parseExpr() : null}) : (at('continue') ? (next(), {t: 'continuee'}) : (at('return') ? (next(), {t: 'rete', v: (!at(',') && !at('}')) ? parseExpr() : null}) : parseExpr()))));`, 'B.arm-signals');

/* C. eval 三个新节点 */
rep('rust2.js',
`      case 'macro': return await this.evalMacro(e, env);
      case 'structlit': {`,
`      case 'macro': return await this.evalMacro(e, env);
      case 'breake': { const v = e.v ? await this.eval(e.v, env) : undefined; throw new BreakSig(e.v ? v : undefined); }
      case 'continuee': throw new ContSig();
      case 'rete': { const v = e.v ? await this.eval(e.v, env) : undefined; throw new RetSig(e.v ? v : undefined); }
      case 'structlit': {`, 'C.eval-signals');

/* D. retOf 助手 + 替换全部 runSyncClosure 解包点 */
rep('rust3.js',
`/* 同步闭包运行 (内建回调) */
RustInterp.prototype.runSyncClosure = function(f, args){`,
`/* 同步闭包运行 (内建回调) — retOf 直接返回值 */
RustInterp.prototype.retOf = function(f, args){ return U.derefVal(this.runSyncClosure(f, args).__rsret); };
RustInterp.prototype.runSyncClosure = function(f, args){`, 'D.retOf');

{
  let src = fs.readFileSync(dir + 'rust3.js', 'utf8');
  const cnt = (src.match(/U\.derefVal\(iv\.runSyncClosure\(/g) || []).length;
  src = src.replace(/U\.derefVal\(iv\.runSyncClosure\(/g, 'iv.retOf(');
  // runSyncClosure(x, y) 变 iv.retOf(x, y) — 尾部多一个 ')' 需要平衡: 原模式 "U.derefVal(" 被删, 少一层括号? 不: U.derefVal(X) → iv.retOf(X) 括号数一致 ✓
  fs.writeFileSync(dir + 'rust3.js', src);
  n++;
  console.log('ok D.replace runSyncClosure x' + cnt);
}

/* E. async 关联函数回退 */
rep('rust2.js',
`      // 关联函数 Type::new
      const segs = name.split('::');
      if(segs.length >= 2){
        const tn = segs[0], fn = segs[segs.length - 1];
        const mm = this.methods.get(tn);
        if(mm && mm.has(fn)) return await this.callFn(mm.get(fn), args);
      }
    }`,
`      // 关联函数 Type::new
      const segs = name.split('::');
      if(segs.length >= 2){
        const tn = segs[0], fn = segs[segs.length - 1];
        const mm = this.methods.get(tn);
        if(mm && mm.has(fn)) return await this.callFn(mm.get(fn), args);
        return this.assocNew(tn, fn, args);
      }
    }`, 'E.assoc-async');

fs.writeFileSync(dir + 'rust_fix1_done', '1');
console.log('修复完成:', n);
