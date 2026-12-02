#!/usr/bin/env node
/* go_patch9.js — Go 标准库扩展
 * 扩展: fmt(%w/Fprintln/Fprint) strings(+Trim族/Cut/LastIndex/Replacer/Builder方法/Map)
 *       strconv(+FormatBool/ParseUint/Unquote) math(+反三角/双曲/Signbit/Copysign/Exp2/Dim)
 *       sort(+Sort/SliceStable/Search族/*AreSorted) errors(包链 Unwrap/Is) time(真 ParseDuration/Unix/UnixNano)
 *       bytes(+Equal/Index/Join/Repeat/NewReader) os(+Setenv/Args) unicode(+IsSpace族)
 * 新增: regexp / bufio / io/ioutil / unicode/utf8 / math/bits / encoding/json
 * 全部 repOnce 幂等, MISS 即失败退出。
 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(F, 'utf8');
const log = [];
const fail = (t) => { fs.writeFileSync(F, s); console.log(log.join('\n') + '\nMISS ' + t); process.exit(1); };
const repOnce = (from, to, tag) => {
  if(s.includes(to)){ log.push('skip ' + tag); return; }
  if(!s.includes(from)) fail(tag);
  s = s.split(from).join(to);
  log.push('ok   ' + tag);
};

/* ---------- 1. GError 支持 %w 包装 ---------- */
repOnce(
  `function GError(msg){ this.__gerr = true; this.msg = msg; }`,
  `function GError(msg, wrap){ this.__gerr = true; this.msg = msg; if(wrap !== undefined && wrap !== null) this.wrap = wrap; }`,
  'gerror-wrap'
);

/* ---------- 2. 解释器内存文件系统 (io/ioutil) ---------- */
repOnce(
  `    this.stdin = String(o.stdin == null ? '' : o.stdin);`,
  `    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.gfiles = Object.assign({}, o.files || {});`,
  'interp-gfiles'
);

/* ---------- 3. fmt 整块替换: %w + Fprintln/Fprint ---------- */
const fmtOld = `  // ---- fmt ----
  reg('fmt', () => {
    const {m, N} = mkMod('fmt');
    const sprintf = (args) => {
      const f = String(args[0]);
      let out = '', ai = 1, i = 0;
      while(i < f.length){
        const c = f[i];
        if(c !== '%'){ out += c; i++; continue; }
        let j = i + 1, spec = '';
        while(j < f.length && '0123456789.+-# '.includes(f[j])){ spec += f[j]; j++; }
        const verb = f[j]; j++;
        if(verb === '%'){ out += '%'; i = j; continue; }
        if(ai > args.length){ out += '%!' + verb + '(MISSING)'; i = j; continue; }
        out += iv.gFormat(args[ai++], verb, spec);
        i = j;
      }
      return out;
    };
    N('Printf', (a) => { iv.out(sprintf(a)); return null; });
    N('Println', (a) => { iv.out(a.map(x => iv.gStr(x)).join(' ') + '\\n'); return null; });
    N('Print', (a) => { iv.out(a.map(x => iv.gStr(x)).join('')); return null; });
    N('Sprintf', (a) => sprintf(a));
    N('Sprint', (a) => a.map(x => iv.gStr(x)).join(''));
    N('Sprintln', (a) => a.map(x => iv.gStr(x)).join(' ') + '\\n');
    N('Errorf', (a) => new GError(sprintf(a)));
    N('Fprintf', (a) => { iv.out(sprintf([a[1], ...a.slice(2)])); return null; });
    return m;
  });`;
