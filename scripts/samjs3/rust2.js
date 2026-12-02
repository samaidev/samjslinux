/* ============================================================
 * SamJS 自研 Rust 引擎 — 第 2 部分：值模型 + 解释器核心
 * ============================================================ */
'use strict';
(function(){
const rustLex = globalThis.__rustLex, rustParse = globalThis.__rustParse;

function RRef(get, set){ this.__rsref = true; this.get = get; this.set = set; }
function RSlice(base, from, len){ this.__rsslice = true; this.base = base; this.from = from; this.len = len; }
function RTuple(items){ this.__rstuple = true; this.items = items; }
function RSObj(name){ this.__rsobj = true; this.name = name; this.f = new Map(); }
function RSEnum(ename, variant, data){ this.__rsenum = true; this.enum = ename; this.variant = variant; this.data = data; }
function RRange(from, to, incl){ this.__rsrange = true; this.from = from; this.to = to; this.incl = incl; }
function RClosure(params, body, env, iv){ this.__rsclosure = true; this.params = params; this.body = body; this.env = env; this.iv = iv; }
function RMap(){ this.__rsmap = true; this.m = new Map(); }
function RIter(arr){ this.__rsiter = true; this.a = arr; this.i = 0; }

class BreakSig { constructor(v){ this.__brk = true; this.v = v; } }
class ContSig { constructor(){ this.__cnt = true; } }
class RetSig { constructor(v){ this.__ret = true; this.v = v; } }
class PanicSig { constructor(msg){ this.__panic = true; this.msg = msg; } }

class REnv {
  constructor(parent){ this.v = new Map(); this.parent = parent; }
  lookup(n){ let e = this; while(e){ if(e.v.has(n)) return e.v.get(n); e = e.parent; } return undefined; }
  declare(n, val){ this.v.set(n, val); return val; }
}

/* 元工具 */
function derefVal(v){ return v && v.__rsref ? v.get() : v; }
function isNum(v){ return typeof v === 'number' && isFinite(v); }
function truthy(v){ return !(v === false || v === null || v === undefined || v === 0 || v === ''); }
function arrLen(v){
  if(Array.isArray(v)) return v.length;
  if(v && v.__rsslice) return v.len;
  return 0;
}
function arrGet(v, i){
  if(Array.isArray(v)) return v[i];
  if(v && v.__rsslice) return v.base[v.from + i];
  return undefined;
}
function arrSet(v, i, x){
  if(Array.isArray(v)) { v[i] = x; return; }
  if(v && v.__rsslice){ v.base[v.from + i] = x; return; }
}
function makeSlice(x, from, to){
  const base = x && x.__rsslice ? x.base : x;
  const flen = x && x.__rsslice ? x.len : Array.isArray(x) ? x.length : 0;
  const f0 = from === null || from === undefined ? 0 : from;
  const t0 = to === null || to === undefined ? flen : to;
  const ff = x && x.__rsslice ? x.from + f0 : f0;
  return new RSlice(base, ff, Math.max(0, t0 - f0));
}
function sliceToVec(v){
  if(Array.isArray(v)) return v.slice();
  if(v && v.__rsslice){ const a = []; for(let i = 0; i < v.len; i++) a.push(v.base[v.from + i]); return a; }
  return [];
}
function fmtDebug(v){
  const s = fmtDebug0(v, new Set());
  return s;
}
function fmtDebug0(v, seen){
  v = derefVal(v);
  if(v === null || v === undefined) return 'None';
  if(typeof v === 'boolean') return v ? 'true' : 'false';
  if(typeof v === 'number') return fmtNum(v);
  if(typeof v === 'string') return JSON.stringify(v);
  if(Array.isArray(v)) return '[' + v.map((x) => fmtDebug0(x, seen)).join(', ') + ']';
  if(v && v.__rsslice){ const a2 = []; for(let i2 = 0; i2 < v.len; i2++) a2.push(v.base[v.from + i2]); return '[' + a2.map((x) => fmtDebug0(x, seen)).join(', ') + ']'; }
  if(v && v.__rstuple) return '(' + v.items.map((x) => fmtDebug0(x, seen)).join(', ') + ')';
  if(v && v.__rsenum){
    if(v.enum === 'Option') return v.variant === 'Some' ? 'Some(' + fmtDebug0(v.data[0], seen) + ')' : 'None';
    if(v.enum === 'Result') return v.variant === 'Ok' ? 'Ok(' + fmtDebug0(v.data[0], seen) + ')' : 'Err(' + fmtDebug0(v.data[0], seen) + ')';
    if(!v.data || !v.data.length) return v.variant;
    if(Array.isArray(v.data)) return v.variant + '(' + v.data.map((x) => fmtDebug0(x, seen)).join(', ') + ')';
  }
  if(v && v.__rsobj){
    const parts = [];
    for(const [k, c] of v.f) parts.push(k + ': ' + fmtDebug0(c, seen));
    return v.name + ' { ' + parts.join(', ') + ' }';
  }
  if(v && v.__rsmap) return '{...}';
  return String(v);
}
function fmtNum(x){
  if(Number.isInteger(x)) return String(x);
  if(!isFinite(x)) return x > 0 ? 'inf' : (isNaN(x) ? 'NaN' : '-inf');
  return parseFloat(x.toPrecision(12)).toString();
}
function rustEq(a, b){
  a = derefVal(a); b = derefVal(b);
  if(a === b) return true;
  if(typeof a === 'number' && typeof b === 'number') return a === b;
  if(typeof a === 'string' && typeof b === 'string') return a === b;
  if(typeof a === 'boolean' && typeof b === 'boolean') return a === b;
  if((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => rustEq(x, b[i]));
  if(a && b && a.__rstuple && b.__rstuple) return a.items.length === b.items.length && a.items.every((x, i) => rustEq(x, b.items[i]));
  if(a && b && a.__rsenum && b.__rsenum) return a.enum === b.enum && a.variant === b.variant && (a.data || []).length === (b.data || []).length && (a.data || []).every((x, i) => rustEq(x, b.data[i]));
  if(a && b && a.__rsobj && b.__rsobj && a.name === b.name){
    for(const [k, c] of a.f){ if(!b.f.has(k) || !rustEq(c, b.f.get(k))) return false; }
    return a.f.size === b.f.size;
  }
  if(a && b && a.__rsmap && b.__rsmap){
    if(a.m.size !== b.m.size) return false;
    for(const [k, v] of a.m){ if(!b.m.has(k) || !rustEq(v, b.m.get(k))) return false; }
    return true;
  }
  return false;
}
function rustCmp(a, b){ // -1/0/1; 仅同类可比较
  a = derefVal(a); b = derefVal(b);
  if(typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if(typeof a === 'boolean' && typeof b === 'boolean') return (a === b) ? 0 : (a ? 1 : -1);
  if(Array.isArray(a) && Array.isArray(b)){
    for(let i = 0; i < Math.min(a.length, b.length); i++){
      const c = rustCmp(a[i], b[i]);
      if(c !== 0) return c;
    }
    return a.length - b.length;
  }
  if(a && b && a.__rstuple && b.__rstuple){
    for(let i = 0; i < Math.min(a.items.length, b.items.length); i++){
      const c = rustCmp(a.items[i], b.items[i]);
      if(c !== 0) return c;
    }
    return 0;
  }
  if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : 1;
  return 0;
}

/* ---------------- 解释器 ---------------- */
class RustInterp {
  constructor(o){
    o = o || {};
    this.out = o.out || (() => {});
    this.errOut = o.err || this.out;
    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.ipos = 0;
    this.globals = new REnv(null);
    this.funcs = new Map();          // fn 名 → def
    this.methods = new Map();        // 类型名 → Map(方法名 → def)
    this.variants = new Map();       // enum 名 → Map(variant → info)
    this.knownVariants = new Set(['Some','None','Ok','Err']);
    this.deadline = o.deadline || 0;
    this.depth = 0;
    this.enumAliases = new Map();    // variant 名 → {enum, variant}
    this.enumAliases.set('Some', {enum: 'Option', variant: 'Some'});
    this.enumAliases.set('None', {enum: 'Option', variant: 'None'});
    this.enumAliases.set('Ok', {enum: 'Result', variant: 'Ok'});
    this.enumAliases.set('Err', {enum: 'Result', variant: 'Err'});
    this.enumAliases.set('Less', {enum: 'Ordering', variant: 'Less'});
    this.enumAliases.set('Equal', {enum: 'Ordering', variant: 'Equal'});
    this.enumAliases.set('Greater', {enum: 'Ordering', variant: 'Greater'});
  }
  checkDeadline(){
    if(this.deadline && Date.now() > this.deadline){
      const e2 = new Error('执行超时 (busy loop?)');
      e2.__rsdeadline = true;
      throw e2;
    }
  }
  readLine(){
    if(this.ipos >= this.stdin.length) return null;
    const nl = this.stdin.indexOf('\n', this.ipos);
    if(nl < 0){ const s = this.stdin.slice(this.ipos); this.ipos = this.stdin.length; return s; }
    const s = this.stdin.slice(this.ipos, this.ipos = nl + 1).replace(/\n$/, '');
    return s;
  }

  async runTop(src){
    let prog;
    try { prog = rustParse(src); }
    catch(e){
      if(e && e.__rlexerr) return {ok: false, code: 101, error: 'main.rs:' + (e.line || 1) + ': ' + e.msg + '\n'};
      return {ok: false, code: 101, error: '编译错误: ' + (e && e.message || e) + '\n'};
    }
    try {
      // 注册 enum 变体
      for(const [en, vars] of prog.variants || []){
        if(!vars) continue;
        this.variants.set(en, vars);
        for(const vn of vars.keys()){
          this.knownVariants.add(vn);
          this.enumAliases.set(vn, {enum: en, variant: vn});
        }
      }
      for(const it of prog.items){
        if(it.t === 'fn') this.funcs.set(it.name, it);
        else if(it.t === 'struct'){ /* 类型注册无需表 */ }
        else if(it.t === 'enum'){ /* 上方已注册 */ }
        else if(it.t === 'impl'){
          let mm = this.methods.get(it.type);
          if(!mm){ mm = new Map(); this.methods.set(it.type, mm); }
          for(const f of it.items){
            if(f.t === 'fn') mm.set(f.name, f);
          }
        }
        else if(it.t === 'const') this.globals.declare(it.name, this.eval(it.init, this.globals));
      }
      const main = this.funcs.get('main');
      if(main){
        await this.callFn(main, []);
      }
      return {ok: true, code: 0};
    } catch(e){
      if(e instanceof RetSig) return {ok: true, code: 0};
      if(e && e.__rsdeadline) return {ok: false, code: 124, error: e.message + '\n'};
      if(e instanceof PanicSig){
        this.errOut('thread \'main\' panicked at ' + (e.msg || 'explicit panic') + '\n');
        return {ok: false, code: 101};
      }
      return {ok: false, code: 101, error: '运行错误: ' + (e && e.message || e) + '\n'};
    }
  }

  async callFn(def, args, thisVal){
    if(this.depth > 900){ throw new PanicSig('stack overflow (递归过深)'); }
    this.depth++;
    try {
      const env = new REnv(this.globals);
      let ai = 0;
      let selfRef = null;
      for(const pp of def.params || []){
        if(pp.self){ selfRef = thisVal; continue; }
        const raw = ai < args.length ? args[ai] : undefined;
        ai++;
        // &mut 透明: 传入的 Ref 直接绑定; 否则绑值
        env.declare(pp.name, raw);
      }
      if(def.params.some((x) => x.self)){
        // self 绑定为引用 (方法内字段读写穿透)
        if(thisVal && thisVal.__rsref) env.declare('self', thisVal);
        else if(thisVal !== undefined) env.declare('self', thisVal);
        else env.declare('self', null);
      }
      try {
        let last = undefined;
        for(const st of def.body ? def.body.stmts : []){
          const r = await this.exec(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(e2){
        if(e2 instanceof RetSig) return e2.v;
        throw e2;
      }
    } finally { this.depth--; }
  }

  /* 执行语句; 返回 {__val} 表示块值 (exprval) */
  async exec(st, env){
    this.checkDeadline();
    switch(st.t){
      case 'empty': return undefined;
      case 'let': {
        let v = st.init ? await this.eval(st.init, env) : null;
        if(v && v.__rsref) v = v;  // 绑定保留引用 (move 语义忽略)
        this.bindPattern(st.pat, v, env);
        return undefined;
      }
      case 'exprst': await this.eval(st.e, env); return undefined;
      case 'exprval': {
        const v = await this.eval(st.e, env);
        return {__val: v};
      }
      case 'return': {
        const v = st.v ? await this.eval(st.v, env) : (st.v === null ? undefined : undefined);
        throw new RetSig(st.v ? v : undefined);
      }
      case 'break': {
        const v = st.v ? await this.eval(st.v, env) : undefined;
        throw new BreakSig(st.v ? v : undefined);
      }
      case 'continue': throw new ContSig();
      case 'while': {
        while(true){
          this.checkDeadline();
          let go;
          if(st.letp){
            const d = await this.eval(st.cond, env);
            const b = this.matchPattern(st.letp, derefVal(d));
            if(!b) break;
            for(const [k, v] of b) env.declare(k, v);
            go = true;
          } else go = truthy(derefVal(await this.eval(st.cond, env)));
          if(!go) break;
          try { await this.execBody(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      case 'loop': {
        while(true){
          this.checkDeadline();
          try { await this.execBody(st.body, env); }
          catch(e){
            if(e instanceof BreakSig) return undefined;
            if(e instanceof ContSig) continue;
            throw e;
          }
        }
      }
      case 'for': {
        const it0 = derefVal(await this.eval(st.iter, env));
        // 数组/切片 → 元素引用绑定 (for v in arr { *v = x } 写穿)
        if(Array.isArray(it0) || (it0 && it0.__rsslice)){
          const n = arrLen(it0);
          for(let i = 0; i < n; i++){
            this.checkDeadline();
            const elemRef = new RRef(
              () => arrGet(it0, i),
              (nv) => arrSet(it0, i, nv)
            );
            const fe = new REnv(env);
            this.bindPattern(st.pat, elemRef, fe);
            try { await this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsrange){
          const end = it0.to === null ? Infinity : (it0.incl ? it0.to + 1 : it0.to);
          for(let i = it0.from; i < end; i++){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, i, fe);
            try { await this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsiter){
          while(it0.i < it0.a.length){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, it0.a[it0.i++], fe);
            try { await this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(typeof it0 === 'string'){
          for(const ch of it0){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, ch, fe);
            try { await this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsmap){
          for(const [k, v] of it0.m){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, new RTuple([this.unmapKey(k), v]), fe);
            try { await this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        return undefined;
      }
      case 'if': {
        if(st.letp){
          const d = derefVal(await this.eval(st.cond, env));
          const b = this.matchPattern(st.letp, d);
          if(b){
            const fe = new REnv(env);
            for(const [k, v] of b) fe.declare(k, v);
            const r = await this.execBody(st.then, fe);
            if(r && r.__val !== undefined) return r;
            return undefined;
          }
          if(st.els) return await this.exec(st.els, env);
          return undefined;
        }
        if(truthy(derefVal(await this.eval(st.cond, env)))){
          const r = await this.execBody(st.then, env);
          if(r && r.__val !== undefined) return r;
          return undefined;
        }
        if(st.els){
          const r = await this.exec(st.els, env);
          if(r && r.__val !== undefined) return r;
          return undefined;
        }
        return undefined;
      }
      case 'block': {
        return await this.execBody(st, env);
      }
    }
    return undefined;
  }

  async execBody(block, penv){
    const env = new REnv(penv);
    let last = undefined;
    for(const st of block.stmts){
      const r = await this.exec(st, env);
      if(r && r.__val !== undefined) last = r.__val;
    }
    return last === undefined ? undefined : {__val: last};
  }

  bindPattern(pat, v, env){
    v = pat && pat.p === 'wild' ? v : v;
    switch(pat && pat.p){
      case 'wild': return;
      case 'bind': {
        if(pat.name.startsWith('_')) return;  // _x 不绑定
        env.declare(pat.name, v);
        return;
      }
      case 'tuple': {
        const items = v && v.__rstuple ? v.items : Array.isArray(v) ? v : [];
        pat.ps.forEach((sp, i) => this.bindPattern(sp, items[i], env));
        return;
      }
      case 'lit': case 'enum': case 'enumstruct': case 'str': return; // 匹配场景绑定发生在 matchPattern
    }
  }

  matchPattern(pat, v){
    // 返回绑定数组 [[name, val]] 或 null
    switch(pat.p){
      case 'wild': return [];
      case 'lit': return rustEq(pat.v, v) ? [] : null;
      case 'str': return typeof v === 'string' && pat.v === v ? [] : null;
      case 'bind': return [[pat.name, v]];
      case 'range': {
        const incl = pat.incl;
        const ok = typeof v === 'number' && v >= pat.from && (incl ? v <= pat.to : v < pat.to);
        return ok ? [] : null;
      }
      case 'or': return null; // 解析期已拆分
      case 'tuple': {
        const items = v && v.__rstuple ? v.items : Array.isArray(v) ? v : null;
        if(!items || items.length !== pat.ps.length) return null;
        const binds = [];
        for(let i = 0; i < pat.ps.length; i++){
          const b = this.matchPattern(pat.ps[i], items[i]);
          if(b === null) return null;
          binds.push(...b);
        }
        return binds;
      }
      case 'enum': {
        const last = pat.path[pat.path.length - 1];
        if(!(v && v.__rsenum)) return null;
        if(v.variant !== last) return null;
        if(pat.kind === 'tuple'){
          const data = Array.isArray(v.data) ? v.data : [];
          if(data.length !== pat.sub.length) return null;
          const binds = [];
          for(let i = 0; i < pat.sub.length; i++){
            const b = this.matchPattern(pat.sub[i], data[i]);
            if(b === null) return null;
            binds.push(...b);
          }
          return binds;
        }
        return [];
      }
      case 'enumstruct': {
        const last = pat.path[pat.path.length - 1];
        if(!(v && v.__rsenum) || v.variant !== last) return null;
        const obj = Array.isArray(v.data) && v.data[0] && v.data[0].__rsobj ? v.data[0] : null;
        if(!obj) return null;
        const binds = [];
        for(const fd of pat.fields){
          const fv = obj.f.get(fd.name);
          if(fd.pat){
            const b = this.matchPattern(fd.pat, fv);
            if(b === null) return null;
            binds.push(...b);
          } else binds.push([fd.name, fv]);
        }
        return binds;
      }
    }
    return null;
  }

  /* ---- 表达式求值 ---- */
  async eval(e, env){
    switch(e.t){
      case 'num': return e.v;
      case 'str': return e.v;
      case 'bool': return e.v;
      case 'ident': {
        const v = env.lookup(e.name);
        if(v !== undefined) return v;
        // 变体常量 None
        if(this.enumAliases.has(e.name)){
          const a = this.enumAliases.get(e.name);
          return new RSEnum(a.enum, a.variant, []);
        }
        if(e.name.includes('::')){
          const vi = this.resolveVariant(e.name, []);
          if(vi) return vi;   // Ordering::Greater 等枚举变体值
          return {__rspath: e.name};   // Type::fn 路径 — 由 evalCall 解析
        }
        throw new PanicSig('未定义的标识符: ' + e.name);
      }
      case 'un': {
        if(e.op === '-'){ const v = derefVal(await this.eval(e.e, env)); return -v; }
        if(e.op === '!'){ const v = derefVal(await this.eval(e.e, env)); return !truthy(v); }
        if(e.op === '*'){
          // 解引用: 读
          const target = await this.evalDerefTarget(e.e, env);
          if(target && target.__rsref) return target.get();
          return derefVal(await this.eval(e.e, env));
        }
        if(e.op === '&') return await this.eval(e.e, env);  // 引用透明
        return undefined;
      }
      case 'bin': return await this.evalBin(e, env);
      case 'assignexpr': {
        const rv0 = derefVal(await this.eval(e.r, env));
        if(e.op === '='){ await this.assignTo(e.l, rv0, env); return null; }
        const cur = derefVal(await this.eval(e.l, env));
        const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
        await this.assignTo(e.l, nv0, env);
        return null;
      }
      case 'cast': return derefVal(await this.eval(e.e, env));  // 数值转换宽容
      case 'tuple': {
        const items = [];
        for(const it of e.items) items.push(await this.eval(it, env));
        return new RTuple(items);
      }
      case 'arraylit': {
        const a = [];
        for(const it of e.items) a.push(await this.eval(it, env));
        return a;
      }
      case 'arrayfill': {
        const v = await this.eval(e.v, env);
        const n = await this.eval(e.n, env);
        return new Array(Math.max(0, Math.trunc(n))).fill(v);
      }
      case 'range': {
        const from = e.from ? derefVal(await this.eval(e.from, env)) : 0;
        const to = e.to ? derefVal(await this.eval(e.to, env)) : null;
        return new RRange(from, to, !!e.incl);
      }
      case 'index': {
        const x = derefVal(await this.eval(e.x, env));
        if(x && x.__rsmap){
          const k0 = derefVal(await this.eval(e.i, env));
          const kk = this.mapKey(k0);
          return x.m.has(kk) ? x.m.get(kk) : null;
        }
        const i = Math.trunc(derefVal(await this.eval(e.i, env)));
        if(Array.isArray(x) || (x && x.__rsslice)){
          if(i < 0 || i >= arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + arrLen(x) + ' but the index is ' + i);
          return arrGet(x, i);
        }
        if(typeof x === 'string') return x[i];
        return undefined;
      }
      case 'slice': {
        const x = derefVal(await this.eval(e.x, env));
        const from = e.from ? Math.trunc(derefVal(await this.eval(e.from, env))) : null;
        const to = e.to ? Math.trunc(derefVal(await this.eval(e.to, env))) : null;
        if(Array.isArray(x) || (x && x.__rsslice)) return makeSlice(x, from, to);
        if(typeof x === 'string'){
          const f0 = from === null ? 0 : from, t0 = to === null ? x.length : to;
          return x.slice(f0, t0);
        }
        throw new PanicSig('类型不可切片');
      }
      case 'field': {
        const x = derefVal(await this.eval(e.x, env));
        if(x && x.__rsobj) return x.f.get(e.name);
        if(x && x.__rstuple) return x.items[Number(e.name)];
        if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj) return x.data[0].f.get(e.name);
        return undefined;
      }
      case 'method': return await this.evalMethod(e, env);
      case 'call': return await this.evalCall(e, env);
      case 'if': {
        const r = await this.exec(e, env);   // if 复用语句执行 (块值)
        return r && r.__val !== undefined ? r.__val : null;
      }
      case 'match': {
        const d = derefVal(await this.eval(e.disc, env));
        for(const arm of e.arms){
          for(const pat of arm.pats){
            const b = this.matchPattern(pat, d);
            if(b === null) continue;
            if(arm.guard && !truthy(derefVal(await this.eval(arm.guard, this.bindEnv(b, env))))) continue;
            const fe = this.bindEnv(b, env);
            if(arm.body.t === 'block'){
              const r = await this.execBody(arm.body, fe);
              return r && r.__val !== undefined ? r.__val : null;
            }
            return await this.eval(arm.body, fe);
          }
        }
        throw new PanicSig('没有任何分支匹配成功');
      }
      case 'closure': return new RClosure(e.params, e.body, env, this);
      case 'loopexpr': {
        while(true){
          this.checkDeadline();
          try { await this.execBody(e.body, env); }
          catch(ex){
            if(ex instanceof BreakSig) return ex.v !== undefined ? ex.v : null;
            if(ex instanceof ContSig) continue;
            throw ex;
          }
        }
      }
      case 'block': {
        const r = await this.execBody(e, env);
        return r && r.__val !== undefined ? r.__val : null;
      }
      case 'try': {
        // expr? — Option/Result 传播
        const v = derefVal(await this.eval(e.e, env));
        if(v && v.__rsenum){
          if(v.enum === 'Option') return v.variant === 'Some' ? v.data[0] : throwEarlyReturn(null, this);
          if(v.enum === 'Result'){
            if(v.variant === 'Ok') return v.data[0];
            throw new RetSig(v);
          }
        }
        return v;
      }
      case 'ref': {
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
      case 'breake': { const v = e.v ? await this.eval(e.v, env) : undefined; throw new BreakSig(e.v ? v : undefined); }
      case 'continuee': throw new ContSig();
      case 'rete': { const v = e.v ? await this.eval(e.v, env) : undefined; throw new RetSig(e.v ? v : undefined); }
      case 'structlit': {
        const obj = new RSObj(e.name.split('::').pop());
        for(const fd of e.fields) obj.f.set(fd.name, await this.eval(fd.v, env));
        return obj;
      }
    }
    return undefined;
    function throwEarlyReturn(v, iv){ throw new RetSig(v); }
  }

  bindEnv(binds, parent){
    if(!binds || !binds.length) return new REnv(parent);
    const fe = new REnv(parent);
    for(const [k, v] of binds) fe.declare(k, v);
    return fe;
  }

  async evalDerefTarget(e, env){
    // *v = x 的左值目标
    if(e.t === 'ident') return env.lookup(e.name);
    if(e.t === 'field'){
      const x = derefVal(await this.eval(e.x, env));
      return x && x.__rsobj ? {__fieldcell: x, name: e.name} : null;
    }
    return await this.eval(e, env);
  }

  async evalBin(e, env){
    const op = e.op;
    if(op === '&&'){
      if(!truthy(derefVal(await this.eval(e.l, env)))) return false;
      return truthy(derefVal(await this.eval(e.r, env)));
    }
    if(op === '||'){
      if(truthy(derefVal(await this.eval(e.l, env)))) return true;
      return truthy(derefVal(await this.eval(e.r, env)));
    }
    // 复合赋值
    if(['+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='].includes(op)){
      const rv = this.applyBin(op.slice(0, -1), derefVal(await this.eval(e.r, env)));
      await this.assignTo(e.l, rv, env);
      return undefined;
    }
    const l = derefVal(await this.eval(e.l, env));
    const r = derefVal(await this.eval(e.r, env));
    return this.applyBin(op, r, l);
  }

  applyBin(op, r, l){
    switch(op){
      case '+':
        if(typeof l === 'string' || typeof r === 'string'){
          if(typeof l === 'string' && (typeof r === 'string')) return l + r;
          if(typeof l === 'string') return l + fmtNum(r);
          return fmtNum(l) + r;
        }
        if(Array.isArray(l) && Array.isArray(r)) return l.concat(r);
        return l + r;
      case '-': return l - r;
      case '*': return l * r;
      case '/':
        if(Number.isInteger(l) && Number.isInteger(r)){
          if(r === 0) throw new PanicSig('attempt to divide by zero');
          return Math.trunc(l / r);
        }
        return l / r;
      case '%':
        if(r === 0) throw new PanicSig('attempt to calculate the remainder with a divisor of zero');
        return l % r;
      case '==': return rustEq(l, r);
      case '!=': return !rustEq(l, r);
      case '<': case '<=': case '>': case '>=': {
        const c = rustCmp(l, r);
        return op === '<' ? c < 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : c >= 0;
      }
      case '&': return typeof l === 'boolean' ? (l && r) : (l & r);
      case '|': return typeof l === 'boolean' ? (l || r) : (l | r);
      case '^': return typeof l === 'boolean' ? (l !== r) : (l ^ r);
      case '<<': return l << r;
      case '>>': return l >> r;
    }
    throw new PanicSig('未知运算符 ' + op);
  }

  async assignTo(lhs, val, env){
    if(lhs.t === 'ident'){
      let e9 = env;
      while(e9){
        if(e9.v.has(lhs.name)){
          const cur = e9.v.get(lhs.name);
          if(cur && cur.__rsref){ cur.set(val); } else { e9.v.set(lhs.name, val); }
          return;
        }
        e9 = e9.parent;
      }
      env.declare(lhs.name, val);
      return;
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const target = await this.evalDerefTarget(lhs.e, env);
      if(target && target.__rsref){ target.set(val); return; }
      if(target && target.__fieldcell){ target.__fieldcell.f.set(target.name, val); return; }
      const raw = derefVal(target);
      if(raw && raw.__rsref){ raw.set(val); return; }
      return;
    }
    if(lhs.t === 'index'){
      const x = derefVal(await this.eval(lhs.x, env));
      const i = Math.trunc(derefVal(await this.eval(lhs.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){ arrSet(x, i, val); return; }
      if(x && x.__rsmap){ x.m.set(i, val); return; }
      return;
    }
    if(lhs.t === 'field'){
      const x = derefVal(await this.eval(lhs.x, env));
      if(x && x.__rsobj){ x.f.set(lhs.name, val); return; }
      if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj){ x.data[0].f.set(lhs.name, val); return; }
      return;
    }
    throw new PanicSig('不支持的赋值目标');
  }

  async evalMethod(e, env){
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    let x = await this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, args);
      if(vi) x = vi;
    }
    return this.invokeMethod(x, e.name, args, e);
  }

  receiverType(v){
    v = derefVal(v);
    if(v === null || v === undefined) return 'none';
    if(Array.isArray(v) || v.__rsslice) return 'slice';
    if(typeof v === 'string') return 'string';
    if(typeof v === 'number') return 'number';
    if(typeof v === 'boolean') return 'bool';
    if(v.__rsobj) return v.name;
    if(v.__rsenum) return v.enum;
    if(v.__rsmap) return 'map';
    if(v.__rstuple) return 'tuple';
    if(v.__rsrange) return 'range';
    if(v.__rsclosure) return 'closure';
    if(v.__rsiter) return 'iter';
    return 'unknown';
  }

  async invokeMethod(x, name, args, e){
    let xr = x;
    if(xr && xr.__rspath){
      const vi = this.resolveVariant(xr.__rspath, args);
      if(vi) xr = vi;
    }
    if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
    const recv = derefVal(xr);
    const rtype = this.receiverType(recv);
    // 1. 用户 impl 方法 (struct/enum)
    if(rtype !== 'slice' && rtype !== 'string' && rtype !== 'number' && rtype !== 'map'){
      const mm = this.methods.get(rtype);
      if(mm && mm.has(name)){
        const def = mm.get(name);
        const hasSelf = (def.params || []).some((pp) => pp.self);
        return await this.callFn(def, hasSelf ? args : args, x && x.__rsref ? x : new RRef(() => recv, () => {}));
      }
    }
    // 2. 内建 (第 3 部分挂载)
    const b = this.builtinMethod(recv, rtype, name, args);
    if(b !== undefined || this.builtinHas(rtype, name)) return b;
    // 3. Default::default / clone 等通用
    if(name === 'clone') return recv;
    if(name === 'to_string') return this.strOf(recv);
    if(name === 'unwrap'){
      if(recv && recv.__rsenum){
        if(recv.enum === 'Option') return recv.variant === 'Some' ? recv.data[0] : (() => { throw new PanicSig('called `Option::unwrap()` on a `None` value'); })();
        if(recv.enum === 'Result') return recv.variant === 'Ok' ? recv.data[0] : (() => { throw new PanicSig('called `Result::unwrap()` on an `Err` value: ' + this.strOf(recv.data[0])); })();
      }
      return recv;
    }
    throw new PanicSig('类型 ' + rtype + ' 没有方法 ' + name);
  }

  strOf(v){
    v = derefVal(v);
    if(typeof v === 'string') return v;
    if(typeof v === 'number') return fmtNum(v);
    if(typeof v === 'boolean') return v ? 'true' : 'false';
    if(v === null || v === undefined) return 'None';
    if(Array.isArray(v)) return '[' + v.map((x) => this.strOf(x)).join(', ') + ']';
    if(v && v.__rsenum) return fmtDebug(v);
    if(v && v.__rsobj) return fmtDebug(v);
    return String(v);
  }

  async evalCall(e, env){
    let f;
    if(e.f.t === 'ident' && !e.f.name.includes('::')){
      const lv = env.lookup(e.f.name);
      const fd = lv !== undefined ? lv : this.funcs.get(e.f.name);
      f = fd !== undefined ? fd : {t: 'fnpath', name: e.f.name};
    } else {
      f = await this.eval(e.f, env);
    }
    if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    if(f && f.__rsclosure){
      return await this.callClosure(f, args);
    }
    if(f && f.t === 'fn') return await this.callFn(f, args);
    // 路径调用 Type::new() / variant 构造
    if(e.f.t === 'ident' || (f && f.t === 'fnpath')){
      const name = f.t === 'fnpath' ? f.name : e.f.name;
      // 枚举变体构造 Some(x) / Shape::Circle(r)
      const variantInfo = this.resolveVariant(name, args);
      if(variantInfo) return variantInfo;
      // 关联函数 Type::new
      const segs = name.split('::');
      if(segs.length >= 2){
        const tn = segs[0], fn = segs[segs.length - 1];
        const mm = this.methods.get(tn);
        if(mm && mm.has(fn)) return await this.callFn(mm.get(fn), args);
        return this.assocNew(tn, fn, args);
      }
    }
    if(typeof f === 'function') return f(args);
    throw new PanicSig('调用了不可调用的值');
  }

  resolveVariant(name, args){
    if(name.includes('::')){
      const segs = name.split('::');
      const last = segs[segs.length - 1];
      const en = this.enumAliases.get(last);
      if(en) return this.makeVariant(en, args);
      return null;
    }
    const en = this.enumAliases.get(name);
    if(en) return this.makeVariant(en, args);
    return null;
  }
  makeVariant(en, args){
    const vars = this.variants.get(en.enum);
    const info = vars && vars.get(en.variant);
    if(!info){
      // 内建 Option/Result
      const data = args.length ? [args[0]] : [];
      return new RSEnum(en.enum, en.variant, data);
    }
    if(info.kind === 'tuple') return new RSEnum(en.enum, en.variant, args.slice(0, info.arity));
    if(info.kind === 'named'){
      const obj = new RSObj(en.variant);
      const fields = args.length === 1 && args[0] && args[0].__rsobj ? args[0] : null;
      for(const fn of info.fields) obj.f.set(fn, fields ? fields.f.get(fn) : undefined);
      return new RSEnum(en.enum, en.variant, [obj]);
    }
    return new RSEnum(en.enum, en.variant, []);
  }

  async callClosure(c, args){
    const env = new REnv(c.env);
    c.params.forEach((pn, i) => env.declare(pn, i < args.length ? args[i] : undefined));
    if(c.body.t === 'block'){
      try {
        let last = undefined;
        for(const st of c.body.stmts){
          const r = await this.exec(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(e){ if(e instanceof RetSig) return e.v; throw e; }
    }
    return await this.eval(c.body, env);
  }

  async evalMacro(e, env){
    const name = e.name.split('::').pop();
    const args = e.args;
    if(name === 'println' || name === 'print'){
      let s = '';
      if(args.length && args[0] && args[0].t === 'str'){
        const fmtv = args[0].v;
        const vals = [];
        for(let i = 1; i < args.length; i++) vals.push(await this.eval(args[i], env));
        s = this.formatStr(fmtv, vals);
      } else {
        const vals = [];
        for(const a of args) vals.push(await this.eval(a, env));
        s = vals.map((v) => this.strOf(v)).join(', ');
      }
      this.out(s + (name === 'println' ? '\n' : ''));
      return null;
    }
    if(name === 'format' || name === 'writeln' || name === 'write'){
      if(args.length && args[0] && args[0].t === 'str'){
        const vals = [];
        for(let i = 1; i < args.length; i++) vals.push(await this.eval(args[i], env));
        return this.formatStr(args[0].v, vals) + (name === 'writeln' ? '\n' : '');
      }
      if(name === 'format' && args.length){
        const vals = [];
        for(const a of args) vals.push(await this.eval(a, env));
        return vals.map((v) => this.strOf(v)).join(', ');
      }
      return null;
    }
    if(name === 'vec'){
      if(args.length === 3 && args[0] && args[1] && args[1].t === 'str' && args[1].v === ';'){
        const v = derefVal(await this.eval(args[0], env));
        const n = Math.trunc(derefVal(await this.eval(args[2], env)));
        return new Array(Math.max(0, n)).fill(v);
      }
      const a = [];
      for(const it of args) a.push(await this.eval(it, env));
      return a;
    }
    if(name === 'assert'){
      const v = derefVal(await this.eval(args[0], env));
      if(!truthy(v)) throw new PanicSig('assertion failed');
      return null;
    }
    if(name === 'assert_eq' || name === 'assert_ne'){
      const l = derefVal(await this.eval(args[0], env));
      const r = derefVal(await this.eval(args[1], env));
      const eq = rustEq(l, r);
      if(name === 'assert_eq' && !eq) throw new PanicSig('assertion failed: left == right, left: ' + fmtDebug(l) + ', right: ' + fmtDebug(r));
      if(name === 'assert_ne' && eq) throw new PanicSig('assertion failed: left != right');
      return null;
    }
    if(name === 'panic'){
      const parts = [];
      for(const a of args) parts.push(await this.eval(a, env));
      const msg = parts.length && typeof parts[0] === 'string' ? this.formatStr(parts[0], parts.slice(1)) : 'explicit panic';
      throw new PanicSig(msg);
    }
    if(name === 'todo' || name === 'unimplemented'){ throw new PanicSig('not yet implemented'); }
    return null;
  }

  formatStr(fmt, vals){
    let out = '', vi = 0, i = 0;
    while(i < fmt.length){
      const c = fmt[i];
      if(c === '{' && fmt[i+1] === '{'){ out += '{'; i += 2; continue; }
      if(c === '}' && fmt[i+1] === '}'){ out += '}'; i += 2; continue; }
      if(c === '{'){
        const j = fmt.indexOf('}', i);
        if(j < 0){ out += c; i++; continue; }
        const spec = fmt.slice(i + 1, j);
        const v = vals[vi++];
        // {0} {name} {:#?} {} — 仅取值部分
        let dbg = spec.includes('?');
        out += dbg ? fmtDebug(v) : this.strOf(v);
        i = j + 1;
        continue;
      }
      out += c; i++;
    }
    return out;
  }
}

globalThis.__rustValues = {RRef, RSlice, RTuple, RSObj, RSEnum, RRange, RClosure, RMap, RIter, BreakSig, ContSig, RetSig, PanicSig, REnv};
globalThis.__rustInterp = RustInterp;
globalThis.__rustUtil = {derefVal, isNum, truthy, arrLen, arrGet, arrSet, makeSlice, sliceToVec, fmtDebug, fmtNum, rustEq, rustCmp};
})();
