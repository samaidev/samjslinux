
/* ---------------- 示例文件 ---------------- */
const PY_HELLO = [
'# hello.py — SamJS Python 模拟解释器示例',
'name = "SamJS"',
'print("Hello,", name + "!")',
'',
'def greet(who, times=1):',
'    for i in range(times):',
"        print(f\"[{i + 1}] Hello, {who}!\")",
'',
'greet("Alpine", 3)',
'',
'nums = [5, 3, 8, 1]',
'nums.sort()',
'print("sorted:", nums, "sum:", sum(nums))',
'',
'info = {"os": "SamJS Linux", "lang": "CPython/Pyodide"}',
'for k, v in info.items():',
'    print(f"  {k}: {v}")',
'',
'if sum(nums) > 15:',
'    print("sum > 15")',
'else:',
'    print("sum <= 15")',
''
].join('\n');
const PY_FIB = [
'# fib.py — 递归 + 循环 + 多重赋值',
'def fib(n):',
'    if n < 2:',
'        return n',
'    return fib(n - 1) + fib(n - 2)',
'',
'row = []',
'for i in range(1, 11):',
'    row.append(fib(i))',
'print("fib:", row)',
'',
'a, b = 0, 1',
'while a < 100:',
'    print(a, end=" ")',
'    a, b = b, a + b',
'print()',
''
].join('\n');
const GO_HELLO = [
'// hello.go — 官方编译服务真实运行 (play.golang.org)',
'package main',
'',
'import "fmt"',
'',
'func add(a int, b int) int {',
'\treturn a + b',
'}',
'',
'func main() {',
'\tfmt.Println("Hello from Go (real compiler)!")',
'\tsum := 0',
'\tfor i := 1; i <= 10; i++ {',
'\t\tsum += i',
'\t}',
'\tfmt.Println("1+2+...+10 =", sum)',
'\tnums := []int{5, 3, 8, 1}',
'\tfmt.Println("nums:", nums, "len:", len(nums))',
'\tfmt.Printf("add(nums[0], nums[1]) = %d\\n", add(nums[0], nums[1]))',
'\tif sum > 50 {',
'\t\tfmt.Println("sum > 50")',
'\t} else {',
'\t\tfmt.Println("sum <= 50")',
'\t}',
'}',
''
].join('\n');
const CPP_HELLO = [
'// hello.cpp — 真实 g++ 13.2 编译执行 (godbolt.org)',
'#include <iostream>',
'#include <vector>',
'#include <string>',
'using namespace std;',
'',
'int square(int x) {',
'    return x * x;',
'}',
'',
'int main() {',
'    cout << "Hello from C++ (real semantics)!" << endl;',
'    int sum = 0;',
'    for (int i = 1; i <= 10; i++) {',
'        sum += i;',
'    }',
'    cout << "sum = " << sum << endl;',
'    vector<int> nums;',
'    nums.push_back(5);',
'    nums.push_back(3);',
'    nums.push_back(8);',
'    cout << "size = " << nums.size() << ", square(6) = " << square(6) << endl;',
'    string lang = "cpp";',
'    cout << "lang: " << lang + " (real)" << endl;',
'    return 0;',
'}',
''
].join('\n');
const PY_REAL = [
'# real_py.py — 真实 CPython (Pyodide) 能力演示: 类/异常/标准库/推导式',
'# 注: 离线回退的内置模拟解释器不支持这些特性, 会明确报错',
'import hashlib, json',
'',
'class Animal:',
'    def __init__(self, name, sound):',
'        self.name = name',
'        self.sound = sound',
'',
'    def speak(self):',
'        return f"{self.name} 说: {self.sound}"',
'',
'zoo = [Animal("猫", "喵"), Animal("狗", "汪")]',
'for a in zoo:',
'    print(a.speak())',
'',
'try:',
'    1 / 0',
'except ZeroDivisionError as e:',
'    print("捕获异常:", e)',
'',
'print("md5(samjs) =", hashlib.md5(b"samjs").hexdigest())',
'print(json.dumps({"os": "SamJS Linux", "engine": "CPython WASM"}, ensure_ascii=False))',
'',
'def primes(n):',
'    return [x for x in range(2, n) if all(x % p for p in range(2, int(x ** 0.5) + 1))]',
'',
'print("100以内素数:", primes(100))',
''
].join('\n');
const GO_REAL = [
'// real_go.go — 官方 Go 编译器能力演示: map/sort/strings (需联网)',
'package main',
'',
'import (',
'\t"fmt"',
'\t"sort"',
'\t"strings"',
')',
'',
'func wordFreq(s string) map[string]int {',
'\tm := map[string]int{}',
'\tfor _, w := range strings.Fields(s) {',
'\t\tm[w]++',
'\t}',
'\treturn m',
'}',
'',
'func main() {',
'\tfreq := wordFreq("go is fun go is fast")',
'\tkeys := []string{}',
'\tfor k := range freq {',
'\t\tkeys = append(keys, k)',
'\t}',
'\tsort.Strings(keys)',
'\tfor _, k := range keys {',
'\t\tfmt.Printf("%-6s %d\\n", k, freq[k])',
'\t}',
'\tvar b strings.Builder',
'\tb.WriteString("real ")',
'\tb.WriteString("go compiler")',
'\tfmt.Println(b.String())',
'}',
''
].join('\n');
const CPP_REAL = [
'// real_cpp.cpp — 真实 g++ 13.2 编译执行 (godbolt.org): 完整 C++20/STL, 需联网',
'#include <algorithm>',
'#include <iostream>',
'#include <map>',
'#include <string>',
'#include <vector>',
'using namespace std;',
'',
'class Counter {',
'    int value;',
'public:',
'    Counter(int v) : value(v) {}',
'    void inc() { value++; }',
'    int get() const { return value; }',
'};',
'',
'int main() {',
'    vector<string> langs = {"python3", "go", "c++"};',
'    sort(langs.begin(), langs.end());',
'    map<string, int> m;',
'    m["samjs"] = 2026;',
'    Counter c(41);',
'    c.inc();',
'    cout << "count = " << c.get() << endl;',
'    for (const auto& s : langs) cout << "lang: " << s << endl;',
'    cout << "map[samjs] = " << m["samjs"] << endl;',
'    string s = "real";',
'    s += " g++ 13.2 (STL)";',
'    cout << s << endl;',
'    return 0;',
'}',
''
].join('\n');
const WELCOME_MD = [
'# SamJS Linux v2',
'',
'浏览器里的 Linux 终端 + **真实编译运行**:',
'',
'- python3 = 真实 CPython (Pyodide WASM, 支持 import numpy 等包)',
'- go run  = Go 官方编译服务 (play.golang.org, 完整 Go 语言)',
'- g++    = 真实 g++ 13.2 (godbolt.org, 完整 C++20/STL)',
'- 离线时自动回退到内置模拟解释器 (常用语法子集)',
'',
'- stdin:  工具栏 stdin 面板 → input()/cin >> 从这里读',
'- 停止:   死循环用 ■停止 或 Ctrl+C 中止 (Web Worker)',
'- 示例:  python3 hello.py · python3 real_py.py · go run real_go.go · g++ real_cpp.cpp -o rc && ./rc',
'- 编辑:  nano real_py.py (代码高亮)',
'',
'仓库: https://github.com/samaidev/samjslinux',
''
].join('\n');

