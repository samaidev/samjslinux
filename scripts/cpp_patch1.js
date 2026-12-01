#!/usr/bin/env node
/* cpp.js STL 扩展补丁 1: list/array/异常类/RNG/shuffle/memset/迭代器解引用/=default */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/cpp.js';
let s = fs.readFileSync(F, 'utf8');
let n = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok  ', tag);
};

/* 2. parseType else-if 链加 list/array */
rep(`} else if(t0.t === 'string' || t0.t === 'vector' || t0.t === 'map' || t0.t === 'set' || t0.t === 'pair' || t0.t === 'stack' || t0.t === 'queue' || t0.t === 'priority_queue' || t0.t === 'deque'){
      next();
      base = t0.t;`,
`} else if(t0.t === 'string' || t0.t === 'vector' || t0.t === 'map' || t0.t === 'set' || t0.t === 'pair' || t0.t === 'stack' || t0.t === 'queue' || t0.t === 'priority_queue' || t0.t === 'deque' || t0.t === 'list' || t0.t === 'array'){
      next();
      base = t0.t;`, 'parseType-chain');

/* 3. parseTemplate 非类型模板参数 (size_t N / int N) */
rep(`    while(!at('>')){
      if(at('typename') || at('class')){ next(); if(at('NAME')){ const tp = next().v; tparams.push(tp); classSet.add(tp); } }
      if(at(',')){ next(); continue; }
      break;
    }`,
`    while(!at('>')){
      if(at('typename') || at('class')){ next(); if(at('NAME')){ const tp = next().v; tparams.push(tp); classSet.add(tp); } }
      else if(at('size_t') || at('int') || at('long') || at('unsigned') || at('short') || (peek().t === 'NAME' && BUILTIN_TYPES.has(peek().v))){
        // 非类型模板参数: size_t N / int N — 按类型参数对待 (仅消耗, 不参与实参匹配)
        next();
        if(at('NAME')){ const tp = next().v; tparams.push(tp); classSet.add(tp); }
      }
      if(at(',')){ next(); continue; }
      break;
    }`, 'parseTemplate-nontype');

/* 4. makeContainer: includes + impl */
rep(`    if(['vector','map','set','pair','stack','queue','priority_queue','deque'].includes(n)) return this.makeContainer(n);
    if(ty.ptr || ty.ref) return null;`,
`    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(n)) return this.makeContainer(n);
    if(ty.ptr || ty.ref) return null;`, 'makeContainer-includes');
rep(`    if(name === 'priority_queue') return {__pq: true, a: []};
    if(name === 'deque') return [];
    return null;
  }
  newInstance(clsName, args, argExprs, env){`,
`    if(name === 'priority_queue') return {__pq: true, a: []};
    if(name === 'deque') return [];
    if(name === 'list'){ const a = []; a.__islist = true; return a; }
    if(name === 'array') return [];
    return null;
  }
  newInstance(clsName, args, argExprs, env){`, 'makeContainer-impl');

/* 5. 声明花括号初始化分支加 list/array */
rep(`} else if(st.type && !st.type.ptr && !st.type.ref && ['vector','map','set','pair','stack','queue','priority_queue','deque'].includes(st.type.name)){
            v = this.constructContainer(st.type.name, [], st.type);`,
`} else if(st.type && !st.type.ptr && !st.type.ref && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(st.type.name)){
            v = this.constructContainer(st.type.name, [], st.type);`, 'decl-brace-includes');

/* 6. evalBraceContainer: vector||deque 行 + list 标记 */
rep(`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque'){
      const arr = [];
      for(const it of items) arr.push(await this.eval(it, env));
      return arr;
    }`,
`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){
      const arr = [];
      for(const it of items) arr.push(await this.eval(it, env));
      if(type.name === 'list') arr.__islist = true;
      return arr;
    }`, 'evalBraceContainer');

