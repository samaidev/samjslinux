
/* ---------------- 终端渲染 ---------------- */
const Term = {
  ready:false, buf:[],
  init(){ this.ready = true; this.out = document.getElementById('out'); this.inline = document.getElementById('inline'); this.out.innerHTML = ''; },
  write(s){
    s = String(s); this.buf.push(s);
    if(!this.ready) return;
    this.out.innerHTML += ansi2html(s);
    this.scroll();
  },
  scroll(){ try{ const w = document.getElementById('termwrap'); w.scrollTop = w.scrollHeight; }catch(e){} },
  setInline(t){
    t = String(t); this.buf.push('\x00in:'+t+'\x00');
    if(this.ready) this.inline.innerHTML = esc(t) + '<span class="cur"></span>';
  },
  clearInline(){
    this.buf.push('\x00in:\x00');
    if(this.ready) this.inline.innerHTML = '';
  },
  clear(){ if(this.ready) this.out.innerHTML = ''; ansiState = {}; this.buf.push('\x00clear\x00'); },
  dump(){ return this.buf.join(''); },
  resetBuf(){ this.buf.length = 0; }
};

/* ---------------- Shell 状态 ---------------- */
const S = {
  env:{USER:'sam', HOME:'/root', HOSTNAME:'samjs', SHELL:'/bin/samsh', TERM:'xterm-256color', LANG:'C.UTF-8', PATH:'/usr/local/bin:/usr/bin:/bin'},
  cwd:'/root', code:0, hist:[], histIdx:-1,
  chain:Promise.resolve(),
  repl:null, pySession:null, bootT:Date.now()
};
let kbResolve = null, stdinProvider = null;
function readStdin(){
  if(stdinProvider) return Promise.resolve(stdinProvider());
  return new Promise(res => { kbResolve = res; });
}
const IO = { w:s=>Term.write(s), e:s=>Term.write(s), readLine:readStdin };

function promptStr(){
  if(S.repl === 'py') return '>>> ';
  const home = S.env.HOME, cwd = S.cwd;
  const p = cwd === home ? '~' : cwd.startsWith(home+'/') ? '~'+cwd.slice(home.length) : cwd;
  return S.env.USER+'@'+S.env.HOSTNAME+':'+p+'$ ';
}
function saveHist(){ try{ if(typeof localStorage !== 'undefined') localStorage.setItem(LS_HIST, JSON.stringify(S.hist.slice(-100))); }catch(e){} }

/* ---------------- 行分词 (引号 / 转义 / && / 重定向符号) ---------------- */
function shellTokens(line){
  const toks = []; let cur = '', has = false; let i = 0;
  while(i < line.length){
    const c = line[i];
    if(c === ' ' || c === '\t'){ if(has){ toks.push(cur); cur = ''; has = false; } i++; continue; }
    if(c === '\\'){ if(i+1 < line.length){ cur += line[i+1]; has = true; i += 2; } else { cur += '\\'; has = true; i++; } continue; }
    if(c === "'"){ i++; while(i < line.length && line[i] !== "'"){ cur += line[i++]; } i++; has = true; continue; }
    if(c === '"'){
      i++;
      while(i < line.length && line[i] !== '"'){
        if(line[i] === '\\'){
          const n = line[i+1];
          cur += n === 'n' ? '\n' : n === 't' ? '\t' : n === undefined ? '\\' : n;
          i += 2; continue;
        }
        cur += line[i++];
      }
      i++; has = true; continue;
    }
    if(c === '$'){
      if(line[i+1] === '?'){ cur += String(S.code); has = true; i += 2; continue; }
      const m = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(line.slice(i+1));
      if(m){ cur += S.env[m[1]] !== undefined ? S.env[m[1]] : ''; has = true; i += 1 + m[0].length; continue; }
    }
    if(c === '&' && line[i+1] === '&'){ if(has){ toks.push(cur); cur = ''; has = false; } toks.push('&&'); i += 2; continue; }
    if(c === '>' || c === '<'){ if(has){ toks.push(cur); cur = ''; has = false; } if(c === '>' && line[i+1] === '>'){ toks.push('>>'); i += 2; } else { toks.push(c); i++; } continue; }
    if(c === '|'){ if(has){ toks.push(cur); cur = ''; has = false; } toks.push('|'); i++; continue; }
    cur += c; has = true; i++;
  }
  if(has) toks.push(cur);
  return toks;
}

