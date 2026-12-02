/* py_tp_install: py.js 装 sklearn/matplotlib/requests 三个第三方虚拟包 + HTTP 原生桥 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/py.js';
let s = fs.readFileSync(P, 'utf8');
let n = 0;
const rd = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const sklearnSrc = rd('/home/z/my-project/scripts/py_pkg/sklearn.py');
const mplSrc = rd('/home/z/my-project/scripts/py_pkg/matplotlib.py');
const reqSrc = rd('/home/z/my-project/scripts/py_pkg/requests.py');
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}
const TP_MARKER_SK='def _tolist(x)';
const TP_MARKER_MPL='_ascii_render';
const TP_MARKER_REQ='class TooManyRedirects';
const TP_MARKER_VPI="'sklearn': { version: '1.4.0'";
const TP_MARKER_BR='__py_http_bridge(iv){';
function repOnce(from, to, marker, tag){
  if(s.includes(marker)){ console.log('skip', tag, '(已安装)'); return; }
  rep(from, to, tag);
}

/* 1. 包源码注入 (PKG_SRC 结束标记后逐包赋值; 先删旧行强制刷新) */
for(const nm of ['sklearn', 'matplotlib', 'requests']){
  s = s.replace(new RegExp('^globalThis\\.__pyPkgSrc\\.' + nm + ' = .*$', 'gm'), '');
}
s = s.replace(/\n{3,}/g, '\n\n');
rep('/*__PY_PKG_SRC_END__*/',
'/*__PY_PKG_SRC_END__*/\n' +
'globalThis.__pyPkgSrc.sklearn = ' + JSON.stringify(sklearnSrc) + ';\n' +
'globalThis.__pyPkgSrc.matplotlib = ' + JSON.stringify(mplSrc) + ';\n' +
'globalThis.__pyPkgSrc.requests = ' + JSON.stringify(reqSrc) + ';\n',
TP_MARKER_REQ, '1.pkg-src');
void 0;

/* 2. VPI 注册: sklearn / matplotlib / requests */
repOnce("  'pandas':  { version: '2.2.0', summary: 'DataFrame/Series 表格数据分析 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('pandas', globalThis.__pyPkgSrc.pandas, {}) },\n};",
"  'pandas':  { version: '2.2.0', summary: 'DataFrame/Series 表格数据分析 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('pandas', globalThis.__pyPkgSrc.pandas, {}) },\n" +
"  'sklearn': { version: '1.4.0', summary: '经典机器学习: 线性/逻辑回归/KMeans/CART/KNN/标准化/数据集切分/指标 (纯 Python 自研)', deps: ['numpy'], factory: __pyPkgFactory('sklearn', globalThis.__pyPkgSrc.sklearn, { linear_model: ['LinearRegression','LogisticRegression'], cluster: ['KMeans'], preprocessing: ['StandardScaler','MinMaxScaler'], model_selection: ['train_test_split'], metrics: ['accuracy_score','mean_squared_error','mean_absolute_error','r2_score','confusion_matrix','precision_score','recall_score','f1_score'], neighbors: ['KNeighborsClassifier'], tree: ['DecisionTreeClassifier'], pipeline: ['Pipeline'] }) },\n" +
"  'matplotlib': { version: '3.8.0', summary: '2D 绘图: savefig 真实 SVG 矢量图 + show ASCII 终端图 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('matplotlib', globalThis.__pyPkgSrc.matplotlib, { pyplot: ['plot','scatter','bar','hist','title','xlabel','ylabel','legend','grid','figure','close','show','savefig','axhline','axvline'] }) },\n" +
"  'requests': { version: '2.31.0', summary: 'HTTP 客户端: Node 侧同步真实网络(execFileSync curl), 重定向/Session/异常层级 (纯 Python 自研)', deps: [], factory: function(iv){ const mod = __pyPkgFactory('requests', globalThis.__pyPkgSrc.requests, {})(iv); const U = globalThis.__pyUserExcParents || (globalThis.__pyUserExcParents = {}); for(const en of ['RequestException','ConnectionError','Timeout','HTTPError','TooManyRedirects']) U[en] = 'Exception'; return mod; } },\n};",
TP_MARKER_VPI, '2.vpi');

/* 3. HTTP 原生桥 (隐藏模块 __py_http_bridge, requests.py 顶层 import) */
repOnce('  /*__PIP_MOD_END__*/',
`  __py_http_bridge(iv){
    const m = new PyModule('__py_http_bridge');
    m.ns.set('request', new PyNative('request', (a) => {
      const method = String(a[0]).toUpperCase();
      const url = String(a[1]);
      const timeout = Math.max(1, pyToNum(a[4] === undefined || a[4] === null ? 30 : a[4]) || 30);
      const body = (a[3] === undefined || a[3] === null || a[3] === '') ? '' : pyStr(a[3]);
      const isFs = typeof require === 'function' && typeof process !== 'undefined' && process.versions && process.versions.node;
      if(!isFs) throw new PyErr('ConnectionError', 'requests: 当前环境无同步网络能力 (仅 Node 侧支持真实 HTTP)');
      const cp = require('child_process');
      const args = ['-sS', '--compressed', '--max-time', String(timeout), '-X', method, '-D', '-', '-w', '\\n@@@SAMJS_HTTP@@@%{http_code}', url];
      const pairs = collectIter(iv, a[2] === undefined || a[2] === null ? [] : a[2], 0);
      for(const p of pairs){
        const kv = Array.isArray(p) ? p : collectIter(iv, p, 0);
        if(kv && kv.length >= 2) args.push('-H', String(kv[0]) + ': ' + String(kv[1]));
      }
      if(body !== '' && method !== 'HEAD') args.push('--data-binary', body);
      let out;
      try { out = cp.execFileSync('curl', args, {maxBuffer: 64 * 1024 * 1024, timeout: timeout * 1000 + 5000}).toString('utf8'); }
      catch(e){
        const msg = e && e.stderr ? String(e.stderr).trim() : (e && e.message || 'curl failed');
        throw new PyErr('ConnectionError', 'requests: ' + msg.split('\\n')[0]);
      }
      // 结构: 头块\\r\\n\\r\\n体\\n@@@SAMJS_HTTP@@@NNN
      const sep = out.indexOf('\\r\\n\\r\\n');
      const htext = sep >= 0 ? out.slice(0, sep).replace(/\\r/g, '') : '';
      const rest = sep >= 0 ? out.slice(sep + 4) : '';
      let bodyText = rest;
      let status = 0;
      const mi = rest.lastIndexOf('@@@SAMJS_HTTP@@@');
      if(mi >= 0){
        bodyText = rest.slice(0, mi);
        if(bodyText.endsWith('\\n')) bodyText = bodyText.slice(0, -1);
        status = parseInt(rest.slice(mi + 16), 10) || 0;   // marker '@@@SAMJS_HTTP@@@' 长 16
      }
      if(method === 'HEAD') bodyText = '';
      return [status, htext, bodyText];
    }));
    return m;
  },
  /*__PIP_MOD_END__*/`, TP_MARKER_BR, '3.http-bridge');

fs.writeFileSync(P, s);
console.log('安装完成:', n);
