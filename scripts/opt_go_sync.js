/* opt_go_sync.js — go.js 性能二轮: 同步函数调用快速路径
 * 画像: execA 27% + callFunc 13% + evalCall 5.5% + GC 11.5% = 调用链 async 开销
 * 方案: ① runTop 后不动点分析 __sync 函数 (无阻塞且调用闭合)
 *      ② evS 支持 'call' (B 内建直调 + __sync 用户函数 callFuncS 同步执行)
 *      ③ 语句静态门控 v2 允许 ident 调用 (名字未被遮蔽/赋值)
 * 安全性: 调用点先解析被调对象再执行 (GSLOW 零副作用); 名字遮蔽防线 = 全程序绑定名收集 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.split(from).join(to);
  n++;
  console.log('ok', tag);
}

/* ── 1. 分析器 v2: 调用感知 ── */
rep(`function gSyncable(e){`,
`const G_SYNC_BUILTINS = new Set(['make','new','append','len','cap','delete','close','panic','recover','copy','print','println','error','nil','min','max','complex','real','imag']);
function gSyncable2(e, iv, bound){
  switch(e.t){
    case 'call': {
      if(e.f.t !== 'ident') return false;         // sel/方法/间接调用 → 异步路径
      const nm = e.f.name;
      if(bound && bound.has(nm)) return false;    // 名字被局部绑定 → 运行期对象不可静态信任
      if(G_SYNC_BUILTINS.has(nm)) return (e.args || []).every((x) => gSyncable2(x, iv, bound));
      const fd = iv && iv.funcs ? iv.funcs.get(nm) : null;
      if(fd && fd.__gfunc && fd.__syncGuess) return (e.args || []).every((x) => gSyncable2(x, iv, bound));
      return false;
    }
    case 'func lit': return true;
    default: return gSyncable(e, iv, bound);
  }
}
/* 收集函数体内绑定的名字 (参数/短声明/var/赋值目标/for与if init/函数字面量参数) — 遮蔽防线 */
function gCollectBound(body, out){
  const walkStmt = (st) => {
    if(!st || typeof st !== 'object') return;
    switch(st.t){
      case 'block': for(const x of st.body) walkStmt(x); return;
      case 'expr': {
        const ex = st.expr || st.e;
        walkExpr(ex); return;
      }
      case 'decl':
      case 'shortvar': {
        const lh = st.lhs || (st.specs ? st.specs.flatMap((sp) => sp.names) : null);
        if(lh) for(const l of lh){ if(typeof l === 'string') out.add(l); else if(l && l.t === 'ident') out.add(l.name); }
        const rh = st.rhs || (st.specs ? st.specs.flatMap((sp) => sp.values || []) : null);
        if(rh) for(const r of rh) walkExpr(r);
        return;
      }
      case 'assign': {
        for(const l of st.lhs || []) if(l && l.t === 'ident') out.add(l.name);
        for(const r of st.rhs || []) walkExpr(r);
        return;
      }
      case 'incdec': if(st.e && st.e.t === 'ident') out.add(st.e.name); return;
      case 'if': { if(st.init) walkStmt(st.init); walkExpr(st.cond); for(const x of st.then || []) walkStmt(x); for(const x of st.els || []) walkStmt(x); return; }
      case 'for': { if(st.init) walkStmt(st.init); if(st.cond) walkExpr(st.cond); if(st.post) walkStmt(st.post); for(const x of st.body || []) walkStmt(x); return; }
      case 'range': { for(const l of st.vars || []) if(l && l.t === 'ident') out.add(l.name); walkExpr(st.iter); for(const x of st.body || []) walkStmt(x); return; }
      case 'return': for(const r of st.exprs || []) walkExpr(r); return;
      case 'func': {
        for(const p of st.params || []) out.add(p.name);
        for(const x of st.body || []) walkStmt(x);
        return;
      }
      default: return;
    }
  };
  const walkExpr = (e) => {
    if(!e || typeof e !== 'object') return;
    if(e.t === 'func lit'){ for(const p of e.params || []) out.add(p.name); for(const x of e.body || []) walkStmt(x); return; }
    gSyncWalkChildren(e, walkExpr);
  };
  for(const st of body || []) walkStmt(st);
}
function gSyncWalkChildren(e, walkExpr){
  for(const k of ['l', 'r', 'e', 'x', 'i', 'low', 'high']){
    const c = e[k];
    if(c && typeof c === 'object' && c.t) walkExpr(c);
  }
  if(Array.isArray(e.args)) for(const a of e.args) walkExpr(a);
  if(Array.isArray(e.items)) for(const it of e.items){ if(it && it.v) walkExpr(it.v); if(it && it.keyExpr) walkExpr(it.keyExpr); }
}
function gSyncable(e){`, '1.analyzer-v2');