const CMDS = {};
function def(n, d, fn){ CMDS[n] = {d, fn}; }
function cmdErr(name, e){ return name + ': 内部错误: ' + (e && e.message ? e.message : e) + '\n'; }

async function runLine(line){
  line = String(line).trim();
  if(!line) return;
  if(S.repl === 'py'){ await pyReplLine(line); return; }
  const toks = shellTokens(line);
  const parts = [];
  let cur = [];
  for(const t of toks){ if(t === '&&'){ parts.push(cur); cur = []; } else cur.push(t); }
  parts.push(cur);
  for(const part of parts){
    const code = await execPart(part);
    S.code = code;
    if(code !== 0) break;
  }
}

async function execPart(tokens){
  if(tokens.includes('|')){ Term.write('samsh: 管道 | 在模拟 shell 中暂不支持\n'); return 2; }
  let redir = null; const args = [];
  for(let i=0; i<tokens.length; i++){
    const t = tokens[i];
    if(t === '>' || t === '>>'){
      const f = tokens[++i];
      if(f === undefined || f === '>' || f === '>>' || f === '<'){ Term.write('samsh: syntax error near unexpected token\n'); return 2; }
      redir = {op:t, file:f}; continue;
    }
    if(t === '<'){ Term.write('samsh: 输入重定向 < 在模拟 shell 中暂不支持\n'); return 2; }
    args.push(t);
  }
  if(!args.length) return 0;
  const name = args[0];
  const out = [];
  const io = redir ? {w:s=>out.push(String(s)), e:s=>Term.write(s), readLine:readStdin} : IO;
  let code;
  if(name.startsWith('./') || name.startsWith('/')){
    code = await execBinary(name, args.slice(1), io);
  } else if(CMDS[name]){
    try{ code = await CMDS[name].fn(args.slice(1), io) || 0; }
    catch(e){ io.e(cmdErr(name, e)); code = 1; }
  } else {
    io.e('samsh: ' + name + ': 未找到命令 (输入 help 查看可用命令)\n'); code = 127;
  }
  if(redir){
    const data = out.join('');
    if(redir.op === '>>') FS.append(redir.file, data, S.cwd);
    else FS.write(redir.file, data, S.cwd);
  }
  return code || 0;
}

