/* py_stdlib2.js — py.js 扩充: ① scipy-lite 第三方包 ② csv 标准库 ③ textwrap 标准库
 * csv reader/writer 用 PyClass/PyInstance 引擎原生模式 (方法 a[0]=self) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
const rep = (from, to, tag, marker) => {
  if(marker && s.includes(marker)){ console.log('skip', tag, '(已安装)'); return; }
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
};
const scipySrc = fs.readFileSync('/home/z/my-project/scripts/py_pkg/scipy.py', 'utf8').replace(/\r\n/g, '\n');

/* ── 1. scipy 源码注入 + VPI 注册 ── */
s = s.replace(/^globalThis\.__pyPkgSrc\.scipy = .*$/gm, '');
const srcAssign = 'globalThis.__pyPkgSrc.scipy = ' + JSON.stringify(scipySrc) + ';\n';
rep(`/*__PY_VPI_START__*/function __pyPkgFactory(name, src, groups){`,
    srcAssign + `/*__PY_VPI_START__*/function __pyPkgFactory(name, src, groups){`,
    '1.scipy-src', "globalThis.__pyPkgSrc.scipy = '# scipy.py");
const SCIPY_VPI_ENTRY = `  'scipy': { version: '1.11.0', summary: '数值科学计算: 自适应积分 quad/黄金分割优化·括号扩张/brentq 求根/线性代数 solve·det·inv·norm/正态分布 norm/erf·gamma (纯 Python 自研)', deps: [], factory: function(iv){
      const mod = iv.execModuleSource('scipy', globalThis.__pyPkgSrc.scipy);
      const mk = (sub, names) => { const sm = new PyModule('scipy.' + sub); for(const k of names) if(mod.ns.has(k)) sm.ns.set(k, mod.ns.get(k)); mod.ns.set(sub, sm); return sm; };
      const lm = mk('linalg', ['solve', 'det', 'inv', 'lin_norm']);
      if(lm.ns.has('lin_norm')){ lm.ns.set('norm', lm.ns.get('lin_norm')); }   // scipy.linalg.norm (向量/矩阵范数)
      mk('integrate', ['quad']);
      mk('optimize', ['minimize_scalar', 'golden', 'brentq', '_expand_bracket']);
      mk('special', ['erf', 'gamma', 'gammaln']);
      mk('stats', ['norm', 'make_norm', '_NormDist']);   // scipy.stats.norm (分布, 与 linalg.norm 同名异义 — 真实 scipy 亦如此)
      return mod;
  } },
`;
rep(`  'requests': { version: '2.31.0', summary: 'HTTP 客户端: Node 侧同步真实网络(execFileSync curl), 重定向/Session/异常层级 (纯 Python 自研)', deps: [], factory: function(iv){`,
    SCIPY_VPI_ENTRY + `  'requests': { version: '2.31.0', summary: 'HTTP 客户端: Node 侧同步真实网络(execFileSync curl), 重定向/Session/异常层级 (纯 Python 自研)', deps: [], factory: function(iv){`,
    '2.scipy-vpi', "'scipy': { version: '1.11.0'");

