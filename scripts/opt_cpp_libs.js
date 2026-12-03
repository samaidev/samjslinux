/* opt_cpp_libs.js — cpp.js STL 扩充: 算法补全 + unordered_map/unordered_set + min/max 初始化列表
 * 锚点: G('abs'...) 前插入算法族; 容器名单各处追加 unordered_map/unordered_set */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.split(from).join(to);
  n++;
  console.log('ok', tag);
}

/* ── 1. unordered_map / unordered_set: 容器名单全量追加 ── */
rep("'vector','map','set','pair','stack','queue','priority_queue','deque','list','array'",
    "'vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set'",
    '1a.container-lists');   /* 短名单是各长名单前缀 → replaceAll 一次覆盖 6 处 */
rep("'vector','map','set','string','list','array'",
    "'vector','map','set','string','list','array','unordered_map','unordered_set'",
    '1c.init-list');
rep(`const BUILTIN_TYPES = new Set(['int','double','float','bool','char','void','long','short','unsigned','signed','auto','size_t','string','vector','map','set','pair','stack','queue','priority_queue','deque','int64_t',`,
    `const BUILTIN_TYPES = new Set(['int','double','float','bool','char','void','long','short','unsigned','signed','auto','size_t','string','vector','map','set','unordered_map','unordered_set','pair','stack','queue','priority_queue','deque','int64_t',`,
    '1e.builtin-types');
/* 关键字表 (第 17 行区域) */
rep("'override','std','string','vector','map','set','pair','stack','queue','priority_queue','deque',",
    "'override','std','string','vector','map','set','unordered_map','unordered_set','pair','stack','queue','priority_queue','deque',",
    '1f.keyword-list');

/* ── 2. makeContainer/constructContainer: unordered_* 落到 map/set 实现 ── */
rep(`  makeContainer(name, ty){
    if(name === 'vector') return [];
    if(name === 'map'){`,
`  makeContainer(name, ty){
    if(name === 'unordered_map') name = 'map';     // 哈希版与红黑版行为等价(引擎映射实现)
    if(name === 'unordered_set') name = 'set';
    if(name === 'vector') return [];
    if(name === 'map'){`, '2a.makeContainer');
rep(`    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set','mt19937','default_random_engine','random_device','minstd_rand'].includes(clsName)) return this.constructContainer(clsName, args, ty);`,
`    if(clsName === 'unordered_map') return this.constructContainer('map', args, ty);
    if(clsName === 'unordered_set') return this.constructContainer('set', args, ty);
    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set','mt19937','default_random_engine','random_device','minstd_rand'].includes(clsName)) return this.constructContainer(clsName, args, ty);`,
    '2b.constructContainer');