async function execBinary(name, args, io){
  const np = FS.norm(name, S.cwd);
  const node = FS.lookup(np);
  if(!node){ io.e('samsh: ' + name + ': 没有那个文件或目录\n'); return 127; }
  if(node.t === 'd'){ io.e('samsh: ' + name + ': 是一个目录\n'); return 126; }
  if(!node.x){
    io.e('samsh: ' + name + ': 无法执行 — 只有 g++ / go build 编译产生的可执行文件可以 ./ 运行\n');
    return 126;
  }
  const src = FS.read(node.x.src);
  if(src === null){ io.e('samsh: ' + name + ': 源文件 ' + node.x.src + ' 已不存在\n'); return 1; }
  const base = node.x.src.split('/').pop();
  if(node.x.lang === 'go' || node.x.lang === 'goreal'){
    const r = await Runtimes.run('go', {code: src});
    if(!r.fallback) return r.stopped ? 130 : (r.ok ? 0 : 1);
    io.e(A.gray + '[真实 Go 编译服务不可用 (' + r.reason + ') — 回退内置模拟]\n' + A.R);
    try{
      const prog = goParse(src);
      await goRun(prog, io);
      return 0;
    }catch(x){
      if(x && x.__panic){
        io.e('panic: ' + x.__panic.msg + '\n\ngoroutine 1 [running]:\nmain.main()\n\t' + node.x.src + ':' + (x.__panic.line || 1) + ' +0x1a\n');
        return 2;
      }
      if(x && x.__goerr){ io.e('# command-line-arguments\n' + base + ':' + x.__goerr.line + ':' + x.__goerr.col + ': ' + x.__goerr.msg + '\n'); return 1; }
      io.e('go: 内部错误: ' + (x && x.message || x) + '\n');
      return 1;
    }
  }
  if(node.x.lang === 'cpp' || node.x.lang === 'cppreal'){
    const r = await Runtimes.run('cpp', {code: src, stdin: getStdinText(), fileName: base});
    if(!r.fallback) return r.stopped ? 130 : (r.ok ? (r.code || 0) : 1);
    io.e(A.gray + '[真实 g++ 服务不可用 (' + r.reason + ') — 回退内置模拟]\n' + A.R);
    try{
      const prog = cppParse(src);
      await cppRun(prog, io);
      return 0;
    }catch(x){
      if(x && x.__cpperr){
        io.e(base + ': In function \'' + (x.__cpperr.func || '<global>') + '\':\n' + base + ':' + x.__cpperr.line + ':' + x.__cpperr.col + ': error: ' + x.__cpperr.msg + '\ncompilation terminated due to -Wfatal-errors.\n');
        return 1;
      }
      io.e(base + ': 运行错误: ' + (x && x.message || x) + '\n');
      return 1;
    }
  }
  io.e('samsh: ' + name + ': 未知可执行格式\n');
  return 126;
}

function submitLine(v){
  Term.clearInline();
  Term.write(promptStr() + v + '\n');
  if(S.hist[S.hist.length-1] !== v){ S.hist.push(v); saveHist(); }
  S.histIdx = S.hist.length;
  S.chain = S.chain.then(() => runLine(v))
    .catch(e => Term.write('samsh: internal: ' + (e && e.message || e) + '\n'))
    .then(() => { if(!kbResolve) Term.setInline(promptStr()); });
}