function factoryFS(){
  FS.root = D({
    root: D({
      'hello.py': F(PY_HELLO),
      'fib.py': F(PY_FIB),
      'real_py.py': F(PY_REAL),
      'hello.go': F(GO_HELLO),
      'real_go.go': F(GO_REAL),
      'hello.cpp': F(CPP_HELLO),
      'real_cpp.cpp': F(CPP_REAL),
      'readme.md': F(WELCOME_MD)
    }),
    etc: D({
      'motd': F('Welcome to SamJS Linux v2\n\n真实运行时: python3(Pyodide/CPython) · go(官方编译服务) · g++(godbolt 真 g++ 13.2)\n联网自动使用; 离线回退内置模拟解释器\nstdin 输入: 工具栏 stdin 面板 · 中止运行: ■停止 或 Ctrl+C\n'),
      'os-release': F('NAME="SamJS Linux"\nVERSION=2.0.0\nPRETTY_NAME="SamJS Linux 2.0.0 (真实+模拟双内核)"\n')
    }),
    tmp: D({}),
    usr: D({bin: D({}), local: D({bin: D({})})}),
    bin: D({'samsh': F('', 0o755), 'python3': F('', 0o755), 'go': F('', 0o755), 'g++': F('', 0o755)})
  });
}

/* ---------------- 启动与 UI ---------------- */
function banner(){
  Term.write(A.bgreen + '▚▞ SamJS Linux ' + SAM_VERSION + A.R + ' ─ 浏览器里的 Linux 终端 · 真实编译运行\n');
  Term.write('内核 samsh 5.0 (真实+模拟双内核) · 单文件 · localStorage 持久化\n');
  Term.write(A.cyan + '真实运行时: ' + A.R + 'python3 → Pyodide/CPython WASM · go → 官方编译服务 · g++ → godbolt 真实 g++ 13.2\n');
  Term.write(A.gray + '  联网自动使用真实运行时; 离线回退内置模拟 · stdin 面板输入 · ■停止/Ctrl+C 中止运行' + A.R + '\n');
  Term.write('输入 ' + A.bwhite + 'help' + A.R + ' 查看命令 · 点下方按钮直接运行示例 · 仓库: github.com/samaidev/samjslinux\n\n');
}
function renderToolbar(){
  const bar = document.getElementById('toolbar');
  const items = [
    ['help', '帮助'],
    ['neofetch', 'neofetch'],
    ['ls', 'ls'],
    ['sep', null],
    ['nano real_py.py', 'nano real_py.py'],
    ['python3 hello.py', 'python3 hello.py'],
    ['python3 real_py.py', 'python3 real_py.py'],
    ['sep', null],
    ['go run hello.go', 'go run hello.go'],
    ['g++ real_cpp.cpp -o rc && ./rc', 'g++ real_cpp.cpp -o rc && ./rc'],
    ['sep', null],
    ['cat readme.md', 'readme'],
    ['clear', '清屏']
  ];
  bar.innerHTML = '';
  for(const [cmd, label] of items){
    if(cmd === 'sep'){
      const s = document.createElement('span');
      s.className = 'sep';
      s.textContent = '│';
      bar.appendChild(s);
      continue;
    }
    const b = document.createElement('button');
    b.textContent = label;
    b.title = cmd;
    b.addEventListener('click', () => {
      document.getElementById('kb').focus();
      submitLine(cmd);
    });
    bar.appendChild(b);
  }
}
function wireUI(){
  const kb = document.getElementById('kb');
  window.kb = kb;
  kb.addEventListener('input', () => {
    if(!kbResolve) return;
    Term.setInline(kb.value);
  });
  kb.addEventListener('keydown', (e) => {
    if(e.key === 'Enter'){
      e.preventDefault();
      const v = kb.value;
      kb.value = '';
      if(kbResolve){
        const r = kbResolve; kbResolve = null;
        Term.clearInline();
        Term.write(v + '\n');
        r(v);
        return;
      }
      submitLine(v);
      return;
    }
    if(e.key === 'ArrowUp'){
      e.preventDefault();
      if(S.hist.length && S.histIdx > 0){ S.histIdx--; kb.value = S.hist[S.histIdx]; Term.setInline(kb.value); }
      return;
    }
    if(e.key === 'ArrowDown'){
      e.preventDefault();
      if(S.histIdx < S.hist.length - 1){ S.histIdx++; kb.value = S.hist[S.histIdx]; }
      else { S.histIdx = S.hist.length; kb.value = ''; }
      Term.setInline(kb.value);
      return;
    }
  });
  document.getElementById('termwrap').addEventListener('click', () => kb.focus());
  document.getElementById('btn-help').addEventListener('click', () => { kb.focus(); submitLine('help'); });
  document.getElementById('btn-reset').addEventListener('click', () => {
    if(typeof confirm === 'function' && !confirm('恢复出厂文件系统? 你写入的文件和代码将丢失')) return;
    kb.focus();
    submitLine('reset');
  });
  const ed = document.getElementById('editor');
  document.getElementById('ed-save').addEventListener('click', () => Editor.save());
  document.getElementById('ed-cancel').addEventListener('click', () => Editor.close());
  document.getElementById('ed-ta').addEventListener('keydown', (e) => {
    if(e.key === 'Escape'){ e.preventDefault(); Editor.close(); }
    if((e.ctrlKey || e.metaKey) && e.key === 's'){ e.preventDefault(); Editor.save(); }
  });
  document.getElementById('hdr-sub').textContent = 'samsh · ' + S.env.USER + '@' + S.env.HOSTNAME;
  if(typeof Runtimes !== 'undefined' && Runtimes.wireUI) Runtimes.wireUI();
}
function boot(){
  Term.init();
  let fresh = true;
  try{
    if(typeof localStorage !== 'undefined'){
      const s = localStorage.getItem(LS_FS);
      if(s && FS.load(s)) fresh = false;
    }
  }catch(e){}
  if(fresh){ factoryFS(); FS.save(); }
  try{
    if(typeof localStorage !== 'undefined'){
      const h = JSON.parse(localStorage.getItem(LS_HIST) || '[]');
      if(Array.isArray(h)) S.hist = h;
    }
  }catch(e){}
  banner();
  renderToolbar();
  wireUI();
  Term.setInline(promptStr());
  const kb = document.getElementById('kb');
  if(kb) kb.focus();
}
if(typeof document !== 'undefined' && typeof document.getElementById === 'function'){
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}

/* Node 测试导出 */
if(typeof globalThis !== 'undefined'){
  globalThis.__SAM = {SAM_VERSION, FS, S, Term, IO, CMDS, def, runLine, execPart, submitLine,
    promptStr, factoryFS, boot, banner, pyRun, pyParse, pyReplLine, goParse, goRun, cppParse, cppRun,
    shellTokens, PY_HELLO, PY_FIB, GO_HELLO, CPP_HELLO, PY_REAL, GO_REAL, CPP_REAL, readStdin,
    setStdinProvider: (f) => { stdinProvider = f; }, Editor, Runtimes, getStdinText};
}
