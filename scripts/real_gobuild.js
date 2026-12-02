/* real_gobuild.js — go build 工作区层真实项目端到端 (TheAlgorithms/Go 真源码) */
'use strict';
const fs = require('fs');
const path = require('path');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/go.js', 'utf8'));

const ROOT = '/home/z/my-project/scripts/realcode_corpus/gobuild';
function walk(dir, prefix){
  const out = [];
  for(const e of fs.readdirSync(dir, {withFileTypes: true})){
    if(e.isDirectory()) out.push(...walk(path.join(dir, e.name), prefix ? prefix + '/' + e.name : e.name));
    else out.push([prefix ? prefix + '/' + e.name : e.name, path.join(dir, e.name)]);
  }
  return out;
}
const files = {};
for(const [rel, abs] of walk(ROOT, '')){
  if(rel === 'SNAPSHOT.md') continue;
  files[rel] = fs.readFileSync(abs, 'utf8');
}
/* 驱动 main — 仅 main; 其余全为 TheAlgorithms/Go 原始源码 */
files['main.go'] = [
  'package main',
  '',
  'import (',
  '\t"fmt"',
  '\t"github.com/TheAlgorithms/Go/structure/queue"',
  '\t"github.com/TheAlgorithms/Go/structure/stack"',
  ')',
  '',
  'func main() {',
  '\ts := stack.NewStack[int]()',
  '\ts.Push(10)',
  '\ts.Push(20)',
  '\tfmt.Println("size:", s.Length(), "peek:", s.Peek())',
  '\tfmt.Println("pop:", s.Pop(), "empty:", s.IsEmpty())',
  '',
  '\tll := stack.Stack{}',
  '\tll.Push("a")',
  '\tll.Push("b")',
  '\tfmt.Println("ll pop:", ll.Pop(), "ll empty:", ll.IsEmpty())',
  '',
  '\tqueue.EnQueue(1)',
  '\tqueue.EnQueue(2)',
  '\tfmt.Println("q len:", queue.LenQueue())',
  '\tfmt.Println("deq:", queue.DeQueue(), "front:", queue.FrontQueue())',
  '}',
].join('\n');

(async () => {
  const cap = [];
  const b = await Go3.build({files});
  if(!b.ok){
    console.log('BUILD FAIL:\n' + b.errors);
    process.exit(1);
  }
  console.log('BUILD OK, 包拓扑序: ' + b.pkgOrder.join(' -> '));
  const r = await Go3.runBuilt(b.artifact, {out: (s) => cap.push(s)});
  const out = cap.join('');
  console.log('RUN ok:' + r.ok);
  console.log(out);
  const expect = ['size: 2 peek: 20', 'pop: 20 empty: false', 'll pop: b ll empty: false', 'q len: 2', 'deq: 1 front: 2'];
  const ok = r.ok && expect.every((e) => out.includes(e));
  console.log('==== 真实项目端到端: ' + (ok ? 'PASS' : 'FAIL') + ' ====');
  process.exit(ok ? 0 : 1);
})();
