/* opt_py.js — py.js 热点手术: binop 常量提升+数值快路径 / Env.get 单查 / setGlobalAware 快路径 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* 1. binop: 运算符→dunder 名映射提升为模块常量 (原先每次调用重建两个对象字面量) */
rep(`  binop(op, a, b, line){
    // 自定义实例的运算符
    if(a && a.__pyinst){
      const names = {'+': '__add__', '-': '__sub__', '*': '__mul__', '/': '__truediv__', '//': '__floordiv__', '%': '__mod__', '**': '__pow__', '&': '__and__', '|': '__or__', '^': '__xor__', '<<': '__lshift__', '>>': '__rshift__', '@': '__matmul__'};
      const nm = names[op];
      if(nm){
        const f = lookupClass(a.cls, nm);
        if(f) return callValue(bindMethod(a, f), [b], {}, line);
      }
    }
    if(b && b.__pyinst){
      const rnames = {'+': '__radd__', '-': '__rsub__', '*': '__rmul__', '/': '__rtruediv__', '//': '__rfloordiv__', '%': '__rmod__', '**': '__rpow__', '@': '__rmatmul__'};
      const nm = rnames[op];
      if(nm){
        const f = lookupClass(b.cls, nm);
        if(f) return callValue(bindMethod(b, f), [a], {}, line);
      }
    }`,
`  binop(op, a, b, line){
    // 数值快路径: 双数字直接算 (bool 先归一, 语义与下方通用分支逐一对齐)
    {
      let na = a, nb = b;
      if(typeof na === 'boolean') na = na ? 1 : 0;
      if(typeof nb === 'boolean') nb = nb ? 1 : 0;
      if(typeof na === 'number' && typeof nb === 'number'){
        switch(op){
          case '+': return na + nb;
          case '-': return na - nb;
          case '*': return na * nb;
          case '/':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'division by zero');
            return na / nb;
          case '//':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
            return Math.floor(na / nb);
          case '%':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
            return ((na % nb) + nb) % nb;
          case '**': return Math.pow(na, nb);
          case '&': return na & nb;
          case '|': return na | nb;
          case '^': return na ^ nb;
          case '<<': return na << nb;
          case '>>': return na >> nb;
        }
      }
    }
    // 自定义实例的运算符
    if(a && a.__pyinst){
      const nm = PY_DUNDER[op];
      if(nm){
        const f = lookupClass(a.cls, nm);
        if(f) return callValue(bindMethod(a, f), [b], {}, line);
      }
    }
    if(b && b.__pyinst){
      const nm = PY_RDUNDER[op];
      if(nm){
        const f = lookupClass(b.cls, nm);
        if(f) return callValue(bindMethod(b, f), [a], {}, line);
      }
    }`, '1.binop-fastpath+hoist');

/* 模块级常量 (置于 class Env 之前的工具区) */
rep(`/* ---------------- 环境 ---------------- */
class Env {`,
`/* ---------------- 环境 ---------------- */
const PY_DUNDER = {'+': '__add__', '-': '__sub__', '*': '__mul__', '/': '__truediv__', '//': '__floordiv__', '%': '__mod__', '**': '__pow__', '&': '__and__', '|': '__or__', '^': '__xor__', '<<': '__lshift__', '>>': '__rshift__', '@': '__matmul__'};
const PY_RDUNDER = {'+': '__radd__', '-': '__rsub__', '*': '__rmul__', '/': '__rtruediv__', '//': '__rfloordiv__', '%': '__rmod__', '**': '__rpow__', '@': '__rmatmul__'};
class Env {`, '2.dunder-consts');

/* 3. Env.get: 单次 Map 查找 (undefined 兜底 has 校验 — void 内建调用结果可为 undefined) */
rep(`  get(n){
    let e = this;
    while(e){ if(e.v.has(n)) return e.v.get(n); e = e.parent; }
    throw new PyErr('NameError', "name '" + n + "' is not defined");
  }`,
`  get(n){
    let e = this;
    while(e){
      const c = e.v.get(n);
      if(c !== undefined || e.v.has(n)) return c;
      e = e.parent;
    }
    throw new PyErr('NameError', "name '" + n + "' is not defined");
  }`, '3.env-get');

/* 4. setGlobalAware: 无 globals/nonlocals 的环境直接本地写 */
rep(`  setGlobalAware(n, val, modEnv){
    if(this.globals && this.globals.has(n)){`,
`  setGlobalAware(n, val, modEnv){
    if(this.globals === null && this.nonlocals === null){
      this.v.set(n, val);
      return;
    }
    if(this.globals && this.globals.has(n)){`, '4.setglobal-fastpath');

fs.writeFileSync(P, s);
console.log('py.js 手术完成:', n, '处');
