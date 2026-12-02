/* opt_go.js — go.js 性能手术: 同步快速路径(eval/eval语句) + 微优化
 * 原理: 引擎仅在 chan/时间/同步原语处真正阻塞; 纯算术/赋值/控制流语句无让点。
 * - 表达式: evS 同步求值器, 逐节点动态记忆 (__sy), 失败回退 evalA (求值无副作用, 回退安全)
 * - 语句:   gStmtSyncable 静态 AST 门控, 复合语句仅当整棵子树可同步才走 exS (杜绝中途回退双执行)
 * - 同步路径全部幂等/无调用, 竞态安全性不变; goroutine/chan 语义不动 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* ---------- 1. GEnv.cell: 单次 Map 查找 ---------- */
rep(`cell(n, create){
    let e = this;
    while(e){ if(e.v.has(n)) return e.v.get(n); e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;`,
`cell(n, create){
    let e = this;
    while(e){ const c = e.v.get(n); if(c !== undefined) return c; e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;`, '1.env-cell');

/* ---------- 2. binop 数值快速路径 ---------- */
rep(`  binop(op, a, b){
    if(op === '+'){`,
`  binop(op, a, b){
    if(typeof a === 'number' && typeof b === 'number'){
      switch(op){
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '%': return b === 0 ? null : a % b;
      }
    }
    if(op === '+'){`, '2.binop-fastpath');

/* ---------- 3. 模块级: 哨兵 + 静态可同步分析 ---------- */
rep(`class GEnv {`,
`/* ===== 性能: 同步快速路径基建 ===== */
const GSLOW = {__gslow: true};   // 同步求值失败哨兵
function gSyncable(e){
  switch(e.t){
    case 'int': case 'float': case 'str': case 'char': case 'tuple': case 'ident': case 'blank': return true;
    case 'bin': return gSyncable(e.l) && gSyncable(e.r);
    case 'un': return e.op !== '<-' && e.op !== '++' && e.op !== '--' && gSyncable(e.e);
    case 'sel': return gSyncable(e.x);
    case 'index': return gSyncable(e.x) && gSyncable(e.i);
    case 'slice': return gSyncable(e.x) && (!e.low || gSyncable(e.low)) && (!e.high || gSyncable(e.high));
    case 'typeassert': return gSyncable(e.x);
    case 'func lit': return true;
    case 'complit':
      if(e.typeExpr.t !== 'slice' && e.typeExpr.t !== 'array' && e.typeExpr.t !== 'map' && e.typeExpr.t !== 'struct') return false;
      return e.items.every((it) => (!it.keyExpr || gSyncable(it.keyExpr)) && gSyncable(it.v));
    default: return false;
  }
}
function gStmtSyncable(st){
  switch(st.t){
    case 'empty': case 'break': case 'continue': return true;
    case 'expr': return (Array.isArray(st.e) ? st.e : [st.e]).every(gSyncable);
    case 'assign':
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length !== st.lhs.length) return false;
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      return st.rhs.every(gSyncable) && st.lhs.every(gSyncable);
    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length !== st.lhs.length) return false;
      return st.rhs.every(gSyncable);
    case 'if': return (!st.init || gStmtSyncable(st.init)) && gSyncable(st.cond) && st.then.every(gStmtSyncable) && (!st.els || st.els.every(gStmtSyncable));
    case 'for':
      if(st.cond === null && st.body.length === 0) return false;   // 死循环留给异步路径 (看门狗可观测)
      return (!st.init || gStmtSyncable(st.init)) && (st.cond === null || gSyncable(st.cond)) && (!st.post || gStmtSyncable(st.post)) && st.body.every(gStmtSyncable);
    case 'block': return st.body.every(gStmtSyncable);
    case 'return': return st.exprs.every(gSyncable);
    default: return false;
  }
}
class GEnv {`, '3.static-analyzer');

