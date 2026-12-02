#!/usr/bin/env node
/* cpp_patch10: 真实仓 4 缺口根因修复
 * 1. evalCall 下标/成员实参分支: 指针参数 ref 链彻底解包 → std::swap(arr[i], arr[j]) 可写 (heap_sort/pancake_sort)
 * 2. parseType 限定名: std:: 前缀归一 + 用户命名空间模板类 graph::Graph<int> (breadth_first_search)
 * 3. parseTemplate: 非类型模板参数记录 {name, nonType} + std:: 资格前缀剥离
 * 4. callFunc/callValue: NTTP 推导绑定 (从 std::array 实参维度反推 N/M) (kruskal)
 * 5. evalBraceContainer: 嵌套 std::array 平铺花括号按行分块 + constructContainer('array') NTTP 预填
 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  if(src.includes(to.split('\n')[0]) && src.includes(to)){ console.log('SKIP(已应用)', tag); return; }
  src = src.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* ---- 1a. evalCall index-arg ref 链解包 ---- */
rep(`      if(a.t === 'index'){
        // 下标左值 → 引用 (swap(v[i], v[j]) 等)
        const x = derefRef(await this.eval(a.x, env));
        const rawKey = await this.eval(a.i, env);
        const i = x && x.__cppmap ? rawKey : this.toInt(rawKey);
        if(Array.isArray(x)){ args.push(new CppRef(() => x[i], (nv) => { x[i] = nv; })); continue; }`,
`      if(a.t === 'index'){
        // 下标左值 → 引用 (swap(v[i], v[j]) 等); 指针参数 ref 链(arr→ref→容器)先彻底解包
        let x = derefRef(await this.eval(a.x, env));
        let ddI9 = 0;
        while(x && x.__ref && x.__ptrflag && ddI9++ < 4) x = derefRef(x);
        const rawKey = await this.eval(a.i, env);
        const i = x && x.__cppmap ? rawKey : this.toInt(rawKey);
        if(Array.isArray(x)){ args.push(new CppRef(() => x[i], (nv) => { x[i] = nv; })); continue; }`, '1a.evalCall-index-refchain');

/* ---- 1b. evalCall member-arg ref 链解包 ---- */
rep(`      if(a.t === 'member'){
        const obj = derefRef(await this.eval(a.x, env));
        if(obj && obj.__cppobj && obj.f.has(a.name)){`,
`      if(a.t === 'member'){
        let obj = derefRef(await this.eval(a.x, env));
        let ddM9 = 0;
        while(obj && obj.__ref && obj.__ptrflag && ddM9++ < 4) obj = derefRef(obj);
        if(obj && obj.__cppobj && obj.f.has(a.name)){`, '1b.evalCall-member-refchain');

/* ---- 2. parseType 限定名: std:: 归一 + 用户命名空间类型 ---- */
rep(`      const lastSeg = qual.split('::').pop();
      if(BUILTIN_TYPES.has(qual) || classSet.has(qual) || (lastSeg && classSet.has(lastSeg))){
        base = qual;
      } else { p = save5; }`,
`      const lastSeg = qual.split('::').pop();
      const after5 = peek();
      if(BUILTIN_TYPES.has(lastSeg)){
        // std::vector/std::map/std::size_t → 裸名 (词法层已剥 std::, 这里兜底任意 ns 前缀)
        base = lastSeg;
      } else if(classSet.has(qual) || (lastSeg && classSet.has(lastSeg)) || after5.t === '<' ||
        (after5.t === 'NAME' && toks[p+1] && ['=',';','(','[',',','{','&','*','<'].includes(toks[p+1].t))){
        // 用户命名空间类型: graph::Graph / graph::Graph<int> g 声明位
        base = qual;
      } else { p = save5; }`, '2.parseType-qualified');

/* ---- 3a. parseTemplate: NTTP 记录 {name, nonType} ---- */
rep(`    const tparams = [];
    while(!at('>')){
      if(at('typename') || at('class')){ next(); if(at('NAME')){ const tp = next().v; tparams.push(tp); classSet.add(tp); } }
      else if(at('size_t') || at('int') || at('long') || at('unsigned') || at('short') || (peek().t === 'NAME' && BUILTIN_TYPES.has(peek().v))){
        // 非类型模板参数: size_t N / int N — 按类型参数对待 (仅消耗, 不参与实参匹配)
        next();
        if(at('NAME')){ const tp = next().v; tparams.push(tp); classSet.add(tp); }
      }
      if(at(',')){ next(); continue; }
      break;
    }`,
`    const tparams = [];
    while(!at('>')){
      // 非类型模板参数: 记录 {name, nonType:true}, 运行时按 std::array 实参维度推导
      if(at('typename') || at('class')){ next(); if(at('NAME')){ const tp = next().v; tparams.push({name: tp}); classSet.add(tp); } }
      else if(at('size_t') || at('int') || at('long') || at('unsigned') || at('short') || (peek().t === 'NAME' && BUILTIN_TYPES.has(peek().v))){
        next();
        if(at('NAME')){ const tp = next().v; tparams.push({name: tp, nonType: true}); classSet.add(tp); }
      }
      if(at(',')){ next(); continue; }
      break;
    }`, '3a.parseTemplate-nontype');

/* ---- 3b. mk() 携带 tparams ---- */
rep(`const mk = () => new CppFunc({name: d.name, params: d.params, body: d.body, env: this.globals, iv: this, template: !!d.template});`,
`const mk = () => new CppFunc({name: d.name, params: d.params, body: d.body, env: this.globals, iv: this, template: !!d.template, tparams: Array.isArray(d.template) ? d.template : null});`, '3b.mk-tparams');

