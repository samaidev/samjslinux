
/* ---------------- Python 求值器 ---------------- */
function pyNewEnv(parent){ const e = Object.create(null); e.__parent = parent || null; return e; }
function pyErrV(type, msg){ return {__pyerr:{type, msg, line: PYCUR.line}}; }
function pyTypeName(v){
  if(v === null || v === undefined) return 'NoneType';
  if(typeof v === 'boolean') return 'bool';
  if(typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if(typeof v === 'string') return 'str';
  if(Array.isArray(v)) return 'list';
  if(v && v.__pyfn) return 'function';
  if(v && v.__mod) return 'module';
  if(v && v.__range) return 'range';
  if(v && v.__tuple) return 'tuple';
  if(typeof v === 'object') return 'dict';
  return 'object';
}
function pyTruth(v){
  if(v === null || v === undefined || v === false) return false;
  if(v === true) return true;
  if(typeof v === 'number') return v !== 0;
  if(typeof v === 'string') return v.length > 0;
  if(Array.isArray(v)) return v.length > 0;
  if(v && v.__tuple) return v.__tuple.length > 0;
  if(v && v.__range) return pyRangeArr(v).length > 0;
  if(typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
function pyRangeArr(r){
  const {a, b, st} = r.__range;
  const n = Math.max(0, Math.ceil((b - a) / st));
  if(n > 200000) throw pyErrV('MemoryError', 'range 过大 (模拟限制 200000)');
  const out = [];
  for(let i = 0; i < n; i++) out.push(a + i * st);
  return out;
}
function pyRepr(v){
  if(v === null || v === undefined) return 'None';
  if(v === true) return 'True';
  if(v === false) return 'False';
  if(typeof v === 'number') return String(v);
  if(typeof v === 'string') return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
  if(Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']';
  if(v && v.__tuple) return '(' + v.__tuple.map(pyRepr).join(', ') + (v.__tuple.length === 1 ? ',' : '') + ')';
  if(v && v.__range){ const r = v.__range; return 'range(' + r.a + ', ' + r.b + (r.st !== 1 ? ', ' + r.st : '') + ')'; }
  if(v && v.__pyfn) return '<function ' + v.__pyfn.name + '>';
  if(v && v.__mod) return "<module '" + v.__mod + "'>";
  if(typeof v === 'object') return '{' + Object.keys(v).map(k => pyRepr(k) + ': ' + pyRepr(v[k])).join(', ') + '}';
  if(typeof v === 'function') return '<builtin-function>';
  return String(v);
}
function pyStr(v){
  if(typeof v === 'string') return v;
  return pyRepr(v);
}
function pyEq(a, b){
  if(a === b) return true;
  if(a === null || b === null) return false;
  if(typeof a === 'number' && typeof b === 'number') return a === b;
  if(Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if(a && a.__tuple && b && b.__tuple) return pyEq(a.__tuple, b.__tuple);
  if(a && a.__tuple && Array.isArray(b)) return pyEq(a.__tuple, b);
  if(Array.isArray(a) && b && b.__tuple) return pyEq(a, b.__tuple);
  if(typeof a === 'object' && typeof b === 'object'){
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => k in b && pyEq(a[k], b[k]));
  }
  return false;
}
function pyContains(container, item){
  if(typeof container === 'string') return container.includes(item);
  if(Array.isArray(container)) return container.some(x => pyEq(x, item));
  if(container && container.__tuple) return container.__tuple.some(x => pyEq(x, item));
  if(container && typeof container === 'object') return String(item) in container;
  throw pyErrV('TypeError', "argument of type '" + pyTypeName(container) + "' is not iterable");
}
function pyCmpOrder(op, a, b){
  if(typeof a === 'number' && typeof b === 'number' || typeof a === 'string' && typeof b === 'string'){
    switch(op){
      case '<': return a < b; case '>': return a > b;
      case '<=': return a <= b; case '>=': return a >= b;
    }
  }
  throw pyErrV('TypeError', "'<' not supported between instances of '" + pyTypeName(a) + "' and '" + pyTypeName(b) + "'");
}
function pyBinop(op, a, b){
  if(op === '+'){
    if(typeof a === 'number' && typeof b === 'number') return a + b;
    if(typeof a === 'string' && typeof b === 'string') return a + b;
    if(Array.isArray(a) && Array.isArray(b)) return a.concat(b);
    if(a && a.__tuple && b && b.__tuple) return {__tuple: a.__tuple.concat(b.__tuple)};
    if(typeof a === 'string' || typeof b === 'string')
      throw pyErrV('TypeError', 'can only concatenate str' + (typeof a === 'string' ? '' : ' (not "' + pyTypeName(b) + '")') + ' to str' + (typeof b === 'string' ? '' : ''));
    throw pyErrV('TypeError', "unsupported operand type(s) for +: '" + pyTypeName(a) + "' and '" + pyTypeName(b) + "'");
  }
  if(op === '*'){
    if(typeof a === 'number' && typeof b === 'number') return a * b;
    if(typeof a === 'string' && typeof b === 'number') return b < 0 ? '' : a.repeat(Math.floor(b));
    if(Array.isArray(a) && typeof b === 'number'){ let o = []; for(let i = 0; i < Math.floor(b); i++) o = o.concat(a); return o; }
    throw pyErrV('TypeError', "can't multiply sequence by non-int of type '" + pyTypeName(b) + "'");
  }
  if(typeof a !== 'number' || typeof b !== 'number')
    throw pyErrV('TypeError', "unsupported operand type(s) for " + op + ": '" + pyTypeName(a) + "' and '" + pyTypeName(b) + "'");
  switch(op){
    case '-': return a - b;
    case '/': if(b === 0) throw pyErrV('ZeroDivisionError', 'division by zero'); return a / b;
    case '//': if(b === 0) throw pyErrV('ZeroDivisionError', 'integer division or modulo by zero'); return Math.floor(a / b);
    case '%': if(b === 0) throw pyErrV('ZeroDivisionError', 'division by zero'); return a - b * Math.floor(a / b);
    case '**': return Math.pow(a, b);
  }
  throw pyErrV('TypeError', '未知运算符 ' + op);
}

async function pyGet(name, env){
  let e = env;
  while(e){
    if(name in e) return e[name];
    e = e.__parent;
  }
  const g = pyRootEnv(env);
  if(g && g.__builtins && name in g.__builtins) return g.__builtins[name];
  throw pyErrV('NameError', "name '" + name + "' is not defined");
}
function pyRootEnv(env){
  let e = env;
  while(e && e.__parent) e = e.__parent;
  return e;
}
function pySetVar(env, name, v){ env[name] = v; }

async function pyEval(e, env){
  switch(e.t){
    case 'num': return e.v;
    case 'str': return e.v;
    case 'fstr': return pyFmt(e.v, env);
    case 'const': return e.v;
    case 'name': return await pyGet(e.name, env);
    case 'list': {
      const o = [];
      for(const it of e.items) o.push(await pyEval(it, env));
      return o;
    }
    case 'tuple': {
      const o = [];
      for(const it of e.items) o.push(await pyEval(it, env));
      return {__tuple: o};
    }
    case 'dict': {
      const o = {};
      for(const [k, v] of e.pairs){
        const kv = await pyEval(k, env);
        if(typeof kv === 'object' && !Array.isArray(kv)) throw pyErrV('TypeError', 'unhashable type (字典键只能是标量)');
        o[String(kv)] = await pyEval(v, env);
      }
      return o;
    }
    case 'or': { const l = await pyEval(e.l, env); return pyTruth(l) ? l : await pyEval(e.r, env); }
    case 'and': { const l = await pyEval(e.l, env); return pyTruth(l) ? await pyEval(e.r, env) : l; }
    case 'not': return !pyTruth(await pyEval(e.e, env));
    case 'neg': { const v = await pyEval(e.e, env); if(typeof v !== 'number') throw pyErrV('TypeError', "bad operand type for unary -: '" + pyTypeName(v) + "'"); return -v; }
    case 'bin': return pyBinop(e.op, await pyEval(e.l, env), await pyEval(e.r, env));
    case 'cmp': {
      const a = await pyEval(e.l, env), b = await pyEval(e.r, env);
      switch(e.op){
        case '==': return pyEq(a, b);
        case '!=': return !pyEq(a, b);
        case 'is': return pyEq(a, b);
        case 'is not': return !pyEq(a, b);
        case 'in': return pyContains(b, a);
        case 'not in': return !pyContains(b, a);
        default: return pyCmpOrder(e.op, a, b);
      }
    }
    case 'call': return await pyCallNode(e, env);
    case 'attr': {
      const obj = await pyEval(e.obj, env);
      return pyAttr(obj, e.name);
    }
    case 'index': {
      const obj = await pyEval(e.obj, env);
      let idx = await pyEval(e.idx, env);
      return pyIndex(obj, idx);
    }
    case 'slice': {
      const obj = await pyEval(e.obj, env);
      const lo = e.lo ? await pyEval(e.lo, env) : null;
      const hi = e.hi ? await pyEval(e.hi, env) : null;
      return pySlice(obj, lo, hi);
    }
  }
  throw pyErrV('SyntaxError', '内部: 未知表达式节点 ' + e.t);
}
function pyIndex(obj, idx){
  if(typeof idx !== 'number' || !Number.isInteger(idx))
    throw pyErrV('TypeError', (pyTypeName(obj)) + ' indices must be integers');
  if(typeof obj === 'string' || Array.isArray(obj)){
    const n = obj.length;
    let i = idx < 0 ? n + idx : idx;
    if(i < 0 || i >= n) throw pyErrV('IndexError', (typeof obj === 'string' ? 'string' : 'list') + ' index out of range');
    return obj[i];
  }
  if(obj && obj.__tuple){
    const a = obj.__tuple;
    let i = idx < 0 ? a.length + idx : idx;
    if(i < 0 || i >= a.length) throw pyErrV('IndexError', 'tuple index out of range');
    return a[i];
  }
  if(obj && typeof obj === 'object'){
    if(String(idx) in obj) return obj[String(idx)];
    throw pyErrV('KeyError', pyRepr(typeof idx === 'string' ? idx : idx));
  }
  throw pyErrV('TypeError', "'" + pyTypeName(obj) + "' object is not subscriptable");
}
function pySlice(obj, lo, hi){
  const n = obj.length;
  let l = lo === null ? 0 : (lo < 0 ? Math.max(0, n + lo) : Math.min(lo, n));
  let h = hi === null ? n : (hi < 0 ? Math.max(0, n + hi) : Math.min(hi, n));
  if(typeof obj === 'string') return obj.slice(l, h);
  if(Array.isArray(obj)) return obj.slice(l, h);
  if(obj && obj.__tuple) return {__tuple: obj.__tuple.slice(l, h)};
  throw pyErrV('TypeError', "'" + pyTypeName(obj) + "' object is not subscriptable");
}
async function pyCallNode(e, env){
  const fn = await pyEval(e.fn, env);
  const args = [], kwargs = {};
  for(const a of e.args){
    if(a.kw) kwargs[a.kw] = await pyEval(a.e, env);
    else args.push(await pyEval(a.e, env));
  }
  return await pyCall(fn, args, kwargs);
}
async function pyCall(fn, args, kwargs){
  if(typeof fn === 'function'){
    const finalArgs = args.slice();
    if(kwargs && Object.keys(kwargs).length) finalArgs.push({__kwargs: kwargs});
    return await fn.apply(null, finalArgs);
  }
  if(fn && fn.__pyfn){
    const f = fn.__pyfn;
    if(S.pyDepth++ > 150){
      S.pyDepth--;
      throw pyErrV('RecursionError', '递归超过 150 层 (模拟限制)');
    }
    try{
      const env = pyNewEnv(f.env);
      for(let i = 0; i < f.params.length; i++){
        const pm = f.params[i];
        if(i < args.length) env[pm.name] = args[i];
        else if(kwargs && pm.name in kwargs) env[pm.name] = kwargs[pm.name];
        else if(pm.def) env[pm.name] = await pyEval(pm.def, env);
        else throw pyErrV('TypeError', f.name + "() missing required argument '" + pm.name + "'");
      }
      const extra = args.length - f.params.length;
      if(extra > 0) throw pyErrV('TypeError', f.name + '() takes ' + f.params.length + ' arguments but ' + args.length + ' were given');
      try{ await pyExecBlock(f.body, env); }
      catch(x){
        if(x && x.__ctrl === 'return') return x.v;
        throw x;
      }
      return null;
    } finally { S.pyDepth--; }
  }
  throw pyErrV('TypeError', "'" + pyTypeName(fn) + "' object is not callable");
}

function pyAttr(obj, name){
  if(typeof obj === 'string'){
    const S1 = obj;
    const m = {
      upper: () => S1.toUpperCase(), lower: () => S1.toLowerCase(),
      strip: (c) => c ? S1.replace(new RegExp('^[' + escRegex(c) + ']+|[' + escRegex(c) + ']+$', 'g'), '') : S1.trim(),
      lstrip: (c) => c ? S1.replace(new RegExp('^[' + escRegex(c) + ']+'), '') : S1.replace(/^\s+/, ''),
      rstrip: (c) => c ? S1.replace(new RegExp('[' + escRegex(c) + ']+$'), '') : S1.replace(/\s+$/, ''),
      split: (sep) => { if(sep === undefined) return S1.trim().length ? S1.trim().split(/\s+/) : []; return S1.split(sep); },
      join: (arr) => {
        const parts = (Array.isArray(arr) ? arr : (arr && arr.__tuple ? arr.__tuple : [])).map(x => pyStr(x));
        return parts.join(S1);
      },
      replace: (a, b) => S1.split(a).join(b),
      find: (s) => S1.indexOf(s), count: (s) => S1.split(s).length - 1,
      startswith: (s) => S1.startsWith(s), endswith: (s) => S1.endsWith(s),
      format: (...args) => { let i = 0; return S1.replace(/\{\}/g, () => pyStr(args[i++])); },
      isdigit: () => /^\d+$/.test(S1), isalpha: () => /^[A-Za-z]+$/.test(S1),
      title: () => S1.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase()),
      capitalize: () => S1.charAt(0).toUpperCase() + S1.slice(1),
      zfill: (w) => S1.padStart(w, '0')
    };
    if(name in m) return m[name];
    throw pyErrV('AttributeError', "'str' object has no attribute '" + name + "'");
  }
  if(Array.isArray(obj)){
    const A1 = obj;
    const m = {
      append: (x) => { A1.push(x); return null; },
      extend: (o) => { const arr = Array.isArray(o) ? o : (o && o.__tuple ? o.__tuple : null); if(!arr) throw pyErrV('TypeError', "'int' object is not iterable"); A1.push(...arr); return null; },
      insert: (i, x) => { A1.splice(i < 0 ? Math.max(0, A1.length + i) : i, 0, x); return null; },
      pop: (i) => { if(!A1.length) throw pyErrV('IndexError', 'pop from empty list'); const idx = i === undefined ? A1.length - 1 : (i < 0 ? A1.length + i : i); if(idx < 0 || idx >= A1.length) throw pyErrV('IndexError', 'pop index out of range'); return A1.splice(idx, 1)[0]; },
      remove: (x) => { const i = A1.findIndex(y => pyEq(y, x)); if(i < 0) throw pyErrV('ValueError', 'list.remove(x): x not in list'); A1.splice(i, 1); return null; },
      index: (x) => { const i = A1.findIndex(y => pyEq(y, x)); if(i < 0) throw pyErrV('ValueError', pyRepr(x) + ' is not in list'); return i; },
      count: (x) => A1.filter(y => pyEq(y, x)).length,
      sort: (kw) => {
        const opt = (kw && kw.__kwargs) || {};
        A1.sort((a, b) => {
          if(typeof a === 'number' && typeof b === 'number') return a - b;
          if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
          if(typeof a === 'boolean' && typeof b === 'boolean') return (a?1:0) - (b?1:0);
          throw pyErrV('TypeError', "'<' not supported between instances of '" + pyTypeName(a) + "' and '" + pyTypeName(b) + "'");
        });
        if(opt.reverse === true) A1.reverse();
        return null;
      },
      reverse: () => { A1.reverse(); return null; },
      clear: () => { A1.length = 0; return null; },
      copy: () => A1.slice()
    };
    if(name in m) return m[name];
    throw pyErrV('AttributeError', "'list' object has no attribute '" + name + "'");
  }
  if(obj && typeof obj === 'object' && !obj.__pyfn && !obj.__mod){
    const O1 = obj;
    const m = {
      keys: () => Object.keys(O1),
      values: () => Object.keys(O1).map(k => O1[k]),
      items: () => Object.keys(O1).map(k => ({__tuple: [k, O1[k]]})),
      get: (k, d) => (String(k) in O1 ? O1[String(k)] : (d === undefined ? null : d)),
      pop: (k) => { if(!(String(k) in O1)) throw pyErrV('KeyError', pyRepr(String(k))); const v = O1[String(k)]; delete O1[String(k)]; return v; },
      update: (o) => { Object.assign(O1, o); return null; },
      clear: () => { for(const k of Object.keys(O1)) delete O1[k]; return null; },
      copy: () => Object.assign({}, O1)
    };
    if(name in m) return m[name];
    if(name in O1) return O1[name];
    throw pyErrV('AttributeError', "'dict' object has no attribute '" + name + "'");
  }
  if(obj && obj.__mod){
    if(name in obj) return obj[name];
    throw pyErrV('AttributeError', "module '" + obj.__mod + "' has no attribute '" + name + "'");
  }
  throw pyErrV('AttributeError', "'" + pyTypeName(obj) + "' object has no attribute '" + name + "'");
}
function escRegex(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* f-string: {expr[:spec]} */
async function pyFmt(src, env){
  let out = '', i = 0;
  while(i < src.length){
    const c = src[i];
    if(c === '{' && src[i+1] === '{'){ out += '{'; i += 2; continue; }
    if(c === '}' && src[i+1] === '}'){ out += '}'; i += 2; continue; }
    if(c === '{'){
      let depth = 1, j = i + 1, buf = '';
      while(j < src.length && depth > 0){
        if(src[j] === '{') depth++;
        else if(src[j] === '}'){ depth--; if(depth === 0) break; }
        buf += src[j++];
      }
      if(depth !== 0) throw pyErrV('SyntaxError', "f-string: 未闭合的 '{'");
      i = j + 1;
      let spec = null;
      const cm = findFmtColon(buf);
      if(cm >= 0){ spec = buf.slice(cm + 1); buf = buf.slice(0, cm); }
      let v = await pyEvalExprStr(buf.trim(), env);
      if(spec !== null) v = pySpec(v, spec);
      out += pyStr(v);
      continue;
    }
    out += c; i++;
  }
  return out;
}
function findFmtColon(s){
  let depth = 0, q = null;
  for(let i = 0; i < s.length; i++){
    const c = s[i];
    if(q){ if(c === q) q = null; continue; }
    if(c === '"' || c === "'"){ q = c; continue; }
    if(c === '[' || c === '(' || c === '{') depth++;
    if(c === ']' || c === ')' || c === '}') depth--;
    if(c === ':' && depth === 0) return i;
  }
  return -1;
}
function pySpec(v, spec){
  const m = /^\.(\d+)f$/.exec(spec);
  if(m && typeof v === 'number') return Number(v.toFixed(Number(m[1])));
  if(/^(d|s)$/.test(spec.trim())) return v;
  const w = /^(\d+)$/.exec(spec.trim());
  if(w) return pyStr(v).padStart(Number(w[1]));
  return v; // 其它规格忽略
}
async function pyEvalExprStr(src, env){
  const prog = pyParse(src);
  if(prog.stmts.length !== 1 || prog.stmts[0].t !== 'expr')
    throw pyErrV('SyntaxError', 'f-string 内只能是单个表达式');
  return await pyEval(prog.stmts[0].e, env);
}

/* ---------------- 语句执行 ---------------- */
async function pyExecBlock(stmts, env){
  for(const st of stmts){
    PYCUR.line = st.line || PYCUR.line;
    await pyExec(st, env);
  }
}
async function pyExec(st, env){
  switch(st.t){
    case 'assign': {
      const v = await pyEval(st.expr, env);
      await pyAssign(st.target, v, env);
      return null;
    }
    case 'multi': {
      const vals = [];
      for(const ex of st.exprs) vals.push(await pyEval(ex, env));
      for(let i = 0; i < st.targets.length; i++) await pyAssign(st.targets[i], vals[i], env);
      return null;
    }
    case 'aug': {
      if(st.target.t === 'tname'){
        const old = await pyGet(st.target.name, env);
        pySetVar(env, st.target.name, pyBinop(st.op, old, await pyEval(st.expr, env)));
      } else {
        const obj = await pyEval(st.target.obj, env);
        let idx = await pyEval(st.target.idx, env);
        const old = pyIndex(obj, idx);
        pyIndexSet(obj, idx, pyBinop(st.op, old, await pyEval(st.expr, env)));
      }
      return null;
    }
    case 'expr': return await pyEval(st.e, env);
    case 'if': {
      for(const br of st.branches){
        if(pyTruth(await pyEval(br.cond, env))){
          await pyExecBlock(br.body, env);
          return null;
        }
      }
      if(st.orelse) await pyExecBlock(st.orelse, env);
      return null;
    }
    case 'while': {
      let n = 0;
      while(pyTruth(await pyEval(st.cond, env))){
        if(++n > 100000) throw pyErrV('RuntimeError', 'while 循环超过 100000 次 (模拟限制)');
        try{ await pyExecBlock(st.body, env); }
        catch(x){
          if(x && x.__ctrl === 'break') return null;
          if(x && x.__ctrl === 'continue') continue;
          throw x;
        }
      }
      return null;
    }
    case 'for': {
      const it = await pyEval(st.iter, env);
      let seq;
      if(Array.isArray(it)) seq = it.slice();
      else if(typeof it === 'string') seq = it.split('');
      else if(it && it.__tuple) seq = it.__tuple.slice();
      else if(it && it.__range) seq = pyRangeArr(it);
      else if(it && typeof it === 'object') seq = Object.keys(it);
      else if(typeof it === 'number') throw pyErrV('TypeError', "'int' object is not iterable");
      else throw pyErrV('TypeError', "'" + pyTypeName(it) + "' object is not iterable");
      for(const item of seq){
        if(st.targets.length === 1) pySetVar(env, st.targets[0].name, item);
        else if(st.targets.length === 2 && item && item.__tuple){
          pySetVar(env, st.targets[0].name, item.__tuple[0]);
          pySetVar(env, st.targets[1].name, item.__tuple[1]);
        } else throw pyErrV('ValueError', 'too many values to unpack');
        try{ await pyExecBlock(st.body, env); }
        catch(x){
          if(x && x.__ctrl === 'break') return null;
          if(x && x.__ctrl === 'continue') continue;
          throw x;
        }
      }
      return null;
    }
    case 'def': pySetVar(env, st.name, {__pyfn:{name: st.name, params: st.params, body: st.body, env}}); return null;
    case 'return': throw {__ctrl:'return', v: st.e ? await pyEval(st.e, env) : null};
    case 'break': throw {__ctrl:'break'};
    case 'continue': throw {__ctrl:'continue'};
    case 'pass': return null;
    case 'import': {
      pySetVar(env, st.mod, pyModule(st.mod));
      return null;
    }
    case 'fromimport': {
      const mod = pyModule(st.mod);
      for(const n of st.names){
        if(!(n in mod)) throw pyErrV('ImportError', "cannot import name '" + n + "' from '" + st.mod + "'");
        pySetVar(env, n, mod[n]);
      }
      return null;
    }
  }
  throw pyErrV('SyntaxError', '内部: 未知语句节点 ' + st.t);
}
function pyIndexSet(obj, idx, v){
  if(Array.isArray(obj)){
    let i = idx < 0 ? obj.length + idx : idx;
    if(i < 0 || i >= obj.length) throw pyErrV('IndexError', 'list assignment index out of range');
    obj[i] = v; return;
  }
  if(obj && typeof obj === 'object'){ obj[String(idx)] = v; return; }
  throw pyErrV('TypeError', "'" + pyTypeName(obj) + "' object does not support item assignment");
}
async function pyAssign(target, v, env){
  if(target.t === 'tname'){ pySetVar(env, target.name, v); return; }
  if(target.t === 'tindex'){
    const obj = await pyEval(target.obj, env);
    const idx = await pyEval(target.idx, env);
    pyIndexSet(obj, idx, v);
    return;
  }
  if(target.t === 'ttuple'){
    const arr = Array.isArray(v) ? v : (v && v.__tuple ? v.__tuple : null);
    if(!arr || arr.length !== target.items.length) throw pyErrV('ValueError', 'too many/few values to unpack');
    for(let i = 0; i < target.items.length; i++) await pyAssign(target.items[i], arr[i], env);
    return;
  }
  throw pyErrV('SyntaxError', '无效的赋值目标');
}

/* ---------------- 内置函数与模块 ---------------- */
function pyModule(name){
  if(name === 'math') return {__mod:'math', pi: Math.PI, e: Math.E,
    sqrt: x => numArg(x, 'sqrt', Math.sqrt), floor: x => numArg(x, 'floor', Math.floor),
    ceil: x => numArg(x, 'ceil', Math.ceil), fabs: x => numArg(x, 'fabs', Math.abs),
    pow: (a, b) => Math.pow(a, b), sin: x => numArg(x, 'sin', Math.sin), cos: x => numArg(x, 'cos', Math.cos),
    tan: x => numArg(x, 'tan', Math.tan), log: (x, b) => b === undefined ? Math.log(x) : Math.log(x) / Math.log(b),
    factorial: x => { if(!Number.isInteger(x) || x < 0) throw pyErrV('ValueError', 'factorial() not defined for negative/non-int values'); let r = 1; for(let i = 2; i <= x; i++) r *= i; return r; }};
  if(name === 'random') return {__mod:'random',
    random: () => Math.random(),
    randint: (a, b) => { if(typeof a !== 'number' || typeof b !== 'number') throw pyErrV('ValueError', 'randint 需要整数区间'); return a + Math.floor(Math.random() * (b - a + 1)); },
    choice: (seq) => { const arr = Array.isArray(seq) ? seq : (typeof seq === 'string' ? seq.split('') : null); if(!arr || !arr.length) throw pyErrV('IndexError', 'choice from empty sequence'); return arr[Math.floor(Math.random() * arr.length)]; },
    shuffle: (arr) => { if(!Array.isArray(arr)) throw pyErrV('TypeError', 'shuffle 需要 list'); for(let i = arr.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return null; },
    seed: () => null };
  throw pyErrV('ImportError', '未知模块 ' + name);
}
function numArg(x, fn, f){
  if(typeof x !== 'number') throw pyErrV('TypeError', 'math.' + fn + ' 需要数字参数');
  return f(x);
}
function pyBuiltins(io){
  function pyKw(args){
    if(args.length && args[args.length-1] && args[args.length-1].__kwargs) return args.pop().__kwargs;
    return {};
  }
  const store = {
    print: (...args) => {
      const kw = pyKw(args);
      const sep = kw.sep !== undefined ? pyStr(kw.sep) : ' ';
      const end = kw.end !== undefined ? pyStr(kw.end) : '\n';
      io.w(args.map(x => pyStr(x)).join(sep) + end);
      return null;
    },
    input: async (prompt) => {
      if(prompt !== undefined && prompt !== null && prompt !== '') io.w(pyStr(prompt));
      const line = await io.readLine();
      return line;
    },
    range: (a, b, c) => {
      let s = 1;
      if(c !== undefined) s = c;
      if(b === undefined){ b = a; a = 0; }
      if(typeof a !== 'number' || typeof b !== 'number' || typeof s !== 'number') throw pyErrV('TypeError', 'range 参数必须是整数');
      if(s === 0) throw pyErrV('ValueError', 'range() arg 3 must not be zero');
      return {__range:{a, b, st: s}};
    },
    len: (v) => {
      if(typeof v === 'string' || Array.isArray(v)) return v.length;
      if(v && v.__tuple) return v.__tuple.length;
      if(v && v.__range) return Math.max(0, Math.ceil((v.__range.b - v.__range.a) / v.__range.st));
      if(v && typeof v === 'object') return Object.keys(v).length;
      throw pyErrV('TypeError', "object of type '" + pyTypeName(v) + "' has no len()");
    },
    int: (v) => {
      if(typeof v === 'number') return Math.trunc(v);
      if(typeof v === 'string'){
        const t = v.trim();
        if(/^[+-]?\d+$/.test(t)) return parseInt(t, 10);
        try{ return Math.trunc(Number(t)); }catch(e){}
        throw pyErrV('ValueError', "invalid literal for int() with base 10: " + pyRepr(v));
      }
      if(v === true) return 1; if(v === false) return 0;
      throw pyErrV('TypeError', "int() argument must be a string or a number");
    },
    float: (v) => {
      const n = typeof v === 'string' ? Number(v) : (typeof v === 'number' ? v : NaN);
      if(isNaN(n) && !(typeof v === 'string' && v.trim() === 'nan')) throw pyErrV('ValueError', 'could not convert string to float: ' + pyRepr(v));
      return n;
    },
    str: (v) => v === undefined ? '' : pyStr(v),
    bool: (v) => pyTruth(v),
    type: (v) => "<class '" + pyTypeName(v) + "'>",
    abs: (x) => { if(typeof x !== 'number') throw pyErrV('TypeError', 'abs() 需要数字'); return Math.abs(x); },
    min: (...a) => { const arr = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if(!arr.length) throw pyErrV('ValueError', 'min() arg is an empty sequence'); return arr.reduce((m, x) => pyCmpOrder('<', x, m) ? x : m); },
    max: (...a) => { const arr = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if(!arr.length) throw pyErrV('ValueError', 'max() arg is an empty sequence'); return arr.reduce((m, x) => pyCmpOrder('>', x, m) ? x : m); },
    sum: (arr) => { if(!Array.isArray(arr)) throw pyErrV('TypeError', 'sum() 需要 list'); return arr.reduce((s, x) => typeof x === 'number' ? s + x : s, 0); },
    sorted: (arr, kw) => {
      if(!Array.isArray(arr)) throw pyErrV('TypeError', 'sorted() 需要 list');
      const opt = (kw && kw.__kwargs) || {};
      const o = arr.slice();
      o.sort((a, b) => {
        if(typeof a === 'number' && typeof b === 'number') return a - b;
        if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
        throw pyErrV('TypeError', "排序元素类型不一致: '" + pyTypeName(a) + "' vs '" + pyTypeName(b) + "'");
      });
      if(opt.reverse === true) o.reverse();
      return o;
    },
    list: (v) => {
      if(v === undefined || v === null) return [];
      if(Array.isArray(v)) return v.slice();
      if(typeof v === 'string') return v.split('');
      if(v && v.__tuple) return v.__tuple.slice();
      if(v && v.__range) return pyRangeArr(v);
      if(v && typeof v === 'object') return Object.keys(v);
      throw pyErrV('TypeError', "'" + pyTypeName(v) + "' object is not iterable");
    },
    dict: () => ({}),
    tuple: (v) => ({__tuple: v === undefined ? [] : (Array.isArray(v) ? v.slice() : (typeof v === 'string' ? v.split('') : []))}),
    round: (x, n) => { if(typeof x !== 'number') throw pyErrV('TypeError', 'round() 需要数字'); const m = Math.pow(10, n || 0); return Math.round(x * m) / m; },
    reversed: (arr) => ({__tuple: (Array.isArray(arr) ? arr.slice() : String(arr).split('')).reverse()}),
    enumerate: (arr) => { const a = Array.isArray(arr) ? arr : (typeof arr === 'string' ? arr.split('') : Object.keys(arr || {})); return a.map((x, i) => ({__tuple: [i, x]})); },
    zip: (a1, a2) => { const x = Array.isArray(a1) ? a1 : [], y = Array.isArray(a2) ? a2 : []; const n = Math.min(x.length, y.length); const o = []; for(let i = 0; i < n; i++) o.push({__tuple: [x[i], y[i]]}); return o; },
    ord: (c) => { if(typeof c !== 'string' || c.length !== 1) throw pyErrV('TypeError', 'ord() 需要单个字符'); return c.charCodeAt(0); },
    chr: (n) => String.fromCharCode(n),
    any: (arr) => arr.some(pyTruth),
    all: (arr) => arr.every(pyTruth)
  };
  return store;
}

/* ---------------- 运行入口 ---------------- */
function pyPrintTraceback(x, file, io){
  io.e(A.red + 'Traceback (most recent call last):' + A.R + '\n');
  io.e('  File "' + file + '", line ' + (x.__pyerr.line || PYCUR.line) + '\n');
  io.e(A.red + x.__pyerr.type + A.R + ': ' + x.__pyerr.msg + '\n');
}
async function pyRun(src, opts){
  const io = opts.io || IO;
  const fileName = opts.fileName || '<string>';
  PYCUR.file = fileName;
  S.pyDepth = 0;
  const genv = pyNewEnv(null);
  genv.__builtins = pyBuiltins(io);
  try{
    const prog = pyParse(src);
    await pyExecBlock(prog.stmts, genv);
    return {code: 0, genv};
  }catch(x){
    if(x && x.__pyerr){ pyPrintTraceback(x, fileName, io); return {code: 1, genv}; }
    if(x && x.__ctrl){ io.e(A.red + 'SyntaxError' + A.R + ": 'break'/'return' 出现在循环外\n"); return {code: 1, genv}; }
    io.e('python3: 内部错误: ' + (x && x.message || x) + '\n');
    return {code: 1, genv};
  }
}
async function pyReplLineLegacy(line){
  const io = IO;
  if(!S.pySession) S.pySession = {genv: pyNewEnv(null), __builtins: null};
  const sess = S.pySession;
  if(!sess.genv.__builtins) sess.genv.__builtins = pyBuiltins(io);
  try{
    const prog = pyParse(line);
    for(const st of prog.stmts){
      PYCUR.line = st.line || 1;
      if(st.t === 'expr'){
        const v = await pyEval(st.e, sess.genv);
        if(v !== null && v !== undefined) io.w(pyRepr(v) + '\n');
      } else {
        await pyExec(st, sess.genv);
      }
    }
  }catch(x){
    if(x && x.__pyerr) pyPrintTraceback(x, '<stdin>', io);
    else io.e('python3: 内部错误: ' + (x && x.message || x) + '\n');
  }
}
async function pyReplExecReal(code){
  const io = IO;
  const r = await Runtimes.run('pyexpr', {code, stdin: getStdinText()});
  if(r.fallback){
    io.e(A.gray + '[' + r.reason + ' — REPL 已回退到内置模拟 (仅单行)]' + A.R + '\n');
    const sess = S.pySession;
    if(!sess.genv) sess.genv = pyNewEnv(null);
    for(const l of code.split('\n')){
      const t = l.trim();
      if(t && !t.endsWith(':')) await pyReplLineLegacy(t);
    }
    return;
  }
  if(r.stopped){ S.repl = null; S.pySession = null; io.w('^C (已终止)\n'); return; }
  if(!r.ok) io.w(A.gray + '(输入 exit() 退出)' + A.R + '\n');
}
async function pyReplLine(line){
  const io = IO;
  if(line === 'exit()' || line === 'quit()'){
    S.repl = null; S.pySession = null;
    io.w(A.gray + '(已退出 Python REPL)' + A.R + '\n');
    return;
  }
  if(!S.pySession) S.pySession = {pending: [], genv: pyNewEnv(null)};
  const sess = S.pySession;
  if(!sess.pending) sess.pending = [];
  if(sess.pending.length){
    // 多行续行模式: 空行结束并执行整块
    if(line === ''){
      const block = sess.pending.join('\n');
      sess.pending = [];
      await pyReplExecReal(block);
    } else {
      sess.pending.push(line);
    }
    return;
  }
  if(/:\s*(#.*)?$/.test(line)){ sess.pending = [line]; return; }
  await pyReplExecReal(line);
}
def('python3', '真实运行 Python: python3 FILE.py (Pyodide/CPython) | python3 (REPL) | python3 -V', async (a, io) => {
  if(!a.length){
    S.repl = 'py';
    S.pySession = {pending: [], genv: pyNewEnv(null)};
    io.w(A.bwhite + 'Python 3.12 (CPython · Pyodide WASM · 真实运行)' + A.R + ' — exit() 退出;\n行尾以 : 结尾进入续行, 空行执行整块 (支持 def/class/try)\n');
    return 0;
  }
  if(a[0] === '-V' || a[0] === '--version'){
    io.w('Python 3.12.4 (Pyodide · 真实 CPython WASM)\n离线回退: 内置模拟解释器 (常用语法子集)\n');
    return 0;
  }
  const f = a.find(x => !x.startsWith('-')) || a[0];
  const src = FS.read(f, S.cwd);
  if(src === null){ io.e("python3: can't open file '" + f + "': 没有那个文件或目录\n"); return 2; }
  const pyArgs = [FS.norm(f, S.cwd).split('/').pop()].concat(a.filter(x => !x.startsWith('-')).slice(1));
  const r = await Runtimes.run('pyfile', {code: src, stdin: getStdinText(), argv: pyArgs});
  if(!r.fallback) return r.stopped ? 130 : (r.ok ? 0 : 1);
  io.e(A.gray + '[' + r.reason + ' — 已回退到内置模拟解释器]' + A.R + '\n');
  const rr = await pyRun(src, {io, fileName: FS.norm(f, S.cwd).split('/').pop()});
  return rr.code;
});
def('python', 'python3 的等价别名', async (a, io) => CMDS.python3.fn(a, io));
