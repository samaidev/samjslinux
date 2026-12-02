/* SamJS Linux — Node 逻辑测试 (无需浏览器) */
const fs = require('fs');
const html = fs.readFileSync('/home/z/my-project/download/samjs-linux.html', 'utf8');
const src = /<script>([\s\S]*)<\/script>/.exec(html)[1];
(0, eval)(src);
const SAM = globalThis.__SAM;
if(!SAM) { console.error('FAIL: __SAM 未导出'); process.exit(1); }

SAM.factoryFS();
SAM.S.cwd = '/root';
let pass = 0, fail = 0;
const failures = [];

function take(){
  return SAM.Term.buf.join('').replace(/\x00in:.*?\x00/gs, '').replace(/\x00clear\x00/g, '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}
async function run(cmd){
  SAM.Term.resetBuf();
  await SAM.runLine(cmd);
  return take();
}
function check(name, cond, out){
  if(cond){ pass++; console.log('PASS ' + name); }
  else { fail++; failures.push(name); console.log('FAIL ' + name + '\n  ---- 输出 ----\n' + out.split('\n').map(l => '  | ' + l).join('\n')); }
}

(async () => {
  // ---- shell 基础 ----
  let o = await run('help');
  check('help 列出 python3/go/g++', o.includes('python3 FILE.py') && o.includes('g++ FILE.cpp'), o);
  o = await run('ls');
  check('ls 显示示例文件', o.includes('hello.py') && o.includes('hello.go') && o.includes('hello.cpp') && o.includes('readme.md'), o);
  o = await run('pwd');
  check('pwd', o.trim() === '/root', o);
  o = await run('mkdir -p tmp/sub && cd tmp && pwd && cd /root');
  check('mkdir -p + cd + pwd + cd 回', o.includes('/root/tmp'), o);
  o = await run('echo "你好 > 重定向" > tmp/a.txt && cat tmp/a.txt');
  check('echo 重定向 + cat', o.includes('你好 > 重定向') && o.includes('samsh') === false, o);
  o = await run('echo x1 >> tmp/a.txt && cat tmp/a.txt');
  check('追加重定向 >>', o.includes('x1'), o);
  o = await run('rm -r tmp');
  o = await run('ls');
  check('rm -r 后目录消失', !o.includes('a.txt'), o);
  o = await run('cat 不存在.txt');
  check('cat 错误路径', o.includes('没有那个文件或目录'), o);
  o = await run('不存在命令');
  check('未知命令 127 提示', o.includes('未找到命令'), o);
  o = await run('neofetch');
  check('neofetch', o.includes('SamJS Linux') && o.includes('github.com/samaidev/samjslinux'), o);

  // ---- Python ----
  o = await run('python3 hello.py');
  check('py: Hello', o.includes('Hello, SamJS!'), o);
  check('py: f-string 循环', o.includes('[1] Hello, Alpine!') && o.includes('[3] Hello, Alpine!'), o);
  check('py: sort+sum', o.includes('sorted: [1, 3, 5, 8] sum: 17'), o);
  check('py: dict items + f-string', o.includes('os: SamJS Linux'), o);
  check('py: if/else', o.includes('sum > 15'), o);
  o = await run('python3 fib.py');
  check('py: 递归 fib', o.includes('fib: [1, 1, 2, 3, 5, 8, 13, 21, 34, 55]'), o);
  check('py: 多重赋值 while end=', o.includes('0 1 1 2 3 5 8 13 21 34 55 89') && !o.includes('None'), o);
  o = await run('python3 -V');
  check('py: -V', o.includes('Python 3.12.4') && o.includes('回退'), o);
  // 错误路径
  SAM.FS.write('bad.py', 'print(x)\n');
  o = await run('python3 bad.py');
  check('py: NameError traceback', o.includes('Traceback (most recent call last)') && o.includes('NameError') && o.includes("name 'x' is not defined") && o.includes('bad.py'), o);
  SAM.FS.write('cls.py', 'class Foo:\n    pass\n');
  o = await run('python3 cls.py');
  check('py: class 明确报不支持', o.includes('模拟器不支持: class 语句'), o);
  SAM.FS.write('div.py', 'print(1 / 0)\n');
  o = await run('python3 div.py');
  check('py: ZeroDivisionError', o.includes('ZeroDivisionError: division by zero'), o);
  SAM.FS.write('adv.py', 'print(2 ** 10, 7 // 2, 7 % 3, -7 % 3)\nprint("ab" * 3 + "!")\nprint(len([1,2,3]), max(3,9), min(3,9))\n');
  o = await run('python3 adv.py');
  check('py: 幂/整除/模/乘串', o.includes('1024 3 1 2'), o);
  check('py: 序列运算', o.includes('ababab') && o.includes('3 9 3'), o);
  // REPL
  o = await run('python3');
  check('py: 进入 REPL', o.includes('CPython') && o.includes('Pyodide'), o);
  o = await run('1 + 2 * 3');
  check('py: REPL 表达式', o.trim().endsWith('7'), o);
  o = await run('x = 42');
  o = await run('x ** 2');
  check('py: REPL 变量持久', o.includes('1764'), o);
  o = await run('def sq(n): return n * n');
  o = await run('sq(9)');
  check('py: REPL 单行 def', o.includes('81'), o);
  o = await run('exit()');
  o = await run('pwd');
  check('py: 退出 REPL 回到 shell', o.trim() === '/root' && SAM.S.repl === null, o);
  // input()
  SAM.FS.write('in.py', 'name = input("你叫什么: ")\nprint("你好,", name)\n');
  SAM.setStdinProvider(() => '小明');
  o = await run('python3 in.py');
  check('py: input() 交互', o.includes('你叫什么: ') && o.includes('你好, 小明'), o);
  SAM.setStdinProvider(null);

  // ---- Go ----
  o = await run('go run hello.go');
  check('go: Hello', o.includes('Hello from Go (real compiler)!'), o);
  check('go: for 累加', o.includes('1+2+...+10 = 55'), o);
  check('go: 切片字面量+len', o.includes('nums: [5 3 8 1] len: 4'), o);
  check('go: Printf %d + 函数', o.includes('add(nums[0], nums[1]) = 8'), o);
  check('go: if/else', o.includes('sum > 50'), o);
  o = await run('go version');
  check('go: version', o.includes('go version go1.23') && o.includes('官方编译服务'), o);
  SAM.FS.write('bad.go', 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println(x)\n}\n');
  o = await run('go run bad.go');
  check('go: 编译错误 undefined', o.includes('# command-line-arguments') && o.includes('undefined: x'), o);
  SAM.FS.write('panic.go', 'package main\n\nfunc main() {\n\ta := 0\n\tb := 10 / a\n\t_ = b\n}\n');
  o = await run('go run panic.go');
  check('go: 运行 panic 除零', o.includes('panic: runtime error: integer divide by zero'), o);
  SAM.FS.write('multi.go', 'package main\n\nimport "fmt"\n\nfunc div(a int, b int) (int, bool) {\n\tif b == 0 {\n\t\treturn 0, false\n\t}\n\treturn a / b, true\n}\n\nfunc main() {\n\tq, ok := div(10, 2)\n\tfmt.Println(q, ok)\n}\n');
  o = await run('go run multi.go');
  check('go: 多返回值', o.includes('5 true'), o);
  o = await run('go build hello.go && ./hello');
  check('go: build + ./ 运行', o.includes('Hello from Go (real compiler)!'), o);
  o = await run('rm hello && ls');
  check('go: rm 编译产物', !o.includes('hello '), o);

  // ---- C++ ----
  o = await run('g++ hello.cpp -o hello');
  check('cpp: 编译成功(含真实服务提示)', o.trim() === '' || o.includes('真实 g++ 编译通过') || o.includes('g++'), o);
  o = await run('./hello');
  check('cpp: Hello', o.includes('Hello from C++ (real semantics)!'), o);
  check('cpp: for 累加', o.includes('sum = 55'), o);
  check('cpp: vector + 函数', o.includes('size = 3, square(6) = 36'), o);
  check('cpp: string 拼接', o.includes('lang: cpp (real)'), o);
  SAM.FS.write('bad.cpp', '#include <iostream>\nint main() {\n    cout << x << endl;\n    return 0;\n}\n');
  o = await run('g++ bad.cpp -o bad');
  check('cpp: 编译(错误后移至运行期)', o.trim() === '' || o.includes('g++'), o);
  o = await run('./bad');
  check('cpp: 编译错误未声明', o.includes("'x' was not declared in this scope"), o);
  SAM.FS.write('inc.cpp', '#include <boost/xyz.hpp>\nint main() { return 0; }\n');
  o = await run('g++ inc.cpp -o inc');
  o = await run('./inc');
  check('cpp: 未知头文件', o.includes('模拟不支持头文件 <boost/xyz.hpp>'), o);
  SAM.FS.write('range.cpp', '#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n    vector<int> v;\n    v.push_back(10);\n    v.push_back(20);\n    int t = 0;\n    for (int x : v) {\n        t += x;\n    }\n    cout << "t=" << t << endl;\n    return 0;\n}\n');
  o = await run('g++ range.cpp -o rg && ./rg');
  check('cpp: range-for', o.includes('t=30'), o);

  // ---- 汇总 ----
  // v2 新增: 真实运行时层在 Node 环境应自动回退
  check('Runtimes 在 Node 自动回退', SAM.Runtimes && SAM.Runtimes.supported() === false, 'supported=' + (SAM.Runtimes ? SAM.Runtimes.supported() : 'undefined'));
  o = await run('python3 real_py.py');
  check('py: real_py 回退明确报错', o.includes('回退') && (o.includes('class 语句') || o.includes('hashlib')), o);
  console.log('\n==== 测试汇总: ' + pass + ' 通过, ' + fail + ' 失败 ====');
  if(failures.length) console.log('失败项: ' + failures.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('Harness crash:', e); process.exit(2); });