/* ---- 4a. callFunc NTTP 绑定 ---- */
rep(`        env.declare(pp.name || 'arg' + ai, v);
        ai++;
      }
      try {
        for(const s of f.body || []) await this.exec(s, env);
        return undefined;
      } catch(e2){
        if(e2 instanceof RetSig) return e2.v;
        throw e2;
      } finally {
        while(env.dtors.length) await this.runDtor(env.dtors.pop());
      }`,
`        env.declare(pp.name || 'arg' + ai, v);
        ai++;
      }
      this.bindNTTP(f, args, env);
      try {
        for(const s of f.body || []) await this.exec(s, env);
        return undefined;
      } catch(e2){
        if(e2 instanceof RetSig) return e2.v;
        throw e2;
      } finally {
        while(env.dtors.length) await this.runDtor(env.dtors.pop());
      }`, '4a.callFunc-nonttp-bind');

/* ---- 4b. callValue NTTP 绑定 ---- */
rep(`          env.declare(pp.name || 'arg' + ai, v);
          ai++;
        }
        try {`,
`          env.declare(pp.name || 'arg' + ai, v);
          ai++;
        }
        this.bindNTTP(f, args, env);
        try {`, '4b.callValue-nonttp-bind');

/* ---- 4c. bindNTTP 实现 (挂在 callFunc 前) ---- */
rep(`  async callFunc(f, args){
    if(this.depth > 800){`,
`  /* 非类型模板参数推导: template<typename T, size_t N, size_t M> f(arr) — 从 std::array 实参维度反推 N/M */
  bindNTTP(f, args, env){
    const tps = f.tparams;
    if(!tps || !tps.some((t) => t && t.nonType)) return;
    const found = new Map();
    (f.params || []).forEach((pp, idx) => {
      if(idx >= args.length || !pp.type) return;
      const names = [];
      (function walk(ty, d){
        if(!ty || d > 4) return;
        if(ty.args) for(const ta of ty.args){
          if(ta && ta.t === 'targ') walk(ta.type, d + 1);
          else if(ta && ta.t === 'ident' && !found.has(ta.name) && !names.some((x) => x[0] === ta.name)) names.push([ta.name, d + 1]);
        }
      })(pp.type, 0);
      const v = this.unwrapArg(args[idx]);
      const dimAt = (vv, d) => { let x = vv; for(let k = 0; k < d; k++){ if(Array.isArray(x)) x = x[0]; else return null; } return Array.isArray(x) ? x.length : null; };
      for(const [nm, d] of names){
        if(!found.has(nm)){
          const L = dimAt(v, d);
          if(L != null) found.set(nm, L);
        }
      }
    });
    for(const tp of tps){
      if(tp && tp.nonType) env.declare(tp.name, found.has(tp.name) ? found.get(tp.name) : 0);
    }
  }
  async callFunc(f, args){
    if(this.depth > 800){`, '4c.bindNTTP-impl');

/* ---- 5a. evalBraceContainer 嵌套 array 平铺分块 ---- */
rep(`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){`,
`  async evalBraceContainer(type, items, env){
    if(type.name === 'array' && type.args){
      // std::array<std::array<int, N>, M> graph{ 平铺 N*M 个值 } → 按行分块 (聚合初始化允许平铺)
      const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
      const outerN = litOf(type.args.filter((x) => !(x && x.t === 'targ'))[0]);
      const innerT = type.args.find((x) => x && x.t === 'targ');
      const innerN = innerT && innerT.type && innerT.type.args ? litOf(innerT.type.args.filter((x) => !(x && x.t === 'targ'))[0]) : null;
      let eff = items;
      if(items.length === 1 && items[0].t === 'bracelit') eff = items[0].items;
      if(outerN && innerN && eff.length === outerN * innerN && eff.every((x) => x.t !== 'bracelit')){
        const rows = [];
        for(let r9 = 0; r9 < outerN; r9++){
          const row = [];
          for(let c9 = 0; c9 < innerN; c9++) row.push(await this.eval(eff[r9 * innerN + c9], env));
          rows.push(row);
        }
        return rows;
      }
    }
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){`, '5a.evalBraceContainer-flat-chunk');

/* ---- 5b. constructContainer('array') NTTP 预填 ---- */
rep(`    if(name === 'array'){
      if(args.length === 1 && Array.isArray(args[0])) return args[0].slice();
      if(args.length >= 1 && isNum(args[0])) return Array.from({length: this.toInt(args[0])}, () => this.deepCopyValue(args.length > 1 ? args[1] : 0));
      return [];
    }`,
`    if(name === 'array'){
      if(args.length === 1 && Array.isArray(args[0])) return args[0].slice();
      if(args.length >= 1 && isNum(args[0])) return Array.from({length: this.toInt(args[0])}, () => this.deepCopyValue(args.length > 1 ? args[1] : 0));
      // std::array<T, N> a; 无构造实参 → 按类型实参里的 NTTP 字面量预填零值
      if(!args.length && ty && ty.args){
        const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
        const n2 = litOf(ty.args.filter((x) => !(x && x.t === 'targ'))[0]);
        const eT = ty.args.find((x) => x && x.t === 'targ');
        if(n2 != null){
          let fill = 0;
          const eName = eT && eT.type && eT.type.name;
          if(eName === 'string') fill = '';
          else if(eName && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(eName)) fill = this.makeContainer(eName);
          return Array.from({length: this.toInt(n2)}, () => this.deepCopyValue(fill));
        }
      }
      return [];
    }`, '5b.constructContainer-array-nttp');

fs.writeFileSync(P, src);
console.log('补丁完成:', n, '处 →', P);
