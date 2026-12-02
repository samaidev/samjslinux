#!/usr/bin/env node
/* py_patch8_import.js — import 系统 + pip 虚拟包管理 + VPI(torch/numpy/pandas) + @ 运算符
 * 全部改动 marker 化, 可重复运行(重跑替换 marker 区间)。包源码从 scripts/py_pkg/*.py 读取嵌入。
 */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(F, 'utf8');
const log = [];
const fail = (t) => { log.push('MISS ' + t); fs.writeFileSync(F, s); console.log(log.join('\n')); process.exit(1); };
const ok = (t) => log.push('ok   ' + t);

/* 一次性替换(已应用则跳过) */
const repOnce = (from, to, tag) => {
  if(s.includes(to)){ log.push('skip ' + tag); return; }
  if(!s.includes(from)) fail(tag);
  s = s.replace(from, to);
  ok(tag);
};
/* marker 区间替换(首次: 锚点前插入; 重跑: 替换区间) */
const repMarked = (anchor, startMark, endMark, body, tag) => {
  const si = s.indexOf(startMark);
  if(si >= 0){
    const ei = s.indexOf(endMark, si);
    if(ei < 0) fail(tag + '(end marker 丢失)');
    s = s.slice(0, si) + startMark + body + endMark + s.slice(ei + endMark.length);
    log.push('re   ' + tag);
    return;
  }
  if(!s.includes(anchor)) fail(tag);
  s = s.replace(anchor, startMark + body + endMark + '\n' + anchor);
  ok(tag);
};

/* ---------- 1. @ 运算符: __matmul__ / __rmatmul__ ---------- */
repOnce(
  `'<<': '__lshift__', '>>': '__rshift__'};`,
  `'<<': '__lshift__', '>>': '__rshift__', '@': '__matmul__'};`,
  'binop @'
);
repOnce(
  `'**': '__rpow__'};`,
  `'**': '__rpow__', '@': '__rmatmul__'};`,
  'binop r@'
);

/* ---------- 2. importModule 重写 + 用户模块 + 包执行器 ---------- */
const importMod = `/*__IMPORT_MOD_START__*/
  importModule(name, line){
    if(this.modCache.has(name)) return this.modCache.get(name);
    const factories = globalThis.__pyModules || {};
    const vpi = globalThis.__pyVPI || {};
    const installed = globalThis.__pyInstalled || new Set();
    // 1) 已安装的 pip 第三方包 (pip install 的版本覆盖内置垫片)
    if(vpi[name] && installed.has(name)){
      const mod = vpi[name].factory(this);
      this.modCache.set(name, mod);
      return mod;
    }
    // 2) 内置模块
    if(factories[name]){
      const mod = factories[name](this);
      this.modCache.set(name, mod);
      return mod;
    }
    // 3) 用户模块 (虚拟FS: run({fs}) + Py.loadModule)
    const src = this.userModuleSource(name);
    if(src !== null){
      const mod = this.execModuleSource(name, src);
      const dot = name.lastIndexOf('.');
      if(dot > 0){
        try {
          const parent = this.importModule(name.slice(0, dot), line);
          if(parent && parent.ns) parent.ns.set(name.slice(dot + 1), mod);
        } catch(e3){ /* 父模块加载失败不阻断子模块 */ }
      }
      this.modCache.set(name, mod);
      return mod;
    }
    // 4) 已加载父模块命名空间中的子模块 (torch.nn / pkg.tools)
    const dot2 = name.lastIndexOf('.');
    if(dot2 > 0){
      try {
        const parent = this.importModule(name.slice(0, dot2), line);
        const sub = parent.ns && parent.ns.get(name.slice(dot2 + 1));
        if(sub){ this.modCache.set(name, sub); return sub; }
      } catch(e2){ /* 父模块不存在则按未找到报错 */ }
    }
    // 5) 报错: 区分可 pip 安装的第三方包 / 内置清单
    let hint = " (自研引擎内置: math random json hashlib string time datetime re itertools collections functools os sys statistics)";
    if(vpi[name]) hint = " — 可用第三方包, 请先运行: import pip; pip.install('" + name + "')";
    else {
      const names2 = Object.keys(vpi);
      if(names2.length) hint = " (可用第三方包: " + names2.join(', ') + " — import pip; pip.install('<名>'); 内置: math random json hashlib string time datetime re itertools collections functools os sys statistics)";
    }
    throw new PyErr('ModuleNotFoundError', "No module named '" + name + "'" + hint);
  }
  userModuleSource(name){
    const files = Object.assign({}, globalThis.__pyUserFiles || {}, this.fs || {});
    const cands = [name, name + '.py', name.replace(/\\./g, '/') + '.py', name.replace(/\\./g, '/') + '/__init__.py'];
    for(const c of cands){
      if(Object.prototype.hasOwnProperty.call(files, c) && typeof files[c] === 'string') return files[c];
    }
    return null;
  }
  execModuleSource(name, src){
    const prog = parsePy(lexPy(src));
    const env = new Env(null);
    if(this.builtinsEnv) env.parent = this.builtinsEnv;
    env.setLocal('__name__', name);
    const saved = this.modEnv;
    this.modEnv = env;
    try { this.execBlock(prog, env); }
    finally { this.modEnv = saved; }
    const mod = new PyModule(name);
    for(const [k, v] of env.v) mod.ns.set(k, v);
    return mod;
  }
/*__IMPORT_MOD_END__*/`;
{
  const sm = '/*__IMPORT_MOD_START__*/';
  const em = '/*__IMPORT_MOD_END__*/';
  if(s.includes(sm)){
    const si = s.indexOf(sm);
    const ei = s.indexOf(em, si);
    if(ei < 0) fail('import-mod(end)');
    s = s.slice(0, si) + importMod + s.slice(ei + em.length);
    log.push('re   import-mod');
  } else {
    const orig = `  importModule(name, line){
    if(this.modCache.has(name)) return this.modCache.get(name);
    const factories = globalThis.__pyModules || {};
    if(!factories[name]){
      // 子模块导入: collections.abc → 先导入父模块, 再取其属性命名空间
      const dot = name.lastIndexOf('.');
      if(dot > 0){
        const parentName = name.slice(0, dot);
        try {
          const parent = this.importModule(parentName, line);
          const sub = parent.ns && parent.ns.get(name.slice(dot + 1));
          if(sub){ this.modCache.set(name, sub); return sub; }
        } catch(e2){ /* 父模块不存在则按原逻辑报错 */ }
      }
      throw new PyErr('ModuleNotFoundError', "No module named '" + name + "' (自研引擎内置: math random json hashlib string time datetime re itertools collections functools os sys statistics)");
    }
    const mod = factories[name](this);
    this.modCache.set(name, mod);
    return mod;
  }`;
    if(!s.includes(orig)) fail('import-mod');
    s = s.replace(orig, importMod);
    ok('import-mod');
  }
}

