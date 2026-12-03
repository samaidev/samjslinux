/* opt_rust_libs.js — rust.js 标准库扩充:
 * ① std::fs 虚拟文件系统 (write/read_to_string/read/exists/remove_file/create_dir_all/append)
 * ② std::process (exit/args) ③ String: split_once/rsplit_once/lines/rsplit
 * ④ Option or_else/xor ⑤ Result unwrap_or_else ⑥ Vec append/split_off
 * 附 run API 接受 files 预置虚拟文件 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/rust.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.split(from).join(to);
  n++;
  console.log('ok', tag);
}

/* ── 1. 原生模块表 + assocNew 挂钩 ── */
rep(`RustInterp.prototype.assocNew = function(tn, fn, args){
  if(fn === 'new' || fn === 'with_capacity'){`,
`/* ---------- std::fs / std::process / std::env 虚拟实现 ---------- */
const RS_NATIVE_MODS = {
  fs: {
    write(args, iv){ const p = U.derefVal(args[0]); const d = U.derefVal(args[1]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      const content = Array.isArray(d) ? d : String(d);
      store.set(p, content);
      return iv.okEnum(null);
    },
    read_to_string(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ' — 可经 Rust.run({files:{...}}) 预置)');
      const v = store.get(p);
      return iv.okEnum(Array.isArray(v) ? v.map((c) => String.fromCharCode(c)).join('') : String(v));
    },
    read(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ')');
      const v = store.get(p);
      return iv.okEnum(Array.isArray(v) ? v.slice() : [...String(v)].map((c) => c.charCodeAt(0)));
    },
    exists(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      return store.has(p);
    },
    remove_file(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ')');
      store.delete(p);
      return iv.okEnum(null);
    },
    create_dir_all(){ return RustInterp.prototype.okEnum.call(null, null); },
    write_all(args, iv){ return RS_NATIVE_MODS.fs.write(args, iv); },
    canonicalize(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2');
      return iv.okEnum(p);
    },
  },
  process: {
    exit(args, iv){ const code = U.derefVal(args[0]) || 0;
      const e = new Error('__process_exit:' + code);
      e.__rsexit = code;
      throw e;
    },
    abort(){ const e = new Error('__process_exit:101'); e.__rsexit = 101; throw e; },
  },
  env: {
    args(args, iv){ const a = (iv && iv.__rsargs) || ['prog']; return a.slice(); },
    var(args){ const k = U.derefVal(args[0]); const v = (globalThis.__rsenv || {})[String(k)]; return v === undefined ? RustInterp.prototype.errEnum.call(null, 'not found') : RustInterp.prototype.okEnum.call(null, v); },
    set_var(args){ const k = String(U.derefVal(args[0])); const v = String(U.derefVal(args[1])); (globalThis.__rsenv || (globalThis.__rsenv = {}))[k] = v; return null; },
  },
  io: {
    Error(args, iv){ return RustInterp.prototype.okEnum.call(null, String(U.derefVal(args[0]) || 'io error')); },
  },
};
RustInterp.prototype.assocNew = function(tn, fn, args){
  const rmod = RS_NATIVE_MODS[tn];
  if(rmod){
    const f = rmod[fn];
    if(f){ return f(args, this); }
    throw new PanicSig('未知的关联函数 ' + tn + '::' + fn);
  }
  if(fn === 'new' || fn === 'with_capacity'){`, '1.native-mods');

/* ── 2. Rust.run: files 预置虚拟 FS ── */
rep(`  async run(o){
    const interp = new RustInterp(o);
    return await interp.runTop(o.code);
  },`,
`  async run(o){
    const interp = new RustInterp(o);
    if(o && o.files){
      const store = interp.__rfs || (interp.__rfs = new Map());
      for(const k of Object.keys(o.files)) store.set(k, o.files[k]);
    }
    if(o && o.args) interp.__rsargs = ['prog'].concat(o.args);
    return await interp.runTop(o.code);
  },`, '2.run-files');