/* ── 2. gStmtSyncable v2: expr/assign/shortvar 走 gSyncable2, 复合递归带 iv/bound ── */
rep(`function gStmtSyncable(st){
  switch(st.t){
    case 'empty': case 'break': case 'continue': return true;
    case 'expr': return (Array.isArray(st.e) ? st.e : [st.e]).every(gSyncable);`,
`function gStmtSyncable(st, iv, bound){
  switch(st.t){
    case 'empty': case 'break': case 'continue': return true;
    case 'expr': return (Array.isArray(st.e) ? st.e : [st.e]).every((x) => gSyncable2(x, iv, bound));`, '2a.stmt-expr');
rep(`    case 'assign':
      /* 与 exS 严格同形: 仅 [1-2 index-double] 与 [1-1 非chan] */
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length === 1 && st.lhs.length === 1) return !(st.rhs[0].t === 'un' && st.rhs[0].op === '<-') && gSyncable(st.rhs[0]) && gSyncable(st.lhs[0]);
      return false;`,
`    case 'assign':
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable2(st.rhs[0].x, iv, bound) && gSyncable2(st.rhs[0].i, iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'call') return gSyncable2(st.rhs[0], iv, bound);   // v, ok := f()
      if(st.rhs.length === 1 && st.lhs.length === 1) return !(st.rhs[0].t === 'un' && st.rhs[0].op === '<-') && gSyncable2(st.rhs[0], iv, bound) && gSyncable2(st.lhs[0], iv, bound);
      if(st.rhs.length > 1 && st.rhs.length === st.lhs.length) return st.rhs.every((x) => gSyncable2(x, iv, bound));   // a, b = f(), g()
      return false;`, '2b.stmt-assign');
rep(`    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length === 1 && st.lhs.length === 1) return gSyncable(st.rhs[0]);
      return false;
    case 'if': return (!st.init || gStmtSyncable(st.init)) && gSyncable(st.cond) && st.then.every(gStmtSyncable) && (!st.els || st.els.every(gStmtSyncable));
    case 'for':
      if(st.cond === null && st.body.length === 0) return false;   // 死循环留给异步路径 (看门狗可观测)
      return (!st.init || gStmtSyncable(st.init)) && (st.cond === null || gSyncable(st.cond)) && (!st.post || gStmtSyncable(st.post)) && st.body.every(gStmtSyncable);
    case 'block': return st.body.every(gStmtSyncable);
    case 'return': return false;   // throw 穿越 async 边界代价高于收益, 留异步`,
`    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable2(st.rhs[0].x, iv, bound) && gSyncable2(st.rhs[0].i, iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'call') return gSyncable2(st.rhs[0], iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 1) return gSyncable2(st.rhs[0], iv, bound);
      if(st.rhs.length > 1 && st.rhs.length === st.lhs.length) return st.rhs.every((x) => gSyncable2(x, iv, bound));
      return false;
    case 'if': return (!st.init || gStmtSyncable(st.init, iv, bound)) && gSyncable2(st.cond, iv, bound) && st.then.every((x) => gStmtSyncable(x, iv, bound)) && (!st.els || st.els.every((x) => gStmtSyncable(x, iv, bound)));
    case 'for':
      if(st.cond === null && st.body.length === 0) return false;   // 死循环留给异步路径 (看门狗可观测)
      return (!st.init || gStmtSyncable(st.init, iv, bound)) && (st.cond === null || gSyncable2(st.cond, iv, bound)) && (!st.post || gStmtSyncable(st.post, iv, bound)) && st.body.every((x) => gStmtSyncable(x, iv, bound));
    case 'block': return st.body.every((x) => gStmtSyncable(x, iv, bound));
    case 'return': return bound !== null && st.exprs.every((x) => gSyncable2(x, iv, bound));   // 顶层留异步; __sync 体内 exprs 须全同步`, '2c.stmt-rest');

/* exS 需支持多值 RHS (a, b = f(), g()) 与 1-多 call — 扩展 assign/shortvar 同步执行器 */
rep(`      case 'assign': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){`,
`      case 'assign': {
        if(st.rhs.length === st.lhs.length && st.rhs.length > 1){
          // 多值并行赋值: 先全部求值再逐个赋值 (Go 语义)
          const vals = [];
          for(const r of st.rhs){ const v = this.evS(r, env); if(v === GSLOW) return GSLOW; vals.push(v); }
          for(let i = 0; i < st.lhs.length; i++){
            const rv = this.assignToS(st.lhs[i], vals[i] !== undefined ? vals[i] : null, env);
            if(rv === GSLOW) return GSLOW;
          }
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length > 1 && st.rhs[0].t === 'call'){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const parts = v && v.__gtuple ? v.a : (v === null ? [null] : [v]);
          for(let i = 0; i < st.lhs.length; i++){
            const rv = this.assignToS(st.lhs[i], parts[i] !== undefined ? parts[i] : null, env);
            if(rv === GSLOW) return GSLOW;
          }
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){`, '3a.exs-multiassign');
rep(`      case 'shortvar': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){`,
`      case 'shortvar': {
        if(st.rhs.length === 1 && st.lhs.length > 1 && st.rhs[0].t === 'call'){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const parts = v && v.__gtuple ? v.a : [v];
          this.bindNames(st.lhs, parts, env);
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){`, '3b.exs-multishortvar');