/* 7. constructContainer includes + impl + fill includes */
rep(`    if(['vector','map','set','pair','stack','queue','priority_queue','deque'].includes(clsName)) return this.constructContainer(clsName, args, ty);`,
`    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(clsName)) return this.constructContainer(clsName, args, ty);`, 'constructContainer-includes');
rep(`          if(['vector','map','set','pair','stack','queue','priority_queue','deque'].includes(targ.name)) fill = this.makeContainer(targ.name);`,
`          if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(targ.name)) fill = this.makeContainer(targ.name);`, 'fill-includes');
rep(`    if(name === 'deque') return [];
    return null;
  }

  catchMatches(v, ctype){`,
`    if(name === 'deque') return [];
    if(name === 'list'){
      if(args.length === 1 && Array.isArray(args[0])){ const a = args[0].slice(); a.__islist = true; return a; }
      const a = []; a.__islist = true; return a;
    }
    if(name === 'array'){
      if(args.length === 1 && Array.isArray(args[0])) return args[0].slice();
      if(args.length >= 1 && isNum(args[0])) return Array.from({length: this.toInt(args[0])}, () => this.deepCopyValue(args.length > 1 ? args[1] : 0));
      return [];
    }
    // 伪随机数引擎: mt19937 / random_device / default_random_engine (确定性 LCG 近似)
    if(name === 'mt19937' || name === 'random_device' || name === 'default_random_engine' || name === 'minstd_rand'){
      return this.makeRng(args.length && isNum(args[0]) ? this.toInt(args[0]) : (Date.now() >>> 0));
    }
    return null;
  }
  makeRng(seed){
    let st = (seed >>> 0) || 0x9e3779b9;
    return {
      __rng: true,
      next(){
        st = (st + 0x6D2B79F5) | 0;
        let t = Math.imul(st ^ (st >>> 15), 1 | st);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return (t ^ (t >>> 14)) >>> 0;
      },
      operator()(){ return this.next(); },
    };
  }

  catchMatches(v, ctype){`, 'constructContainer-impl');

/* 8. member dispatch: __islist → listMember; __cppexc → what() */
rep(`    if(typeof obj === 'string') return this.stringMember(obj, name);
    if(Array.isArray(obj)) return this.vectorMember(obj, name);`,
`    if(typeof obj === 'string') return this.stringMember(obj, name);
    if(Array.isArray(obj)) return obj.__islist ? this.listMember(obj, name) : this.vectorMember(obj, name);
    if(obj && obj.__cppexc) return name === 'what' ? new CppNative('what', () => obj.msg) : null;`, 'member-dispatch');