/* ── 3. String: split_once / rsplit_once / lines / rsplit ── */
rep(`      case 'split': {
        const sep = A(0);
        return new RIter(s.split(sep));
      }`,
`      case 'split': {
        const sep = A(0);
        return new RIter(s.split(sep));
      }
      case 'split_once': {
        const sep = A(0);
        const i = s.indexOf(sep);
        if(i < 0) return iv.optNone();
        return iv.opt(new RTuple([s.slice(0, i), s.slice(i + sep.length)]));
      }
      case 'rsplit_once': {
        const sep = A(0);
        const i = s.lastIndexOf(sep);
        if(i < 0) return iv.optNone();
        return iv.opt(new RTuple([s.slice(0, i), s.slice(i + sep.length)]));
      }
      case 'rsplit': {
        const sep = A(0);
        return new RIter(s.split(sep).reverse());
      }
      case 'lines': {
        const ls = s.split('\\n').filter((x, i, a) => i === a.length - 1 && x === '' ? false : true);
        return new RIter(ls);
      }`, '3.string-methods');

/* B('string') 名单同步 */
rep(`'as_str','clone','parse','repeat','insert','remove','nth','eq','eq_ignore_ascii_case','find','rfind','capitalize','strip_prefix','strip_suffix','to_owned','as_bytes','into_bytes','swap','split_at',`,
`'as_str','clone','parse','repeat','insert','remove','nth','eq','eq_ignore_ascii_case','find','rfind','capitalize','strip_prefix','strip_suffix','to_owned','as_bytes','into_bytes','swap','split_at','split_once','rsplit_once','rsplit','lines',`, '3b.string-list');

/* ── 4. Option: or_else / xor; Result: unwrap_or_else ── */
rep(`        case 'ok_or': return v.variant === 'Some' ? iv.okEnum(some) : iv.errEnum(A(0));
        case 'iter': return v.variant === 'Some' ? new RIter([some]) : new RIter([]);`,
`        case 'ok_or': return v.variant === 'Some' ? iv.okEnum(some) : iv.errEnum(A(0));
        case 'or_else': return v.variant === 'Some' ? v : iv.retOf(args[0], []);
        case 'xor': return (v.variant === 'Some') !== (U.derefVal(A(0)) && U.derefVal(A(0)).variant === 'Some') ? v : iv.optNone();
        case 'iter': return v.variant === 'Some' ? new RIter([some]) : new RIter([]);`, '4a.option-methods');
rep(`        case 'unwrap_or': return v.variant === 'Ok' ? ok : A(0);
        case 'is_ok': return v.variant === 'Ok';`,
`        case 'unwrap_or': return v.variant === 'Ok' ? ok : A(0);
        case 'unwrap_or_else': return v.variant === 'Ok' ? ok : iv.retOf(args[0], [errv]);
        case 'unwrap_or_default': return v.variant === 'Ok' ? ok : 0;
        case 'is_ok': return v.variant === 'Ok';`, '4b.result-methods');

/* ── 5. Vec: append / split_off ── */
rep(`      case 'extend': { const a = v; if(!Array.isArray(a)) return null; const src = A(0); const arr = src && src.__rsiter ? src.a : U.sliceToVec(src); a.push(...arr); return null; }`,
`      case 'extend': { const a = v; if(!Array.isArray(a)) return null; const src = A(0); const arr = src && src.__rsiter ? src.a : U.sliceToVec(src); a.push(...arr); return null; }
      case 'append': { const a = v; const b = A(0); if(!Array.isArray(a) || !Array.isArray(b)) return null; a.push(...b); b.length = 0; return null; }
      case 'split_off': { const a = v; if(!Array.isArray(a)) return null; const at = U.derefVal(A(0)) || 0; const tail = a.splice(at); return tail; }`, '5.vec-methods');
rep(`'dedup','split_at','binary_search','max','min','sum','fill','swap_remove','retain','as_slice','join','concat','repeat','windows','chunks','starts_with','ends_with'`,
`'dedup','split_at','binary_search','max','min','sum','fill','swap_remove','retain','as_slice','join','concat','repeat','windows','chunks','starts_with','ends_with','append','split_off'`, '5b.slice-list');

fs.writeFileSync(P, s);
console.log('rust.js 标准库扩充完成:', n, '处');