/* ── 4. evS: 'call' 同步快速路径 ── */
rep(`    case 'func lit':
      return new GFuncVal({name: '<closure>', params: e.params, results: e.results, body: e.body, env, iv: this});
    case 'complit': {`,
`    case 'func lit':
      return new GFuncVal({name: '<closure>', params: e.params, results: e.results, body: e.body, env, iv: this});
    case 'call': {
      // 同步调用快速路径: B 内建直调(非 Promise) / __sync 用户函数 callFuncS
      if(e.f.t === 'ident'){
        const c = env.cell(e.f.name);
        if(c){
          const f = c.v;
          if(f && f.__gfunc && f.__sync){
            const args = [];
            for(const a of e.args || []){ const v = this.evS(a, env); if(v === GSLOW) return GSLOW; args.push(v); }
            return this.callFuncS(f, args);
          }
          if(f && f.__gnative && G_SYNC_BUILTINS.has(e.f.name)){
            const args = [];
            for(const a of e.args || []){ const v = this.evS(a, env); if(v === GSLOW) return GSLOW; args.push(v); }
            const rv = f.fn(args);
            return (rv && typeof rv.then === 'function') ? GSLOW : rv;
          }
        }
      }
      return GSLOW;
    }
    case 'complit': {`, '4.evs-call');

/* ── 5. callFuncS + computeSyncFuncs (原型方法, 插在 execA 前) ── */
rep(`  async execA(st, env){
    this._ticks = (this._ticks || 0) + 1;`,
`  /* 同步函数执行器: 仅 __sync 函数 (分析保证无 defer/阻塞/未覆盖语句) */
  callFuncS(f, args){
    const env = new GEnv(f.env);
    let ai = 0;
    for(const pp of f.params || []){
      if(pp.type && pp.type.t === 'variadic'){ env.declare(pp.name || 'args', args.slice(ai)); ai = args.length; continue; }
      env.declare(pp.name || ('a' + ai), ai < args.length ? args[ai] : this.zeroValue(pp.type));
      ai++;
    }
    if(f.recvName !== undefined && f.recvName !== null) env.declare(f.recvName, f.recvVal);
    try {
      for(const st of f.body || []){
        const r = this.exS(st, env);
        if(r === GSLOW) throw new GPanic(null, '内部错误: __sync 函数体内语句意外回退 (' + st.t + ')');
      }
      return null;
    } catch(e){
      if(e instanceof GReturn) return e.vals.length === 0 ? null : e.vals.length === 1 ? e.vals[0] : new GTuple(e.vals);
      throw e;
    }
  }
  /* 不动点标记无阻塞函数: 乐观初值 true, 迭代至收敛 (≤8 轮) */
  computeSyncFuncs(){
    const fset = [];
    for(const [, f] of this.funcs){ if(f && f.__gfunc) fset.push(f); }
    for(const [, mm] of this.methods){ for(const [, f] of mm){ if(f && f.__gfunc) fset.push(f); } }
    for(const f of fset) f.__syncGuess = true;
    for(let round = 0; round < 8; round++){
      let changed = false;
      for(const f of fset){
        const bound = new Set();
        for(const p of f.params || []) if(p.name) bound.add(p.name);
        if(f.recvName) bound.add(f.recvName);
        gCollectBound(f.body, bound);
        const ok = (f.body || []).every((st) => gStmtSyncable(st, this, bound));
        if(ok !== f.__syncGuess){ f.__syncGuess = ok; changed = true; }
      }
      if(!changed) break;
    }
    for(const f of fset) f.__sync = f.__syncGuess;
  }
  async execA(st, env){
    this._ticks = (this._ticks || 0) + 1;`, '5.callfuncs-fixpoint');

/* ── 6. exec 包装器: 分析器传 this ── */
rep(`    if(st.__sy === undefined) st.__sy = gStmtSyncable(st);`,
`    if(st.__sy === undefined) st.__sy = gStmtSyncable(st, this, null);`, '6.exec-bridge');

/* ── 7. runTop: decls 后计算 ── */
rep(`      const main = this.funcs.get('main');
      if(!main) return {ok: false, code: 1, error: '# command-line-arguments\\n./main.go: undefined: main\\n'};`,
`      this.computeSyncFuncs();   // 同步函数快速路径标记 (不动点)
      const main = this.funcs.get('main');
      if(!main) return {ok: false, code: 1, error: '# command-line-arguments\\n./main.go: undefined: main\\n'};`, '7.runtop-hook');

fs.writeFileSync(P, s);
console.log('go.js 同步调用快速路径完成:', n, '处');
