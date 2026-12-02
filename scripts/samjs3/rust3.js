/* ============================================================
 * SamJS 自研 Rust 引擎 — 第 3 部分：内建方法库 + 宏外设 + 入口
 * slice/String/number/RMap/HashSet/range/迭代器适配器/Option/Result
 * ============================================================ */
'use strict';
(function(){
const {RRef, RSlice, RTuple, RSObj, RSEnum, RRange, RClosure, RMap, RIter, BreakSig, ContSig, RetSig, PanicSig, REnv} = globalThis.__rustValues;
const RustInterp = globalThis.__rustInterp;
const U = globalThis.__rustUtil;
const arrLen = U.arrLen, arrGet = U.arrGet, arrSet = U.arrSet, makeSlice = U.makeSlice, sliceToVec = U.sliceToVec, derefVal = U.derefVal, truthy = U.truthy;

/* 每类型的内建方法名集合 — 供 dispatch 判定 */
const BUILTIN = new Map();
const B = (t, names) => { const s = new Set(names); BUILTIN.set(t, s); };
B('slice', ['len','is_empty','swap','to_vec','clone','contains','iter','iter_mut','into_iter','sort','sort_unstable','sort_by','sort_by_key','reverse','get','first','last','insert','remove','push','pop','clear','extend','truncate','dedup','split_at','binary_search','max','min','sum','fill','swap_remove','retain','as_slice','join','concat','repeat','windows','chunks','starts_with','ends_with','position','any','all','map','count','collect','enumerate','fold','for_each','find','filter','nth','index_of','resize']);
B('string', ['len','is_empty','chars','bytes','trim','trim_start','trim_end','split_whitespace','split','splitn','contains','starts_with','ends_with','replace','replacen','to_string','to_uppercase','to_lowercase','push_str','push','clear','as_str','clone','parse','repeat','insert','remove','nth','eq','eq_ignore_ascii_case','find','rfind','capitalize','strip_prefix','strip_suffix','to_owned','as_bytes','into_bytes','swap','split_at','max','min','pow','abs','floor','ceil','round','sqrt','signum','rem_euclid','checked_add','count_ones','count_zeros','from_utf8','iter','rev','collect','map','filter','sum','product','enumerate','take','skip','zip','any','all','position','for_each','fold','step_by','sort','dedup_by','join']);
B('number', ['pow','abs','min','max','sqrt','floor','ceil','round','signum','rem_euclid','trunc','fract','to_string','clone','isqrt','checked_pow','wrapping_add','rotate_left','rotate_right','count_ones','leading_zeros','abs_diff','div_euclid']);
B('map', ['insert','get','contains_key','remove','len','is_empty','keys','values','iter','entry','clear','clone','get_key_value','retain']);
B('set', ['insert','contains','remove','len','is_empty','iter','clear','clone','union','to_vec']);
B('range', ['iter','rev','start','end','contains','is_empty','sum','step_by','collect','map','filter','enumerate','min','max','count','last','nth','take','fold','any','all','position','for_each','product','clone']);
B('iter', ['map','filter','filter_map','collect','sum','product','min','max','rev','enumerate','take','skip','zip','any','all','find','position','for_each','count','fold','last','nth','cloned','copied','step_by','chain','next','flat_map','flatten','peekable','sorted','join']);
B('bool', ['then','then_some','clone','to_string']);
B('tuple', ['clone','len']);

RustInterp.prototype.builtinHas = function(rtype, name){
  const s = BUILTIN.get(rtype);
  return !!(s && s.has(name));
};

/* 同步闭包运行 — retOf 直接返回值 */
RustInterp.prototype.retOf = function(f, args){ return U.derefVal(this.runSyncClosure(f, args).__rsret); };
RustInterp.prototype.runSyncClosure = function(f, args){
  if(f && f.__rsclosure){
    const env = new REnv(f.env);
    f.params.forEach((pn, i) => env.declare(pn, i < args.length ? args[i] : undefined));
    if(f.body.t === 'block'){
      try {
        let last = undefined;
        for(const st of f.body.stmts){
          const r = this.execSync(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return {__rsret: last};
      } catch(e){ if(e instanceof RetSig) return {__rsret: e.v}; throw e; }
    }
    return {__rsret: this.evalSync(f.body, env)};
  }
  if(typeof f === 'function') return {__rsret: f(args)};
  return {__rsret: undefined};
};

RustInterp.prototype.builtinMethod = function(v, rtype, name, args){
  const iv = this;
  const A = (i) => U.derefVal(args[i]);
  const iterOf = (arr) => new RIter(U.sliceToVec(arr));
  /* slice / Vec (数组与切片同型) */
  if(rtype === 'slice'){
    switch(name){
      case 'len': return arrLen(v);
      case 'is_empty': return arrLen(v) === 0;
      case 'swap': { const i = A(0), j = A(1); const t = U.arrGet(v, i); U.arrSet(v, i, U.arrGet(v, j)); U.arrSet(v, j, t); return null; }
      case 'to_vec': case 'clone': case 'to_owned': return U.sliceToVec(v);
      case 'contains': return U.sliceToVec(v).some((x) => U.rustEq(x, A(0)));
      case 'iter': case 'into_iter': return iterOf(v);
      case 'iter_mut': {
        const n2 = arrLen(v);
        const refs = [];
        for(let i = 0; i < n2; i++) refs.push(new RRef(() => U.arrGet(v, i), (nv) => U.arrSet(v, i, nv)));
        return new RIter(refs);
      }
      case 'sort': case 'sort_unstable': {
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a);
        arr.sort((x, y) => U.rustCmp(x, y));
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i]);
        return null;
      }
      case 'sort_by': {
        const cmp = args[0];
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a);
        arr.sort((x, y) => {
          const r = iv.retOf(cmp, [x, y]);
          return typeof r === 'number' ? r : (r ? 1 : -1);
        });
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i]);
        return null;
      }
      case 'sort_by_key': {
        const kf = args[0];
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a).map((x) => [iv.retOf(kf, [x]), x]);
        arr.sort((p, q) => U.rustCmp(p[0], q[0]));
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i][1]);
        return null;
      }
      case 'reverse': {
        const n = arrLen(v);
        for(let i = 0, j = n - 1; i < j; i++, j--){ const t = U.arrGet(v, i); U.arrSet(v, i, U.arrGet(v, j)); U.arrSet(v, j, t); }
        return null;
      }
      case 'get': { const i = A(0); return i >= 0 && i < arrLen(v) ? iv.opt(U.arrGet(v, i)) : iv.optNone(); }
      case 'first': return arrLen(v) ? iv.opt(U.arrGet(v, 0)) : iv.optNone();
      case 'last': return arrLen(v) ? iv.opt(U.arrGet(v, arrLen(v) - 1)) : iv.optNone();
      case 'insert': { const a = v; if(!Array.isArray(a)) return null; const i = A(0); a.splice(i, 0, A(1)); return null; }
      case 'remove': { const a = v; if(!Array.isArray(a)) return null; return a.splice(A(0), 1)[0]; }
      case 'push': { const a = v; if(!Array.isArray(a)) return null; a.push(A(0)); return null; }
      case 'pop': { const a = v; if(!Array.isArray(a)) return null; return a.length ? iv.opt(a.pop()) : iv.optNone(); }
      case 'swap_remove': { const a = v; if(!Array.isArray(a)) return null; const i = A(0); const r = a[i]; a[i] = a[a.length - 1]; a.pop(); return r; }
      case 'clear': { const a = v; if(Array.isArray(a)) a.length = 0; return null; }
      case 'truncate': { const a = v; if(Array.isArray(a)) a.length = Math.max(0, A(0)); return null; }
      case 'extend': { const a = v; if(!Array.isArray(a)) return null; const src = A(0); const arr = src && src.__rsiter ? src.a : U.sliceToVec(src); a.push(...arr); return null; }
      case 'dedup': { const a = v; if(Array.isArray(a)){ const w = []; for(const x of a){ if(!w.length || !U.rustEq(w[w.length-1], x)) w.push(x); } a.length = 0; a.push(...w); } return null; }
      case 'split_at': { const m = A(0); const all = U.sliceToVec(v); return new RTuple([all.slice(0, m), U.makeSlice(v, m, arrLen(v))]); }
      case 'binary_search': {
        const target = A(0);
        let lo = 0, hi = arrLen(v) - 1;
        while(lo <= hi){
          const mid = (lo + hi) >> 1;
          const c = U.rustCmp(U.arrGet(v, mid), target);
          if(c === 0) return {__ok: mid};
          if(c < 0) lo = mid + 1; else hi = mid - 1;
        }
        return {__err: lo};
      }
      case 'max': case 'min': {
        const a = U.sliceToVec(v);
        if(!a.length) return iv.optNone();
        let best = a[0];
        for(const x of a){ const c = U.rustCmp(x, best); if(name === 'max' ? c > 0 : c < 0) best = x; }
        return iv.opt(best);
      }
      case 'sum': { const a = U.sliceToVec(v); return a.reduce((s, x) => s + U.derefVal(x), 0); }
      case 'product': { const a = U.sliceToVec(v); return a.reduce((s, x) => s * U.derefVal(x), 1); }
      case 'fill': { const n = arrLen(v); for(let i = 0; i < n; i++) U.arrSet(v, i, A(0)); return null; }
      case 'retain': { const a = v; if(Array.isArray(a)){ const keep = a.filter((x) => U.truthy(iv.retOf(args[0], [x]))); a.length = 0; a.push(...keep); } return null; }
      case 'as_slice': return v;
      case 'join': { const sep = A(0); return U.sliceToVec(v).map((x) => iv.strOf(x)).join(sep); }
      case 'repeat': { const a = U.sliceToVec(v); const out = []; for(let k = 0; k < A(0); k++) out.push(...a); return out; }
      case 'windows': case 'chunks': {
        const n = Math.max(1, A(0));
        const a = U.sliceToVec(v);
        const out = [];
        const step = name === 'chunks' ? n : 1;
        for(let i = 0; i + n <= a.length; i += step) out.push(a.slice(i, i + n));
        return new RIter(out);
      }
      case 'starts_with': { const pre = A(0); const a = U.sliceToVec(v); const p = pre && pre.__rsiter ? pre.a : U.sliceToVec(pre); return a.slice(0, p.length).every((x, i) => U.rustEq(x, p[i])); }
      case 'ends_with': { const pre = A(0); const a = U.sliceToVec(v); const p = pre && pre.__rsiter ? pre.a : U.sliceToVec(pre); return a.slice(-p.length).every((x, i) => U.rustEq(x, p[i])); }
    }
    return undefined;
  }
  /* 字符串 (&str / String 同型) */
  if(rtype === 'string'){
    const s = String(v);
    switch(name){
      case 'len': return s.length;
      case 'is_empty': return s.length === 0;
      case 'chars': return new RIter([...s]);
      case 'bytes': return new RIter([...s].map((c) => c.charCodeAt(0)));
      case 'trim': return s.trim();
      case 'trim_start': return s.replace(/^\s+/, '');
      case 'trim_end': return s.replace(/\s+$/, '');
      case 'split_whitespace': return new RIter(s.split(/\s+/).filter((x) => x.length));
      case 'split': {
        const sep = A(0);
        return new RIter(s.split(sep));
      }
      case 'splitn': { const n = A(0); const sep = A(1); const parts = s.split(sep); if(parts.length > n){ const tail = parts.slice(n - 1).join(sep); return new RIter(parts.slice(0, n - 1).concat([tail])); } return new RIter(parts); }
      case 'contains': return s.includes(A(0));
      case 'starts_with': return s.startsWith(A(0));
      case 'ends_with': return s.endsWith(A(0));
      case 'replace': return s.split(A(0)).join(A(1));
      case 'replacen': { const from = A(0), to = A(1); const idx = s.indexOf(from); if(idx < 0) return s; return s.slice(0, idx) + to + s.slice(idx + from.length); }
      case 'to_string': case 'to_owned': case 'clone': case 'as_str': return s;
      case 'to_uppercase': return s.toUpperCase();
      case 'to_lowercase': return s.toLowerCase();
      case 'push_str': case 'push': return null;
      case 'clear': return '';
      case 'parse': {
        const t = typeof A(0) === 'string' ? A(0) : 'i32';
        const n2 = Number(s);
        if(isNaN(n2)) return iv.errEnum('ParseFloatError');
        return iv.okEnum(t.includes('f') ? n2 : Math.trunc(n2));
      }
      case 'repeat': return s.repeat(Math.max(0, A(0)));
      case 'nth': { const i = A(0); return i < s.length ? iv.opt(s[i]) : iv.optNone(); }
      case 'cmp': { const c = U.rustCmp(s, String(A(0))); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'eq': return s === A(0);
      case 'eq_ignore_ascii_case': return s.toLowerCase() === String(A(0)).toLowerCase();
      case 'find': { const i = s.indexOf(A(0)); return i < 0 ? iv.optNone() : iv.opt(i); }
      case 'rfind': { const i = s.lastIndexOf(A(0)); return i < 0 ? iv.optNone() : iv.opt(i); }
      case 'strip_prefix': return s.startsWith(A(0)) ? iv.opt(s.slice(A(0).length)) : iv.optNone();
      case 'strip_suffix': return s.endsWith(A(0)) ? iv.opt(s.slice(0, s.length - A(0).length)) : iv.optNone();
      case 'split_at': { const m = A(0); return new RTuple([s.slice(0, m), s.slice(m)]); }
      case 'as_bytes': case 'into_bytes': return new RIter([...s].map((c) => c.charCodeAt(0)));
    }
    return undefined;
  }
  /* 数字 */
  if(rtype === 'number'){
    const n = v;
    switch(name){
      case 'cmp': { const c = U.rustCmp(n, A(0)); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'clamp': { const lo = A(0), hi = A(1); return Math.min(Math.max(n, lo), hi); }
      case 'is_multiple_of': return A(0) !== 0 && n % A(0) === 0;
      case 'pow': { const e = A(0); const r = Math.pow(n, e); return Number.isInteger(n) && Number.isInteger(e) && Math.abs(r) < 1e15 ? Math.round(r) : r; }
      case 'abs': return Math.abs(n);
      case 'abs_diff': return Math.abs(n - A(0));
      case 'min': return Math.min(n, A(0));
      case 'max': return Math.max(n, A(0));
      case 'sqrt': return Math.sqrt(n);
      case 'floor': return Math.floor(n);
      case 'ceil': return Math.ceil(n);
      case 'round': return Math.round(n);
      case 'trunc': return Math.trunc(n);
      case 'fract': return n % 1;
      case 'signum': return n > 0 ? 1 : n < 0 ? -1 : 0;
      case 'rem_euclid': { const m = A(0); return ((n % m) + m) % m; }
      case 'div_euclid': return Math.floor(n / A(0));
      case 'isqrt': return Math.floor(Math.sqrt(n));
      case 'checked_add': return iv.okEnum(n + A(0));
      case 'checked_pow': return iv.okEnum(Math.pow(n, A(0)));
      case 'wrapping_add': return n + A(0);
      case 'rotate_left': return (n << A(0)) | (n >>> (32 - A(0)));
      case 'rotate_right': return (n >>> A(0)) | (n << (32 - A(0)));
      case 'count_ones': return (n >>> 0).toString(2).split('').filter((c) => c === '1').length;
      case 'leading_zeros': { const b = (n >>> 0).toString(2); return 32 - b.length; }
      case 'to_string': return U.fmtNum(n);
      case 'clone': return n;
    }
    return undefined;
  }
  /* RMap */
  if(rtype === 'map'){
    const m = v;
    switch(name){
      case 'insert': { const k = iv.mapKey(A(0)); const old = m.m.get(k); m.m.set(k, A(1)); return old === undefined ? iv.optNone() : iv.opt(old); }
      case 'get': { const k = iv.mapKey(A(0)); return m.m.has(k) ? iv.opt(m.m.get(k)) : iv.optNone(); }
      case 'contains_key': return m.m.has(iv.mapKey(A(0)));
      case 'remove': { const k = iv.mapKey(A(0)); const old = m.m.get(k); m.m.delete(k); return old === undefined ? iv.optNone() : iv.opt(old); }
      case 'len': return m.m.size;
      case 'is_empty': return m.m.size === 0;
      case 'keys': return new RIter([...m.m.keys()].map((k) => iv.unmapKey(k)));
      case 'values': return new RIter([...m.m.values()]);
      case 'iter': return new RIter([...m.m.entries()].map(([k, val]) => new RTuple([iv.unmapKey(k), val])));
      case 'clear': m.m.clear(); return null;
      case 'clone': { const n2 = new RMap(); for(const [k, val] of m.m) n2.m.set(k, val); return n2; }
      case 'retain': { for(const [k, val] of [...m.m]){ if(!U.truthy(iv.retOf(args[0], [iv.unmapKey(k), val]))) m.m.delete(k); } return null; }
    }
    return undefined;
  }
  /* RSet */
  if(rtype === 'set'){
    const st = v;
    switch(name){
      case 'insert': { const k = iv.mapKey(A(0)); const had = st.s.has(k); st.s.add(k); return had; }
      case 'contains': return st.s.has(iv.mapKey(A(0)));
      case 'remove': return st.s.delete(iv.mapKey(A(0)));
      case 'len': return st.s.size;
      case 'is_empty': return st.s.size === 0;
      case 'iter': return new RIter([...st.s].map((k) => iv.unmapKey(k)));
      case 'clear': st.s.clear(); return null;
      case 'clone': return {__rsset: true, s: new Set(st.s)};
      case 'to_vec': return [...st.s].map((k) => iv.unmapKey(k));
    }
    return undefined;
  }
  /* Range */
  if(rtype === 'range'){
    const r = v;
    const nums = () => { const a = []; const end = r.to === null ? 0 : (r.incl ? r.to + 1 : r.to); for(let i = r.from; i < end; i++) a.push(i); return a; };
    switch(name){
      case 'iter': case 'into_iter': return new RIter(nums());
      case 'rev': return new RIter(nums().reverse());
      case 'contains': { const x = A(0); return x >= r.from && (r.incl ? x <= r.to : x < r.to); }
      case 'is_empty': return r.to !== null && r.from >= r.to;
      case 'start': return r.from;
      case 'end': return r.to;
      case 'sum': return nums().reduce((a, b) => a + b, 0);
      case 'product': return nums().reduce((a, b) => a * b, 1);
      case 'count': return nums().length;
      case 'min': case 'max': { const a = nums(); if(!a.length) return iv.optNone(); return iv.opt(name === 'min' ? a[0] : a[a.length - 1]); }
      case 'last': { const a = nums(); return a.length ? iv.opt(a[a.length - 1]) : iv.optNone(); }
      case 'nth': { const a = nums(); return a[A(0)] !== undefined ? iv.opt(a[A(0)]) : iv.optNone(); }
      case 'collect': return nums();
      case 'clone': return new RRange(r.from, r.to, r.incl);
    }
    return iv.iterAdapter(v, name, args, nums());
  }
  /* RIter */
  if(rtype === 'iter'){
    if(name === 'next'){ return v.i < v.a.length ? iv.opt(v.a[v.i++]) : iv.optNone(); }
    return iv.iterAdapter(v, name, args, v.a);
  }
  /* bool */
  if(rtype === 'bool'){
    if(name === 'then' || name === 'then_some'){ return v ? iv.opt(A(0)) : iv.optNone(); }
    if(name === 'to_string') return v ? 'true' : 'false';
    if(name === 'clone') return v;
    return undefined;
  }
  /* tuple */
  if(rtype === 'tuple'){
    if(name === 'clone') return v;
    if(name === 'len') return v.items.length;
    return undefined;
  }
  /* Option/Result */
  if(v && v.__rsenum){
    if(v.enum === 'Option'){
      const some = v.variant === 'Some' ? U.derefVal(v.data[0]) : null;
      switch(name){
        case 'unwrap': case 'expect': if(v.variant === 'Some') return some; throw new PanicSig(name === 'expect' ? String(A(0)) : 'called `Option::unwrap()` on a `None` value');
        case 'unwrap_or': return v.variant === 'Some' ? some : A(0);
        case 'unwrap_or_default': return v.variant === 'Some' ? some : 0;
        case 'unwrap_or_else': return v.variant === 'Some' ? some : iv.retOf(args[0], []);
        case 'is_some': return v.variant === 'Some';
        case 'is_none': return v.variant === 'None';
        case 'map': return v.variant === 'Some' ? iv.opt(iv.retOf(args[0], [some])) : v;
        case 'and_then': return v.variant === 'Some' ? iv.retOf(args[0], [some]) : v;
        case 'or': return v.variant === 'Some' ? v : A(0);
        case 'ok_or': return v.variant === 'Some' ? iv.okEnum(some) : iv.errEnum(A(0));
        case 'iter': return v.variant === 'Some' ? new RIter([some]) : new RIter([]);
        case 'as_ref': case 'clone': case 'copied': case 'cloned': return v;
        case 'filter': return v.variant === 'Some' && U.truthy(iv.retOf(args[0], [some])) ? v : iv.optNone();
      }
    }
    if(v.enum === 'Result'){
      const ok = v.variant === 'Ok' ? U.derefVal(v.data[0]) : null;
      const errv = v.variant === 'Err' ? U.derefVal(v.data[0]) : null;
      switch(name){
        case 'unwrap': case 'expect': if(v.variant === 'Ok') return ok; throw new PanicSig('called `Result::unwrap()` on an `Err` value: ' + iv.strOf(errv));
        case 'unwrap_or': return v.variant === 'Ok' ? ok : A(0);
        case 'is_ok': return v.variant === 'Ok';
        case 'is_err': return v.variant === 'Err';
        case 'map': return v.variant === 'Ok' ? iv.okEnum(iv.retOf(args[0], [ok])) : v;
        case 'map_err': return v.variant === 'Err' ? iv.errEnum(iv.retOf(args[0], [errv])) : v;
        case 'and_then': return v.variant === 'Ok' ? iv.retOf(args[0], [ok]) : v;
        case 'or_else': return v.variant === 'Ok' ? v : iv.retOf(args[0], [errv]);
        case 'ok': return v.variant === 'Ok' ? iv.opt(ok) : iv.optNone();
        case 'err': return v.variant === 'Err' ? iv.opt(errv) : iv.optNone();
        case 'clone': return v;
      }
    }
  }
  if(rtype !== 'none'){
    if(name === 'clone') return v;
    if(name === 'to_string') return iv.strOf(v);
  }
  return undefined;
};

/* 迭代器适配器 (range/iter 共用; eager 物化) */
RustInterp.prototype.iterAdapter = function(src, name, args, baseArr){
  const iv = this;
  const arr = baseArr.slice();
  const A = (i) => U.derefVal(args[i]);
  switch(name){
    case 'map': return new RIter(arr.map((x) => iv.retOf(args[0], [x])));
    case 'filter': return new RIter(arr.filter((x) => U.truthy(iv.retOf(args[0], [x]))));
    case 'filter_map': {
      const out = [];
      for(const x of arr){ const r = iv.retOf(args[0], [x]); if(r && r.__rsenum && r.variant === 'Some') out.push(U.derefVal(r.data[0])); }
      return new RIter(out);
    }
    case 'cloned': case 'copied': return new RIter(arr);
    case 'rev': return new RIter(arr.slice().reverse());
    case 'sorted': return new RIter(arr.slice().sort((x, y) => U.rustCmp(x, y)));
    case 'enumerate': return new RIter(arr.map((x, i) => new RTuple([i, x])));
    case 'take': return new RIter(arr.slice(0, Math.max(0, A(0))));
    case 'skip': return new RIter(arr.slice(Math.max(0, A(0))));
    case 'step_by': { const st = Math.max(1, A(0)); return new RIter(arr.filter((_, i) => i % st === 0)); }
    case 'zip': { const other = A(0); const oa = other && other.__rsiter ? other.a : U.sliceToVec(other); const out = []; for(let i = 0; i < Math.min(arr.length, oa.length); i++) out.push(new RTuple([arr[i], oa[i]])); return new RIter(out); }
    case 'chain': { const other = A(0); const oa = other && other.__rsiter ? other.a : U.sliceToVec(other); return new RIter(arr.concat(oa)); }
    case 'flat_map': case 'flatten': { const out = []; for(const x of arr){ const r = name === 'flatten' ? U.derefVal(x) : iv.retOf(args[0], [x]); const ra = r && r.__rsiter ? r.a : U.sliceToVec(r); out.push(...ra); } return new RIter(out); }
    case 'peekable': return new RIter(arr);
    case 'collect': {
      if(arr.length && arr.every((x) => typeof U.derefVal(x) === 'string' && U.derefVal(x).length === 1)) return arr.join('');
      return arr;
    }
    case 'sum': return arr.reduce((s, x) => s + U.derefVal(x), 0);
    case 'product': return arr.reduce((s, x) => s * U.derefVal(x), 1);
    case 'min': { if(!arr.length) return iv.optNone(); let b = arr[0]; for(const x of arr) if(U.rustCmp(x, b) < 0) b = x; return iv.opt(b); }
    case 'max': { if(!arr.length) return iv.optNone(); let b = arr[0]; for(const x of arr) if(U.rustCmp(x, b) > 0) b = x; return iv.opt(b); }
    case 'count': return arr.length;
    case 'last': return arr.length ? iv.opt(arr[arr.length - 1]) : iv.optNone();
    case 'nth': { const i = A(0); return i < arr.length ? iv.opt(arr[i]) : iv.optNone(); }
    case 'any': return arr.some((x) => U.truthy(iv.retOf(args[0], [x])));
    case 'all': return arr.every((x) => U.truthy(iv.retOf(args[0], [x])));
    case 'find': { const hit = arr.find((x) => U.truthy(iv.retOf(args[0], [x]))); return hit === undefined ? iv.optNone() : iv.opt(hit); }
    case 'position': { const i = arr.findIndex((x) => U.truthy(iv.retOf(args[0], [x]))); return i < 0 ? iv.optNone() : iv.opt(i); }
    case 'for_each': { for(const x of arr) iv.retOf(args[0], [x]); return null; }
    case 'fold': { let acc = A(0); for(const x of arr) acc = iv.retOf(args[1], [acc, x]); return acc; }
    case 'join': return arr.map((x) => iv.strOf(x)).join(A(0));
  }
  throw new PanicSig('迭代器没有方法 ' + name);
};

/* ================= 同步执行镜像 (内建回调需要) ================= */
RustInterp.prototype.execSync = function(st, env){
  switch(st.t){
    case 'empty': return undefined;
    case 'let': { const v = st.init ? this.evalSync(st.init, env) : null; this.bindPattern(st.pat, v, env); return undefined; }
    case 'exprst': this.evalSync(st.e, env); return undefined;
    case 'exprval': return {__val: this.evalSync(st.e, env)};
    case 'return': throw new RetSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'break': throw new BreakSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'continue': throw new ContSig();
    case 'breake': throw new BreakSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'continuee': throw new ContSig();
    case 'rete': throw new RetSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'while': {
      while(true){
        this.checkDeadline();
        let go;
        if(st.letp){
          const d = U.derefVal(this.evalSync(st.cond, env));
          const b = this.matchPattern(st.letp, d);
          if(!b) break;
          for(const [k, v] of b) env.declare(k, v);
          go = true;
        } else go = U.truthy(U.derefVal(this.evalSync(st.cond, env)));
        if(!go) break;
        try { this.execBodySync(st.body, env); }
        catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
      }
      return undefined;
    }
    case 'loop': {
      while(true){
        this.checkDeadline();
        try { this.execBodySync(st.body, env); }
        catch(e){ if(e instanceof BreakSig) return undefined; if(e instanceof ContSig) continue; throw e; }
      }
    }
    case 'for': {
      const it0 = U.derefVal(this.evalSync(st.iter, env));
      if(Array.isArray(it0) || (it0 && it0.__rsslice)){
        const n = U.arrLen(it0);
        for(let i = 0; i < n; i++){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, new RRef(() => U.arrGet(it0, i), (nv) => U.arrSet(it0, i, nv)), fe);
          try { this.execBodySync(st.body, fe); }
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
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(it0 && it0.__rsiter){
        while(it0.i < it0.a.length){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, it0.a[it0.i++], fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(typeof it0 === 'string'){
        for(const ch of it0){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, ch, fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(it0 && it0.__rsmap){
        for(const [k, v] of it0.m){
          const fe = new REnv(env);
          this.bindPattern(st.pat, new RTuple([this.unmapKey(k), v]), fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      return undefined;
    }
    case 'if': {
      if(st.letp){
        const d = U.derefVal(this.evalSync(st.cond, env));
        const b = this.matchPattern(st.letp, d);
        if(b){
          const fe = new REnv(env);
          for(const [k, v] of b) fe.declare(k, v);
          return this.execBodySync(st.then, fe);
        }
        return st.els ? this.execSync(st.els, env) : undefined;
      }
      if(U.truthy(U.derefVal(this.evalSync(st.cond, env)))) return this.execBodySync(st.then, env);
      return st.els ? this.execSync(st.els, env) : undefined;
    }
    case 'block': return this.execBodySync(st, env);
  }
  return undefined;
};
RustInterp.prototype.execBodySync = function(block, penv){
  const env = new REnv(penv);
  let last = undefined;
  for(const st of block.stmts){
    const r = this.execSync(st, env);
    if(r && r.__val !== undefined) last = r.__val;
  }
  return last === undefined ? undefined : {__val: last};
};
RustInterp.prototype.evalSync = function(e, env){
  switch(e.t){
    case 'num': case 'str': case 'bool': return e.v;
    case 'ident': {
      const v = env.lookup(e.name);
      if(v !== undefined) return v;
      if(this.enumAliases.has(e.name)){ const a = this.enumAliases.get(e.name); return new RSEnum(a.enum, a.variant, []); }
      if(/^[iu](8|16|32|64|128|size)::MAX$/.test(e.name)) return Number.MAX_SAFE_INTEGER;
      if(/^[iu](8|16|32|64|128|size)::MIN$/.test(e.name)) return -Number.MAX_SAFE_INTEGER;
      if(e.name.includes('::')){
        const vi = this.resolveVariant(e.name, []);
        if(vi) return vi;
        return {__rspath: e.name};
      }
      throw new PanicSig('未定义的标识符: ' + e.name);
    }
    case 'un': {
      if(e.op === '-') return -U.derefVal(this.evalSync(e.e, env));
      if(e.op === '!') return !U.truthy(U.derefVal(this.evalSync(e.e, env)));
      if(e.op === '*'){ const t = this.evalSync(e.e, env); if(t && t.__rsref) return t.get(); return U.derefVal(t); }
      if(e.op === '&') return this.evalSync(e.e, env);
      return undefined;
    }
    case 'ref': {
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
      if(e.op === '='){ this.assignSync(e.l, rv0, env); return null; }
      const cur = U.derefVal(this.evalSync(e.l, env));
      const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
      this.assignSync(e.l, nv0, env);
      return null;
    }
    case 'bin': {
      const op = e.op;
      if(op === '&&') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? U.truthy(U.derefVal(this.evalSync(e.r, env))) : false;
      if(op === '||') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? true : U.truthy(U.derefVal(this.evalSync(e.r, env)));
      if(['+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='].includes(op)){
        const rv = this.applyBin(op.slice(0, -1), U.derefVal(this.evalSync(e.r, env)));
        this.assignSync(e.l, rv, env);
        return null;
      }
      const l = U.derefVal(this.evalSync(e.l, env));
      const r = U.derefVal(this.evalSync(e.r, env));
      return this.applyBin(op, r, l);
    }
    case 'cast': return U.derefVal(this.evalSync(e.e, env));
    case 'tuple': return new RTuple(e.items.map((x) => this.evalSync(x, env)));
    case 'arraylit': return e.items.map((x) => this.evalSync(x, env));
    case 'arrayfill': { const v = U.derefVal(this.evalSync(e.v, env)); return new Array(Math.max(0, Math.trunc(U.derefVal(this.evalSync(e.n, env))))).fill(v); }
    case 'range': return new RRange(e.from ? U.derefVal(this.evalSync(e.from, env)) : 0, e.to ? U.derefVal(this.evalSync(e.to, env)) : null, !!e.incl);
    case 'index': {
      const x = U.derefVal(this.evalSync(e.x, env));
      if(x && x.__rsmap){
        const k0 = U.derefVal(this.evalSync(e.i, env));
        const kk = this.mapKey(k0);
        return x.m.has(kk) ? x.m.get(kk) : null;
      }
      const i = Math.trunc(U.derefVal(this.evalSync(e.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){
        if(i < 0 || i >= U.arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + U.arrLen(x) + ' but the index is ' + i);
        return U.arrGet(x, i);
      }
      if(typeof x === 'string') return x[i];
      return undefined;
    }
    case 'slice': {
      const x = U.derefVal(this.evalSync(e.x, env));
      const from = e.from ? Math.trunc(U.derefVal(this.evalSync(e.from, env))) : null;
      const to = e.to ? Math.trunc(U.derefVal(this.evalSync(e.to, env))) : null;
      if(Array.isArray(x) || (x && x.__rsslice)) return U.makeSlice(x, from, to);
      if(typeof x === 'string') return x.slice(from === null ? 0 : from, to === null ? x.length : to);
      throw new PanicSig('类型不可切片');
    }
    case 'field': {
      const x = U.derefVal(this.evalSync(e.x, env));
      if(x && x.__rsobj) return x.f.get(e.name);
      if(x && x.__rstuple) return x.items[Number(e.name)];
      if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj) return x.data[0].f.get(e.name);
      return undefined;
    }
    case 'method': {
      let x = this.evalSync(e.x, env);
      if(x && x.__rspath){
        const vi = this.resolveVariant(x.__rspath, []);
        if(vi) x = vi;
      }
      const args = e.args.map((a) => this.evalSync(a, env));
      return this.invokeMethodSync(x, e.name, args);
    }
    case 'call': {
      let f = this.evalSync(e.f, env);
      if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};
      const args = e.args.map((a) => this.evalSync(a, env));
      if(f && f.__rsclosure) return this.runSyncClosure(f, args).__rsret;
      if(f && f.t === 'fn'){
        const env2 = new REnv(this.globals);
        for(const pp of f.params || []){
          if(pp.self) continue;
          env2.declare(pp.name, undefined);
        }
        (f.params || []).forEach((pp, i) => { if(!pp.self) env2.declare(pp.name, i < args.length ? args[i] : undefined); });
        try {
          let last = undefined;
          for(const st of f.body ? f.body.stmts : []){
            const r = this.execSync(st, env2);
            if(r && r.__val !== undefined) last = r.__val;
          }
          return last;
        } catch(ex){ if(ex instanceof RetSig) return ex.v; throw ex; }
      }
      if(e.f.t === 'ident' || (f && f.t === 'fnpath')){
        const name = f && f.t === 'fnpath' ? f.name : e.f.name;
        const vi = this.resolveVariant(name, args);
        if(vi) return vi;
        const segs = name.split('::');
        if(segs.length >= 2) return this.assocCall(segs[0], segs[segs.length - 1], args);
      }
      if(typeof f === 'function') return f(args);
      throw new PanicSig('调用了不可调用的值');
    }
    case 'if': {
      const r = this.execSync(e, env);
      return r && r.__val !== undefined ? r.__val : null;
    }
    case 'match': {
      const d = U.derefVal(this.evalSync(e.disc, env));
      for(const arm of e.arms){
        for(const pat of arm.pats){
          const b = this.matchPattern(pat, d);
          if(b === null) continue;
          const fe = this.bindEnv(b, env);
          if(arm.body.t === 'block'){
            const r = this.execBodySync(arm.body, fe);
            return r && r.__val !== undefined ? r.__val : null;
          }
          return this.evalSync(arm.body, fe);
        }
      }
      throw new PanicSig('没有任何分支匹配成功');
    }
    case 'closure': return new RClosure(e.params, e.body, env, this);
    case 'loopexpr': {
      while(true){
        this.checkDeadline();
        try { this.execBodySync(e.body, env); }
        catch(ex){ if(ex instanceof BreakSig) return ex.v !== undefined ? ex.v : null; if(ex instanceof ContSig) continue; throw ex; }
      }
    }
    case 'block': {
      const r = this.execBodySync(e, env);
      return r && r.__val !== undefined ? r.__val : null;
    }
    case 'try': {
      const v = U.derefVal(this.evalSync(e.e, env));
      if(v && v.__rsenum){
        if(v.enum === 'Option'){
          if(v.variant === 'None') throw new RetSig(null);
          return v.data[0];
        }
        if(v.enum === 'Result'){
          if(v.variant === 'Err') throw new RetSig(v);
          return v.data[0];
        }
      }
      return v;
    }
    case 'macro': return this.evalMacroSync(e, env);
    case 'structlit': {
      const obj = new RSObj(e.name.split('::').pop());
      for(const fd of e.fields) obj.f.set(fd.name, this.evalSync(fd.v, env));
      return obj;
    }
  }
  return undefined;
};
RustInterp.prototype.invokeMethodSync = function(x, name, args){
  let xr = x;
  if(xr && xr.__rspath){
    const vi = this.resolveVariant(xr.__rspath, args);
    if(vi) xr = vi;
  }
  if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
  const recv = U.derefVal(xr);
  const rtype = this.receiverType(recv);
  if(rtype !== 'slice' && rtype !== 'string' && rtype !== 'number' && rtype !== 'map'){
    const mm = this.methods.get(rtype);
    if(mm && mm.has(name)){
      const def = mm.get(name);
      const env2 = new REnv(this.globals);
      for(const pp of def.params || []){
        if(pp.self){ if(x && x.__rsref) env2.declare('self', x); else env2.declare('self', recv); continue; }
        env2.declare(pp.name, undefined);
      }
      let ai = 0;
      for(const pp of def.params || []){
        if(pp.self) continue;
        env2.declare(pp.name, ai < args.length ? args[ai] : undefined);
        ai++;
      }
      try {
        let last = undefined;
        for(const st of def.body ? def.body.stmts : []){
          const r = this.execSync(st, env2);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(ex){ if(ex instanceof RetSig) return ex.v; throw ex; }
    }
  }
  const b = this.builtinMethod(recv, rtype, name, args);
  if(b !== undefined || this.builtinHas(rtype, name)) return b;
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
};
RustInterp.prototype.assignSync = function(lhs, val, env){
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
    const t = this.evalSync(lhs.e, env);
    if(t && t.__rsref){ t.set(val); return; }
    const raw = U.derefVal(t);
    if(raw && raw.__rsref){ raw.set(val); return; }
    if(raw && raw.__rsobj && lhs.e.t === 'field'){ raw.f.set(lhs.e.name, val); return; }
    return;
  }
  if(lhs.t === 'index'){
    const x = U.derefVal(this.evalSync(lhs.x, env));
    const i = Math.trunc(U.derefVal(this.evalSync(lhs.i, env)));
    if(Array.isArray(x) || (x && x.__rsslice)){ U.arrSet(x, i, val); return; }
    if(x && x.__rsmap){ x.m.set(this.mapKey(i), val); return; }
    return;
  }
  if(lhs.t === 'field'){
    const x = U.derefVal(this.evalSync(lhs.x, env));
    if(x && x.__rsobj){ x.f.set(lhs.name, val); return; }
    return;
  }
};
RustInterp.prototype.evalMacroSync = function(e, env){
  const name = e.name.split('::').pop();
  const args = e.args;
  if(name === 'println' || name === 'print'){
    let s = '';
    if(args.length && args[0] && args[0].t === 'str'){
      const vals = [];
      for(let i = 1; i < args.length; i++) vals.push(U.derefVal(this.evalSync(args[i], env)));
      s = this.formatStr(args[0].v, vals);
    } else {
      const vals = args.map((a) => U.derefVal(this.evalSync(a, env)));
      s = vals.map((v) => this.strOf(v)).join(', ');
    }
    this.out(s + (name === 'println' ? '\n' : ''));
    return null;
  }
  if(name === 'format' || name === 'writeln' || name === 'write'){
    if(args.length && args[0] && args[0].t === 'str'){
      const vals = [];
      for(let i = 1; i < args.length; i++) vals.push(U.derefVal(this.evalSync(args[i], env)));
      return this.formatStr(args[0].v, vals) + (name === 'writeln' ? '\n' : '');
    }
    if(name === 'format'){
      const vals = args.map((a) => U.derefVal(this.evalSync(a, env)));
      return vals.map((v) => this.strOf(v)).join(', ');
    }
    return null;
  }
  if(name === 'vec'){
    if(args.length === 3 && args[1] && args[1].t === 'str' && args[1].v === ';'){
      const v = U.derefVal(this.evalSync(args[0], env));
      const n = Math.trunc(U.derefVal(this.evalSync(args[2], env)));
      return new Array(Math.max(0, n)).fill(v);
    }
    return args.map((a) => this.evalSync(a, env));
  }
  if(name === 'assert'){
    if(!U.truthy(U.derefVal(this.evalSync(args[0], env)))) throw new PanicSig('assertion failed');
    return null;
  }
  if(name === 'assert_eq' || name === 'assert_ne'){
    const l = U.derefVal(this.evalSync(args[0], env));
    const r = U.derefVal(this.evalSync(args[1], env));
    const eq = U.rustEq(l, r);
    if(name === 'assert_eq' && !eq) throw new PanicSig('assertion failed: left: ' + U.fmtDebug(l) + ' right: ' + U.fmtDebug(r));
    if(name === 'assert_ne' && eq) throw new PanicSig('assertion failed: left != right');
    return null;
  }
  if(name === 'panic'){
    const parts = args.map((a) => U.derefVal(this.evalSync(a, env)));
    const msg = parts.length && typeof parts[0] === 'string' ? this.formatStr(parts[0], parts.slice(1)) : 'explicit panic';
    throw new PanicSig(msg);
  }
  return null;
};

/* 关联函数: Type::new / String::from / Vec::from */
RustInterp.prototype.assocCall = function(tn, fn, args){
  const mm = this.methods.get(tn);
  if(mm && mm.has(fn)) return this.invokeMethodSync(new RSObj(tn), fn, args);
  return this.assocNew(tn, fn, args);
};
RustInterp.prototype.assocNew = function(tn, fn, args){
  if(fn === 'new' || fn === 'with_capacity'){
    if(tn === 'HashMap') return new RMap();
    if(tn === 'HashSet') return {__rsset: true, s: new Set()};
    if(tn === 'Vec') return [];
    if(tn === 'String') return '';
  }
  if(tn === 'String' && fn === 'from') return U.derefVal(args[0]);
  if(tn === 'Vec' && fn === 'from') return U.sliceToVec(U.derefVal(args[0]));
  throw new PanicSig('未知的关联函数 ' + tn + '::' + fn);
};
/* entry API: RMap.entry(k).or_insert(v) → Ref(可 +=) */
RustInterp.prototype.mapKey = function(k){
  k = U.derefVal(k);
  if(typeof k === 'number') return '@num:' + k;
  if(k === null || k === undefined) return 'null';
  if(typeof k === 'object') return JSON.stringify(k.__rstuple ? k.items : k);
  return String(k);
};
RustInterp.prototype.unmapKey = function(k){
  if(typeof k === 'string' && k.startsWith('@num:')) return Number(k.slice(5));
  if(k === 'null') return null;
  return k;
};

/* entry 挂载 */
const origBuiltin = RustInterp.prototype.builtinMethod;
RustInterp.prototype.builtinMethod = function(v, rtype, name, args){
  if(rtype === 'map' && name === 'entry'){
    const iv = this;
    const k0 = U.derefVal(args[0]);
    const k = iv.mapKey(k0);
    return {
      __rsentry: true,
      or_insert(dv){
        if(!v.m.has(k)) v.m.set(k, U.derefVal(dv));
        return new RRef(() => v.m.get(k), (nv) => v.m.set(k, nv));
      },
    };
  }
  return origBuiltin.call(this, v, rtype, name, args);
};

/* Option/Result 构造助手 */
RustInterp.prototype.opt = (v) => new RSEnum('Option', 'Some', [v]);
RustInterp.prototype.optNone = () => new RSEnum('Option', 'None', []);
RustInterp.prototype.okEnum = (v) => new RSEnum('Result', 'Ok', [v]);
RustInterp.prototype.errEnum = (v) => new RSEnum('Result', 'Err', [v]);

/* ---------- 导出 ---------- */
globalThis.Rust = {
  version: '1-samjs',
  async run(o){
    const interp = new RustInterp(o);
    return await interp.runTop(o.code);
  },
  supported(){ return true; },
};
})();
