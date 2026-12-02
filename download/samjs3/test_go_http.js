/* test_go_http.js — net/http 包测试套件 (node test_go_http.js) */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/go.js', 'utf8'));
let pass = 0, fail = 0;
const fails = [];
function T(name, code, expect){
  const cap = [];
  return Go3.run({code, out: (s) => cap.push(s)}).then((r) => {
    const out = cap.join('');
    const ok = r.ok && (!expect || out.includes(expect));
    if(ok){ pass++; console.log('ok  ', name); }
    else {
      fail++;
      fails.push(name);
      console.log('FAIL', name, '::', String(r.error || '').split('\n')[0].slice(0, 100), 'OUT:' + JSON.stringify(out.slice(0, 90)));
    }
  });
}
const tests = [
  ['常量/StatusText', 'package main\nimport (\n"fmt"\n"net/http"\n)\nfunc main() { fmt.Println(http.StatusOK, http.MethodGet, http.StatusText(404), http.StatusText(200)); }', '200 GET Not Found OK'],
  ['虚拟服务端回环 Get', `package main
import (
"fmt"
"net/http"
)
func hello(w http.ResponseWriter, r *http.Request) {
fmt.Fprintf(w, "hello, %s!", r.URL.Path[1:])
}
func main() {
http.HandleFunc("/", hello)
http.ListenAndServe(":8080", nil)
resp, err := http.Get("http://localhost:8080/gopher")
if err != nil { fmt.Println("err:", err); return }
defer resp.Body.Close()
buf := make([]byte, 256)
n, _ := resp.Body.Read(buf)
fmt.Println(resp.StatusCode, string(buf[:n]))
}`, '200 hello, gopher!'],
  ['ResponseWriter+WriteHeader', `package main
import (
"fmt"
"net/http"
)
func h(w http.ResponseWriter, r *http.Request) {
w.WriteHeader(http.StatusCreated)
w.Write([]byte("made"))
}
func main() {
http.HandleFunc("/x", h)
resp, _ := http.Get("http://localhost:8080/x")
fmt.Println(resp.StatusCode)
buf := make([]byte, 64)
n, _ := resp.Body.Read(buf)
fmt.Println(string(buf[:n]))
}`, '201\nmade'],
  ['io.ReadAll 响应体', `package main
import (
"fmt"
"io"
"net/http"
)
func h(w http.ResponseWriter, r *http.Request) {
fmt.Fprint(w, "readall-body")
}
func main() {
http.HandleFunc("/ra", h)
resp, _ := http.Get("http://127.0.0.1:8080/ra")
body, _ := io.ReadAll(resp.Body)
fmt.Println(len(body), string(body))
}`, '12 readall-body'],
  ['ioutil.ReadAll', `package main
import (
"fmt"
"io/ioutil"
"net/http"
)
func h(w http.ResponseWriter, r *http.Request) {
w.Write([]byte("legacy"))
}
func main() {
http.HandleFunc("/l", h)
resp, _ := http.Get("http://localhost:8080/l")
body, _ := ioutil.ReadAll(resp.Body)
fmt.Println(string(body))
}`, 'legacy'],
  ['404 未注册路径', `package main
import (
"fmt"
"net/http"
)
func main() {
http.HandleFunc("/only", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "x") })
resp, _ := http.Get("http://localhost:8080/other")
fmt.Println(resp.StatusCode)
}`, '404'],
  ['Request 方法/头/FormValue', `package main
import (
"fmt"
"net/http"
)
func h(w http.ResponseWriter, r *http.Request) {
fmt.Fprint(w, r.Method+"|"+r.FormValue("q"))
}
func main() {
http.HandleFunc("/f", h)
req, _ := http.NewRequest("POST", "http://localhost:8080/f?q=zed", nil)
resp, _ := http.DefaultClient.Do(req)
buf := make([]byte, 64)
n, _ := resp.Body.Read(buf)
fmt.Println(string(buf[:n]))
}`, 'POST|zed'],
  ['ServeMux 路由', `package main
import (
"fmt"
"net/http"
)
func main() {
mux := http.NewServeMux()
mux.HandleFunc("/a", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "A") })
mux.HandleFunc("/b", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "B") })
http.ListenAndServe(":9090", mux)
r1, _ := http.Get("http://localhost:9090/a")
r2, _ := http.Get("http://localhost:9090/b")
b1 := make([]byte, 8); n1, _ := r1.Body.Read(b1)
b2 := make([]byte, 8); n2, _ := r2.Body.Read(b2)
fmt.Println(string(b1[:n1]), string(b2[:n2]))
}`, 'A B'],
  ['Header 设置/响应头', `package main
import (
"fmt"
"net/http"
)
func h(w http.ResponseWriter, r *http.Request) {
w.Header().Set("X-Tag", "sam")
fmt.Fprint(w, "ok")
}
func main() {
http.HandleFunc("/hd", h)
resp, _ := http.Get("http://localhost:8080/hd")
fmt.Println(resp.Header.Get("X-Tag"))
fmt.Println(http.CanonicalHeaderKey("content-type"))
}`, 'sam\nContent-Type'],
  ['http.Post 带体', `package main
import (
"fmt"
"io"
"net/http"
"strings"
)
func h(w http.ResponseWriter, r *http.Request) {
body, _ := io.ReadAll(r.Body)
fmt.Fprint(w, "got:"+string(body))
}
func main() {
http.HandleFunc("/p", h)
resp, _ := http.Post("http://localhost:8080/p", "text/plain", strings.NewReader("payload"))
body, _ := io.ReadAll(resp.Body)
fmt.Println(string(body))
}`, 'got:payload'],
];
(async () => {
  for(const [n, c, e] of tests) await T(n, c, e);
  console.log('==== Go net/http 测试汇总: ' + pass + ' 通过, ' + fail + ' 失败 ====');
  if(fails.length) console.log('失败项: ' + fails.join(' | '));
})();