/* ── 2. csv + textwrap 标准库模块 ── */
rep(`  math(iv){`,
`  csv(iv){
    const m = new PyModule('csv');
    const str = (x) => (x === null || x === undefined ? '' : String(x));
    const parse = (text, comma, quotechar) => {
      const rows = [];
      let row = [], field = '', inQ = false, i = 0, wasQ = false;
      const pushField = () => { row.push(field); field = ''; wasQ = false; };
      const pushRow = () => { if(field !== '' || inQ || wasQ) pushField(); rows.push(row); row = []; };
      while(i < text.length){
        const c = text[i];
        if(inQ){
          if(c === quotechar){
            if(text[i + 1] === quotechar){ field += quotechar; i += 2; continue; }
            inQ = false; wasQ = true; i++; continue;
          }
          field += c; i++; continue;
        }
        if(c === quotechar && field === ''){ inQ = true; i++; continue; }
        if(c === comma){ pushField(); i++; continue; }
        if(c === '\\n'){ pushRow(); i++; continue; }
        if(c === '\\r'){ if(text[i + 1] === '\\n'){ pushRow(); i += 2; } else { pushRow(); i++; } continue; }
        field += c; i++;
      }
      if(field !== '' || inQ || wasQ || row.length) pushRow();
      return rows;
    };
    const quoteField = (f, comma, quotechar) => {
      f = str(f);
      const needs = f.includes(comma) || f.includes(quotechar) || f.includes('\\n') || f.includes('\\r');
      if(!needs) return f;
      return quotechar + f.split(quotechar).join(quotechar + quotechar) + quotechar;
    };
    const sinkText = (v) => {
      if(typeof v === 'string') return v;
      if(v && v.__pyinst){
        const buf = v.attrs.get('buf');
        if(typeof buf === 'string') return buf;
      }
      return str(v);
    };
    const readerCls = new PyClass('reader');
    readerCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('_f', sinkText(a[1]));
      a[0].attrs.set('_idx', 0);
      a[0].attrs.set('_comma', ',');
      a[0].attrs.set('_q', '"');
      return null;
    }));
    readerCls.ns.set('__iter__', new PyNative('__iter__', (a) => a[0]));
    const nextFn = new PyNative('__next__', (a) => {
      const self = a[0];
      const rows = parse(self.attrs.get('_f'), self.attrs.get('_comma'), self.attrs.get('_q'));
      const idx = self.attrs.get('_idx');
      if(idx >= rows.length) throw new PyErr('StopIteration', '');
      self.attrs.set('_idx', idx + 1);
      return rows[idx];
    });
    readerCls.ns.set('__next__', nextFn);
    readerCls.ns.set('next', nextFn);
    readerCls.ns.set('read', nextFn);
    readerCls.ns.set('readline', nextFn);
    const writerCls = new PyClass('writer');
    writerCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('_sink', a[1]);
      a[0].attrs.set('_comma', ',');
      a[0].attrs.set('_q', '"');
      return null;
    }));
    writerCls.ns.set('writerow', new PyNative('writerow', (a) => {
      const self = a[0];
      const q = self.attrs.get('_q'), cm = self.attrs.get('_comma');
      const row = a[1] && a[1].__pylist === undefined && Array.isArray(a[1]) ? a[1] : [];
      const line = row.map((f) => quoteField(f, cm, q)).join(cm) + '\\n';
      const sink = self.attrs.get('_sink');
      if(sink && sink.__pyinst){
        const wf = getAttr(sink, 'write', iv);   // getAttr: PyNative 自动绑 self
        if(wf) callValue(wf, [line], {}, 0);
      } else if(sink && sink.__native){
        callValue(sink, [line], {}, 0);
      }
      return line.length;
    }));
    writerCls.ns.set('writerows', new PyNative('writerows', (a) => {
      const self = a[0];
      const rows = Array.isArray(a[1]) ? a[1] : [];
      for(const r of rows) callValue(getAttr(self, 'writerow', iv), [r], {}, 0);
      return null;
    }));
    m.ns.set('reader', new PyNative('reader', (a, kw) => {
      const inst = new PyInstance(readerCls);
      readerCls.ns.get('__init__').fn([inst, a[0]], kw || {});
      if(kw && kw.dialect !== undefined){
        // 方言简化: 分隔符/引号可经 dialect dict 覆盖
        const d = kw.dialect;
        if(d && d.__pydict){
          const dl = d.m || d;
          const cm = dl.get ? dl.get('delimiter') : undefined;
          if(cm !== undefined && cm !== null) inst.attrs.set('_comma', str(cm)[0] || ',');
          const qc = dl.get ? dl.get('quotechar') : undefined;
          if(qc !== undefined && qc !== null) inst.attrs.set('_q', str(qc)[0] || '"');
        }
      }
      return inst;
    }));
    m.ns.set('writer', new PyNative('writer', (a, kw) => {
      const inst = new PyInstance(writerCls);
      writerCls.ns.get('__init__').fn([inst, a[0]], kw || {});
      return inst;
    }));
    m.ns.set('excel', {delimiter: ',', quotechar: '"', doublequote: true, lineterminator: '\\r\\n', skipinitialspace: false});
    m.ns.set('excel_tab', {delimiter: '\\t', quotechar: '"', doublequote: true, lineterminator: '\\r\\n', skipinitialspace: false});
    m.ns.set('QUOTE_MINIMAL', 0);
    m.ns.set('QUOTE_ALL', 1);
    m.ns.set('QUOTE_NONNUMERIC', 2);
    m.ns.set('QUOTE_NONE', 3);
    const errCls = new PyClass('Error', 'Exception');
    m.ns.set('Error', errCls);
    return m;
  },
  textwrap(iv){
    const m = new PyModule('textwrap');
    const wrapText = (text, width) => {
      width = width || 70;
      const out = [];
      for(const para of String(text).split('\\n')){
        const words = para.split(' ').filter((w) => w !== '');
        let line = '';
        for(const w of words){
          if(line === ''){ line = w; continue; }
          if(line.length + 1 + w.length <= width){ line += ' ' + w; }
          else { out.push(line); line = w; }
        }
        if(line !== '') out.push(line);
        if(para === '') out.push('');
      }
      return out;
    };
    m.ns.set('wrap', new PyNative('wrap', (a) => wrapText(a[0], a.length > 1 ? pyToNum(a[1]) : 70)));
    m.ns.set('fill', new PyNative('fill', (a) => wrapText(a[0], a.length > 1 ? pyToNum(a[1]) : 70).join('\\n')));
    m.ns.set('dedent', new PyNative('dedent', (a) => {
      const lines = String(a[0]).split('\\n');
      let margin = null;
      for(const l of lines){
        if(l.trim() === '') continue;
        const ws = l.match(/^[ \\t]*/)[0];
        if(margin === null || ws.length < margin.length) margin = ws;
      }
      if(!margin) return String(a[0]);
      return lines.map((l) => l.startsWith(margin) ? l.slice(margin.length) : l.replace(/^[ \\t]*/, '')).join('\\n');
    }));
    m.ns.set('indent', new PyNative('indent', (a) => {
      const prefix = a.length > 1 && a[1] !== null && a[1] !== undefined ? str2(a[1]) : '    ';
      return String(a[0]).split('\\n').map((l) => l.trim() === '' ? l : prefix + l).join('\\n');
    }));
    const str2 = (x) => (x === null || x === undefined ? '' : String(x));
    m.ns.set('shorten', new PyNative('shorten', (a) => {
      const width = a.length > 1 ? pyToNum(a[1]) : 70;
      const t = String(a[0]).replace(/\\s+/g, ' ').trim();
      if(t.length <= width) return t;
      return t.slice(0, Math.max(0, width - 4)).replace(/\\s+\\S*$/, '') + '...';
    }));
    const twCls = new PyClass('TextWrapper');
    twCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('width', a.length > 1 ? pyToNum(a[1]) : 70);
      return null;
    }));
    twCls.ns.set('wrap', new PyNative('wrap', (a) => wrapText(a[1], a[0].attrs.get('width'))));
    twCls.ns.set('fill', new PyNative('fill', (a) => wrapText(a[1], a[0].attrs.get('width')).join('\\n')));
    m.ns.set('TextWrapper', twCls);
    return m;
  },
  math(iv){`, '3.csv-textwrap', '  csv(iv){');

fs.writeFileSync(P, s);
console.log('py.js 扩充完成:', n, '处');