/* ---------- 4. eval → evalA + 同步包装 + evS ---------- */
rep(`GoInterp.prototype.eval = async function(e, env){`,
`GoInterp.prototype.eval = function(e, env){
  if(e.__sy !== false){
    const v = this.evS(e, env);
    if(v !== GSLOW){ e.__sy = true; return v; }
    e.__sy = false;
  }
  return this.evalA(e, env);
};
/* 同步表达式求值器: 镜像 evalA 语义 (无调用/无阻塞/无副作用); 不支持的形态返回 GSLOW */
GoInterp.prototype.evS = function(e, env){
  switch(e.t){
    case 'int': case 'float': return e.v;
    case 'str': return e.v;
    case 'char': return e.v.charCodeAt ? e.v.charCodeAt(0) : e.v;
    case 'ident': {
      if(e.name === 'nil') return null;
      if(e.name === 'true') return true;
      if(e.name === 'false') return false;
      const c = env.cell(e.name);
      if(c) return c.v;
      if(e.name === 'iota') return this.iotaVal || 0;
      if(this.modules.has(e.name)) return this.modules.get(e.name);
      { const e2 = new Error('undefined: ' + e.name); e2.__gnameerr = true; throw e2; }
    }
    case 'tuple': return e.items;
    case 'bin': {
      if(e.op === '&&'){
        const l = this.evS(e.l, env);
        if(l === GSLOW) return GSLOW;
        if(!this.truthy(l)) return false;
        const r = this.evS(e.r, env);
        return r === GSLOW ? GSLOW : this.truthy(r);
      }
      if(e.op === '||'){
        const l = this.evS(e.l, env);
        if(l === GSLOW) return GSLOW;
        if(this.truthy(l)) return true;
        const r = this.evS(e.r, env);
        return r === GSLOW ? GSLOW : this.truthy(r);
      }
      const l = this.evS(e.l, env);
      if(l === GSLOW) return GSLOW;
      const r = this.evS(e.r, env);
      return r === GSLOW ? GSLOW : this.binop(e.op, l, r);
    }
    case 'un': {
      if(e.op === '&'){
        const x = e.e;
        if(x.t === 'complit' || x.t === 'braceinit'){
          const obj = this.evS(x, env);
          if(obj === GSLOW) return GSLOW;
          return new GPtr(new Cell(obj));
        }
        if(x.t === 'ident'){
          const c = env.cell(x.name, true);
          return new GPtr(c);
        }
        if(x.t === 'sel'){
          const raw = this.evS(x.x, env);
          if(raw === GSLOW) return GSLOW;
          const obj = raw && raw.__ptr ? raw.cell.v : raw;
          if(obj && obj.__struct){
            if(!obj.f.has(x.name)) obj.f.set(x.name, new Cell(null));
            return new GPtr(obj.f.get(x.name));
          }
        }
        if(x.t === 'index'){
          const arr = this.evS(x.x, env);
          if(arr === GSLOW) return GSLOW;
          const idx = this.evS(x.i, env);
          if(idx === GSLOW) return GSLOW;
          if(Array.isArray(arr)) return new GPtr(makeCell(() => arr[idx], (v) => { arr[idx] = v; }));
        }
        throw new GPanic(null, '无法取该表达式的地址');
      }
      if(e.op === '*'){
        const p = this.evS(e.e, env);
        if(p === GSLOW) return GSLOW;
        if(p && p.__ptr) return ptrGet(p);
        if(p === null || p === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
        return p;
      }
      if(e.op === '<-') return GSLOW;
      const v = this.evS(e.e, env);
      if(v === GSLOW) return GSLOW;
      if(e.op === '-') return -v;
      if(e.op === '+') return v;
      if(e.op === '!') return !this.truthy(v);
      if(e.op === '^') return ~v;
      return v;
    }
    case 'sel': {
      const raw = this.evS(e.x, env);
      if(raw === GSLOW) return GSLOW;
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(e.name)) return obj.f.get(e.name).v;
        const ms = this.methods.get(obj.__struct);
        if(ms && ms.has(e.name)){
          const f = ms.get(e.name);
          return {...f, recvVal: obj, name: e.name};
        }
        const def = this.types.get(obj.__struct);
        if(def && def.t === 'struct'){
          for(const fd of def.fields){
            if(fd.embed && fd.embed === e.name){
              const embedded = obj.f.get(e.name) ? obj.f.get(e.name).v : null;
              if(embedded) return embedded;
            }
          }
        }
        throw new GPanic(null, obj.__struct + ' 没有字段或方法 ' + e.name);
      }
      if(obj && obj.__gomod){
        if(!obj.ns.has(e.name)) throw new GNameError(obj.name + '.' + e.name);
        return obj.ns.get(e.name);
      }
      if(obj && typeof obj === 'object' && typeof obj[e.name] !== 'function' && e.name in obj) return obj[e.name];
      if(obj && obj.__gerr){
        if(e.name === 'Error') return new GNative('Error', () => obj.msg);
        return null;
      }
      if(obj && typeof obj === 'object' && typeof obj[e.name] === 'function'){
        const target = obj;
        return new GNative(e.name, (a) => target[e.name](...a));
      }
      if(obj && obj.__ptr) return GSLOW;
      if(obj === null || obj === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
      if(Array.isArray(obj) && e.name === 'len') return obj.length;
      throw new GPanic(null, '类型 ' + this.gStr(obj) + ' 没有成员 ' + e.name);
    }
    case 'index': {
      const obj = this.evS(e.x, env);
      if(obj === GSLOW) return GSLOW;
      const idx = this.evS(e.i, env);
      if(idx === GSLOW) return GSLOW;
      if(Array.isArray(obj)){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj[i];
      }
      if(typeof obj === 'string'){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj.charCodeAt(i);
      }
      if(obj && obj.__gmap){
        const h = hashGKey(idx);
        if(obj.m.has(h)) return obj.m.get(h)[1];
        if(obj.valType) return this.zeroValue(obj.valType);
        return null;
      }
      if(obj && obj.__ptr) return GSLOW;
      throw new GPanic(null, '该类型不支持下标');
    }
    case 'slice': {
      const obj = this.evS(e.x, env);
      if(obj === GSLOW) return GSLOW;
      const low = e.low ? this.evS(e.low, env) : 0;
      if(low === GSLOW) return GSLOW;
      const high = e.high ? this.evS(e.high, env) : (Array.isArray(obj) ? obj.length : obj.length);
      if(high === GSLOW) return GSLOW;
      if(Array.isArray(obj)){
        if(low > high || high > obj.length) throw new GPanic(null, 'runtime error: slice bounds out of range [' + low + ':' + high + ']');
        return obj.slice(low, high);
      }
      if(typeof obj === 'string') return obj.slice(low, high);
      throw new GPanic(null, '该类型不支持切片');
    }
    case 'typeassert': {
      const x = this.evS(e.x, env);
      if(x === GSLOW) return GSLOW;
      if(e.isTypeSwitch) return x;
      if(this.typeMatches(x, e.type)) return x;
      throw new GPanic(null, 'interface conversion: 类型断言失败');
    }
    case 'func lit':
      return new GFuncVal({name: '<closure>', params: e.params, results: e.results, body: e.body, env, iv: this});
    case 'complit': {
      const ty = e.typeExpr;
      if(ty.t === 'slice' || ty.t === 'array'){
        const arr = [];
        for(const item of e.items){
          if(item.key !== undefined && item.keyExpr === undefined){
            const idx = parseInt(item.key);
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            arr[idx] = v;
          } else {
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            arr.push(v);
          }
        }
        return arr;
      }
      if(ty.t === 'map'){
        const m = new GMap();
        m.valType = ty.v;
        for(const item of e.items){
          const k = item.keyExpr ? this.evS(item.keyExpr, env) : item.key;
          if(k === GSLOW) return GSLOW;
          const v = this.evS(item.v, env);
          if(v === GSLOW) return GSLOW;
          m.m.set(hashGKey(k), [k, v]);
        }
        return m;
      }
      if(ty.t === 'struct'){
        const st = new GStruct('struct');
        for(const item of e.items){
          if(item.key !== undefined){
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            st.f.set(item.key, new Cell(v));
          }
        }
        return st;
      }
      return GSLOW;
    }
    default: return GSLOW;
  }
};
GoInterp.prototype.evalA = async function(e, env){`, '4.eval-split');