const fmtNew = `  // ---- fmt ----
  reg('fmt', () => {
    const {m, N} = mkMod('fmt');
    const sprintf = (args, sink) => {
      const f = String(args[0]);
      let out = '', ai = 1, i = 0;
      while(i < f.length){
        const c = f[i];
        if(c !== '%'){ out += c; i++; continue; }
        let j = i + 1, spec = '';
        while(j < f.length && '0123456789.+-# '.includes(f[j])){ spec += f[j]; j++; }
        const verb = f[j]; j++;
        if(verb === '%'){ out += '%'; i = j; continue; }
        if(ai > args.length){ out += '%!' + verb + '(MISSING)'; i = j; continue; }
        if(verb === 'w'){
          const ev = args[ai++];
          if(ev && ev.__gerr && sink) sink.push(ev);
          out += ev && ev.__gerr ? ev.msg : iv.gStr(ev);
          i = j;
          continue;
        }
        out += iv.gFormat(args[ai++], verb, spec);
        i = j;
      }
      return out;
    };
    const wrStr = (w, str) => {
      if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      if(w && w.__gbuffer){ w.WriteString(str); return; }
      if(w && w.__stringsBuilder){ w.WriteString(str); return; }
      iv.out(str);
    };
    N('Printf', (a) => { iv.out(sprintf(a)); return null; });
    N('Println', (a) => { iv.out(a.map(x => iv.gStr(x)).join(' ') + '\\n'); return null; });
    N('Print', (a) => { iv.out(a.map(x => iv.gStr(x)).join('')); return null; });
    N('Sprintf', (a) => sprintf(a));
    N('Sprint', (a) => a.map(x => iv.gStr(x)).join(''));
    N('Sprintln', (a) => a.map(x => iv.gStr(x)).join(' ') + '\\n');
    N('Errorf', (a) => { const sink = []; const msg = sprintf(a, sink); return sink.length ? new GError(msg, sink.length === 1 ? sink[0] : sink) : new GError(msg); });
    N('Fprintf', (a) => { wrStr(a[0], sprintf([a[1], ...a.slice(2)])); return null; });
    N('Fprintln', (a) => { wrStr(a[0], a.slice(1).map(x => iv.gStr(x)).join(' ') + '\\n'); return null; });
    N('Fprint', (a) => { wrStr(a[0], a.slice(1).map(x => iv.gStr(x)).join('')); return null; });
    return m;
  });`;
repOnce(fmtOld, fmtNew, 'fmt-block');

/* ---------- 4. strings 扩展 ---------- */
repOnce(
  `    N('Compare', (a) => str(a[0]) < str(a[1]) ? -1 : str(a[0]) > str(a[1]) ? 1 : 0);
    return m;`,
  `    N('Compare', (a) => str(a[0]) < str(a[1]) ? -1 : str(a[0]) > str(a[1]) ? 1 : 0);
    N('TrimPrefix', (a) => { const s = str(a[0]), p = str(a[1]); return s.startsWith(p) ? s.slice(p.length) : s; });
    N('TrimSuffix', (a) => { const s = str(a[0]), p = str(a[1]); return s.endsWith(p) ? s.slice(0, s.length - p.length) : s; });
    N('TrimLeft', (a) => { const cut = str(a[1]); let s = str(a[0]); let k = 0; while(k < s.length && cut.includes(s[k])) k++; return s.slice(k); });
    N('TrimRight', (a) => { const cut = str(a[1]); let s = str(a[0]); let k = s.length; while(k > 0 && cut.includes(s[k - 1])) k--; return s.slice(0, k); });
    N('LastIndex', (a) => str(a[0]).lastIndexOf(str(a[1])));
    N('IndexByte', (a) => str(a[0]).indexOf(String.fromCharCode(iv.toNum(a[1]))));
    N('ContainsAny', (a) => { const chars = str(a[1]); const s = str(a[0]); for(const ch of chars) if(s.includes(ch)) return true; return false; });
    N('Cut', (a) => { const s = str(a[0]), sep = str(a[1]); const i = s.indexOf(sep); if(i < 0) return new GTuple(['', s, false]); return new GTuple([s.slice(0, i), s.slice(i + sep.length), true]); });
    N('CutPrefix', (a) => { const s = str(a[0]), p = str(a[1]); if(!s.startsWith(p)) return new GTuple([s, '', false]); return new GTuple([s.slice(p.length), '', true]); });
    N('ToTitle', (a) => str(a[0]).replace(/(^|[^A-Za-z])([a-z])/g, (mm, p1, p2) => p1 + p2.toUpperCase()));
    N('Map', (a) => { const fn = a[0]; const src = str(a[1]); let out = ''; for(const ch of src){ const r = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [ch.charCodeAt(0)]); if(r && r.length && r[0] !== null && r[0] !== undefined && r[0] !== 0) out += String.fromCharCode(r[0]); } return out; });
    N('NewReplacer', (a) => {
      const pairs = [];
      for(let i = 0; i + 1 < a.length; i += 2) pairs.push([String(a[i]), String(a[i + 1])]);
      pairs.sort((x, y) => y[0].length - x[0].length);
      return {__greplacer: true, pairs, Replace(str2){ let out = str2; for(const [o, nw] of this.pairs) out = out.split(o).join(nw); return out; }, WriteString(b, str2){ if(b && b.__gbuffer) b.WriteString(this.Replace(str2)); return null; }};
    });
    N('NewReader', (a) => ({__stringsReader: true, s: str(a[0]), pos: 0}));
    N('Builder', () => ({__stringsBuilder: true, parts: [],
      WriteString(p){ this.parts.push(String(p)); return String(p).length; },
      WriteByte(c){ this.parts.push(String.fromCharCode(iv.toNum(c))); return 1; },
      String(){ return this.parts.join(''); },
      Len(){ return this.parts.join('').length; },
      Reset(){ this.parts = []; return null; },
    }));
    return m;`,
  'strings-ext'
);

