
/* ============================================================
 * 真实运行时层 (v2)
 *  - python3 → Pyodide (CPython WASM, 官方发行版, 支持 pip 包导入)
 *  - g++/gcc → godbolt.org 真实 g++ 13.2 (完整 C++20: STL/模板/类/异常)
 *  - go      → Go 官方编译服务 play.golang.org/compile (CORS 开放)
 *  全部运行在 Web Worker: 死循环可 ■停止/Ctrl+C, 不卡界面
 *  任一运行时不可用 → 自动回退内置模拟解释器 (离线可用)
 * ============================================================ */
function workerMain(){
  let pyodide = null, pyLoading = null;
  const post = (m) => self.postMessage(m);
  function loadScript(url){
    return new Promise((res, rej) => { try{ importScripts(url); res(); }catch(e){ rej(e); } });
  }
  function stdinProvider(text){
    const lines = String(text || '').split('\n');
    let li = 0;
    return () => (li < lines.length ? lines[li++] : undefined);
  }
  async function ensurePy(){
    if(pyodide) return pyodide;
    if(!pyLoading){
      post({type:'status', text:'正在下载真实 Python 运行时 (Pyodide · CPython WASM, 约 10MB, 首次 10~30 秒)...'});
      pyLoading = loadScript('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js')
        .then(() => self.loadPyodide({indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'}))
        .then((p) => {
          pyodide = p;
          p.setStdout({batched: (s) => post({type:'out', stream:'out', text: s + '\n'})});
          p.setStderr({batched: (s) => post({type:'out', stream:'err', text: s + '\n'})});
          post({type:'status', text:''});
          return p;
        });
    }
    return pyLoading;
  }
  async function goCompile(code, checkOnly){
    post({type:'status', text:'正在提交到 Go 官方编译服务 (play.golang.org)...'});
    const res = await fetch('https://play.golang.org/compile', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({version: '2', body: String(code), withVet: 'true'}).toString()
    });
    post({type:'status', text:''});
    if(!res.ok) throw new Error('Go 编译服务 HTTP ' + res.status);
    const data = await res.json();
    if(data.Errors){
      post({type:'out', stream:'err', text: String(data.Errors) + (data.Errors.endsWith('\n') ? '' : '\n')});
      return false;
    }
    if(!checkOnly){
      for(const ev of (data.Events || [])){
        post({type:'out', stream: ev.Kind === 'stderr' ? 'err' : 'out', text: ev.Message || ''});
      }
    }
    return true;
  }
  function stripA(s){ return String(s).replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); }
  async function cppRun(code, stdin, exec, fileName){
    post({type:'status', text:'正在提交到真实 g++ 编译执行服务 (godbolt.org)...'});
    const res = await fetch('https://godbolt.org/api/compiler/g132/compile', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      body: JSON.stringify({
        source: String(code),
        options: {
          userArguments: '-std=c++20 -O1',
          executeParameters: {args: [], stdin: String(stdin || '')},
          filters: {execute: !!exec},
          compilerOptions: {executorRequest: true}
        }
      })
    });
    post({type:'status', text:''});
    if(!res.ok) throw new Error('godbolt HTTP ' + res.status);
    const d = await res.json();
    const fn = fileName || 'main.cpp';
    const br = d.buildResult || {};
    if(br.code !== undefined && br.code !== 0){
      const errs = (br.stderr || []).map((s) => stripA(s.text || '')).join('');
      post({type:'out', stream:'err', text: errs.replace(/<source>/g, fn) + (errs.endsWith('\n') ? '' : '\n')});
      return {ok: false, code: 1};
    }
    if(exec){
      for(const s of (d.stdout || [])){
        const t = s.text || '';
        post({type:'out', stream:'out', text: t.endsWith('\n') ? t : t + '\n'});
      }
      for(const s of (d.stderr || [])) post({type:'out', stream:'err', text: stripA(s.text || '')});
      return {ok: true, code: typeof d.code === 'number' ? d.code : 0};
    }
    return {ok: true, code: 0};
  }
  self.onmessage = async (ev) => {
    const msg = ev.data || {};
    try{
      if(msg.op === 'pyfile' || msg.op === 'pyexpr'){
        const p = await ensurePy();
        p.setStdin({stdin: stdinProvider(msg.stdin)});
        try{ await p.runPythonAsync('import sys; sys.argv = ' + JSON.stringify(msg.argv || ['main.py'])); }catch(e){}
        if(msg.op === 'pyfile'){
          try{ await p.loadPackagesFromImports(msg.code); }catch(e){ /* 缺包错误由真正运行时报告 */ }
        }
        try{
          const r = await p.runPythonAsync(msg.code);
          if(msg.op === 'pyexpr' && r !== undefined && r !== null){
            post({type:'out', stream:'out', text: (typeof r.toString === 'function' ? r.toString() : String(r)) + '\n'});
          }
          if(r && typeof r.destroy === 'function'){ try{ r.destroy(); }catch(e){} }
          post({type:'done', ok:true, code:0});
        }catch(e){
          post({type:'out', stream:'err', text: (e.message || String(e)) + (/\n$/.test(e.message || '') ? '' : '\n')});
          post({type:'done', ok:false, code:1});
        }
        return;
      }
      if(msg.op === 'cpp' || msg.op === 'cppcheck'){
        const r = await cppRun(msg.code, msg.stdin, msg.op === 'cpp', msg.fileName);
        post({type:'done', ok: r.ok, code: r.code});
        return;
      }
      if(msg.op === 'go' || msg.op === 'gocheck'){
        const ok = await goCompile(msg.code, msg.op === 'gocheck');
        post({type:'done', ok, code: ok ? 0 : 1});
        return;
      }
      post({type:'done', ok:false, code:2});
    }catch(e){
      post({type:'fallback', reason: (e && e.message || String(e))});
    }
  };
}