/* ---------- 5. exec → execA + 静态门控包装 + exS/assignToS ---------- */
rep(`  /* ---------- 语句 ---------- */
  async exec(st, env){
    this._ticks = (this._ticks || 0) + 1;`,
`  /* ---------- 语句 ---------- */
  exec(st, env){
    if(st.__sy === undefined) st.__sy = gStmtSyncable(st);
    if(st.__sy === true){
      const v = this.exS(st, env);
      if(v !== GSLOW) return v;
      throw new GPanic(null, '内部错误: 同步语句意外回退 (' + st.t + ')');
    }
    return this.execA(st, env);
  }
  exBlockS(body, env){
    for(const s of body) this.exS(s, env);
  }
  /* 同步赋值目标解析: 镜像 assignTo 的同步子集 */
  assignToS(lhs, val, env){
    if(lhs.t === 'ident'){
      const c = env.cell(lhs.name, true);
      c.v = val;
      return;
    }
    if(lhs.t === 'blank') return;
    if(lhs.t === 'index'){
      const obj = this.evS(lhs.x, env);
      if(obj === GSLOW) return GSLOW;
      const idx = this.evS(lhs.i, env);
      if(idx === GSLOW) return GSLOW;
      if(Array.isArray(obj)) obj[typeof idx === 'number' ? idx : parseInt(idx)] = val;
      else if(obj && obj.__gmap) obj.m.set(hashGKey(idx), [idx, val]);
      else if(typeof obj === 'string') throw new GPanic(null, '无法修改字符串内容');
      return;
    }
    if(lhs.t === 'sel'){
      const raw = this.evS(lhs.x, env);
      if(raw === GSLOW) return GSLOW;
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = this.evS(lhs.e, env);
      if(p === GSLOW) return GSLOW;
      if(p && p.__ptr){ p.cell.v = val; return; }
      throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
    }
    throw new GPanic(null, '无法赋值到该表达式');
  }
  /* 同步语句执行器: 仅被静态判定的语句调用 (整棵子树可同步, 不回退) */
  exS(st, env){
    switch(st.t){
      case 'empty': return;
      case 'block': {
        const be = new GEnv(env);
        this.exBlockS(st.body, be);
        return;
      }
      case 'expr': {
        const items = Array.isArray(st.e) ? st.e : [st.e];
        for(const e of items){
          const v = this.evS(e, env);
          if(v === GSLOW) return GSLOW;
        }
        return;
      }
      case 'incdec': {
        const cur = this.evS(st.e, env);
        if(cur === GSLOW) return GSLOW;
        const r = this.assignToS(st.e, cur + (st.op === '++' ? 1 : -1), env);
        return r === undefined ? undefined : GSLOW;
      }
      case 'assign': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = this.evS(st.rhs[0].x, env);
          if(mobj === GSLOW) return GSLOW;
          if(mobj && mobj.__gmap){
            const mkey = this.evS(st.rhs[0].i, env);
            if(mkey === GSLOW) return GSLOW;
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            const r1 = this.assignToS(st.lhs[0], mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), env);
            if(r1 === GSLOW) return GSLOW;
            const r2 = this.assignToS(st.lhs[1], mhas, env);
            return r2 === undefined ? undefined : GSLOW;
          }
          return GSLOW;
        }
        if(st.rhs.length === 1 && st.lhs.length === 1){
          if(st.op === '='){
            const v = this.evS(st.rhs[0], env);
            if(v === GSLOW) return GSLOW;
            return this.assignToS(st.lhs[0], v, env) === undefined ? undefined : GSLOW;
          }
          const op = st.op.slice(0, -1);
          const cur = this.evS(st.lhs[0], env);
          if(cur === GSLOW) return GSLOW;
          const rv = this.evS(st.rhs[0], env);
          if(rv === GSLOW) return GSLOW;
          return this.assignToS(st.lhs[0], this.binop(op, cur, rv), env) === undefined ? undefined : GSLOW;
        }
        return GSLOW;
      }
      case 'shortvar': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = this.evS(st.rhs[0].x, env);
          if(mobj === GSLOW) return GSLOW;
          if(mobj && mobj.__gmap){
            const mkey = this.evS(st.rhs[0].i, env);
            if(mkey === GSLOW) return GSLOW;
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            this.bindNames(st.lhs, [mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), mhas], env);
            return;
          }
          return GSLOW;
        }
        if(st.rhs.length === 1 && st.lhs.length === 1){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const nm = this.lhsName(st.lhs[0]);
          if(nm === '_') return;
          env.declare(nm, v);
          return;
        }
        return GSLOW;
      }
      case 'if': {
        const ie = st.init ? new GEnv(env) : env;
        if(st.init) this.exS(st.init, ie);
        const c = this.evS(st.cond, ie);
        if(c === GSLOW) return GSLOW;
        if(this.truthy(c)) this.exBlockS(st.then, ie);
        else if(st.els) this.exBlockS(st.els, ie);
        return;
      }
      case 'for': {
        const fe = new GEnv(env);
        if(st.init) this.exS(st.init, fe);
        while(st.cond === null || this.truthy(this.evS(st.cond, fe))){
          try {
            this.exBlockS(st.body, fe);
            if(st.post) this.exS(st.post, fe);
          } catch(e){
            if(e instanceof GBreak) break;
            if(e instanceof GContinue) continue;
            throw e;
          }
        }
        return;
      }
      case 'return': {
        const vals = [];
        if(st.exprs.length){
          if(st.exprs.length === 1){
            const v = this.evS(st.exprs[0], env);
            if(v === GSLOW) return GSLOW;
            const parts = v && v.__gtuple ? v.a : null;
            if(parts) vals.push(...parts);
            else vals.push(v);
          } else {
            for(const e of st.exprs){
              const v = this.evS(e, env);
              if(v === GSLOW) return GSLOW;
              vals.push(v);
            }
          }
        }
        throw new GReturn(vals);
      }
      case 'break': throw new GBreak();
      case 'continue': throw new GContinue();
      default: return GSLOW;
    }
  }
  async execA(st, env){
    this._ticks = (this._ticks || 0) + 1;`, '5.exec-split');

fs.writeFileSync(P, s);
console.log('go.js 手术完成:', n, '处');