/* ---------- 5. strconv 扩展 ---------- */
repOnce(
  `    N('ParseBool', (a) => { const s2 = String(a[0]); if(s2 === 'true' || s2 === '1') return new GTuple([true, null]); if(s2 === 'false' || s2 === '0') return new GTuple([false, null]); return new GTuple([false, new GError('invalid syntax')]); });
    return m;`,
  `    N('ParseBool', (a) => { const s2 = String(a[0]); if(s2 === 'true' || s2 === '1') return new GTuple([true, null]); if(s2 === 'false' || s2 === '0') return new GTuple([false, null]); return new GTuple([false, new GError('invalid syntax')]); });
    N('FormatBool', (a) => (a[0] === true || a[0] === 'true') ? 'true' : 'false');
    N('ParseUint', (a) => { const s2 = String(a[0]).trim(); const base = iv.toNum(a[1]) || 10; const n = parseInt(s2, base); if(isNaN(n) || !/^\\d+$/.test(s2) || n < 0) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });
    N('Unquote', (a) => { const s2 = String(a[0]); if(s2.length < 2) return new GTuple(['', new GError('invalid syntax')]); const q = s2[0]; if((q === '"' || q === '\\u0060') && s2[s2.length - 1] === q){ try { return new GTuple([JSON.parse(q === '"' ? s2 : '"' + s2.slice(1, -1).replace(/"/g, '\\\\"') + '"'), null]); } catch(e){ return new GTuple([s2.slice(1, -1), null]); } } return new GTuple(['', new GError('invalid syntax')]); });
    N('CanBackquote', (a) => { const s2 = String(a[0]); return !s2.includes('\\\\') && !s2.includes('\\u0060') && s2.indexOf('\\n') < 0; });
    return m;`,
  'strconv-ext'
);

/* ---------- 6. sort 扩展 ---------- */
repOnce(
  `    N('SliceIsSorted', (a) => { const arr = a[0], less = a[1]; for(let i = 1; i < arr.length; i++) if(iv.truthy2(less, arr[i], arr[i-1])) return false; return true; });
    return m;`,
  `    N('SliceIsSorted', (a) => { const arr = a[0], less = a[1]; for(let i = 1; i < arr.length; i++) if(iv.truthy2(less, arr[i], arr[i-1])) return false; return true; });
    N('SliceStable', (a) => { const arr = a[0], less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, arr[ia], arr[ib])) return -1; if(iv.truthyLess(less, arr[ib], arr[ia])) return 1; return ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('Sort', (a) => { const x = a[0]; if(x && x.__sortiface && Array.isArray(x.data)){ x.data.sort(iv.cmpVals); if(x.reversed) x.data.reverse(); return null; } if(Array.isArray(x)){ x.sort(iv.cmpVals); return null; } return null; });
    N('IsSorted', (a) => { const x = a[0]; if(x && x.__sortiface && Array.isArray(x.data)){ const d = x.data; for(let i = 1; i < d.length; i++){ const c = iv.cmpVals(d[i], d[i-1]); if(x.reversed ? c > 0 : c < 0) return false; } return true; } if(Array.isArray(x)){ for(let i = 1; i < x.length; i++) if(iv.cmpVals(x[i], x[i-1]) < 0) return false; return true; } return false; });
    N('SearchStrings', (a) => { const arr = a[0], x = String(a[1]); let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; });
    N('SearchFloat64s', (a) => { const arr = a[0], x = iv.toNum(a[1]); let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; });
    N('IntsAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    N('StringsAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    N('Float64sAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    return m;`,
  'sort-ext'
);