/* ── 3. 算法补全: 在 G('abs') 前插入 ── */
rep(`  G('abs', N('abs', (a) => Math.abs(iv.refGet(a[0]))));`,
`  /* ---------- algorithm 补全 ---------- */
  const iterOf = (x, fallbackV) => (x && x.__iter ? x : new CppIter(fallbackV, 0, 'vec'));
  G('lower_bound', N('lower_bound', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a[0];
    const start = a[0].pos || 0, end = a.length > 1 && a[1] && a[1].__iter ? a[1].pos : v.length;
    let lo = start, hi = end;
    const x = iv.refGet(a[2]);
    while(lo < hi){ const mid = (lo + hi) >> 1; if(lessCmp(v[mid], x)) lo = mid + 1; else hi = mid; }
    return new CppIter(v, lo, 'vec');
  }));
  G('upper_bound', N('upper_bound', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a[0];
    const start = a[0].pos || 0, end = a.length > 1 && a[1] && a[1].__iter ? a[1].pos : v.length;
    let lo = start, hi = end;
    const x = iv.refGet(a[2]);
    while(lo < hi){ const mid = (lo + hi) >> 1; if(!lessCmp(x, v[mid])) lo = mid + 1; else hi = mid; }
    return new CppIter(v, lo, 'vec');
  }));
  G('__gcd', N('__gcd', (a) => {
    let x = Math.abs(iv.toInt(iv.refGet(a[0]))), y = Math.abs(iv.toInt(iv.refGet(a[1])));
    while(y){ const t = x % y; x = y; y = t; }
    return x;
  }));
  G('gcd', N('gcd', (a) => {
    let x = Math.abs(iv.toInt(iv.refGet(a[0]))), y = Math.abs(iv.toInt(iv.refGet(a[1])));
    while(y){ const t = x % y; x = y; y = t; }
    return x;
  }));
  G('minmax', N('minmax', (a) => {
    const arr = Array.isArray(a[0]) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return new CppPair(null, null);
    let mn = arr[0], mx = arr[0];
    for(const x of arr){ if(lessCmp(x, mn)) mn = x; if(lessCmp(mx, x)) mx = x; }
    return new CppPair(mn, mx);
  }));
  G('iota', N('iota', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return undefined;
    let val = iv.toInt(iv.refGet(a[2]));
    for(let i = a[0].pos || 0; i < v.length; i++) v[i] = val++;
    return undefined;
  }));
  G('inner_product', N('inner_product', (a) => {
    const v1 = containerOf(a[0]), v2 = containerOf(a[2] || a[1]);
    if(!Array.isArray(v1) || !Array.isArray(v2)) return 0;
    const e1 = a[1] && a[1].__iter ? a[1].pos : v1.length;   // 第一区间 [a0, a1)
    const e2 = a.length > 3 && a[3] && a[3].__iter ? a[3].pos : v2.length;   // 第二区间起点 = a[2], 终点 = a[3]
    const s2 = a[2] && a[2].__iter ? a[2].pos : 0;
    let acc = a.length > 4 ? a[4] : 0;
    for(let i = (a[0].pos || 0); i < e1 && s2 + (i - (a[0].pos || 0)) < e2; i++) acc += v1[i] * v2[s2 + (i - (a[0].pos || 0))];
    return acc;
  }));
  const permNext = (v, cmp) => {
    let i = v.length - 2;
    while(i >= 0 && !cmp(v[i], v[i + 1])) i--;
    if(i < 0) return false;
    let j = v.length - 1;
    while(!cmp(v[i], v[j])) j--;
    const t = v[i]; v[i] = v[j]; v[j] = t;
    for(let l = i + 1, r2 = v.length - 1; l < r2; l++, r2--){ const t2 = v[l]; v[l] = v[r2]; v[r2] = t2; }
    return true;
  };
  G('next_permutation', N('next_permutation', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return false;
    return permNext(v, (x, y) => lessCmp(x, y));
  }));
  G('prev_permutation', N('prev_permutation', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return false;
    return permNext(v, (x, y) => lessCmp(y, x));
  }));
  const callPred = (f, x) => {
    if(!f) return iv.truthy(x);
    if(f.__overloads) f = iv.pickOverloadFns(f, [x]) || f;
    if(f.__native) return iv.truthy(f.fn([x]));
    if(f.__cppfunc) return iv.truthy(callSync(f, [x]));
    return iv.truthy(x);
  };
  G('all_of', N('all_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(const x of v) if(!callPred(a[2] || a[1], x)) return false; return true; }));
  G('any_of', N('any_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return false; for(const x of v) if(callPred(a[2] || a[1], x)) return true; return false; }));
  G('none_of', N('none_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(const x of v) if(callPred(a[2] || a[1], x)) return false; return true; }));
  G('count_if', N('count_if', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return 0; let c = 0; for(const x of v) if(callPred(a[2] || a[1], x)) c++; return c; }));
  G('find_if', N('find_if', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return a[0]; for(let i = 0; i < v.length; i++) if(callPred(a[2] || a[1], v[i])) return new CppIter(v, i, 'vec'); return new CppIter(v, v.length, 'vec'); }));
  G('find_if_not', N('find_if_not', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return a[0]; for(let i = 0; i < v.length; i++) if(!callPred(a[2] || a[1], v[i])) return new CppIter(v, i, 'vec'); return new CppIter(v, v.length, 'vec'); }));
  G('is_sorted', N('is_sorted', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(let i = 1; i < v.length; i++) if(lessCmp(v[i], v[i - 1])) return false; return true; }));
  G('fill', N('fill', (a) => { const v = containerOf(a[0]); if(Array.isArray(v)){ for(let i = a[0].pos || 0; i < v.length; i++) v[i] = iv.refGet(a[2] || a[1]); } return undefined; }));
  G('abs', N('abs', (a) => Math.abs(iv.refGet(a[0]))));`, '3.algorithms');

/* ── 4. min/max 支持初始化列表 {a,b,c} 与 3+ 参数 ── */
rep(`  G('max', N('max', (a) => lessCmp(a[0], a[1]) ? iv.refGet(a[1]) : iv.refGet(a[0])));
  G('min', N('min', (a) => lessCmp(a[0], a[1]) ? iv.refGet(a[0]) : iv.refGet(a[1])));`,
`  G('max', N('max', (a) => {
    const arr = (Array.isArray(a[0]) && a.length === 1) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return null;
    let r = arr[0];
    for(const x of arr) if(lessCmp(r, x)) r = x;
    return r;
  }));
  G('min', N('min', (a) => {
    const arr = (Array.isArray(a[0]) && a.length === 1) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return null;
    let r = arr[0];
    for(const x of arr) if(lessCmp(x, r)) r = x;
    return r;
  }));`, '4.minmax-variadic');

fs.writeFileSync(P, s);
console.log('cpp.js STL 扩充完成:', n, '处');
