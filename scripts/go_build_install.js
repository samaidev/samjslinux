/* go_build_install: go.js 装 build 工作区层 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
const payload = fs.readFileSync('/home/z/my-project/scripts/go_build_payload.txt', 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* 1. installStd reg 记录标准库路径集合 */
rep(`  const reg = (name, factory) => {
    const mod = factory();
    this.modules.set(name, mod);
    const short = name.split('/').pop();
    if(short && short !== name && !this.modules.has(short)) this.modules.set(short, mod);
  };`,
`  const reg = (name, factory) => {
    const mod = factory();
    this.modules.set(name, mod);
    const short = name.split('/').pop();
    if(short && short !== name && !this.modules.has(short)) this.modules.set(short, mod);
    GO_STDLIB_PATHS.add(name);
  };`, '1.reg-record');

/* 2. 插入 build 载荷 (在 Go3 导出前) */
rep(`globalThis.Go3 = {`,
payload + `
globalThis.Go3 = {`, '2.payload');

/* 3. Go3 导出扩展: build / runBuilt / buildRun */
rep(`globalThis.Go3 = {
  version: '1.23-samjs',
  async run(o){`,
`globalThis.Go3 = {
  version: '1.23-samjs',
  /* go build 语义: go.mod + 多文件同包 + 局部包导入 + init 链 + 编译期检查 */
  async build(o){
    try {
      const b = new GoBuild(o || {});
      const r = b.compile();
      return {ok: r.ok, errors: r.errors, artifact: r.ok ? {__gobuild: true, build: b} : null, pkgOrder: r.pkgOrder};
    } catch(e){ return {ok: false, errors: '# build\ninternal error: ' + (e && e.message || e) + '\n', artifact: null}; }
  },
  async runBuilt(art, o){
    o = o || {};
    if(!art || !art.__gobuild) return {ok: false, code: 1, error: 'go: 无有效构建产物, 请先 Go3.build\n'};
    const interp = new GoInterp(o);
    interp.installStd();
    interp.installBuiltins();
    const entry = await art.build.runInto(interp);
    if(!entry) return {ok: false, code: 1, error: '# command-line-arguments\nno main packages for build\n'};
    interp.globals = entry.env;
    // 拼接 entry 包源 (保留首个 package 子句, 其余注释掉避免重复解析)
    const pkg = art.build.pkgs.get(art.build.entryDir());
    const concat = pkg.files.map((f, i) => {
      const src = String(art.build.files[f.path]);
      return i === 0 ? src : src.replace(/^([ \t]*package\s+\w+)/m, '// $1');
    }).join('\n\n');
    return await interp.runTop(concat);
  },
  async buildRun(o){
    const b = await this.build(o);
    if(!b.ok) return {ok: false, code: 1, error: b.errors};
    return await this.runBuilt(b.artifact, o);
  },
  async run(o){`, '3.export-ext');

/* 4. fsReadGo 助手 (runBuilt 内引用) — 顶层函数 */
rep(`globalThis.Go3 = {`,
`function fsReadGo(path, art){ return String(art.build.files[path]); }
globalThis.Go3 = {`, '4.fsReadGo');

fs.writeFileSync(P, s);
console.log('安装完成:', n);