/* ---------- 6b. 通用比较器 cmpVals ---------- */
repOnce(
  `GoInterp.prototype.truthy2 = function(less, x, y){ return this.truthyLess(less, y, x); };`,
  `GoInterp.prototype.truthy2 = function(less, x, y){ return this.truthyLess(less, y, x); };
GoInterp.prototype.cmpVals = function(a, b){
  if(typeof a === 'number' && typeof b === 'number') return a - b;
  const sa = this.gStr(a), sb = this.gStr(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
};`,
  'cmpVals'
);

/* ---------- 7. math 扩展 ---------- */
repOnce(
  `    N('Hypot', (a) => Math.hypot(iv.toNum(a[0]), iv.toNum(a[1])));
    return m;`,
  `    N('Hypot', (a) => Math.hypot(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Asin', (a) => Math.asin(iv.toNum(a[0])));
    N('Acos', (a) => Math.acos(iv.toNum(a[0])));
    N('Atan', (a) => Math.atan(iv.toNum(a[0])));
    N('Atan2', (a) => Math.atan2(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Sinh', (a) => Math.sinh(iv.toNum(a[0])));
    N('Cosh', (a) => Math.cosh(iv.toNum(a[0])));
    N('Tanh', (a) => Math.tanh(iv.toNum(a[0])));
    N('Signbit', (a) => { const n = iv.toNum(a[0]); return (n < 0 || (n === 0 && 1 / n < 0)); });
    N('Copysign', (a) => { const x = iv.toNum(a[0]), sg = iv.toNum(a[1]); const mag = Math.abs(x); return sg < 0 || (sg === 0 && 1 / sg < 0) ? -mag : mag; });
    N('Exp2', (a) => Math.pow(2, iv.toNum(a[0])));
    N('Dim', (a) => { const x = iv.toNum(a[0]), y = iv.toNum(a[1]); return Math.max(x - y, 0); });
    N('Modf', (a) => { const n = iv.toNum(a[0]); return new GTuple([Math.trunc(n), n - Math.trunc(n)]); });
    N('Gamma', (a) => { const n = iv.toNum(a[0]); if(Number.isInteger(n) && n > 0){ let r = 1; for(let i = 2; i < n; i++) r *= i; return r; } return Math.exp(iv.gLnGamma ? 0 : 0); });
    m.ns.set('MaxInt64', 9223372036854775807); m.ns.set('MinInt64', -9223372036854775808);
    m.ns.set('MaxUint64', 18446744073709551615); m.ns.set('MaxInt32', 2147483647); m.ns.set('MinInt32', -2147483648);
    m.ns.set('MaxInt16', 32767); m.ns.set('MinInt16', -32768); m.ns.set('MaxInt8', 127); m.ns.set('MinInt8', -128);
    m.ns.set('SqrtPi', Math.sqrt(Math.PI));
    return m;`,
  'math-ext'
);

/* ---------- 8. errors 包链 ---------- */
repOnce(
  `    N('Is', (a) => a[0] === a[1] || (a[0] && a[1] && a[0].msg === a[1].msg));
    N('As', () => false);
    return m;`,
  `    const walkWraps = (err) => {
      const out = [];
      let cur = err, guard = 0;
      while(cur && cur.__gerr && guard < 16){
        out.push(cur);
        const w = cur.wrap;
        if(!w) break;
        if(Array.isArray(w)) { for(const x of w) out.push(x); break; }
        cur = w;
        guard++;
      }
      return out;
    };
    N('Is', (a) => {
      const err = a[0], target = a[1];
      if(err === target) return true;
      if(!err || !err.__gerr) return false;
      for(const e2 of walkWraps(err)){
        if(e2 === target) return true;
        if(target && target.__gerr && e2.msg === target.msg) return true;
      }
      return false;
    });
    N('Unwrap', (a) => {
      const err = a[0];
      if(!err || !err.__gerr || err.wrap === undefined) return null;
      return Array.isArray(err.wrap) ? err.wrap[0] : err.wrap;
    });
    N('As', (a) => false);
    return m;`,
  'errors-ext'
);

