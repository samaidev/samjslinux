
/* ---------------- C++ 求值器 ---------------- */
function cppNewEnv(parent){ const e = Object.create(null); e.__parent = parent || null; return e; }
function cppGet(name, env, genv){
  let e = env;
  while(e){
    if(name in e) return e[name];
    e = e.__parent;
  }
  if(genv && name in genv) return genv[name];
  if(name.startsWith('std_')){
    if(name === 'std_npos') return -1;
    if(name === 'std_cout') throw {__cpperr:{msg:'std::cout 需配合 using namespace std 或直接用 cout', line: CPPLOC.line}};
    throw {__cpperr:{msg:'undefined: std::' + name.slice(4), line: CPPLOC.line}};
  }
  throw {__cpperr:{msg:"'" + name + "' was not declared in this scope", line: CPPLOC.line}};
}
function cppTypeName(v){
  if(typeof v === 'boolean') return 'bool';
  if(typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
  if(typeof v === 'string') return 'string';
  if(Array.isArray(v)) return 'vector';
  if(v && v.__cppfn) return 'function';
  return 'void';
}
function cppStr(v){
  if(typeof v === 'number'){
    if(v === true) return '1'; if(v === false) return '0';
    return String(v);
  }
  if(typeof v === 'boolean') return v ? '1' : '0';
  if(typeof v === 'string') return v;
  if(Array.isArray(v)) return '[' + v.map(cppStr).join(', ') + ']';
  if(v && v.__cppfn) return '<function ' + v.__cppfn.name + '>';
  if(v === null || v === undefined) return '';
  return String(v);
}
function cppTruth(v){ return !(v === false || v === 0 || v === '' || v === null || v === undefined); }
function cppEq(a, b){
  if(typeof a === 'boolean') a = a ? 1 : 0;
  if(typeof b === 'boolean') b = b ? 1 : 0;
  return a === b;
}
const CPPLOC = {line: 1};
function cppBinop(op, a, b){
  if(op === '+'){
    if(typeof a === 'string' || typeof b === 'string'){
      if(typeof a !== 'string' && typeof b !== 'string') throw {__cpperr:{msg:'invalid operands to binary +', line: CPPLOC.line}};
      return cppStr(a) + cppStr(b);
    }
    return a + b;
  }
  if(typeof a !== 'number' || typeof b !== 'number')
    throw {__cpperr:{msg:"invalid operands to binary " + op + " (" + cppTypeName(a) + " and " + cppTypeName(b) + ")", line: CPPLOC.line}};
  switch(op){
    case '-': return a - b;
    case '*': return a * b;
    case '/': if(b === 0) throw {__cpperr:{msg:'division by zero (运行期模拟错误)', line: CPPLOC.line}}; return a / b;
    case '%': if(b === 0) throw {__cpperr:{msg:'division by zero (运行期模拟错误)', line: CPPLOC.line}}; return Math.trunc(a) % Math.trunc(b);
  }
  throw {__cpperr:{msg:'未知运算符 ' + op, line: CPPLOC.line}};
}
function cppCmpOrder(op, a, b){
  if(typeof a === 'number' && typeof b === 'number' || typeof a === 'string' && typeof b === 'string'){
    switch(op){
      case '<': return a < b; case '>': return a > b;
      case '<=': return a <= b; case '>=': return a >= b;
    }
  }
  throw {__cpperr:{msg:'comparison between incompatible types (' + cppTypeName(a) + ' and ' + cppTypeName(b) + ')', line: CPPLOC.line}};
}
async function cppCall(fn, args){
  if(typeof fn === 'function') return await fn.apply(null, args);
  if(fn && fn.__cppfn){
    const f = fn.__cppfn;
    if(S.pyDepth++ > 150){ S.pyDepth--; throw {__cpperr:{msg:'调用深度超过模拟限制 (150 层)', line: CPPLOC.line}}; }
    try{
      const env = cppNewEnv(f.env);
      f.params.forEach((pm, i) => { env[pm.name] = args[i] !== undefined ? args[i] : cppZero(pm.ty); });
      if(args.length > f.params.length) throw {__cpperr:{msg:'too many arguments to function ' + f.name, line: CPPLOC.line}};
      try{
        await cppExecBlock(f.body, env, f.genv);
        return f.ty === 'void' ? null : 0;
      }catch(x){
        if(x && x.__ctrl === 'cret'){ return x.v; }
        throw x;
      }
    } finally { S.pyDepth--; }
  }
  throw {__cpperr:{msg:"'" + cppStr(fn) + "' cannot be used as a function", line: CPPLOC.line}};
}
function cppZero(ty){
  if(ty === 'string') return '';
  if(ty === 'vector') return [];
  if(ty === 'bool') return false;
  if(/double|float/.test(ty)) return 0;
  return 0;
}
async function cppEval(e, env, genv){
  switch(e.t){
    case 'cnum': return e.v;
    case 'cstr': return e.v;
    case 'cname': return cppGet(e.name, env, genv);
    case 'gname-cpp': return cppGet(e.name, env, genv);
    case 'cunary': {
      const op = e.op;
      if(op === '++' || op === '--'){
        // 前置自增
        if(e.e.t === 'cname'){
          const cur = cppGet(e.e.name, env, genv);
          const nv = op === '++' ? cur + 1 : cur - 1;
          cppSet(env, e.e.name, nv);
          return nv;
        }
        const obj = await cppEval(e.e, env, genv); // 仅支持简单变量
        return obj;
      }
      const v = await cppEval(e.e, env, genv);
      if(op === '-') return -v;
      if(op === '+') return v;
      if(op === '!') return !cppTruth(v);
      return v;
    }
    case 'cor': { const l = await cppEval(e.l, env, genv); return cppTruth(l) ? true : cppTruth(await cppEval(e.r, env, genv)); }
    case 'cand': { const l = await cppEval(e.l, env, genv); return !cppTruth(l) ? false : cppTruth(await cppEval(e.r, env, genv)); }
    case 'cnot': return !cppTruth(await cppEval(e.e, env, genv));
    case 'cbin': return cppBinop(e.op, await cppEval(e.l, env, genv), await cppEval(e.r, env, genv));
    case 'ccmp': {
      const a = await cppEval(e.l, env, genv), b = await cppEval(e.r, env, genv);
      switch(e.op){
        case '==': return cppEq(a, b);
        case '!=': return !cppEq(a, b);
        default: return cppCmpOrder(e.op, a, b);
      }
    }
    case 'ccall': {
      const fn = await cppEval(e.fn, env, genv);
      const args = [];
      for(const a of e.args) args.push(await cppEval(a, env, genv));
      return await cppCall(fn, args);
    }
    case 'cindex': {
      const obj = await cppEval(e.obj, env, genv);
      const idx = Math.trunc(await cppEval(e.idx, env, genv));
      if(!Array.isArray(obj) && typeof obj !== 'string')
        throw {__cpperr:{msg:'no match for operator[] (' + cppTypeName(obj) + ')', line: CPPLOC.line}};
      const i = idx < 0 ? obj.length + idx : idx;
      if(i < 0 || i >= obj.length)
        throw {__cpperr:{msg:'vector::_M_range_check / index out of range (idx=' + idx + ')', line: CPPLOC.line}};
      return obj[i];
    }
    case 'cmeth': return await cppMethod(e, env, genv);
    case 'cpostinc': {
      const t = e.e;
      if(t.t === 'cname'){
        const cur = cppGet(t.name, env, genv);
        cppSet(env, t.name, e.op === '++' ? cur + 1 : cur - 1);
        return cur;
      }
      if(t.t === 'cindex'){
        const obj = await cppEval(t.obj, env, genv);
        const idx = Math.trunc(await cppEval(t.idx, env, genv));
        const cur = obj[idx];
        obj[idx] = e.op === '++' ? cur + 1 : cur - 1;
        return cur;
      }
      throw {__cpperr:{msg:'++/-- 目标无效', line: CPPLOC.line}};
    }
  }
  throw {__cpperr:{msg:'内部: 未知表达式 ' + e.t, line: CPPLOC.line}};
}
function cppSet(env, name, v){ env[name] = v; }
async function cppMethod(e, env, genv){
  const obj = await cppEval(e.obj, env, genv);
  const name = e.name;
  if(Array.isArray(obj)){
    const m = {
      push_back: x => { obj.push(x); return null; },
      pop_back: () => { if(!obj.length) throw {__cpperr:{msg:'pop_back on empty vector', line: CPPLOC.line}}; return obj.pop(); },
      size: () => obj.length,
      length: () => obj.length,
      empty: () => obj.length === 0,
      clear: () => { obj.length = 0; return null; },
      back: () => obj[obj.length-1],
      front: () => obj[0],
      at: i => { const j = Math.trunc(i); if(j < 0 || j >= obj.length) throw {__cpperr:{msg:'vector::at out of range', line: CPPLOC.line}}; return obj[j]; }
    };
    if(name in m) return m[name];
    throw {__cpperr:{msg:"'class std::vector' has no member named '" + name + "'", line: CPPLOC.line}};
  }
  if(typeof obj === 'string'){
    const m = {
      size: () => obj.length, length: () => obj.length,
      empty: () => obj.length === 0,
      substr: (a, b) => { const s = a < 0 ? obj.length + a : a; return b === undefined ? obj.slice(s) : obj.slice(s, s + b); },
      find: (s) => { const i = obj.indexOf(s); return i < 0 ? -1 : i; },
      c_str: () => obj,
      push_back: c => { return obj + cppStr(c); } // 注意: 模拟中字符串不可变, 仅作提示
    };
    if(name in m) return m[name];
    if(name === 'append') return (s) => obj + s;
    throw {__cpperr:{msg:"'class std::string' has no member named '" + name + "'", line: CPPLOC.line}};
  }
  throw {__cpperr:{msg:'请求的类型不是类/结构体 (.' + name + ')', line: CPPLOC.line}};
}
async function cppExecBlock(body, env, genv){
  for(const st of body){
    CPPLOC.line = st.line || CPPLOC.line;
    await cppExec(st, env, genv);
  }
}
async function cppExec(st, env, genv){
  switch(st.t){
    case 'cdecl': {
      for(const d of st.decls){
        if(nameInEnv(env, d.name)) throw {__cpperr:{msg:"'" + d.name + "' 声明冲突 (重复声明)", line: st.line}};
        let v;
        if(d.e){
          if(d.e.t === 'clist'){
            v = [];
            for(const it of d.e.items) v.push(await cppEval(it, env, genv));
          } else if(d.e.t === 'cvecn'){
            const n = Math.trunc(await cppEval(d.e.n, env, genv));
            v = new Array(Math.max(0, n)).fill(cppZero(st.ty === 'vector' ? 'double' : st.ty));
          } else v = await cppEval(d.e, env, genv);
        } else v = cppZero(st.ty);
        cppSet(env, d.name, v);
      }
      return null;
    }
    case 'cassign': {
      let v;
      if(st.e.t === 'clist'){
        v = [];
        for(const it of st.e.items) v.push(await cppEval(it, env, genv));
      } else v = await cppEval(st.e, env, genv);
      if(!nameInEnv(env, st.name) && !(genv && st.name in genv))
        throw {__cpperr:{msg:"'" + st.name + "' was not declared in this scope", line: st.line}};
      if(st.op === '='){ cppSet(env, st.name, v); return null; }
      cppSet(env, st.name, cppBinop(st.op[0], cppGet(st.name, env, genv), v));
      return null;
    }
    case 'cassignIdx': {
      const obj = await cppEval(st.target, env, genv);
      let idx = null;
      if(st.target.t === 'cindex') idx = Math.trunc(await cppEval(st.target.idx, env, genv));
      const v = await cppEval(st.e, env, genv);
      if(Array.isArray(obj)){
        if(idx === null) throw {__cpperr:{msg:'无法对该表达式赋值', line: st.line}};
        if(idx < 0 || idx >= obj.length) throw {__cpperr:{msg:'vector index out of range', line: st.line}};
        obj[idx] = st.op === '=' ? v : cppBinop(st.op[0], obj[idx], v);
        return null;
      }
      if(st.target.t === 'cname'){
        if(!nameInEnv(env, st.target.name) && !(genv && st.target.name in genv))
          throw {__cpperr:{msg:"'" + st.target.name + "' was not declared in this scope", line: st.line}};
        cppSet(env, st.target.name, st.op === '=' ? v : cppBinop(st.op[0], cppGet(st.target.name, env, genv), v));
        return null;
      }
      throw {__cpperr:{msg:'无法对该目标赋值', line: st.line}};
    }
    case 'cinc': {
      const target = st.e;
      if(target.t === 'cname'){
        const cur = cppGet(target.name, env, genv);
        const nv = st.op === '++' ? cur + 1 : cur - 1;
        cppSet(env, target.name, nv);
        return st.pre ? nv : cur;
      }
      if(target.t === 'cindex'){
        const obj = await cppEval(target.obj, env, genv);
        const idx = Math.trunc(await cppEval(target.idx, env, genv));
        if(!Array.isArray(obj) || idx < 0 || idx >= obj.length) throw {__cpperr:{msg:'index out of range', line: st.line}};
        const cur = obj[idx];
        obj[idx] = st.op === '++' ? cur + 1 : cur - 1;
        return st.pre ? obj[idx] : cur;
      }
      throw {__cpperr:{msg:'++/-- 目标无效', line: st.line}};
    }
    case 'cexpr': await cppEval(st.e, env, genv); return null;
    case 'cout': {
      for(const a of st.args){
        const v = await cppEval(a, env, genv);
        (st.stream === 'cerr' ? io_e(genv) : io_w(genv))(cppStr(v));
      }
      return null;
    }
    case 'cin': {
      for(const tgt of st.targets){
        if(tgt.t !== 'cname') throw {__cpperr:{msg:'cin >> 目标必须是变量', line: st.line}};
        if(!nameInEnv(env, tgt.name) && !(genv && tgt.name in genv))
          throw {__cpperr:{msg:"'" + tgt.name + "' was not declared in this scope", line: st.line}};
        const tok = await cppReadToken(genv);
        const decl = genv.__decls && genv.__decls[tgt.name];
        const ty = decl || 'int';
        if(ty === 'string') cppSet(env, tgt.name, tok);
        else {
          const n = Number(tok);
          if(isNaN(n)) throw {__cpperr:{msg:'cin 输入无法解析为数值: ' + tok, line: st.line}};
          cppSet(env, tgt.name, n);
        }
      }
      return null;
    }
    case 'cif': {
      if(cppTruth(await cppEval(st.cond, env, genv))) await cppExecBlock(st.body, env, genv);
      else if(st.orelse) await cppExecBlock(st.orelse, env, genv);
      return null;
    }
    case 'cwhile': {
      let n = 0;
      while(cppTruth(await cppEval(st.cond, env, genv))){
        if(++n > 100000) throw {__cpperr:{msg:'while 循环超过 100000 次 (模拟限制)', line: st.line}};
        try{ await cppExecBlock(st.body, env, genv); }
        catch(x){
          if(x && x.__ctrl === 'break') return null;
          if(x && x.__ctrl === 'continue') continue;
          throw x;
        }
      }
      return null;
    }
    case 'cfor': {
      if(st.init) await cppExec(st.init, env, genv);
      let n = 0;
      for(;;){
        if(st.cond && !cppTruth(await cppEval(st.cond, env, genv))) return null;
        if(++n > 100000) throw {__cpperr:{msg:'for 循环超过 100000 次 (模拟限制)', line: st.line}};
        try{ await cppExecBlock(st.body, env, genv); }
        catch(x){
          if(x && x.__ctrl === 'break') return null;
          if(x && x.__ctrl === 'continue'){ if(st.post) await cppExec(st.post, env, genv); continue; }
          throw x;
        }
        if(st.post) await cppExec(st.post, env, genv);
      }
    }
    case 'crange': {
      const it = await cppEval(st.iter, env, genv);
      const seq = Array.isArray(it) ? it.slice() : (typeof it === 'string' ? it.split('') : null);
      if(!seq) throw {__cpperr:{msg:'range-for 需要 vector 或 string', line: st.line}};
      for(const item of seq){
        cppSet(env, st.vname, item);
        try{ await cppExecBlock(st.body, env, genv); }
        catch(x){
          if(x && x.__ctrl === 'break') return null;
          if(x && x.__ctrl === 'continue') continue;
          throw x;
        }
      }
      return null;
    }
    case 'cret': throw {__ctrl:'cret', v: st.e ? await cppEval(st.e, env, genv) : null};
  }
  throw {__cpperr:{msg:'内部: 未知语句 ' + st.t, line: st.line}};
}
function io_w(genv){ return genv.__io ? genv.__io.w : (s => Term.write(s)); }
function io_e(genv){ return genv.__io ? genv.__io.e : (s => Term.write(s)); }
async function cppReadToken(genv){
  const rd = genv.__input;
  if(!rd || !rd.queue.length){
    const line = await rd.readLine();
    rd.queue = String(line === undefined ? '' : line).trim().split(/\s+/).filter(Boolean);
    if(!rd.queue.length) throw {__cpperr:{msg:'cin 输入流已结束 (EOF)', line: CPPLOC.line}};
  }
  return rd.queue.shift();
}
function nameInEnv(env, name){
  let e = env;
  while(e){ if(name in e) return true; e = e.__parent; }
  return false;
}
async function cppRun(prog, io){
  CPPLOC.line = 1;
  S.pyDepth = 0;
  const genv = cppNewEnv(null);
  genv.__io = io;
  genv.__input = {queue: [], readLine: readStdin};
  genv.__decls = {};
  const F = {
    to_string: v => cppStr(typeof v === 'number' ? (Number.isInteger(v) ? v : v) : v),
    stoi: s => { const n = parseInt(cppStr(s), 10); if(isNaN(n)) throw {__cpperr:{msg:'stoi: invalid argument', line: CPPLOC.line}}; return n; },
    stod: s => { const n = Number(cppStr(s)); if(isNaN(n)) throw {__cpperr:{msg:'stod: invalid argument', line: CPPLOC.line}}; return n; },
    sqrt: Math.sqrt, pow: Math.pow, abs: Math.abs, fabs: Math.abs, floor: Math.floor, ceil: Math.ceil,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log, exp: Math.exp,
    max: (a, b) => cppCmpOrder('>', a, b) ? a : b,
    min: (a, b) => cppCmpOrder('<', a, b) ? a : b,
    rand: () => Math.floor(Math.random() * 32768),
    srand: () => null,
    strlen: s => s.length,
    getline: async () => await readStdin()
  };
  for(const k of Object.keys(F)) genv[k] = F[k];
  genv['string'] = '<type>'; genv['vector'] = '<type>';
  const fnEnv = cppNewEnv(null);
  for(const f of prog.funcs){
    fnEnv[f.name] = {__cppfn:{name: f.name, params: f.params, body: f.body, env: fnEnv, genv, ty: f.ty}};
    genv.__decls[f.name] = 'function';
  }
  for(const f of prog.funcs) if(f.name !== 'main') genv.__decls[f.name] = 'function';
  for(const f of prog.funcs) if(f.params) for(const pm of f.params) genv.__decls[pm.name] = pm.ty;
  const main = fnEnv['main'];
  try{
    const rv = await cppCall(main, []);
    return typeof rv === 'number' ? Math.trunc(rv) : 0;
  }catch(x){
    if(x && x.__ctrl === 'cret') return 0;
    throw x;
  }
}

/* ---------------- go / g++ / gcc 命令 (真实优先, 离线回退) ---------------- */
def('go', 'Go 真实编译 (官方服务): go run FILE.go | go build FILE.go | go version', async (a, io) => {
  if(!a.length || a[0] === 'help'){
    io.w('用法: go run FILE.go — 官方编译服务真实运行 · go build FILE.go — 编译检查并生成 ./ 产物 · go version\n');
    return 0;
  }
  if(a[0] === 'version'){ io.w('go version go1.23 (官方编译服务 play.golang.org · 真实) linux/amd64\n'); return 0; }
  if(a[0] === 'env'){ io.w('GOOS="linux"\nGOARCH="amd64"\nGOVERSION="go1.23 (官方编译服务)"\n'); return 0; }
  if(a[0] === 'run' || a[0] === 'build'){
    const f = a.find(x => x.endsWith('.go'));
    if(!f){ io.e('go: 没有找到 .go 文件参数\n'); return 2; }
    const src = FS.read(f, S.cwd);
    if(src === null){ io.e('go: ' + f + ': 没有那个文件或目录\n'); return 2; }
    const base = FS.norm(f, S.cwd).split('/').pop();
    const srcAbs = FS.norm(f, S.cwd);
    if(a[0] === 'build'){
      const r = await Runtimes.run('gocheck', {code: src});
      if(!r.fallback){
        if(r.stopped) return 130;
        if(!r.ok) return 1;
        const oIdx = a.indexOf('-o');
        const out = oIdx >= 0 ? (a[oIdx + 1] || 'a.out') : base.replace(/\.go$/, '');
        FS.writeExec(out, 'goreal', srcAbs, S.cwd);
        io.w(A.gray + '(编译检查通过 · 产物 ' + out + ' 由官方服务真实执行)' + A.R + '\n');
        return 0;
      }
      io.e(A.gray + '[真实编译服务不可用 (' + r.reason + ') — 回退内置模拟检查]' + A.R + '\n');
      let prog;
      try{ prog = goParse(src); }
      catch(e){
        if(e && e.__goerr){
          io.e('# command-line-arguments\n' + base + ':' + e.__goerr.line + ':' + e.__goerr.col + ': ' + e.__goerr.msg + '\n');
          return 1;
        }
        io.e('go: 内部错误: ' + (e && e.message || e) + '\n');
        return 1;
      }
      const oIdx = a.indexOf('-o');
      const out = oIdx >= 0 ? (a[oIdx + 1] || 'a.out') : base.replace(/\.go$/, '');
      FS.writeExec(out, 'go', srcAbs, S.cwd);
      return 0;
    }
    const r = await Runtimes.run('go', {code: src});
    if(!r.fallback) return r.stopped ? 130 : (r.ok ? 0 : 1);
    io.e(A.gray + '[真实 Go 编译服务不可用 (' + r.reason + ') — 已回退内置模拟解释器 (常用语法子集)]' + A.R + '\n');
    let prog;
    try{ prog = goParse(src); }
    catch(e){
      if(e && e.__goerr){
        io.e('# command-line-arguments\n' + base + ':' + e.__goerr.line + ':' + e.__goerr.col + ': ' + e.__goerr.msg + '\n');
        return 1;
      }
      io.e('go: 内部错误: ' + (e && e.message || e) + '\n');
      return 1;
    }
    try{ await goRun(prog, io); return 0; }
    catch(x){
      if(x && x.__panic){
        io.e('panic: ' + x.__panic.msg + '\n\ngoroutine 1 [running]:\nmain.main()\n\t' + srcAbs + ':' + (x.__panic.line || 1) + ' +0x1a\n');
        return 2;
      }
      io.e('go: 内部错误: ' + (x && x.message || x) + '\n');
      return 1;
    }
  }
  io.e('go: 未知子命令 "' + a[0] + '" (支持: run / build / version / env)\n');
  return 2;
});
async function cppBuildCmd(a, io){
  if(a[0] === '--version' || a[0] === '-v'){
    io.w('g++ 13.2.0 (真实编译 · godbolt.org 执行服务) — 完整 C++20: STL/模板/类/异常\n离线回退: 内置子集编译器 (常用语法)\n');
    return 0;
  }
  const src = a.find(x => /\.(cpp|cc|cxx|c)$/i.test(x));
  if(!src){ io.e('g++: fatal error: 没有输入文件\ncompilation terminated.\n'); return 1; }
  const srcText = FS.read(src, S.cwd);
  if(srcText === null){
    io.e('g++: error: ' + src + ': 没有那个文件或目录\ncompilation terminated.\n');
    return 1;
  }
  const r = await Runtimes.run('cppcheck', {code: srcText, fileName: FS.norm(src, S.cwd).split('/').pop()});
  if(!r.fallback){
    if(r.stopped) return 130;
    if(!r.ok) return 1;
    const oIdx = a.indexOf('-o');
    const out = oIdx >= 0 ? (a[oIdx + 1] || 'a.out') : 'a.out';
    FS.writeExec(out, 'cppreal', FS.norm(src, S.cwd), S.cwd);
    io.w(A.gray + '(真实 g++ 编译通过 · ./ ' + out + ' 真实执行)' + A.R + '\n');
    return 0;
  }
  io.e(A.gray + '[真实 g++ 服务不可用 (' + r.reason + ') — 回退内置模拟编译]' + A.R + '\n');
  const oIdx2 = a.indexOf('-o');
  const out2 = oIdx2 >= 0 ? (a[oIdx2 + 1] || 'a.out') : 'a.out';
  FS.writeExec(out2, 'cpp', FS.norm(src, S.cwd), S.cwd);
  return 0;
}
def('g++', '真实编译 C++ (godbolt g++): g++ FILE.cpp -o NAME 然后 ./NAME', async (a, io) => cppBuildCmd(a, io));
def('gcc', '真实编译 C (按 C++20 处理): gcc FILE.c -o NAME', async (a, io) => cppBuildCmd(a, io));
