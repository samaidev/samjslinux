
/* ---------------- Go 求值器 ---------------- */
function goNewEnv(parent){ const e = Object.create(null); e.__parent = parent || null; return e; }
function goGet(name, env, genv){
  let e = env;
  while(e){
    if(name in e) return e[name];
    e = e.__parent;
  }
  if(genv && name in genv) return genv[name];
  throw {__panic:{msg:'undefined: ' + name, line: GOLOC.line}};
}
function goTypeName(v){
  if(v === null || v === undefined) return 'nil';
  if(typeof v === 'boolean') return 'bool';
  if(typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float64';
  if(typeof v === 'string') return 'string';
  if(Array.isArray(v)) return 'slice';
  if(v && v.__gofn) return 'func';
  if(typeof v === 'object') return 'map';
  return 'value';
}
function goStr(v){
  if(v === null || v === undefined) return '<nil>';
  if(v === true) return 'true';
  if(v === false) return 'false';
  if(typeof v === 'number') return String(v);
  if(typeof v === 'string') return v;
  if(Array.isArray(v)) return '[' + v.map(goStr).join(' ') + ']';
  if(v && v.__gofn) return String(v.__gofn.name || 'func');
  if(typeof v === 'object') return 'map[' + Object.keys(v).map(k => k + ':' + goStr(v[k])).join(' ') + ']';
  return String(v);
}
function goEq(a, b){
  if(a === b) return true;
  if(a === null || b === null) return false;
  if(typeof a === 'number' && typeof b === 'number') return a === b;
  if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => goEq(x, b[i]));
  return false;
}
function goSprintf(fmt, args){
  let out = '', ai = 0, i = 0;
  while(i < fmt.length){
    const c = fmt[i];
    if(c !== '%'){ out += c; i++; continue; }
    i++;
    if(fmt[i] === '%'){ out += '%'; i++; continue; }
    // 宽度/精度
    let spec = '';
    while(i < fmt.length && /[\d.+#\- ]/.test(fmt[i])){ spec += fmt[i]; i++; }
    const verb = fmt[i];
    if(verb === undefined) break;
    i++;
    const v = args[ai++];
    const prec = /^\.(\d+)/.exec(spec);
    let s;
    switch(verb){
      case 'v': s = goStr(v); break;
      case 'd': {
        if(typeof v !== 'number') throw {__panic:{msg:"%!d(string=" + goStr(v) + ")", line: GOLOC.line}};
        s = String(Math.trunc(v));
        break;
      }
      case 's': s = typeof v === 'string' ? v : goStr(v); break;
      case 'f': case 'F': {
        if(typeof v !== 'number') throw {__panic:{msg:'%f 需要数字参数', line: GOLOC.line}};
        s = prec ? v.toFixed(Number(prec[1])) : v.toFixed(6);
        break;
      }
      case 't': s = v ? 'true' : 'false'; break;
      case 'q': s = '"' + (typeof v === 'string' ? v : goStr(v)) + '"'; break;
      case 'c': s = String.fromCharCode(v); break;
      case 'x': s = typeof v === 'number' ? Math.trunc(v).toString(16) : ''; break;
      case 'T': s = goTypeName(v); break;
      default: s = '%!' + verb + '(' + goStr(v) + ')';
    }
    const wm = /^(\d+)/.exec(spec);
    if(wm && !prec) s = s.padStart(Number(wm[1]));
    out += s;
  }
  return out;
}
function goZero(ty){
  if(/string/.test(ty)) return '';
  if(/bool/.test(ty)) return false;
  if(/int|float|byte|rune|uint/.test(ty)) return 0;
  if(/^\[\]/.test(ty)) return [];
  if(/^map/.test(ty)) return Object.create(null);
  return null;
}
const GOLOC = {line: 1};

async function goCall(fn, args){
  if(typeof fn === 'function') return await fn.apply(null, args);
  if(fn && fn.__gofn){
    const f = fn.__gofn;
    if(S.pyDepth++ > 150){ S.pyDepth--; throw {__panic:{msg:'调用深度超过模拟限制', line: GOLOC.line}}; }
    try{
      const env = goNewEnv(f.env);
      for(let i = 0; i < f.params.length; i++){
        if(i < args.length) env[f.params[i].name] = args[i];
        else throw {__panic:{msg:'参数数量不匹配', line: GOLOC.line}};
      }
      if(args.length > f.params.length) throw {__panic:{msg:'参数数量不匹配', line: GOLOC.line}};
      try{ await goExecBlock(f.body, env, f.genv); }
      catch(x){
        if(x && x.__ctrl === 'greturn') return x.v;
        throw x;
      }
      return null;
    } finally { S.pyDepth--; }
  }
  throw {__panic:{msg:'not callable: ' + goStr(fn), line: GOLOC.line}};
}
async function goEval(e, env, genv){
  switch(e.t){
    case 'gnum': return e.v;
    case 'gstr': return e.v;
    case 'gname': return goGet(e.name, env, genv);
    case 'gor': { const l = await goEval(e.l, env, genv); return goTruth(l) ? true : goTruth(await goEval(e.r, env, genv)); }
    case 'gand': { const l = await goEval(e.l, env, genv); return !goTruth(l) ? false : goTruth(await goEval(e.r, env, genv)); }
    case 'gnot': return !goTruth(await goEval(e.e, env, genv));
    case 'gunary': { const v = await goEval(e.e, env, genv); if(e.op === '-') return -v; if(e.op === '+') return v; throw {__panic:{msg:'无效运算符', line: GOLOC.line}}; }
    case 'gbin': return goBinop(e.op, await goEval(e.l, env, genv), await goEval(e.r, env, genv));
    case 'gcmp': {
      const a = await goEval(e.l, env, genv), b = await goEval(e.r, env, genv);
      switch(e.op){
        case '==': return goEq(a, b);
        case '!=': return !goEq(a, b);
        case '<': case '>': case '<=': case '>=':
          if(typeof a === 'number' && typeof b === 'number' || typeof a === 'string' && typeof b === 'string')
            return e.op === '<' ? a < b : e.op === '>' ? a > b : e.op === '<=' ? a <= b : a >= b;
          throw {__panic:{msg:"mismatched types " + goTypeName(a) + " and " + goTypeName(b), line: GOLOC.line}};
      }
    }
    case 'gcall': return await goCallNode(e, env, genv);
    case 'gsel': {
      const obj = await goEval(e.obj, env, genv);
      return goSel(obj, e.name);
    }
    case 'gindex': {
      const obj = await goEval(e.obj, env, genv);
      const idx = await goEval(e.idx, env, genv);
      return goIndex(obj, idx);
    }
    case 'gslice': {
      const obj = await goEval(e.obj, env, genv);
      const lo = e.lo ? await goEval(e.lo, env, genv) : 0;
      const hi = e.hi ? await goEval(e.hi, env, genv) : (typeof obj === 'string' ? obj.length : obj.length);
      if(typeof obj !== 'string' && !Array.isArray(obj)) throw {__panic:{msg:'cannot slice ' + goTypeName(obj), line: GOLOC.line}};
      return obj.slice(lo, hi);
    }
    case 'gsl': {
      const o = [];
      for(const it of e.items) o.push(await goEval(it, env, genv));
      return o;
    }
    case 'gmap': {
      const o = Object.create(null);
      for(const [k, v] of e.pairs){
        const kv = await goEval(k, env, genv);
        o[String(typeof kv === 'string' ? kv : goStr(kv))] = await goEval(v, env, genv);
      }
      return o;
    }
    case 'gincPost': {
      if(e.e.t === 'gname'){
        const cur = goGet(e.e.name, env, genv);
        env[e.e.name] = e.op === '++' ? cur + 1 : cur - 1;
        return cur;
      }
      if(e.e.t === 'gindex'){
        const obj = await goEval(e.e.obj, env, genv);
        const idx = await goEval(e.e.idx, env, genv);
        const cur = goIndex(obj, idx);
        goIndexSet(obj, idx, e.op === '++' ? cur + 1 : cur - 1);
        return cur;
      }
      throw {__panic:{msg:'++/-- 目标无效', line: GOLOC.line}};
    }
    case 'gnil': return null;
  }
  throw {__panic:{msg:'内部: 未知表达式节点 ' + e.t, line: GOLOC.line}};
}
function goTruth(v){ return !(v === null || v === undefined || v === false || v === 0 || v === ''); }
function goBinop(op, a, b){
  if(op === '+'){
    if(typeof a === 'number' && typeof b === 'number') return a + b;
    if(typeof a === 'string' && typeof b === 'string') return a + b;
    throw {__panic:{msg:'invalid operation: mismatched types ' + goTypeName(a) + ' and ' + goTypeName(b), line: GOLOC.line}};
  }
  if(typeof a !== 'number' || typeof b !== 'number')
    throw {__panic:{msg:'mismatched types ' + goTypeName(a) + ' and ' + goTypeName(b), line: GOLOC.line}};
  switch(op){
    case '-': return a - b;
    case '*': return a * b;
    case '/': if(b === 0) throw {__panic:{msg:'runtime error: integer divide by zero', line: GOLOC.line}}; return a / b;
    case '%': if(b === 0) throw {__panic:{msg:'runtime error: integer divide by zero', line: GOLOC.line}}; return a % b;
  }
  throw {__panic:{msg:'未知运算符 ' + op, line: GOLOC.line}};
}
function goIndex(obj, idx){
  if(typeof obj === 'string'){
    const i = idx < 0 ? obj.length + idx : idx;
    if(i < 0 || i >= obj.length) throw {__panic:{msg:'index out of range [' + idx + '] with length ' + obj.length, line: GOLOC.line}};
    return obj[i];
  }
  if(Array.isArray(obj)){
    const i = idx < 0 ? obj.length + idx : idx;
    if(i < 0 || i >= obj.length) throw {__panic:{msg:'index out of range [' + idx + '] with length ' + obj.length, line: GOLOC.line}};
    return obj[i];
  }
  if(obj && typeof obj === 'object'){
    const k = String(idx);
    if(k in obj) return obj[k];
    return null; // map 缺失键返回零值
  }
  throw {__panic:{msg:'invalid operation: cannot index ' + goTypeName(obj), line: GOLOC.line}};
}
function goSel(obj, name){
  if(obj && obj.__gopkg) return goSelPkg(obj, name);
  if(Array.isArray(obj)) throw {__panic:{msg: name + ' undefined (type []T has no field or method ' + name + ')', line: GOLOC.line}};
  if(typeof obj === 'string'){
    if(name === 'len') return obj.length;
  }
  if(obj && typeof obj === 'object' && name in obj) return obj[name];
  throw {__panic:{msg:'undefined field or method: ' + name, line: GOLOC.line}};
}
function goSelPkg(pkg, name){
  if(pkg.__gopkg === 'fmt'){
    const io = pkg.__io;
    const m = {
      Println: (...a) => { io.w(a.map(goStr).join(' ') + '\n'); return null; },
      Print: (...a) => { io.w(a.map(goStr).join('')); return null; },
      Printf: (f, ...a) => { io.w(goSprintf(f, a)); return null; },
      Sprintf: (f, ...a) => goSprintf(f, a),
      Sprint: (...a) => a.map(goStr).join('')
    };
    if(name in m) return m[name];
    throw {__panic:{msg:'undefined: fmt.' + name, line: GOLOC.line}};
  }
  if(pkg.__gopkg === 'math'){
    const m = {Sqrt: Math.sqrt, Pow: Math.pow, Floor: Math.floor, Ceil: Math.ceil, Abs: Math.abs,
      Sin: Math.sin, Cos: Math.cos, Tan: Math.tan, Log: Math.log, Exp: Math.exp,
      Max: Math.max, Min: Math.min, Pi: Math.PI, E: Math.E};
    if(name in m) return m[name];
    throw {__panic:{msg:'undefined: math.' + name, line: GOLOC.line}};
  }
  if(pkg.__gopkg === 'strings'){
    const m = {
      ToUpper: s => s.toUpperCase(), ToLower: s => s.toLowerCase(),
      Contains: (s, sub) => s.includes(sub),
      Split: (s, sep) => s.split(sep), Join: (arr, sep) => arr.map(goStr).join(sep),
      Repeat: (s, n) => s.repeat(Math.max(0, Math.floor(n))),
      Replace: (s, o, n) => s.split(o).join(n),
      HasPrefix: (s, p) => s.startsWith(p), HasSuffix: (s, p) => s.endsWith(p),
      TrimSpace: s => s.trim(), Index: (s, sub) => s.indexOf(sub), Count: (s, sub) => s.split(sub).length - 1
    };
    if(name in m) return m[name];
    throw {__panic:{msg:'undefined: strings.' + name, line: GOLOC.line}};
  }
  if(pkg.__gopkg === 'strconv'){
    const m = {
      Itoa: n => String(Math.trunc(n)),
      Atoi: s => { if(!/^[+-]?\d+$/.test(s.trim())) return {__multi:[0, false]}; return {__multi:[parseInt(s, 10), true]}; },
      FormatFloat: (f, fm, prec) => f.toFixed(prec)
    };
    if(name in m) return m[name];
    throw {__panic:{msg:'undefined: strconv.' + name, line: GOLOC.line}};
  }
  throw {__panic:{msg:'未知包', line: GOLOC.line}};
}
async function goCallNode(e, env, genv){
  const fn = await goEval(e.fn, env, genv);
  const args = [];
  for(const a of e.args) args.push(await goEval(a, env, genv));
  return await goCall(fn, args);
}
async function goExecBlock(body, env, genv){
  for(const st of body){
    GOLOC.line = st.line || GOLOC.line;
    await goExec(st, env, genv);
  }
}
async function goExec(st, env, genv){
  switch(st.t){
    case 'gvar': {
      const v = st.e ? await goEval(st.e, env, genv) : goZero(st.ty || 'int');
      goBind(env, st.name, v);
      return null;
    }
    case 'gconst': { goBind(env, st.name, await goEval(st.e, env, genv)); return null; }
    case 'gshort': {
      const v = await goEval(st.e, env, genv);
      if(st.names.length === 1){
        if(st.names[0] !== '_') goBind(env, st.names[0], v);
        return null;
      }
      if(v && v.__multi && v.__multi.length === st.names.length){
        st.names.forEach((n, i) => { if(n !== '_') goBind(env, n, v.__multi[i]); });
        return null;
      }
      if(Array.isArray(v) && v.length === st.names.length){
        st.names.forEach((n, i) => { if(n !== '_') goBind(env, n, v[i]); });
        return null;
      }
      // m[k] 两值形式
      throw {__panic:{msg:'assignment mismatch: ' + st.names.length + ' variables', line: st.line}};
    }
    case 'gassign': {
      const v = await goEval(st.e, env, genv);
      if(st.names.length > 1){
        if(Array.isArray(v) && v.length === st.names.length || v && v.__multi && v.__multi.length === st.names.length){
          const arr = Array.isArray(v) ? v : v.__multi;
          st.names.forEach((n, i) => { if(n !== '_') env[n] = arr[i]; });
          return null;
        }
        throw {__panic:{msg:'assignment mismatch', line: st.line}};
      }
      const n = st.names[0];
      if(n === '_') return null;
      if(st.op === '='){ env[n] = v; return null; }
      if(!(n in env) && !(genv && n in genv)) throw {__panic:{msg:'undefined: ' + n, line: st.line}};
      env[n] = goBinop(st.op.slice(0, -1), goGet(n, env, genv), v);
      return null;
    }
    case 'gassignIdx': {
      const obj = await goEval(st.target, env, genv);
      if(st.target.t === 'gindex'){
        const idx = await goEval(st.target.idx, env, genv);
        const v = await goEval(st.e, env, genv);
        if(st.op === '='){ goIndexSet(obj, idx, v); return null; }
        goIndexSet(obj, idx, goBinop(st.op.slice(0, -1), goIndex(obj, idx), v));
        return null;
      }
      if(st.target.t === 'gname'){
        if(st.op === '='){ env[st.target.name] = v; return null; }
        env[st.target.name] = goBinop(st.op.slice(0, -1), goGet(st.target.name, env, genv), v);
        return null;
      }
      throw {__panic:{msg:'无法对该目标赋值', line: st.line}};
    }
    case 'ginc': {
      const v = await goEval(st.e, env, genv);
      if(st.e.t === 'gname'){
        const cur = goGet(st.e.name, env, genv);
        env[st.e.name] = st.op === '++' ? cur + 1 : cur - 1;
        return null;
      }
      if(st.e.t === 'gindex'){
        const obj = await goEval(st.e.obj, env, genv);
        const idx = await goEval(st.e.idx, env, genv);
        goIndexSet(obj, idx, st.op === '++' ? goIndex(obj, idx) + 1 : goIndex(obj, idx) - 1);
        return null;
      }
      throw {__panic:{msg:'++/-- 目标无效', line: st.line}};
    }
    case 'gincPost': {
      const v = await goEval(st.e, env, genv);
      if(st.e.t === 'gname'){
        const cur = goGet(st.e.name, env, genv);
        env[st.e.name] = st.op === '++' ? cur + 1 : cur - 1;
        return cur;
      }
      return v;
    }
    case 'gexpr': await goEval(st.e, env, genv); return null;
    case 'gif': {
      if(st.init) await goExec(st.init, env, genv);
      if(goTruth(await goEval(st.cond, env, genv))) await goExecBlock(st.body, env, genv);
      else if(st.orelse){
        for(const s of st.orelse){ await goExec(s, env, genv); }
      }
      return null;
    }
    case 'gfor': {
      if(st.kind === 'inf'){
        let n = 0;
        for(;;){
          if(++n > 100000) throw {__panic:{msg:'for 循环超过 100000 次 (模拟限制)', line: st.line}};
          try{ await goExecBlock(st.body, env, genv); }
          catch(x){
            if(x && x.__ctrl === 'gbreak') return null;
            if(x && x.__ctrl === 'gcontinue') continue;
            throw x;
          }
        }
      }
      if(st.init) await goExec(st.init, env, genv);
      let n = 0;
      for(;;){
        if(st.cond && !goTruth(await goEval(st.cond, env, genv))) return null;
        if(++n > 100000) throw {__panic:{msg:'for 循环超过 100000 次 (模拟限制)', line: st.line}};
        try{ await goExecBlock(st.body, env, genv); }
        catch(x){
          if(x && x.__ctrl === 'gbreak') return null;
          if(x && x.__ctrl === 'gcontinue'){ if(st.post) await goExec(st.post, env, genv); continue; }
          throw x;
        }
        if(st.post) await goExec(st.post, env, genv);
      }
    }
    case 'gforrange': {
      const it = await goEval(st.iter, env, genv);
      let seq;
      if(Array.isArray(it)) seq = it.map((v, i) => ({__tuple:[i, v]}));
      else if(typeof it === 'string') seq = it.split('').map((v, i) => ({__tuple:[i, v]}));
      else if(it && typeof it === 'object' && !it.__gofn && !it.__gopkg) seq = Object.keys(it).map(k => ({__tuple:[k, it[k]]}));
      else throw {__panic:{msg:'cannot range over ' + goTypeName(it), line: st.line}};
      for(const pair of seq){
        if(st.names.length === 1){ if(st.names[0] !== '_') goBind(env, st.names[0], pair.__tuple[st.hasDecl ? 0 : 0]); }
        if(st.names.length === 2){
          if(st.names[0] !== '_') goBind(env, st.names[0], pair.__tuple[0]);
          if(st.names[1] !== '_') goBind(env, st.names[1], pair.__tuple[1]);
        }
        try{ await goExecBlock(st.body, env, genv); }
        catch(x){
          if(x && x.__ctrl === 'gbreak') return null;
          if(x && x.__ctrl === 'gcontinue') continue;
          throw x;
        }
      }
      return null;
    }
    case 'gswitch': {
      const sv = st.sv ? await goEval(st.sv, env, genv) : {__noswitch: true};
      for(const c of st.cases){
        if(c.vals){
          for(const cv of c.vals){
            const v = await goEval(cv, env, genv);
            if(!st.sv || goEq(sv, v)){
              await goExecBlock(c.body, env, genv);
              return null;
            }
          }
        }
      }
      const def = st.cases.find(c => c.vals === null);
      if(def) await goExecBlock(def.body, env, genv);
      return null;
    }
    case 'greturn': {
      const vals = [];
      for(const v of st.vals) vals.push(await goEval(v, env, genv));
      throw {__ctrl:'greturn', v: vals.length === 1 ? vals[0] : (vals.length ? {__multi: vals} : null)};
    }
    case 'gbreak': throw {__ctrl:'gbreak'};
    case 'gcontinue': throw {__ctrl:'gcontinue'};
  }
  throw {__panic:{msg:'内部: 未知语句 ' + st.t, line: st.line}};
}
function goBind(env, name, v){ env[name] = v; }
function goIndexSet(obj, idx, v){
  if(Array.isArray(obj)){
    const i = idx < 0 ? obj.length + idx : idx;
    if(i < 0 || i >= obj.length) throw {__panic:{msg:'index out of range', line: GOLOC.line}};
    obj[i] = v; return;
  }
  if(obj && typeof obj === 'object'){ obj[String(idx)] = v; return; }
  throw {__panic:{msg:'cannot assign to ' + goTypeName(obj), line: GOLOC.line}};
}
async function goRun(prog, io){
  GOLOC.line = 1;
  S.pyDepth = 0;
  const genv = goNewEnv(null);
  for(const pkg of prog.imported || []) genv[pkg] = {__gopkg: pkg, __io: io};
  genv['len'] = (v) => {
    if(typeof v === 'string' || Array.isArray(v)) return v.length;
    if(v && typeof v === 'object') return Object.keys(v).length;
    throw {__panic:{msg:'invalid argument to len', line: GOLOC.line}};
  };
  genv['append'] = (arr, ...xs) => {
    if(!Array.isArray(arr)) throw {__panic:{msg:'append to non-slice', line: GOLOC.line}};
    return arr.concat(xs);
  };
  genv['make'] = (ty, n) => {
    if(/map/.test(ty)) return Object.create(null);
    if(/^\[\]/.test(ty)) return n ? new Array(n).fill(goZero(ty.replace(/^\[\]\w*/, 'int'))) : [];
    throw {__panic:{msg:'make 不支持类型 ' + ty, line: GOLOC.line}};
  };
  genv['cap'] = genv['len'];
  genv['panic'] = (m) => { throw {__panic:{msg: goStr(m), line: GOLOC.line}}; };
  genv['print'] = (...a) => { io.w(a.map(goStr).join('')); };
  genv['println'] = (...a) => { io.w(a.map(goStr).join(' ') + '\n'); };
  for(const st of prog.globals) await goExec(st, genv, genv);
  const main = prog.funcs.find(f => f.name === 'main');
  const mainEnv = goNewEnv(null);
  for(const f of prog.funcs) mainEnv[f.name] = {__gofn:{name: f.name, params: f.params, body: f.body, env: mainEnv, genv}};
  try{ await goCall(mainEnv['main'], []); }
  catch(x){
    if(x && x.__ctrl === 'greturn') return 0;
    throw x;
  }
  return 0;
}