/* ---------- 9. time: Now+UnixNano, Unix 构造, 真 ParseDuration ---------- */
repOnce(
  `    N('Now', () => ({__gtime: true, ns: iv.vclock || Date.now() * 1000000, Unix(){ return Math.floor((iv.vclock || Date.now() * 1000000) / 1e9); }, UnixMilli(){ return Math.floor((iv.vclock || Date.now() * 1000000) / 1e6); }}));`,
  `    const gtime = (ns) => ({__gtime: true, ns,
      Unix(){ return Math.floor(ns / 1e9); },
      UnixMilli(){ return Math.floor(ns / 1e6); },
      UnixNano(){ return ns; },
      Add(d2){ return gtime(ns + iv.toNum(d2)); },
      Sub(t2){ return ns - (t2 && t2.__gtime ? t2.ns : 0); },
    });
    N('Now', () => gtime(iv.vclock || Date.now() * 1000000));
    N('Unix', (a) => gtime(iv.toNum(a[0]) * 1e9 + (a.length > 1 ? iv.toNum(a[1]) : 0)));`,
  'time-now'
);
repOnce(
  `    N('Duration', () => 0);
    N('ParseDuration', () => 0);
    return m;`,
  `    N('Duration', (a) => iv.toNum(a[0]));
    N('ParseDuration', (a) => {
      const s2 = String(a[0]).trim();
      const unitNs = { ns: 1, us: 1000, '\\u00b5s': 1000, '\\u03bcs': 1000, ms: 1000000, s: 1000000000, m: 60000000000, h: 3600000000000 };
      const re = /^([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))(ns|us|\\u00b5s|\\u03bcs|ms|s|m|h)/;
      let rest = s2, sign = 1, total = 0;
      if(rest.startsWith('-')){ sign = -1; rest = rest.slice(1); }
      else if(rest.startsWith('+')) rest = rest.slice(1);
      while(rest.length){
        const mm = re.exec(rest);
        if(!mm) return new GTuple([0, new GError('time: invalid duration ' + JSON.stringify(s2))]);
        total += parseFloat(mm[1]) * unitNs[mm[2]];
        rest = rest.slice(mm[0].length);
      }
      return new GTuple([sign * Math.round(total), null]);
    });
    return m;`,
  'time-parsedur'
);

/* ---------- 10. bytes 扩展 ---------- */
repOnce(
  `    N('Contains', (a) => { const hay = a[0] || [], needle = a[1] || []; const hs = hay.map(String.fromCharCode).join(''), ns = needle.map(String.fromCharCode).join(''); return hs.includes(ns); });
    return m;`,
  `    N('Contains', (a) => { const hay = a[0] || [], needle = a[1] || []; const hs = hay.map(String.fromCharCode).join(''), ns = needle.map(String.fromCharCode).join(''); return hs.includes(ns); });
    N('Equal', (a) => JSON.stringify(a[0] || []) === JSON.stringify(a[1] || []));
    N('Index', (a) => { const hs = (a[0] || []).map(String.fromCharCode).join(''), ns = (a[1] || []).map(String.fromCharCode).join(''); return hs.indexOf(ns); });
    N('Join', (a) => { const arr = a[0] || []; const sep = Array.isArray(a[1]) ? a[1].map(String.fromCharCode).join('') : String(a[1]); return arr.map(p => Array.isArray(p) ? p : []).reduce((acc, p, i) => acc.concat(i ? sep : [], p), []); });
    N('Repeat', (a) => { const b = a[0] || []; const n = iv.toNum(a[1]); const out = []; for(let i = 0; i < n; i++) out.push(...b); return out; });
    N('TrimSpace', (a) => { const s2 = (a[0] || []).map(String.fromCharCode).join('').trim(); return [...s2].map(c => c.charCodeAt(0)); });
    N('ToUpper', (a) => (a[0] || []).map(String.fromCharCode).join('').toUpperCase().split('').map(c => c.charCodeAt(0)));
    N('NewReader', (a) => ({__bytesreader: true, data: Array.isArray(a[0]) ? a[0].slice() : [], pos: 0,
      Read(){ const v = this.data[this.pos] === undefined ? null : this.data[this.pos]; if(v !== null) this.pos++; return v; },
      Len(){ return this.data.length - this.pos; },
    }));
    return m;`,
  'bytes-ext'
);