/* 9. vectorMember.erase 返回下一迭代器 + 新增 listMember */
rep(`      case 'erase': return N((a) => { const it = a[0]; if(it && it.__iter){ v.splice(it.pos, 1); return undefined; } const pos = this.toInt(a[0]); v.splice(pos, a.length > 1 ? this.toInt(a[1]) : 1); return undefined; });
      case 'begin': return N(() => new CppIter(v, 0, 'vec'));
      case 'end': return N(() => new CppIter(v, v.length, 'vec'));
    }
    throw new ThrowSig('vector 没有方法 ' + name);
  }`,
`      case 'erase': return N((a) => { const it = a[0]; if(it && it.__iter){ v.splice(it.pos, 1); return new CppIter(v, it.pos, v.__islist ? 'list' : 'vec'); } const pos = this.toInt(a[0]); v.splice(pos, a.length > 1 ? this.toInt(a[1]) : 1); return new CppIter(v, pos, v.__islist ? 'list' : 'vec'); });
      case 'begin': return N(() => new CppIter(v, 0, 'vec'));
      case 'end': return N(() => new CppIter(v, v.length, 'vec'));
    }
    throw new ThrowSig('vector 没有方法 ' + name);
  }
  listMember(v, name){
    const N = (fn) => new CppNative(name, fn);
    switch(name){
      case 'push_back': return N((a) => { v.push(a[0] && a[0].__ref ? a[0].get() : a[0]); return undefined; });
      case 'push_front': return N((a) => { v.unshift(a[0] && a[0].__ref ? a[0].get() : a[0]); return undefined; });
      case 'pop_back': return N(() => v.pop());
      case 'pop_front': return N(() => v.shift());
      case 'front': return N(() => v[0]);
      case 'back': return N(() => v[v.length - 1]);
      case 'size': return N(() => v.length);
      case 'empty': return N(() => v.length === 0);
      case 'clear': return N(() => { v.length = 0; return undefined; });
      case 'at': return N((a) => v[this.toInt(a[0])]);
      case 'resize': return N((a) => { const n2 = this.toInt(a[0]); const fill = a.length > 1 ? a[1] : 0; while(v.length < n2) v.push(fill); v.length = Math.min(v.length, n2); return undefined; });
      case 'insert': return N((a) => { const it = a[0]; const pos = it && it.__iter ? it.pos : this.toInt(a[0]); v.splice(pos, 0, a[1] && a[1].__ref ? a[1].get() : a[1]); return undefined; });
      case 'erase': return N((a) => { const it = a[0]; if(it && it.__iter){ v.splice(it.pos, 1); return new CppIter(v, it.pos, 'list'); } const pos = this.toInt(a[0]); v.splice(pos, a.length > 1 ? this.toInt(a[1]) : 1); return new CppIter(v, pos, 'list'); });
      case 'begin': return N(() => new CppIter(v, 0, 'list'));
      case 'end': return N(() => new CppIter(v, v.length, 'list'));
      case 'merge': return N((a) => {
        const o = a[0]; if(!(o && o.__islist)) return undefined;
        const out = [];
        let i = 0, j = 0;
        while(i < v.length && j < o.length) out.push(this.lessVal(o[j], v[i]) ? o[j++] : v[i++]);
        while(i < v.length) out.push(v[i++]);
        while(j < o.length) out.push(o[j++]);
        v.length = 0; for(const x of out) v.push(x);
        o.length = 0;
        return undefined;
      });
      case 'unique': return N(() => { const out = []; for(const x of v){ if(!out.length || !this.cppEq(out[out.length - 1], x)) out.push(x); } v.length = 0; for(const x of out) v.push(x); return undefined; });
      case 'remove': return N((a) => { const val = a[0]; const keep = v.filter((x) => !this.cppEq(x, val)); v.length = 0; for(const x of keep) v.push(x); return undefined; });
      case 'reverse': return N(() => { v.reverse(); return undefined; });
      case 'sort': return N((a) => { this.sortArrInPlace(v, a[0]); return undefined; });
      case 'splice': return N((a) => {
        const o = a[0]; if(!(o && o.__islist)) return undefined;
        if(a.length === 2 && a[1] && a[1].__iter){ const p = a[1].pos; const x = o[p]; o.splice(p, 1); v.push(x); return undefined; }
        if(a.length === 3 && a[1] && a[1].__iter && a[2] && a[2].__iter){ const x = o[a[1].pos]; o.splice(a[1].pos, 1); v.push(x); return undefined; }
        for(const x of o.slice()) v.push(x); o.length = 0;
        return undefined;
      });
    }
    throw new ThrowSig('list 没有方法 ' + name);
  }
  sortArrInPlace(arr, cmp){
    if(cmp && (cmp.__cppfunc || cmp.__native)){
      arr.sort((x, y) => { const r = cmp.__cppfunc ? this.callSyncFn(cmp, [x, y]) : cmp.fn([x, y]); return this.truthy(r) ? -1 : 1; });
      return;
    }
    arr.sort((x, y) => { if(isNum(x) && isNum(y)) return x - y; if(typeof x === 'string' && typeof y === 'string') return x < y ? -1 : x > y ? 1 : 0; return 0; });
  }
  lessVal(a, b){
    if(isNum(a) && isNum(b)) return a < b;
    if(typeof a === 'string' && typeof b === 'string') return a < b;
    if(a && a.__pair && b && b.__pair) return this.lessVal(a.first, b.first) || (this.cppEq(a.first, b.first) && this.lessVal(a.second, b.second));
    return false;
  }`, 'vectorMember-erase+listMember');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
