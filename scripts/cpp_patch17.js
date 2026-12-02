#!/usr/bin/env node
/* cpp_patch17: 引用/指针形参绑定去双包 — __argcell 已持引用时直接复用 (消除 ref→ref→cell 自环);
 * fmtStream 数组分支加防环保护 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* callFunc: ref 形参 */
rep(`        if(pp.type && pp.type.ref){
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
        } else if(ai < args.length && args[ai] && args[ai].__argcell){`,
`        if(pp.type && pp.type.ref){
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
        } else if(ai < args.length && args[ai] && args[ai].__argcell){`, '17a.callFunc-ref');

/* callFunc: ptr 形参 */
rep(`        if(pp.type && pp.type.ptr && !pp.type.ref){
          // 指针参数: 保留引用语义 (arr[0] 即 *arr)
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          v.__ptrflag = true;
        }`,
`        if(pp.type && pp.type.ptr && !pp.type.ref){
          // 指针参数: 保留引用语义 (arr[0] 即 *arr)
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          v.__ptrflag = true;
        }`, '17b.callFunc-ptr');

/* callValue: ref 形参 */
rep(`          if(pp.type && pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          } else if(ai < args.length && args[ai] && args[ai].__argcell){`,
`          if(pp.type && pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          } else if(ai < args.length && args[ai] && args[ai].__argcell){`, '17c.callValue-ref');

/* callValue: ptr 形参 */
rep(`          if(pp.type && pp.type.ptr && !pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
            v.__ptrflag = true;
          }`,
`          if(pp.type && pp.type.ptr && !pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
            v.__ptrflag = true;
          }`, '17d.callValue-ptr');

/* fmtStream 防环 */
rep(`    if(Array.isArray(x)) return '[' + x.map(v2 => this.fmtStream(v2, stream)).join(', ') + ']';`,
`    if(Array.isArray(x)){
      if(globalThis.__fmtSeen && globalThis.__fmtSeen.has(x)) return '[...]';
      globalThis.__fmtSeen = globalThis.__fmtSeen || new WeakSet();
      globalThis.__fmtSeen.add(x);
      const r9 = '[' + x.map((v2) => this.fmtStream(v2, stream)).join(', ') + ']';
      globalThis.__fmtSeen.delete(x);
      return r9;
    }`, '17e.fmtStream-guard');

fs.writeFileSync(P, src);
console.log('补丁完成:', n);