/* ---------- 11. os 扩展 ---------- */
repOnce(
  `    N('Getenv', () => '');
    return m;`,
  `    N('Getenv', () => '');
    N('Setenv', () => null);
    N('Hostname', () => 'samjs');
    N('Getpid', () => 1);
    N('Chdir', () => null);
    return m;`,
  'os-ext'
);

/* ---------- 12. unicode 扩展 ---------- */
repOnce(
  `    N('ToLower', (a) => String.fromCharCode(iv.toNum(a[0])).toLowerCase().charCodeAt(0));
    return m;`,
  `    N('ToLower', (a) => String.fromCharCode(iv.toNum(a[0])).toLowerCase().charCodeAt(0));
    N('IsSpace', (a) => /\\s/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsPunct', (a) => /[!-\\/:-@\\[-\`{-~]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsControl', (a) => { const c = iv.toNum(a[0]); return c < 32 || c === 127; });
    N('IsNumber', (a) => /[0-9]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsGraphic', (a) => { const c = iv.toNum(a[0]); return c >= 32 && c !== 127; });
    N('IsASCII', (a) => iv.toNum(a[0]) < 128);
    return m;`,
  'unicode-ext'
);

/* ---------- 13. 新增包: regexp / bufio / io/ioutil / unicode/utf8 / math/bits / encoding/json ---------- */
repOnce(
  `    return m;
  });
};

GoInterp.prototype.truthyLess`,
  `    return m;
  });

  // ---- regexp (RE2 常用子集, 基于 JS RegExp) ----
  reg('regexp', () => {
    const {m, N} = mkMod('regexp');
    const translate = (pat) => {
      let flags = '', p = String(pat);
      while(p.startsWith('(?i)')){ flags += 'i'; p = p.slice(4); }
      while(p.startsWith('(?s)')){ flags += 's'; p = p.slice(4); }
      return {p, flags};
    };
    const mk = (pat) => {
      const t = translate(pat);
      try { new RegExp(t.p, t.flags); } catch(e){ throw new GPanic(null, 'regexp: Compile(' + JSON.stringify(pat) + '): ' + e.message); }
      return {__gregexp: true, pat: String(pat), src: t.p, flags: t.flags,
        re(){ return new RegExp(this.src, this.flags); },
        reg(){ return new RegExp(this.src, this.flags + 'g'); },
        String(){ return this.pat; },
        NumSubexp(){ const opens = (this.pat.match(/[^\\\\]\\(/g) || []).length; const noncap = (this.pat.match(/\\(\\?:/g) || []).length; return opens - noncap; },
        MatchString(s2){ return this.re().test(String(s2)); },
        FindString(s2){ const mm = this.re().exec(String(s2)); return mm ? mm[0] : ''; },
        FindStringIndex(s2){ const mm = this.re().exec(String(s2)); return mm ? [mm.index, mm.index + mm[0].length] : null; },
        FindAllString(s2, n2){ const s3 = String(s2); const n = n2 === undefined || n2 === null ? -1 : iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push(mm[0]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        FindAllStringIndex(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push([mm.index, mm.index + mm[0].length]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        FindStringSubmatch(s2){ const mm = this.re().exec(String(s2)); if(!mm) return null; return [...mm]; },
        FindAllStringSubmatch(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push([...mm]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        ReplaceAllString(s2, repl){ return String(s2).replace(this.reg(), String(repl)); },
        ReplaceAllLiteralString(s2, repl){ return String(s2).replace(this.reg(), () => String(repl)); },
        Split(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const parts = []; let last = 0; const re2 = this.reg(); let mm;
          while((mm = re2.exec(s3)) !== null){ if(mm[0] === ''){ re2.lastIndex++; continue; } parts.push(s3.slice(last, mm.index)); last = mm.index + mm[0].length; if(n > 0 && parts.length >= n - 1) break; }
          parts.push(s3.slice(last));
          return parts; },
      };
    };
    N('Compile', (a) => { const r = mk(a[0]); return new GTuple([r, null]); });
    N('MustCompile', (a) => mk(a[0]));
    N('MatchString', (a) => { try { return mk(a[0]).MatchString(a[1]); } catch(e){ return false; } });
    N('QuoteMeta', (a) => String(a[0]).replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&'));
    return m;
  });

  // ---- bufio (Scanner + Reader) ----
  reg('bufio', () => {
    const {m, N} = mkMod('bufio');
    const srcStr = (r) => {
      if(r && r.__stringsReader) return r.s;
      if(r && r.__gbuffer) return r.String();
      if(r && r.__bytesreader) return r.data.map(String.fromCharCode).join('');
      if(typeof r === 'string') return r;
      return '';
    };
    N('ScanLines', () => null);
    N('ScanWords', () => null);
    N('NewScanner', (a) => ({__gbuscan: true, src: srcStr(a[0]), mode: 'line', lines: null, idx: 0, cur: '',
      prep(){ if(this.lines === null){ if(this.mode === 'word'){ this.lines = this.src.split(/\\s+/).filter((x) => x !== ''); } else { this.lines = this.src.split('\\n'); if(this.lines.length && this.lines[this.lines.length - 1] === '') this.lines.pop(); } } },
      Scan(){ this.prep(); if(this.idx >= this.lines.length) return false; this.cur = this.lines[this.idx++]; return true; },
      Text(){ return this.cur; },
      Bytes(){ return [...this.cur].map(c => c.charCodeAt(0)); },
      Split(f){ this.mode = (f && f.__gnative && f.name === 'ScanWords') ? 'word' : 'line'; this.lines = null; return null; },
      Err(){ return null; },
    }));
    N('NewReader', (a) => ({__gbufread: true, s: srcStr(a[0]), pos: 0,
      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const i = s3.indexOf(String(d), this.pos); if(i < 0){ const out = s3.slice(this.pos); this.pos = s3.length; return new GTuple([out, null]); } const out = s3.slice(this.pos, i + String(d).length); this.pos = i + String(d).length; return new GTuple([out, null]); },
      ReadLine(){ if(this.pos >= this.s.length) return new GTuple(['', false, new GError('EOF')]); const i = this.s.indexOf('\\n', this.pos); if(i < 0){ const out = this.s.slice(this.pos); this.pos = this.s.length; return new GTuple([out, false, null]); } const out = this.s.slice(this.pos, i); this.pos = i + 1; return new GTuple([out, false, null]); },
    }));
    return m;
  });

  // ---- io/ioutil (内存文件) ----
  reg('io/ioutil', () => {
    const {m, N} = mkMod('io/ioutil');
    N('ReadFile', (a) => {
      const name = String(a[0]);
      const content = iv.gfiles[name];
      if(content === undefined) return new GTuple([null, new GError('open ' + name + ': no such file or directory')]);
      return new GTuple([...String(content)].map(c => c.charCodeAt(0)), null);
    });
    N('WriteFile', (a) => {
      const name = String(a[0]);
      const data = a[1];
      iv.gfiles[name] = Array.isArray(data) ? data.map(x => String.fromCharCode(iv.toNum(x))).join('') : String(data);
      return null;
    });
    N('ReadDir', () => Object.keys(iv.gfiles).sort());
    return m;
  });

  // ---- unicode/utf8 ----
  reg('unicode/utf8', () => {
    const {m, N} = mkMod('unicode/utf8');
    N('RuneCountInString', (a) => [...String(a[0])].length);
    N('RuneCount', (a) => [...String(a[0])].length);
    N('ValidString', () => true);
    N('RuneLen', (a) => { const c = iv.toNum(a[0]); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; });
    N('DecodeRuneInString', (a) => { const s2 = String(a[0]); if(!s2) return new GTuple([0, 0, false]); const ch = [...s2][0]; return new GTuple([ch.codePointAt(0), ch.length === 2 && ch.codePointAt(0) > 0xffff ? 2 : 1, true]); });
    N('UTF8Max', () => 4);
    return m;
  });

  // ---- math/bits ----
  reg('math/bits', () => {
    const {m, N} = mkMod('math/bits');
    const ones = (n) => { let c = 0, x = n >>> 0; while(x){ c += x & 1; x >>>= 1; } return c; };
    N('OnesCount', (a) => ones(iv.toNum(a[0])));
    N('OnesCount8', (a) => ones(iv.toNum(a[0])));
    N('OnesCount16', (a) => ones(iv.toNum(a[0])));
    N('OnesCount32', (a) => ones(iv.toNum(a[0])));
    N('OnesCount64', (a) => ones(iv.toNum(a[0])));
    N('TrailingZeros8', (a) => { const n = iv.toNum(a[0]) & 0xff; return n === 0 ? 8 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros16', (a) => { const n = iv.toNum(a[0]) & 0xffff; return n === 0 ? 16 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros32', (a) => { const n = iv.toNum(a[0]) >>> 0; return n === 0 ? 32 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros64', (a) => { let n = iv.toNum(a[0]); if(n === 0) return 64; let c = 0; while((n & 1) === 0){ c++; n = Math.floor(n / 2); } return c; });
    N('TrailingZeros', (a) => { const n = iv.toNum(a[0]) >>> 0; return n === 0 ? 32 : 31 - Math.clz32(n & -n); });
    N('Len32', (a) => { const n = iv.toNum(a[0]) >>> 0; return 32 - Math.clz32(n); });
    N('Len64', (a) => { const n = iv.toNum(a[0]); if(n <= 0) return n === 0 ? 0 : 64; let w = 0, x = n; while(x > 0){ w++; x = Math.floor(x / 2); } return w; });
    N('Len', (a) => { const n = iv.toNum(a[0]) >>> 0; return 32 - Math.clz32(n); });
    return m;
  });

  // ---- encoding/json ----
  reg('encoding/json', () => {
    const {m, N} = mkMod('encoding/json');
    const conv = (v) => {
      if(v === null || v === undefined) return null;
      if(Array.isArray(v)) return v.map(conv);
      if(typeof v === 'object' && !v.__gmap){
        const gm = new GMap();
        for(const k of Object.keys(v)) gm.m.set(hashGKey(k), [k, conv(v[k])]);
        gm.valType = null;
        return gm;
      }
      return v;
    };
    const toPlain = (v) => {
      if(v === null || v === undefined) return null;
      if(v && v.__ptr) return toPlain(ptrGet(v));
      if(typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
      if(Array.isArray(v)) return v.map(toPlain);
      if(v && v.__gmap){ const o = {}; for(const [k, val] of v.m.values()) o[String(k)] = toPlain(val); return o; }
      if(v && v.__struct){ const o = {}; for(const [k, c] of v.f) o[k] = toPlain(c.v); return o; }
      if(v && v.__gerr) return v.msg;
      return String(v);
    };
    N('Marshal', (a) => { try { return new GTuple([...JSON.stringify(toPlain(a[0]))].map(c => c.charCodeAt(0)), null); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });
    N('MarshalIndent', (a) => { try { const ind = a.length > 2 ? String(a[2]) : '  '; return new GTuple([...JSON.stringify(toPlain(a[0]), null, ind)].map(c => c.charCodeAt(0)), null); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });
    N('Unmarshal', (a) => {
      const raw = Array.isArray(a[0]) ? a[0].map(x => String.fromCharCode(iv.toNum(x))).join('') : String(a[0]);
      let data;
      try { data = JSON.parse(raw); } catch(e){ return new GError('json: ' + e.message); }
      const tgt = a[1];
      if(tgt && tgt.__ptr){
        const cur = ptrGet(tgt);
        if(cur && cur.__struct && data && !Array.isArray(data) && typeof data === 'object'){
          for(const k of Object.keys(data)){
            if(cur.f.has(k)){ const cell = cur.f.get(k); cell.v = conv(data[k]); }
          }
          return null;
        }
        ptrSet(tgt, conv(data));
        return null;
      }
      return null;
    });
    N('Valid', (a) => { try { JSON.parse(Array.isArray(a[0]) ? a[0].map(x => String.fromCharCode(iv.toNum(x))).join('') : String(a[0])); return true; } catch(e){ return false; } });
    return m;
  });
};

GoInterp.prototype.truthyLess`,
  'new-packages'
);

fs.writeFileSync(F, s);
console.log(log.join('\\n') + '\\ngo_patch9 done');