/* ---------------- 文件 / 目录命令 ---------------- */
function modeStr(node){
  const isD = node.t === 'd';
  const bits = isD ? 0o755 : (node.m || 0o644);
  let s = isD ? 'd' : (node.x || (bits & 0o111) ? 'x' : '-');
  for(let i=2; i>=0; i--){
    const sh = i*3;
    s += ((bits>>sh)&4 ? 'r':'-') + ((bits>>sh)&2 ? 'w':'-') + ((bits>>sh)&1 ? 'x':'-');
  }
  return s;
}
function sizeOf(node){ return node.t === 'd' ? 4096 : node.d.length; }
function nameColor(nm, node){
  if(node && node.t === 'd') return A.bblue + nm + A.R;
  if(node && (node.x || ((node.m||0) & 0o111))) return A.bgreen + nm + A.R;
  if(/\.(py|go)$/.test(nm)) return A.byellow + nm + A.R;
  if(/\.(cpp|cc|cxx|c)$/.test(nm)) return A.bred + nm + A.R;
  if(/\.(md|txt)$/.test(nm)) return A.cyan + nm + A.R;
  return nm;
}
def('ls', '列出目录内容: ls [-l] [-a] [路径...]', async (a, io) => {
  const all = a.includes('-a') || a.includes('--all');
  const long = a.includes('-l');
  let paths = a.filter(x => !x.startsWith('-'));
  if(!paths.length) paths = ['.'];
  let code = 0;
  for(const p of paths){
    const np = FS.norm(p, S.cwd);
    const n = FS.lookup(np);
    if(!n){ io.e('ls: ' + p + ': 没有那个文件或目录\n'); code = 1; continue; }
    if(n.t !== 'd'){ io.w(nameColor(np.split('/').pop(), n) + '\n'); continue; }
    let names = Object.keys(n.c).sort();
    if(all) names = ['.','..'].concat(names);
    if(long){
      for(const nm of names){
        const ch = (nm === '.' || nm === '..') ? n : n.c[nm];
        if(!ch){ io.e('ls: ' + nm + ': 没有那个文件或目录\n'); code = 1; continue; }
        io.w(modeStr(ch) + '  ' + String(sizeOf(ch)).padStart(6) + '  ' + nameColor(nm, ch) + '\n');
      }
    } else {
      io.w(names.map(nm => nameColor(nm, (nm === '.' || nm === '..') ? n : n.c[nm])).join('  ') + '\n');
    }
  }
  return code;
});
def('cd', '切换目录: cd [路径] (cd ~ 回主目录, cd - 不支持)', async (a, io) => {
  let target = a[0] || '~';
  const np = FS.norm(target, S.cwd);
  const n = FS.lookup(np);
  if(!n || n.t !== 'd'){ io.e('cd: ' + target + ': 没有那个文件或目录\n'); return 1; }
  S.cwd = np;
  return 0;
});
def('pwd', '显示当前目录', async (a, io) => { io.w(S.cwd + '\n'); return 0; });
def('cat', '显示文件内容: cat FILE...', async (a, io) => {
  if(!a.length){ io.e('用法: cat FILE...\n'); return 2; }
  let code = 0;
  for(const f of a){
    const d = FS.read(f, S.cwd);
    if(d === null){ io.e('cat: ' + f + ': 没有那个文件或目录\n'); code = 1; continue; }
    io.w(d.endsWith('\n') || d === '' ? d : d + '\n');
  }
  return code;
});
def('echo', '输出文本: echo 文本 (配合 > 重定向写入文件)', async (a, io) => {
  const nl = !a.includes('-n');
  io.w(a.filter(x => x !== '-n').join(' ') + (nl ? '\n' : ''));
  return 0;
});
def('mkdir', '创建目录: mkdir [-p] 目录', async (a, io) => {
  const rec = a.includes('-p');
  const dirs = a.filter(x => !x.startsWith('-'));
  if(!dirs.length){ io.e('用法: mkdir [-p] 目录\n'); return 2; }
  let code = 0;
  for(const d of dirs){
    if(FS.exists(d, S.cwd)){ io.e('mkdir: 无法创建目录 \'' + d + '\': 已存在\n'); code = 1; continue; }
    if(!FS.mkdir(d, S.cwd, rec)){ io.e('mkdir: 无法创建目录 \'' + d + '\': 路径不存在 (试试 -p)\n'); code = 1; }
  }
  return code;
});
def('rmdir', '删除空目录: rmdir 目录', async (a, io) => {
  let code = 0;
  for(const d of a){
    if(!FS.isDir(d, S.cwd) || FS.readdir(d, S.cwd).length){ io.e('rmdir: 无法删除 \'' + d + '\': 目录不存在或非空\n'); code = 1; continue; }
    FS.unlink(d, S.cwd);
  }
  return code;
});
def('rm', '删除文件/目录: rm [-r] 文件...', async (a, io) => {
  const rec = a.some(x => /^-(r|rf|fr|R)$/.test(x) || /^-[a-z]*r/i.test(x));
  const files = a.filter(x => !x.startsWith('-'));
  if(!files.length){ io.e('用法: rm [-r] 文件...\n'); return 2; }
  let code = 0;
  for(const f of files){
    const np = FS.norm(f, S.cwd);
    if(np === '/'){ io.e('rm: 拒绝删除 /\n'); code = 1; continue; }
    if(!FS.exists(np)){ io.e('rm: 无法删除 \'' + f + '\': 没有那个文件或目录\n'); code = 1; continue; }
    if(FS.isDir(np) && Object.keys(FS.lookup(np).c).length && !rec){
      io.e('rm: 无法删除 \'' + f + '\': 是非空目录 (试试 rm -r)\n'); code = 1; continue;
    }
    FS.unlink(np, S.cwd, true);
  }
  return code;
});
def('touch', '创建空文件或更新时间戳: touch 文件...', async (a, io) => {
  let code = 0;
  for(const f of a){
    if(!FS.exists(f, S.cwd)){ if(!FS.write(f, '', S.cwd)){ io.e('touch: 无法创建 \'' + f + '\'\n'); code = 1; } }
  }
  return code;
});
def('cp', '复制: cp 源 目标', async (a, io) => {
  if(a.length < 2){ io.e('用法: cp 源 目标\n'); return 2; }
  const src = FS.lookup(a[0], S.cwd);
  if(!src || src.t !== 'f'){ io.e('cp: 无法读取 \'' + a[0] + '\'\n'); return 1; }
  let dst = a[1];
  if(FS.isDir(dst, S.cwd)) dst = FS.norm(dst, S.cwd).replace(/\/$/,'') + '/' + a[0].split('/').pop();
  FS.write(dst, src.d, S.cwd);
  return 0;
});
def('mv', '移动/重命名: mv 源 目标', async (a, io) => {
  if(a.length < 2){ io.e('用法: mv 源 目标\n'); return 2; }
  const sNp = FS.norm(a[0], S.cwd);
  const src = FS.lookup(sNp);
  if(!src){ io.e('mv: 无法读取 \'' + a[0] + '\'\n'); return 1; }
  let dst = a[1];
  if(FS.isDir(dst, S.cwd)) dst = FS.norm(dst, S.cwd).replace(/\/$/,'') + '/' + a[0].split('/').pop();
  const {dir, name} = FS.parentOf(FS.norm(dst, S.cwd));
  if(!dir){ io.e('mv: 目标路径无效\n'); return 1; }
  const {dir: sdir, name: sname} = FS.parentOf(sNp);
  delete sdir.c[sname];
  dir.c[name] = src;
  FS.save();
  return 0;
});
def('grep', '按行过滤: grep 文本 文件...', async (a, io) => {
  if(a.length < 2){ io.e('用法: grep 文本 文件...\n'); return 2; }
  const pat = a[0]; let code = 1;
  for(const f of a.slice(1)){
    const d = FS.read(f, S.cwd);
    if(d === null){ io.e('grep: ' + f + ': 没有那个文件或目录\n'); continue; }
    let n = 0;
    for(const ln of d.split('\n')){
      n++;
      if(ln.includes(pat)){ io.w((a.slice(1).length > 1 ? f + ':' : '') + n + ': ' + ln + '\n'); code = 0; }
    }
  }
  return code;
});
def('wc', '统计行数: wc -l 文件', async (a, io) => {
  for(const f of a.filter(x => !x.startsWith('-'))){
    const d = FS.read(f, S.cwd);
    if(d === null){ io.e('wc: ' + f + ': 没有那个文件或目录\n'); return 1; }
    io.w(String(d.split('\n').length - (d.endsWith('\n') ? 1 : 0)) + ' ' + f + '\n');
  }
  return 0;
});

