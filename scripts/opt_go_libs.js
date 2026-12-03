/* opt_go_libs.js — go.js 标准库扩充: slices/maps/cmp/context/log/encoding-csv/path/filepath 八包
 * + 引擎小扩展: __gprops 标记对象的字段赋值 (csv.Reader 等"可设字段的标准库对象") */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* ── 1. assignTo/assignToS: __gprops 对象字段直写 ── */
rep(`    if(lhs.t === 'sel'){
      const raw = await this.eval(lhs.x, env);
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = await this.eval(lhs.e, env);`,
`    if(lhs.t === 'sel'){
      const raw = await this.eval(lhs.x, env);
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      if(obj && obj.__gprops){ obj[lhs.name] = val; return; }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = await this.eval(lhs.e, env);`, '1a.assignTo-gprops');
rep(`      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = this.evS(lhs.e, env);
      if(p === GSLOW) return GSLOW;`,
`      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      if(obj && obj.__gprops){ obj[lhs.name] = val; return; }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = this.evS(lhs.e, env);
      if(p === GSLOW) return GSLOW;`, '1b.assignToS-gprops');

/* ── 2. 八个新包 (插在 // ---- fmt ---- 之前) ── */
rep(`  // ---- fmt ----
  reg('fmt', () => {`,
`  // ---- slices (Go 1.21) ----
  reg('slices', () => {
    const {m, N} = mkMod('slices');
    const callCmp = (fn, x, y) => {
      const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [x, y]);
      const v = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw);
      return iv.toNum(v);
    };
    const callBool = (fn, args) => {
      const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, args);
      const v = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw);
      return v === true;
    };
    N('Sort', (a) => { const arr = a[0]; if(Array.isArray(arr)) arr.sort(iv.cmpVals); return null; });
    N('SortFunc', (a) => { const arr = a[0], cmp = a[1]; if(!Array.isArray(arr)) return null; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => callCmp(cmp, arr[ia], arr[ib])); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('SortStableFunc', (a) => { const arr = a[0], cmp = a[1]; if(!Array.isArray(arr)) return null; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { const c = callCmp(cmp, arr[ia], arr[ib]); return c !== 0 ? c : ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('IsSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(iv.cmpVals(arr[i], arr[i-1]) < 0) return false; return true; });
    N('IsSortedFunc', (a) => { const arr = a[0], cmp = a[1]; for(let i = 1; i < arr.length; i++) if(callCmp(cmp, arr[i], arr[i-1]) < 0) return false; return true; });
    N('Contains', (a) => { const arr = a[0] || []; for(const x of arr) if(iv.gEq(x, a[1])) return true; return false; });
    N('Index', (a) => { const arr = a[0] || []; for(let i = 0; i < arr.length; i++) if(iv.gEq(arr[i], a[1])) return i; return -1; });
    N('IndexFunc', (a) => { const arr = a[0], f = a[1]; for(let i = 0; i < arr.length; i++) if(callBool(f, [arr[i]])) return i; return -1; });
    N('Equal', (a) => { const x = a[0] || [], y = a[1] || []; if(x.length !== y.length) return false; for(let i = 0; i < x.length; i++) if(!iv.gEq(x[i], y[i])) return false; return true; });
    N('EqualFunc', (a) => { const x = a[0] || [], y = a[1] || [], f = a[2]; if(x.length !== y.length) return false; for(let i = 0; i < x.length; i++) if(!callBool(f, [x[i], y[i]])) return false; return true; });
    N('Compare', (a) => { const x = a[0] || [], y = a[1] || []; const nn = Math.min(x.length, y.length); for(let i = 0; i < nn; i++){ const c = iv.cmpVals(x[i], y[i]); if(c !== 0) return c < 0 ? -1 : 1; } if(x.length < y.length) return -1; if(x.length > y.length) return 1; return 0; });
    N('CompareFunc', (a) => { const x = a[0] || [], y = a[1] || [], f = a[2]; const nn = Math.min(x.length, y.length); for(let i = 0; i < nn; i++){ const c = callCmp(f, x[i], y[i]); if(c !== 0) return c < 0 ? -1 : 1; } if(x.length < y.length) return -1; if(x.length > y.length) return 1; return 0; });
    N('Clone', (a) => Array.isArray(a[0]) ? a[0].slice() : null);
    N('Concat', (a) => { let out = []; for(const s0 of a) if(Array.isArray(s0)) out = out.concat(s0); return out; });
    N('Min', (a) => { let r = a[0]; for(const x of a) if(iv.cmpVals(x, r) < 0) r = x; return r; });
    N('Max', (a) => { let r = a[0]; for(const x of a) if(iv.cmpVals(x, r) > 0) r = x; return r; });
    N('BinarySearch', (a) => { const arr = a[0] || [], t = a[1]; let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(iv.cmpVals(arr[mid], t) < 0) lo = mid + 1; else hi = mid; } if(lo < arr.length && iv.gEq(arr[lo], t)) return new GTuple([lo, true]); return new GTuple([lo, false]); });
    N('BinarySearchFunc', (a) => { const arr = a[0] || [], t = a[1], cmp = a[2]; let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; const c = iv.toNum(iv.callFuncSyncGeneric({...cmp, recvVal: cmp.recvVal}, [arr[mid], t])); if(c < 0) lo = mid + 1; else hi = mid; } if(lo < arr.length && iv.toNum(iv.callFuncSyncGeneric({...cmp, recvVal: cmp.recvVal}, [arr[lo], t])) === 0) return new GTuple([lo, true]); return new GTuple([lo, false]); });
    N('Compact', (a) => { const arr = a[0] || []; const out = []; for(const x of arr) if(!out.length || !iv.gEq(out[out.length - 1], x)) out.push(x); return out; });
    N('CompactFunc', (a) => { const arr = a[0] || [], eq = a[1]; const out = []; for(const x of arr) if(!out.length || !iv.truthy(iv.callFuncSyncGeneric({...eq, recvVal: eq.recvVal}, [out[out.length - 1], x]))) out.push(x); return out; });
    N('Delete', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]), j = iv.toNum(a[2]); if(i < 0 || j > arr.length || i > j) return arr; arr.splice(i, j - i); return arr; });
    N('DeleteFunc', (a) => { const arr = a[0] || [], del = a[1]; return arr.filter((x) => !iv.truthy(iv.callFuncSyncGeneric({...del, recvVal: del.recvVal}, [x]))); });
    N('Insert', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]); const vs = a.slice(2); arr.splice(i, 0, ...vs); return arr; });
    N('Replace', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]), j = iv.toNum(a[2]); const vs = a.slice(3); arr.splice(i, j - i, ...vs); return arr; });
    N('Reverse', (a) => { const arr = a[0]; if(Array.isArray(arr)) arr.reverse(); return null; });
    return m;
  });

  // ---- maps (Go 1.21) ----
  reg('maps', () => {
    const {m, N} = mkMod('maps');
    N('Keys', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return []; return [...mp.m.values()].map((p) => p[0]); });
    N('Values', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return []; return [...mp.m.values()].map((p) => p[1]); });
    N('Clone', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return null; const out = new GMap(); out.valType = mp.valType; for(const [k, p] of mp.m) out.m.set(k, [p[0], p[1]]); return out; });
    return m;
  });

  // ---- cmp ----
  reg('cmp', () => {
    const {m, N} = mkMod('cmp');
    N('Compare', (a) => { const c = iv.cmpVals(a[0], a[1]); return c < 0 ? -1 : c > 0 ? 1 : 0; });
    N('Less', (a) => iv.cmpVals(a[0], a[1]) < 0);
    return m;
  });

  // ---- context ----
  reg('context', () => {
    const {m, N} = mkMod('context');
    const canceledErr = () => new GError('context canceled');
    const deadlineErr = () => new GError('context deadline exceeded');
    function mkCtx(parent, opts){
      const ch = new GChan(0);
      const ctx = {
        __gctx: true,
        __gprops: true,
        parent: parent || null,
        doneCh: ch,
        err: null,
        deadline: opts && opts.deadline !== undefined ? opts.deadline : (parent && parent.deadline !== undefined && parent.deadline !== null && parent.__gctx ? parent.deadline : null),
        kv: opts && opts.kv ? opts.kv : null,
        isTodo: !!(opts && opts.todo),
        Done(){ return ch; },
        Err(){ return ctx.err ? (ctx.err.__deadline ? deadlineErr() : canceledErr()) : null; },
        Deadline(){ return ctx.deadline !== null && ctx.deadline !== undefined ? new GTuple([{__gtime: true, ns: ctx.deadline}, true]) : new GTuple([null, false]); },
        Value(key){ let c = ctx; while(c){ if(c.kv && c.kv.has(String(key))) return c.kv.get(String(key)); if(c.parent && c.parent.__gctx){ c = c.parent; continue; } break; } return null; },
      };
      const cancel = () => {
        if(ctx.err) return;
        ctx.err = {__canceled: true};
        iv.chanClose(ch);
        if(opts && opts.timer) clearTimeout(opts.timer);
      };
      return {ctx, cancel};
    }
    const bg = mkCtx(null, {});
    const todo = mkCtx(null, {todo: true});
    m.ns.set('Background', new GNative('Background', () => bg.ctx));
    m.ns.set('TODO', new GNative('TODO', () => todo.ctx));
    N('WithValue', (a) => { const {ctx} = mkCtx(a[0] && a[0].__gctx ? a[0] : bg.ctx, {kv: new Map([[String(a[1]), a[2]]])}); return ctx; });
    N('WithCancel', (a) => { const {ctx, cancel} = mkCtx(a[0] && a[0].__gctx ? a[0] : bg.ctx, {}); return new GTuple([ctx, new GNative('cancel', () => cancel())]); });
    N('WithTimeout', (a) => {
      const parent = a[0] && a[0].__gctx ? a[0] : bg.ctx;
      const durNs = iv.toNum(a[1]);
      const nowNs = Date.now() * 1e6;
      const {ctx, cancel} = mkCtx(parent, {deadline: nowNs + durNs});
      const timer = setTimeout(() => { if(!ctx.err){ ctx.err = {__deadline: true}; iv.chanClose(ctx.doneCh); } }, Math.max(0, Math.min(durNs / 1e6, 3600e3)));
      ctx.__gprops = true;
      return new GTuple([ctx, new GNative('cancel', () => { clearTimeout(timer); cancel(); })]);
    });
    N('WithDeadline', (a) => {
      const parent = a[0] && a[0].__gctx ? a[0] : bg.ctx;
      const dl = a[1] && a[1].__gtime ? a[1].ns : iv.toNum(a[1]);
      const nowNs = Date.now() * 1e6;
      const {ctx, cancel} = mkCtx(parent, {deadline: dl});
      const timer = setTimeout(() => { if(!ctx.err){ ctx.err = {__deadline: true}; iv.chanClose(ctx.doneCh); } }, Math.max(0, Math.min((dl - nowNs) / 1e6, 3600e3)));
      ctx.__gprops = true;
      return new GTuple([ctx, new GNative('cancel', () => { clearTimeout(timer); cancel(); })]);
    });
    const canceledSentinel = canceledErr();
    m.ns.set('Canceled', new GNative('Canceled', () => canceledSentinel));
    m.ns.set('DeadlineExceeded', new GNative('DeadlineExceeded', () => deadlineErr()));
    return m;
  });

  // ---- log ----
  reg('log', () => {
    const {m, N} = mkMod('log');
    const state = {prefix: '', flags: 3};   // LstdFlags: 日期+时间
    const ts = () => {
      const d = new Date();
      const p2 = (x) => String(x).padStart(2, '0');
      return d.getFullYear() + '/' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ' ';
    };
    const emit = (msg) => iv.out(state.prefix + ts() + msg);
    const mkLogger = (pre) => ({__gprops: true, Printf: (a) => { emit((pre || '') + sprintfLike(a) + '\\n'); return null; }, Println: (a) => { emit((pre || '') + a.map((x) => iv.gStr(x)).join(' ') + '\\n'); return null; }, Print: (a) => { emit((pre || '') + a.map((x) => iv.gStr(x)).join('')); return null; }});
    const sprintfLike = (a) => { const f = String(a[0]); let out = '', ai = 1; for(let i = 0; i < f.length; i++){ if(f[i] === '%' && i + 1 < f.length && f[i+1] !== '%'){ out += iv.gStr(a[ai++]); i++; } else if(f[i] === '%' && f[i+1] === '%'){ out += '%'; i++; } else out += f[i]; } return out; };
    N('Printf', (a) => { emit(sprintfLike(a) + '\\n'); return null; });
    N('Println', (a) => { emit(a.map((x) => iv.gStr(x)).join(' ') + '\\n'); return null; });
    N('Print', (a) => { emit(a.map((x) => iv.gStr(x)).join('')); return null; });
    N('Fatalf', (a) => { emit(sprintfLike(a) + '\\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Fatalln', (a) => { emit(a.map((x) => iv.gStr(x)).join(' ') + '\\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Fatal', (a) => { emit(a.map((x) => iv.gStr(x)).join('') + '\\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Panicf', (a) => { const msg = sprintfLike(a); emit(msg + '\\n'); throw new GPanic(null, msg); });
    N('Panicln', (a) => { const msg = a.map((x) => iv.gStr(x)).join(' '); emit(msg + '\\n'); throw new GPanic(null, msg); });
    N('Panic', (a) => { const msg = a.map((x) => iv.gStr(x)).join(''); emit(msg + '\\n'); throw new GPanic(null, msg); });
    N('SetPrefix', (a) => { state.prefix = String(a[0]); return null; });
    N('SetFlags', (a) => { state.flags = iv.toNum(a[0]); return null; });
    N('SetOutput', () => null);
    N('New', (a) => mkLogger(''));
    m.ns.set('LstdFlags', 3);
    m.ns.set('Ldate', 1);
    m.ns.set('Ltime', 2);
    m.ns.set('Lshortfile', 16);
    m.ns.set('Llongfile', 32);
    m.ns.set('Lmsgprefix', 64);
    return m;
  });

  // ---- encoding/csv ----
  reg('encoding/csv', () => {
    const {m, N} = mkMod('encoding/csv');
    const readerContent = (r) => {
      if(typeof r === 'string') return r;
      if(r && r.__stringsReader) return r.s;
      if(r && r.__gbuffer) return r.String();
      if(r && r.__bytesreader) return r.data.map((c) => String.fromCharCode(c)).join('');
      return '';
    };
    const normComma = (c) => (typeof c === 'number' ? String.fromCharCode(c) : String(c || ','));
    function parseCsv(text, comma, lazyQuotes, trimLead){
      comma = normComma(comma);
      const rows = [];
      let row = [], field = '', inQ = false, i = 0, wasQ = false;
      const pushField = () => {
        let f = field;
        if(trimLead && !wasQ) f = f.replace(/^\\s+/, '');
        row.push(f);
        field = ''; wasQ = false;
      };
      const pushRow = () => { if(row.length > 0 || field !== '' || inQ) { if(field !== '' || inQ) pushField(); if(row.length) rows.push(row); } else rows.push(row); row = []; };
      while(i < text.length){
        const c = text[i];
        if(inQ){
          if(c === '"'){
            if(text[i+1] === '"'){ field += '"'; i += 2; continue; }
            inQ = false; wasQ = true; i++; continue;
          }
          field += c; i++; continue;
        }
        if(c === '"' && field === ''){ inQ = true; i++; continue; }
        if(c === comma){ pushField(); i++; continue; }
        if(c === '\\n'){ pushRow(); i++; continue; }
        if(c === '\\r'){ if(text[i+1] === '\\n'){ pushRow(); i += 2; } else { pushRow(); i++; } continue; }
        field += c; i++;
      }
      if(field !== '' || inQ || wasQ) pushField();
      if(row.length) rows.push(row);
      return rows;
    }
    const quoteField = (f, comma) => {
      const cm = normComma(comma);
      const needs = f.includes(cm) || f.includes('"') || f.includes('\\n') || f.includes('\\r');
      if(!needs) return f;
      return '"' + f.replace(/"/g, '""') + '"';
    };
    N('NewReader', (a) => {
      const content = readerContent(a[0]);
      const r = {
        __gprops: true,
        Comma: ',', LazyQuotes: false, TrimLeadingSpace: false, FieldsPerRecord: 0,
        ReadAll(){ return parseCsv(content, this.Comma, this.LazyQuotes, this.TrimLeadingSpace); },
        Read(){
          const rows = parseCsv(content, this.Comma, this.LazyQuotes, this.TrimLeadingSpace);
          this.__idx = (this.__idx || 0);
          if(this.__idx >= rows.length) return new GTuple([null, false]);
          const row = rows[this.__idx++];
          return new GTuple([row, true]);
        },
      };
      return r;
    });
    N('NewWriter', (a) => {
      let w = a[0];
      if(w && w.__ptr) w = w.cell.v;   // &buf 传入指针 → 解引用
      const writeStr = (str) => {
        if(w && w.__gbuffer){ w.WriteString(str); return; }
        if(w && w.__stringsBuilder){ w.parts.push(str); return; }
        if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      };
      return {
        __gprops: true,
        Comma: ',',
        Write(row){ const cm = normComma(this.Comma); writeStr(row.map((f) => quoteField(iv.gStr(f), cm)).join(cm) + '\\n'); return null; },
        WriteAll(rows){ for(const row of rows) this.Write(row); return null; },
        Flush(){ return null; },
        Error(){ return null; },
      };
    });
    const errSyntax = new GError('csv: syntax error');
    m.ns.set('ErrQuote', new GError('csv: bare quote'));
    m.ns.set('ErrFieldCount', new GError('csv: wrong number of fields'));
    return m;
  });

  // ---- path/filepath + path ----
  const filepathReg = (modName) => reg(modName, () => {
    const {m, N} = mkMod(modName);
    const isSep = (c) => c === '/';
    const clean = (p) => {
      if(p === '') return '.';
      const rooted = p[0] === '/';
      let out = [];
      for(const seg of p.split('/')){
        if(seg === '' || seg === '.') continue;
        if(seg === '..'){ if(out.length && out[out.length - 1] !== '..') out.pop(); else if(!rooted) out.push('..'); continue; }
        out.push(seg);
      }
      let r = out.join('/');
      if(rooted) r = '/' + r;
      if(r === '') return '.';
      return r;
    };
    const join = (parts) => clean(parts.filter((x) => x !== '').join('/'));
    const base = (p) => { if(p === '') return '.'; p = clean(p); if(p === '/') return '/'; const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); };
    const dir = (p) => { if(p === '') return '.'; p = clean(p); if(p === '/') return '/'; const i = p.lastIndexOf('/'); if(i < 0) return '.'; if(i === 0) return '/'; return p.slice(0, i); };
    const ext = (p) => { const b = base(p); const i = b.lastIndexOf('.'); if(i <= 0) return ''; return b.slice(i); };
    const split = (p) => { const i = p.lastIndexOf('/'); return new GTuple([i < 0 ? '' : p.slice(0, i + 1), i < 0 ? p : p.slice(i + 1)]); };
    const isAbs = (p) => typeof p === 'string' && p.startsWith('/');
    const match = (pat, str) => {
      // glob: * ? [class] \ 转义
      let pi = 0, si = 0, starPi = -1, starSi = -1;
      while(si < str.length){
        if(pi < pat.length){
          const pc = pat[pi];
          if(pc === '?'){ pi++; si++; continue; }
          if(pc === '*'){ starPi = pi++; starSi = si; continue; }
          if(pc === '['){
            let j = pi + 1, neg = false, matched = false;
            if(pat[j] === '^' || pat[j] === '!'){ neg = true; j++; }
            let first = true;
            while(j < pat.length && (pat[j] !== ']' || first)){
              if(pat[j] === '-' && j + 1 < pat.length && pat[j+1] !== ']'){
                if(str[si] >= pat[j-1] && str[si] <= pat[j+1]) matched = true;
                j += 2; continue;
              }
              if(pat[j] === str[si]) matched = true;
              j++; first = false;
            }
            if(j >= pat.length) return false;
            if(matched !== neg){ pi = j + 1; si++; continue; }
            // 不匹配 → 回溯到 *
          } else if(pc === '\\\\' && pi + 1 < pat.length){
            if(pat[pi + 1] === str[si]){ pi += 2; si++; continue; }
          } else if(pc === str[si]){ pi++; si++; continue; }
        }
        if(starPi >= 0){ pi = starPi + 1; si = ++starSi; continue; }
        return false;
      }
      while(pi < pat.length && pat[pi] === '*') pi++;
      return pi === pat.length;
    };
    const rel = (basep, targ) => {
      const b = clean(basep).split('/'), t = clean(targ).split('/');
      if(basep === targ) return '.';
      let i = 0;
      while(i < b.length && i < t.length && b[i] === t[i]) i++;
      if(i === 0) return clean(targ);
      const ups = b.length - i;
      const downs = t.slice(i);
      if(ups === 0 && downs.length === 0) return '.';
      return [...Array(ups).fill('..'), ...downs].join('/') || '.';
    };
    N('Clean', (a) => clean(String(a[0])));
    N('Join', (a) => join(a.map(String)));
    N('Base', (a) => base(String(a[0])));
    N('Dir', (a) => dir(String(a[0])));
    N('Ext', (a) => ext(String(a[0])));
    N('Split', (a) => split(String(a[0])));
    N('IsAbs', (a) => isAbs(a[0]));
    N('Match', (a) => match(String(a[0]), String(a[1])));
    N('Rel', (a) => rel(String(a[0]), String(a[1])));
    N('ToSlash', (a) => String(a[0]).replace(/\\\\/g, '/'));
    N('FromSlash', (a) => String(a[0]).replace(/\\//g, '\\\\'));
    if(modName === 'path/filepath'){
      N('VolumeName', () => '');
      N('Abs', (a) => (isAbs(a[0]) ? clean(String(a[0])) : clean('/' + String(a[0]))));
      N('Walk', (a) => { const e = new GError('filepath.Walk 需要真实文件系统 (虚拟环境不支持)'); throw e; });
      N('WalkDir', (a) => { const e = new GError('filepath.WalkDir 需要真实文件系统 (虚拟环境不支持)'); throw e; });
    }
    return m;
  });
  filepathReg('path/filepath');
  filepathReg('path');

  // ---- fmt ----
  reg('fmt', () => {`, '2.new-packages');

fs.writeFileSync(P, s);
console.log('go.js 标准库扩充完成:', n, '处');
