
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
'info = {"os": "SamJS Linux", "lang": "python3 模拟"}',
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
'// hello.go — SamJS Go 模拟解释器示例',
'package main',
'',
'import "fmt"',
'',
'func add(a int, b int) int {',
'\treturn a + b',
'}',
'',
'func main() {',
'\tfmt.Println("Hello from Go (simulated)!")',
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
'// hello.cpp — SamJS C++ 模拟解释器示例',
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
'    cout << "Hello from C++ (simulated)!" << endl;',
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
'    cout << "lang: " << lang + " (simulated)" << endl;',
'    return 0;',
'}',
''
].join('\n');
const WELCOME_MD = [
'# SamJS Linux',
'',
'纯浏览器模拟的 Linux 终端, python3 / go run / g++ 由内置 JS 解释器"假模拟"执行。',
'',
'- 示例: python3 hello.py · python3 fib.py · go run hello.go',
'- C++:  g++ hello.cpp -o hello 然后 ./hello',
'- 编辑: nano hello.py (改完保存即可运行)',
'- 帮助: help',
'',
'仓库: https://github.com/samaidev/samjslinux',
''
].join('\n');

function factoryFS(){
  FS.root = D({
    root: D({
      'hello.py': F(PY_HELLO),
      'fib.py': F(PY_FIB),
      'hello.go': F(GO_HELLO),
      'hello.cpp': F(CPP_HELLO),
      'readme.md': F(WELCOME_MD)
    }),
    etc: D({
      'motd': F('Welcome to SamJS Linux (模拟)\n\n语言模拟: python3 · go run · g++  — 常用语法子集, 不支持的语法会明确报错\n'),
      'os-release': F('NAME="SamJS Linux"\nVERSION=1.0.0\nPRETTY_NAME="SamJS Linux 1.0.0 (模拟)"\n')
    }),
    tmp: D({}),
    usr: D({bin: D({}), local: D({bin: D({})})}),
    bin: D({'samsh': F('', 0o755), 'python3': F('', 0o755), 'go': F('', 0o755), 'g++': F('', 0o755)})
  });
}

/* ---------------- 启动与 UI ---------------- */
function banner(){
  Term.write(A.bgreen + '▚▞ SamJS Linux ' + SAM_VERSION + A.R + ' ─ 浏览器里的模拟 Linux 终端\n');
  Term.write('内核 samsh 5.0 (JS 模拟) · 单文件 · 离线运行 · localStorage 持久化\n');
  Term.write(A.cyan + '内置假模拟解释器: ' + A.R + 'python3 · go run · g++ (常用语法子集, 不支持的语法会明确报错)\n');
  Term.write('输入 ' + A.bwhite + 'help' + A.R + ' 查看命令 · 点下方按钮直接运行示例 · 仓库: github.com/samaidev/samjslinux\n\n');
}
function renderToolbar(){
  const bar = document.getElementById('toolbar');
  const items = [
    ['help', '帮助'],
    ['neofetch', 'neofetch'],
    ['ls', 'ls'],
    ['sep', null],
    ['nano hello.py', 'nano hello.py'],
    ['python3 hello.py', 'python3 hello.py'],
    ['python3 fib.py', 'python3 fib.py'],
    ['sep', null],
    ['go run hello.go', 'go run hello.go'],
    ['g++ hello.cpp -o hello && ./hello', 'g++ hello.cpp -o hello && ./hello'],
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
    shellTokens, PY_HELLO, PY_FIB, GO_HELLO, CPP_HELLO, readStdin, setStdinProvider: (f) => { stdinProvider = f; },
    Editor};
}
