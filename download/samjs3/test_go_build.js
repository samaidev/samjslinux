/* test_go_build.js — go build 工作区层测试套件 (node test_go_build.js) */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/go.js', 'utf8'));
let pass = 0, fail = 0;
const fails = [];
async function T(name, files, opts){
  const cap = [];
  const entry = opts && opts.entry;
  const r = await Go3.buildRun({files, entry, out: (s) => cap.push(s)});
  const out = cap.join('');
  const expectErr = opts && opts.errIncludes;
  const expectOut = opts && opts.outIncludes;
  let ok;
  if(expectErr !== undefined) ok = (!r.ok) && String(r.error || '').includes(expectErr);
  else ok = r.ok && (expectOut === undefined || out.includes(expectOut));
  if(ok){ pass++; console.log('ok  ', name); }
  else {
    fail++;
    fails.push(name);
    console.log('FAIL', name, '::', expectErr !== undefined ? ('expectErr:' + expectErr + ' got:' + JSON.stringify(String(r.error || '').slice(0, 120))) : ('ok:' + r.ok + ' ERR:' + JSON.stringify(String(r.error || '').slice(0, 120)) + ' OUT:' + JSON.stringify(out.slice(0, 100))));
  }
  return r;
}
(async () => {
  await T('多文件同包(跨文件调用)', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "fmt"\nfunc main() { fmt.Println(greet(), bye()) }\n',
    'a.go': 'package main\nfunc greet() string { return "hi-from-a" }\n',
    'b.go': 'package main\nfunc bye() string { return "bye-from-b" }\n',
  }, {outIncludes: 'hi-from-a bye-from-b'});

  await T('模块路径导入+导出符号', {
    'go.mod': 'module demo/app\n',
    'main.go': 'package main\nimport (\n"fmt"\n"demo/app/mathutil"\n)\nfunc main() { fmt.Println(mathutil.Add(20, 3), mathutil.Double(7)) }\n',
    'mathutil/mathutil.go': 'package mathutil\nfunc Add(a, b int) int { return a + b }\nfunc Double(x int) int { return x * 2 }\n',
  }, {outIncludes: '23 14'});

  await T('跨包未导出符号→编译错', {
    'go.mod': 'module demo/app\n',
    'main.go': 'package main\nimport "demo/app/secret"\nfunc main() { println(secret.helper()) }\n',
    'secret/secret.go': 'package secret\nfunc helper() int { return 1 }\n',
  }, {errIncludes: 'cannot refer to unexported name'});

  await T('未定义导入路径→go get 提示', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "github.com/nosuch/pkg"\nfunc main() { }\n',
  }, {errIncludes: 'no required module provides package github.com/nosuch/pkg'});

  await T('导入环→import cycle not allowed', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "demo/a"\nfunc main() { }\n',
    'a/a.go': 'package a\nimport "demo/b"\nfunc A() int { return b.B() }\n',
    'b/b.go': 'package b\nimport "demo/a"\nfunc B() int { return a.A() }\n',
  }, {errIncludes: 'import cycle not allowed'});

  await T('imported and not used', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\n"strings"\n)\nfunc main() { fmt.Println("only fmt") }\n',
  }, {errIncludes: '"strings" imported and not used'});

  await T('跨文件重复声明→redeclared', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "fmt"\nfunc main() { fmt.Println("x") }\n',
    'dup.go': 'package main\nfunc main() { }\n',
  }, {errIncludes: 'main redeclared in this block'});

  await T('init 链: 依赖包先行→多 init 文件序', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\n_ "demo/lib"\n)\nfunc init() { fmt.Println("init-main") }\nfunc main() { fmt.Println("main-body") }\n',
    'lib/a1.go': 'package lib\nimport "fmt"\nfunc init() { fmt.Println("init-lib-1") }\n',
    'lib/a2.go': 'package lib\nimport "fmt"\nfunc init() { fmt.Println("init-lib-2") }\n',
  }, {outIncludes: 'init-lib-1\ninit-lib-2\ninit-main\nmain-body'});

  await T('alias 导入 u "path"', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\nu "demo/tools"\n)\nfunc main() { fmt.Println(u.Ping()) }\n',
    'tools/tools.go': 'package tools\nfunc Ping() string { return "pong" }\n',
  }, {outIncludes: 'pong'});

  await T('相对导入 ./pkg', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\n"./extra"\n)\nfunc main() { fmt.Println(extra.Val()) }\n',
    'extra/extra.go': 'package extra\nfunc Val() int { return 42 }\n',
  }, {outIncludes: '42'});

  await T('跨包结构体+构造器+方法', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\n"demo/coll"\n)\nfunc main() {\ns := coll.NewStack()\ns.Push(1)\ns.Push(2)\nfmt.Println(s.Pop(), s.Pop(), s.Empty())\n}\n',
    'coll/stack.go': 'package coll\ntype Stack struct { items []int }\nfunc NewStack() *Stack { return &Stack{} }\nfunc (s *Stack) Push(v int) { s.items = append(s.items, v) }\nfunc (s *Stack) Pop() int { n := s.items[len(s.items)-1]; s.items = s.items[:len(s.items)-1]; return n }\nfunc (s *Stack) Empty() bool { return len(s.items) == 0 }\n',
  }, {outIncludes: '2 1 true'});

  await T('顶层顺序无关(var 引用后置 func)', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "fmt"\nvar x = calc()\nfunc calc() int { return base * 3 }\nvar base = 7\nfunc main() { fmt.Println(x) }\n',
  }, {outIncludes: '21'});

  {
    const files = {
      'go.mod': 'module demo\n',
      'main.go': 'package main\nimport "fmt"\nfunc init() { fmt.Println("boot") }\nfunc main() { fmt.Println("run") }\n',
    };
    const cap = [];
    const b = await Go3.build({files});
    if(!b.ok){ fail++; fails.push('build artifact'); console.log('FAIL build artifact', b.errors); }
    else {
      const r1 = await Go3.runBuilt(b.artifact, {out: (s) => cap.push(s)});
      const r2 = await Go3.buildRun({files, out: (s) => cap.push(s)});
      const out = cap.join('');
      if(r1.ok && r2.ok && out === 'boot\nrun\nboot\nrun\n'){ pass++; console.log('ok   artifact 双次运行'); }
      else { fail++; fails.push('artifact 双次运行'); console.log('FAIL artifact 双次运行', JSON.stringify(out)); }
    }
  }

  await T('entry 缺 main→undefined: main', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport "fmt"\nfunc notMain() { fmt.Println("x") }\n',
  }, {errIncludes: 'undefined: main'});

  await T('同目录多包名冲突', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nfunc main() { }\n',
    'other.go': 'package lib\nfunc L() { }\n',
  }, {errIncludes: 'found packages'});

  await T('嵌套三级依赖链 A→B→C', {
    'go.mod': 'module demo\n',
    'main.go': 'package main\nimport (\n"fmt"\n"demo/one"\n)\nfunc main() { fmt.Println(one.Get()) }\n',
    'one/one.go': 'package one\nimport "demo/two"\nfunc Get() int { return two.Get() + 1 }\n',
    'two/two.go': 'package two\nimport "demo/three"\nfunc Get() int { return three.Get() + 1 }\n',
    'three/three.go': 'package three\nfunc Get() int { return 40 }\n',
  }, {outIncludes: '42'});

  console.log('==== Go build 测试汇总: ' + pass + ' 通过, ' + fail + ' 失败 ====');
  if(fails.length) console.log('失败项: ' + fails.join(' | '));
})();