/* ---------------- 系统杂项命令 ---------------- */
def('clear', '清屏', async () => { Term.clear(); return 0; });
def('whoami', '当前用户', async (a, io) => { io.w(S.env.USER + '\n'); return 0; });
def('hostname', '主机名', async (a, io) => { io.w(S.env.HOSTNAME + '\n'); return 0; });
def('uname', '系统信息: uname [-a]', async (a, io) => {
  if(a.includes('-a')) io.w('SamJS ' + S.env.HOSTNAME + ' 5.0.0-samsh #1 SMP JS/V8 x86_64 GNU/Linux (模拟)\n');
  else io.w('SamJS\n');
  return 0;
});
def('date', '当前日期时间', async (a, io) => {
  const d = new Date();
  io.w(d.toString().replace(/ GMT.*$/, ' (UTC+8 模拟)') + '\n');
  return 0;
});
def('history', '命令历史', async (a, io) => {
  S.hist.forEach((h, i) => io.w(String(i+1).padStart(4) + '  ' + h + '\n'));
  return 0;
});
def('which', '查找命令: which 命令', async (a, io) => {
  let code = 0;
  for(const n of a){
    if(CMDS[n]) io.w(n + ': 内置模拟命令\n');
    else if(FS.exists('/bin/' + n) || FS.exists('/usr/bin/' + n)) io.w('/usr/bin/' + n + '\n');
    else { io.e('which: 没有 ' + n + '\n'); code = 1; }
  }
  return code;
});
def('exit', '退出 (会话即页面, 刷新或关闭即可)', async (a, io) => {
  io.w('samsh: 会话即页面 — 刷新或关闭浏览器标签即可"关机"\n');
  return 0;
});
def('logout', '同 exit', async (a, io) => CMDS.exit.fn(a, io));
def('reset', '恢复出厂文件系统', async (a, io) => {
  factoryFS();
  FS.save();
  io.w(A.bgreen + '已恢复出厂文件系统 (示例代码已还原)' + A.R + '\n');
  return 0;
});
def('help', '显示命令列表', async (a, io) => {
  io.w(A.bwhite + 'SamJS Linux ' + SAM_VERSION + A.R + ' — 可用命令\n');
  io.w(A.bcyan + '真实语言运行时 (联网时自动使用, 离线回退内置模拟):' + A.R + '\n');
  io.w('  python3 FILE.py            真实 CPython (Pyodide WASM) 运行, 支持 pip 包\n');
  io.w('  python3                    进入 Python REPL (exit() 退出; 行尾 : 续行)\n');
  io.w('  go run FILE.go             Go 官方编译服务真实编译运行 (play.golang.org)\n');
  io.w('  go build FILE.go           官方编译检查, 产物 ./名字 真实运行\n');
  io.w('  g++ FILE.cpp -o NAME       真实 g++ 13.2 编译 (C++20/STL 全支持); ./NAME 真实执行\n');
  io.w(A.bcyan + '文件 / 目录:' + A.R + '\n');
  const fileCmds = ['ls','cd','pwd','cat','echo','mkdir','rmdir','rm','touch','cp','mv','grep','wc','nano'];
  for(const n of fileCmds) io.w('  ' + n.padEnd(10) + CMDS[n].d + '\n');
  io.w(A.bcyan + '系统 / 其他:' + A.R + '\n');
  const sysCmds = ['neofetch','uname','whoami','hostname','date','history','which','clear','reset','exit'];
  for(const n of sysCmds) io.w('  ' + n.padEnd(10) + CMDS[n].d + '\n');
  io.w(A.gray + '提示: 程序的 input()/cin >> 从工具栏 stdin 面板读取; 死循环可用 ■停止 或 Ctrl+C 中止;\n      文件保存在浏览器 localStorage; 真实运行时首次加载需 10~30 秒 (py/c++), go 每次走官方服务。' + A.R + '\n');
  return 0;
});
def('neofetch', '系统信息展示', async (a, io) => {
  const up = Math.max(1, Math.floor((Date.now() - S.bootT) / 1000));
  let agent = 'Web Browser';
  try{ if(typeof navigator !== 'undefined' && navigator.userAgent) agent = navigator.userAgent.split(')')[0].split('(').pop().slice(0, 28); }catch(e){}
  const logo = [
    '      ▄▄▄▄▄▄▄▄▄▄      ',
    '   ▄██████████████▄   ',
    '  ██ ▞ SamJS ██       ',
    '  ██ ▚ Linux ██       ',
    '   ▀██████████████▀   ',
    '      ▀▀▀▀▀▀▀▀▀▀      '
  ];
  const info = [
    A.bwhite + 'sam@samjs' + A.R,
    '─────────────────────',
    A.bgreen + 'OS' + A.R + ': SamJS Linux ' + SAM_VERSION + ' x86_64 (真实+模拟)',
    A.bgreen + 'Host' + A.R + ': ' + agent,
    A.bgreen + 'Kernel' + A.R + ': 5.0.0-samsh (JS 双内核)',
    A.bgreen + 'Uptime' + A.R + ': ' + up + 's',
    A.bgreen + 'Shell' + A.R + ': samsh 2.0',
    A.bgreen + 'CPU' + A.R + ': WASM + JS Engine (真实运行时)',
    A.bgreen + '语言' + A.R + ': Pyodide(CPython) · Go官方服务 · godbolt(g++)',
    A.bgreen + '仓库' + A.R + ': github.com/samaidev/samjslinux'
  ];
  const rows = Math.max(logo.length, info.length);
  for(let i=0; i<rows; i++){
    io.w(A.bgreen + (logo[i] || ' '.repeat(22)) + A.R + '  ' + (info[i] || '') + '\n');
  }
  io.w('\n' + ['\x1b[30m','\x1b[31m','\x1b[32m','\x1b[33m','\x1b[34m','\x1b[35m','\x1b[36m','\x1b[37m'].map(c => c + '███').join('') + A.R + '\n');
  return 0;
});

