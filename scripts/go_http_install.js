/* go_http_install: go.js 装 net/http + io 包 + ioutil.ReadAll + wrStr 写端协议 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
const payload = fs.readFileSync('/home/z/my-project/scripts/net_http_payload.txt', 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* 1. wrStr: 任意 WriteString 写端优先 (http.ResponseWriter) */
rep(`    const wrStr = (w, str) => {
      if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      if(w && w.__gbuffer){ w.WriteString(str); return; }`,
`    const wrStr = (w, str) => {
      if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      if(w && typeof w.WriteString === 'function'){ w.WriteString(str); return; }
      if(w && w.__gbuffer){ w.WriteString(str); return; }`, '1.wrStr');

/* 2. io/ioutil 补 ReadAll (接受 http body / 各种 reader) */
rep(`    N('ReadDir', () => Object.keys(iv.gfiles).sort());
    return m;
  });`,
`    N('ReadDir', () => Object.keys(iv.gfiles).sort());
    N('ReadAll', (a) => {
      const r = a[0];
      let str = '';
      if(r && r.__ghttobody) str = r.s;
      else if(r && r.__stringsReader) str = r.s;
      else if(r && r.__gbuffer) str = r.String();
      else if(r && r.__bytesreader) str = r.data.map((x) => String.fromCharCode(iv.toNum(x))).join('');
      else if(typeof r === 'string') str = r;
      return new GTuple([[...str].map((c) => c.charCodeAt(0)), null]);
    });
    return m;
  });`, '2.ioutil.ReadAll');

/* 3. reg('io') — ReadAll/NopCloser/EOF */
rep(`  // ---- net/http (客户端 fetch + 虚拟回环服务端) ----`,
`  // ---- io (ReadAll/NopCloser) ----
  reg('io', () => {
    const {m, N} = mkMod('io');
    m.ns.set('EOF', new GError('EOF'));
    N('ReadAll', (a) => {
      const r = a[0];
      let str = '';
      if(r && r.__ghttobody) str = r.s;
      else if(r && r.__stringsReader) str = r.s;
      else if(r && r.__gbuffer) str = r.String();
      else if(r && r.__bytesreader) str = r.data.map((x) => String.fromCharCode(iv.toNum(x))).join('');
      else if(typeof r === 'string') str = r;
      return new GTuple([[...str].map((c) => c.charCodeAt(0)), null]);
    });
    N('NopCloser', (a) => ({__ghttobody: false, s: '', Wrap: null}));
    N('Copy', () => new GTuple([0, null]));
    return m;
  });

  // ---- net/http (客户端 fetch + 虚拟回环服务端) ----`, '3.io-pkg');

/* 4. 插入 net/http 载荷 */
rep(`  // ---- io/ioutil (内存文件) ----`,
payload + `
  // ---- io/ioutil (内存文件) ----`, '4.net-http-payload');

fs.writeFileSync(P, s);
console.log('安装完成:', n);