/* ---------------- 主线程运行时管理 ---------------- */
const RT_URL = {pyodide: 'v0.26.4', cm: '5.65.16'};
const Runtimes = {
  worker: null, busy: false, onDone: null, fellback: false, fbReason: '',
  supported(){
    return typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined'
      && typeof document !== 'undefined';
  },
  ensure(){
    if(this.worker) return this.worker;
    const blob = new Blob(['(' + workerMain.toString() + ')();'], {type: 'application/javascript'});
    this.worker = new Worker(URL.createObjectURL(blob));
    this.worker.onmessage = (ev) => Runtimes.onmsg(ev.data);
    this.worker.onerror = () => Runtimes.onmsg({type:'fallback', reason:'Worker 启动失败'});
    return this.worker;
  },
  onmsg(m){
    if(!m || typeof m !== 'object') return;
    if(m.type === 'status'){ setRtStatus(m.text); return; }
    if(m.type === 'out'){
      Term.write(m.stream === 'err' ? A.red + m.text + A.R : m.text);
      try{ const w = document.getElementById('termwrap'); w.scrollTop = w.scrollHeight; }catch(e){}
      return;
    }
    if(m.type === 'fallback'){
      this.fellback = true;
      this.fbReason = m.reason || '网络不可用';
      setRtStatus('');
      this.busy = false;
      updateStopBtn();
      const cb2 = this.onDone;
      this.onDone = null;
      if(cb2) cb2({ok: false, code: 1});
      return;
    }
    if(m.type === 'done'){
      setRtStatus('');
      this.busy = false;
      updateStopBtn();
      const cb = this.onDone;
      this.onDone = null;
      if(cb) cb(m);
      return;
    }
  },
  run(op, payload){
    if(this.busy) return Promise.resolve({fallback: true, reason: '已有程序在运行 (■停止 或 Ctrl+C 中止)'});
    if(!this.supported()) return Promise.resolve({fallback: true, reason: '环境无 Web Worker'});
    let w;
    try{ w = this.ensure(); }
    catch(e){ return Promise.resolve({fallback: true, reason: (e && e.message || 'Worker 创建失败')}); }
    this.fellback = false;
    this.fbReason = '';
    return new Promise((resolve) => {
      this.onDone = (m) => resolve(this.fellback
        ? {fallback: true, reason: this.fbReason, ok: false, code: 1}
        : {ok: !!m.ok, code: m.code || 0});
      this.busy = true;
      updateStopBtn();
      w.postMessage(Object.assign({op}, payload || {}));
    });
  },
  stop(){
    if(!this.busy) return;
    const cb = this.onDone;
    this.onDone = null;
    this.busy = false;
    if(this.worker){ this.worker.terminate(); this.worker = null; }
    setRtStatus('');
    updateStopBtn();
    Term.write(A.byellow + '^C (已终止运行中的程序)' + A.R + '\n');
    if(cb) cb({stopped: true});
  },
  wireUI(){
    try{
      const bar = document.getElementById('toolbar');
      if(bar && !document.getElementById('btn-stop')){
        const sep = document.createElement('span');
        sep.className = 'sep';
        sep.textContent = '│';
        bar.appendChild(sep);
        const bStd = document.createElement('button');
        bStd.id = 'btn-stdin';
        bStd.textContent = 'stdin';
        bStd.title = '程序标准输入 — input() / cin >> / scanf 从这里读取 (先填好再运行)';
        bStd.addEventListener('click', () => {
          const p = document.getElementById('stdin-panel');
          if(p){ p.hidden = !p.hidden; if(!p.hidden){ const t = document.getElementById('stdin-ta'); if(t) t.focus(); } }
        });
        bar.appendChild(bStd);
        const bStop = document.createElement('button');
        bStop.id = 'btn-stop';
        bStop.textContent = '■ 停止';
        bStop.title = '终止正在运行的程序 (Ctrl+C 亦可)';
        bStop.style.display = 'none';
        bStop.addEventListener('click', () => Runtimes.stop());
        bar.appendChild(bStop);
      }
      const kb = document.getElementById('kb');
      if(kb) kb.addEventListener('keydown', (e) => {
        if((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && Runtimes.busy){
          e.preventDefault();
          Runtimes.stop();
        }
      });
      ensureCodeMirror();
    }catch(e){}
  }
};
function updateStopBtn(){
  try{
    const b = document.getElementById('btn-stop');
    if(b) b.style.display = Runtimes.busy ? '' : 'none';
  }catch(e){}
}
function setRtStatus(text){
  try{
    const el = document.getElementById('rt-status');
    if(!el) return;
    el.hidden = !text;
    el.textContent = text ? '⏳ ' + text : '';
  }catch(e){}
}
function getStdinText(){
  try{
    const t = document.getElementById('stdin-ta');
    return t && t.value ? t.value : '';
  }catch(e){ return ''; }
}

/* ---------------- CodeMirror 编辑器 (CDN, 降级 textarea) ---------------- */
const CM_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/' + RT_URL.cm;
function cmTag(url, isCss){
  return new Promise((res) => {
    let el;
    if(isCss){
      el = document.createElement('link');
      el.rel = 'stylesheet';
      el.href = url;
    } else {
      el = document.createElement('script');
      el.src = url;
    }
    el.onload = () => res(true);
    el.onerror = () => res(false);
    document.head.appendChild(el);
  });
}
function ensureCodeMirror(){
  if(typeof document === 'undefined') return Promise.resolve(false);
  if(window.CodeMirror) return Promise.resolve(true);
  if(!ensureCodeMirror._p){
    ensureCodeMirror._p = (async () => {
      cmTag(CM_BASE + '/codemirror.min.css', true);
      if(!await cmTag(CM_BASE + '/codemirror.min.js')) return false;
      await cmTag(CM_BASE + '/mode/python/python.min.js');
      await cmTag(CM_BASE + '/mode/go/go.min.js');
      await cmTag(CM_BASE + '/mode/clike/clike.min.js');
      await cmTag(CM_BASE + '/mode/markdown/markdown.min.js');
      return !!window.CodeMirror;
    })();
  }
  return ensureCodeMirror._p;
}
function cmModeFor(path){
  if(/\.py$/i.test(path)) return 'text/x-python';
  if(/\.go$/i.test(path)) return 'go';
  if(/\.(cpp|cc|cxx|c|h|hpp)$/i.test(path)) return 'text/x-c++src';
  if(/\.(md|markdown)$/i.test(path)) return 'markdown';
  return 'text/plain';
}
