/* rust_fix4: 恢复 rust3 同步执行镜像 (execSync/evalSync/invokeMethodSync/assignSync/evalMacroSync) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/scripts/samjs3/rust3.js';
let s = fs.readFileSync(P, 'utf8');
const anchor = '/* 关联函数: Type::new / String::from / Vec::from */';
if(!s.includes(anchor)){ console.log('MISS anchor'); process.exit(1); }

const SYNC = `/* ================= 同步执行镜像 (内建回调需要) ================= */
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
      if(e.name.includes('::')) return {__rspath: e.name};
      throw new PanicSig('未定义的标识符: ' + e.name);
    }
    case 'un': {
      if(e.op === '-') return -U.derefVal(this.evalSync(e.e, env));
      if(e.op === '!') return !U.truthy(U.derefVal(this.evalSync(e.e, env)));
      if(e.op === '*'){ const t = this.evalSync(e.e, env); if(t && t.__rsref) return t.get(); return U.derefVal(t); }
      if(e.op === '&') return this.evalSync(e.e, env);
      return undefined;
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
      const i = Math.trunc(U.derefVal(this.evalSync(e.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){
        if(i < 0 || i >= U.arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + U.arrLen(x) + ' but the index is ' + i);
        return U.arrGet(x, i);
      }
      if(x && x.__rsmap){ const k = this.mapKey(i); return x.m.has(k) ? x.m.get(k) : null; }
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
  const recv = U.derefVal(x);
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
      if(recv.enum === 'Option') return recv.variant === 'Some' ? recv.data[0] : (() => { throw new PanicSig('called \`Option::unwrap()\` on a \`None\` value'); })();
      if(recv.enum === 'Result') return recv.variant === 'Ok' ? recv.data[0] : (() => { throw new PanicSig('called \`Result::unwrap()\` on an \`Err\` value: ' + this.strOf(recv.data[0])); })();
    }
    return recv;
  }
  throw new PanicSig('类型 ' + rtype + ' 没有方法 ' + name);
};
RustInterp.prototype.assignSync = function(lhs, val, env){
  if(lhs.t === 'ident'){
    const cur = env.lookup(lhs.name);
    if(cur && cur.__rsref){ cur.set(val); return; }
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
    this.out(s + (name === 'println' ? '\\n' : ''));
    return null;
  }
  if(name === 'format' || name === 'writeln' || name === 'write'){
    if(args.length && args[0] && args[0].t === 'str'){
      const vals = [];
      for(let i = 1; i < args.length; i++) vals.push(U.derefVal(this.evalSync(args[i], env)));
      return this.formatStr(args[0].v, vals) + (name === 'writeln' ? '\\n' : '');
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
`;

s = s.replace(anchor, SYNC + '\n' + anchor);
fs.writeFileSync(P, s);
console.log('ok sync-mirror');