/* ---------- 3. 包源码嵌入 (scripts/py_pkg/*.py) ---------- */
const pkgDir = '/home/z/my-project/scripts/py_pkg';
const pkgSrc = {};
for(const p of ['torch', 'numpy', 'pandas']){
  pkgSrc[p] = fs.readFileSync(pkgDir + '/' + p + '.py', 'utf8');
}
repMarked(
  `globalThis.__pyModules = {`,
  `/*__PY_PKG_SRC_START__*/`,
  `/*__PY_PKG_SRC_END__*/`,
  `globalThis.__pyPkgSrc = ${JSON.stringify(pkgSrc)};`,
  'pkg-src'
);

/* ---------- 4. VPI 注册 + 安装状态 ---------- */
const vpiBody = `function __pyPkgFactory(name, src, groups){
  return function(iv){
    const mod = iv.execModuleSource(name, src);
    for(const sub of Object.keys(groups)){
      const sm = new PyModule(name + '.' + sub);
      for(const n of groups[sub]){
        if(mod.ns.has(n)){ sm.ns.set(n, mod.ns.get(n)); mod.ns.delete(n); }
      }
      mod.ns.set(sub, sm);
    }
    return mod;
  };
}
globalThis.__pyVPI = {
  'torch':   { version: '2.5.0', summary: 'PyTorch 风格张量 + autograd + nn + optim (纯 Python 自研)', deps: [], factory: __pyPkgFactory('torch', globalThis.__pyPkgSrc.torch, { nn: ['Module','Linear','ReLU','Tanh','Sigmoid','Sequential','MSELoss'], optim: ['SGD','Adam'] }) },
  'numpy':   { version: '1.26.0', summary: 'N 维数组 + 广播 + 线性代数 + ufunc (纯 Python 自研)', deps: [], factory: function(iv){
      const mod = iv.execModuleSource('numpy', globalThis.__pyPkgSrc.numpy);
      const rm = new PyModule('numpy.random');
      const rmap = { seed: '_rseed', random: '_rrandom', randn: '_rrandn', uniform: '_runiform', randint: '_rint' };
      for(const k of Object.keys(rmap)) if(mod.ns.has(rmap[k])) rm.ns.set(k, mod.ns.get(rmap[k]));
      mod.ns.set('random', rm);
      const lm = new PyModule('numpy.linalg');
      if(mod.ns.has('_lnorm')) lm.ns.set('norm', mod.ns.get('_lnorm'));
      if(mod.ns.has('_lmatpow')) lm.ns.set('matrix_power', mod.ns.get('_lmatpow'));
      mod.ns.set('linalg', lm);
      return mod;
  } },
  'pandas':  { version: '2.2.0', summary: 'DataFrame/Series 表格数据分析 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('pandas', globalThis.__pyPkgSrc.pandas, {}) },
};
globalThis.__pyInstalled = new Set();
try {
  if(typeof localStorage !== 'undefined'){
    const saved = localStorage.getItem('samjs_pip');
    if(saved){ for(const n of JSON.parse(saved)) globalThis.__pyInstalled.add(n); }
  }
} catch(e){ /* Node 环境 */ }`;
repMarked(
  `globalThis.__pyModules = {`,
  `/*__PY_VPI_START__*/`,
  `/*__PY_VPI_END__*/`,
  vpiBody,
  'vpi'
);