/* ---------------- 编辑器 (CodeMirror 高亮, 降级 textarea) ---------------- */
const Editor = {
  path: null, cm: null, cmActive: false,
  async open(p){
    const np = FS.norm(p, S.cwd);
    const cur = FS.read(np);
    if(cur === null && FS.isDir(np)){ Term.write('nano: ' + p + ': 是一个目录\n'); return; }
    this.path = np;
    document.getElementById('ed-head').textContent = 'nano — ' + np + (cur === null ? '  [新文件]' : '');
    const val = cur === null ? '' : cur;
    document.getElementById('editor').hidden = false;
    const ok = await ensureCodeMirror();
    const ta = document.getElementById('ed-ta');
    const host = document.getElementById('ed-cm');
    if(ok && window.CodeMirror){
      ta.style.display = 'none';
      host.style.display = '';
      this.cmActive = true;
      if(this.cm){
        this.cm.setValue(val);
        this.cm.setOption('mode', cmModeFor(np));
        setTimeout(() => { try{ this.cm.refresh(); this.cm.focus(); }catch(e){} }, 30);
      } else {
        try{
          this.cm = CodeMirror(host, {value: val, mode: cmModeFor(np), lineNumbers: true, lineWrapping: true,
            indentUnit: np.endsWith('.go') || np.endsWith('.py') ? 4 : 4, indentWithTabs: false});
          this.cm.setSize('100%', '100%');
          setTimeout(() => { try{ this.cm.refresh(); this.cm.focus(); }catch(e){} }, 30);
        }catch(e){ this.cm = null; this.cmActive = false; ta.style.display = ''; host.style.display = 'none'; ta.value = val; ta.focus(); }
      }
    } else {
      this.cmActive = false;
      ta.style.display = '';
      host.style.display = 'none';
      ta.value = val;
      ta.focus();
    }
  },
  value(){
    if(this.cmActive && this.cm) return this.cm.getValue();
    return document.getElementById('ed-ta').value;
  },
  save(){
    if(!this.path) return;
    FS.write(this.path, this.value(), '/');
    document.getElementById('editor').hidden = true;
    Term.write(A.bgreen + '[已保存 ' + this.path + ']' + A.R + '\n');
    this.path = null;
    document.getElementById('kb').focus();
  },
  close(){
    document.getElementById('editor').hidden = true;
    this.path = null;
    Term.write(A.gray + '[编辑已取消]' + A.R + '\n');
    document.getElementById('kb').focus();
  }
};
def('nano', '编辑文件: nano 文件 (代码高亮编辑器, vi/vim/edit 等价)', async (a, io) => {
  if(!a.length){ io.e('用法: nano 文件\n'); return 2; }
  if(typeof document === 'undefined' || !Term.ready){ io.e('nano: 需要浏览器界面\n'); return 1; }
  Editor.open(a[0]);
  return 0;
});
def('vi', '同 nano (模拟)', async (a, io) => CMDS.nano.fn(a, io));
def('vim', '同 nano (模拟)', async (a, io) => CMDS.nano.fn(a, io));
def('edit', '同 nano (模拟)', async (a, io) => CMDS.nano.fn(a, io));