/* ---------- 5. pip 模块 (工厂表首个成员) ---------- */
const pipMod = `  /*__PIP_MOD_START__*/
  pip(iv){
    const m = new PyModule('pip');
    const VPI = () => globalThis.__pyVPI || {};
    const INST = () => { if(!globalThis.__pyInstalled) globalThis.__pyInstalled = new Set(); return globalThis.__pyInstalled; };
    const persist = () => { try { if(typeof localStorage !== 'undefined') localStorage.setItem('samjs_pip', JSON.stringify(Array.from(INST()))); } catch(e){} };
    const doInstall = (name) => {
      const v = VPI()[name];
      if(!v) throw new PyErr('ModuleNotFoundError', "pip: 虚拟包源中没有 '" + name + "' (可用: " + Object.keys(VPI()).join(', ') + ")");
      if(INST().has(name)){ iv.out('Requirement already satisfied: ' + name + '\\n'); return; }
      if(v.deps) for(const d of v.deps){ if(!INST().has(d)) doInstall(d); }
      iv.out('Collecting ' + name + '\\n  Downloading ' + name + '-' + v.version + '-mini (virtual index)\\nInstalling collected packages: ' + name + '\\nSuccessfully installed ' + name + '-' + v.version + '-mini\\n');
      INST().add(name);
      persist();
    };
    m.ns.set('install', new PyNative('install', (a) => { for(const n of a) doInstall(String(n)); return null; }));
    m.ns.set('uninstall', new PyNative('uninstall', (a) => {
      const n = String(a[0]);
      if(!INST().has(n)) throw new PyErr('ModuleNotFoundError', "pip: '" + n + "' 未安装");
      INST().delete(n);
      persist();
      iv.out('Successfully uninstalled ' + n + '-mini\\n');
      return null;
    }));
    m.ns.set('list', new PyNative('list', () => { const out = []; for(const n of Array.from(INST()).sort()) { const v = VPI()[n]; out.push(n + '==' + (v ? v.version : '?')); } return out; }));
    m.ns.set('show', new PyNative('show', (a) => {
      const n = String(a[0]);
      const v = VPI()[n];
      if(!v || !INST().has(n)) return 'Package not found: ' + n;
      return 'Name: ' + n + '\\nVersion: ' + v.version + '-mini\\nSummary: ' + v.summary + '\\nSource: SamJS Virtual Package Index (自研实现)';
    }));
    m.ns.set('search', new PyNative('search', () => { const out = []; for(const n of Object.keys(VPI()).sort()){ const v = VPI()[n]; out.push(n + ' (' + v.version + '-mini) — ' + v.summary); } return out; }));
    return m;
  },
  /*__PIP_MOD_END__*/`;
{
  const sm = '  /*__PIP_MOD_START__*/';
  const em = '  /*__PIP_MOD_END__*/';
  if(s.includes(sm)){
    const si = s.indexOf(sm);
    const ei = s.indexOf(em, si);
    if(ei < 0) fail('pip-mod(end)');
    s = s.slice(0, si) + pipMod + s.slice(ei + em.length);
    log.push('re   pip-mod');
  } else {
    const anchor = `globalThis.__pyModules = {
  heapq(iv){`;
    if(!s.includes(anchor)) fail('pip-mod');
    s = s.replace(anchor, `globalThis.__pyModules = {
` + pipMod + `
  heapq(iv){`);
    ok('pip-mod');
  }
}

/* ---------- 6. Py.loadModule API ---------- */
repOnce(
  `globalThis.Py = {
  version: '3.12.0-samjs',`,
  `globalThis.Py = {
  version: '3.12.0-samjs',
  loadModule(name, src){ if(!globalThis.__pyUserFiles) globalThis.__pyUserFiles = {}; globalThis.__pyUserFiles[String(name)] = String(src); return null; },
  packages(){ return Array.from(globalThis.__pyInstalled || new Set()); },`,
  'Py.loadModule'
);

/* ---------- 7. 裸 dotted import 绑定根包 (Python 语义) ---------- */
repOnce(
  `      case 'import': {
        const mod = this.importModule(st.mod, st.line);
        env.setGlobalAware(st.as || st.mod.split('.')[0], mod, this.modEnv);
        return;
      }`,
  `      case 'import': {
        const mod = this.importModule(st.mod, st.line);
        // import a.b 裸导入绑定根包(a); import a.b as c 绑定子模块 c (Python 语义)
        let bindv = mod;
        if(!st.as && st.mod.indexOf('.') > 0){
          bindv = this.modCache.get(st.mod.split('.')[0]) || mod;
        }
        env.setGlobalAware(st.as || st.mod.split('.')[0], bindv, this.modEnv);
        return;
      }`,
  'import-bind-root'
);

fs.writeFileSync(F, s);
console.log(log.join('\n'));
console.log('py_patch8 done');
