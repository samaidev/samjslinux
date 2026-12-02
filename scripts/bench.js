/* bench.js — 四引擎性能基准: node bench.js <py|go|cpp|rust|all> [--json]
 * 每个代表程序: 预热 1 次 + 计时 5 次取最小值(稳态) */
'use strict';
const fs = require('fs');
const BASE = '/home/z/my-project/download/samjs3';
const engine = process.argv[2] || 'all';
const wantJson = process.argv.includes('--json');

/* ---------- 各语言基准程序 ---------- */
const BENCH = {
  py: [
    ['fib递归22', 22, `def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

print(fib(22))`],
    ['循环算术30万', 300000, `s = 0
for i in range(300000):
    s = s + i % 3
print(s)`],
    ['字符串构建2万', 20000, `parts = []
for i in range(20000):
    parts.append(str(i * 7919 % 65536))
s = ",".join(parts)
print(len(s))`],
    ['字典5万', 50000, `d = {}
for i in range(50000):
    d[str(i * 31 % 100003)] = i
tot = 0
for i in range(50000):
    k = str(i * 31 % 100003)
    if k in d:
        tot = tot + d[k]
print(tot)`],
    ['函数调用10万', 100000, `def f(x):
    return x + 1

s = 0
for i in range(100000):
    s = f(s)
print(s)`],
  ],
  go: [
    ['fib递归22', 22, `package main

import "fmt"

func fib(n int) int {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}

func main() {
	fmt.Println(fib(22))
}`],
    ['循环算术30万', 300000, `package main

import "fmt"

func main() {
	s := 0
	for i := 0; i < 300000; i++ {
		s = s + i%3
	}
	fmt.Println(s)
}`],
    ['字符串构建2万', 20000, `package main

import (
	"fmt"
	"strconv"
	"strings"
)

func main() {
	var b strings.Builder
	for i := 0; i < 20000; i++ {
		b.WriteString(strconv.Itoa(i * 7919 % 65536))
		b.WriteString(",")
	}
	s := b.String()
	fmt.Println(len(s))
}`],
    ['字典5万', 50000, `package main

import "fmt"

func main() {
	m := make(map[int]int)
	for i := 0; i < 50000; i++ {
		m[i*31%100003] = i
	}
	tot := 0
	for i := 0; i < 50000; i++ {
		if v, ok := m[i*31%100003]; ok {
			tot += v
		}
	}
	fmt.Println(tot)
}`],
    ['函数调用10万', 100000, `package main

import "fmt"

func f(x int) int {
	return x + 1
}

func main() {
	s := 0
	for i := 0; i < 100000; i++ {
		s = f(s)
	}
	fmt.Println(s)
}`],
  ],
  cpp: [
    ['fib递归22', 22, `#include <iostream>
using namespace std;

int fib(int n) {
	if (n < 2) return n;
	return fib(n - 1) + fib(n - 2);
}

int main() {
	cout << fib(22) << endl;
	return 0;
}`],
    ['循环算术30万', 300000, `#include <iostream>
using namespace std;

int main() {
	int s = 0;
	for (int i = 0; i < 300000; i++) s = s + i % 3;
	cout << s << endl;
	return 0;
}`],
    ['字符串构建2万', 20000, `#include <iostream>
#include <string>
using namespace std;

int main() {
	string s;
	for (int i = 0; i < 20000; i++) {
		s += to_string(i * 7919 % 65536);
		s += ",";
	}
	cout << s.size() << endl;
	return 0;
}`],
    ['字典5万', 50000, `#include <iostream>
#include <map>
using namespace std;

int main() {
	map<int, int> m;
	for (int i = 0; i < 50000; i++) m[i * 31 % 100003] = i;
	int tot = 0;
	for (int i = 0; i < 50000; i++) {
		if (m.count(i * 31 % 100003)) tot += m[i * 31 % 100003];
	}
	cout << tot << endl;
	return 0;
}`],
    ['函数调用10万', 100000, `#include <iostream>
using namespace std;

int f(int x) { return x + 1; }

int main() {
	int s = 0;
	for (int i = 0; i < 100000; i++) s = f(s);
	cout << s << endl;
	return 0;
}`],
  ],
  rust: [
    ['fib递归22', 22, `fn fib(n: i64) -> i64 {
    if n < 2 { return n; }
    fib(n - 1) + fib(n - 2)
}

fn main() {
    println!("{}", fib(22));
}`],
    ['循环算术30万', 300000, `fn main() {
    let mut s = 0i64;
    for i in 0..300000 {
        s = s + i % 3;
    }
    println!("{}", s);
}`],
    ['字符串构建2万', 20000, `fn main() {
    let mut s = String::new();
    for i in 0..20000 {
        s.push_str(&(i * 7919 % 65536).to_string());
        s.push(',');
    }
    println!("{}", s.len());
}`],
    ['字典5万', 50000, `use std::collections::HashMap;

fn main() {
    let mut m: HashMap<i64, i64> = HashMap::new();
    for i in 0..50000 {
        m.insert(i * 31 % 100003, i);
    }
    let mut tot = 0i64;
    for i in 0..50000 {
        if let Some(&v) = m.get(&(i * 31 % 100003)) {
            tot += v;
        }
    }
    println!("{}", tot);
}`],
    ['函数调用10万', 100000, `fn f(x: i64) -> i64 { x + 1 }

fn main() {
    let mut s = 0i64;
    for i in 0..100000 {
        s = f(s);
    }
    println!("{}", s);
}`],
  ],
};

/* ---------- 运行器 ---------- */
const LOAD = {
  py: () => eval(fs.readFileSync(BASE + '/py.js', 'utf8')),
  go: () => eval(fs.readFileSync(BASE + '/go.js', 'utf8')),
  cpp: () => eval(fs.readFileSync(BASE + '/cpp.js', 'utf8')),
  rust: () => eval(fs.readFileSync(BASE + '/rust.js', 'utf8')),
};
const ENG = { py: 'Py', go: 'Go3', cpp: 'Cpp', rust: 'Rust' };

async function runOne(name, code){
  const cap = [];
  const r = await globalThis[ENG[name]].run({code, out: (s) => cap.push(s)});
  return {r, out: cap.join('')};
}

const timeit = () => {
  const t = process.hrtime.bigint();
  return () => Number(process.hrtime.bigint() - t) / 1e6;
};

async function benchProgram(engineName, [label, _n, code]){
  // 正确性确认
  const first = await runOne(engineName, code);
  if(!first.r.ok){
    return {label, error: String(first.r.error || '').split('\n').slice(-2).join(' ').slice(0, 100), out: first.out.slice(0, 60)};
  }
  await runOne(engineName, code); // 预热
  const times = [];
  for(let i = 0; i < 5; i++){
    const stop = timeit();
    await runOne(engineName, code);
    times.push(stop());
  }
  times.sort((a, b) => a - b);
  return {label, ms: +times[0].toFixed(1), med: +times[2].toFixed(1), out: first.out.trim().slice(0, 40)};
}

async function benchEngine(name){
  if(!LOAD[name]) { console.error('未知引擎: ' + name); process.exit(1); }
  LOAD[name]();
  const results = [];
  for(const b of BENCH[name]){
    const res = await benchProgram(name, b);
    results.push(res);
    if(wantJson) continue;
    if(res.error){ console.log('ERR', name, res.label, '::', res.error); continue; }
    console.log(name.padEnd(4), res.label.padEnd(12), String(res.ms).padStart(8) + 'ms (med ' + res.med + ')', '→', res.out);
  }
  return results;
}

(async () => {
  const list = engine === 'all' ? ['py', 'go', 'cpp', 'rust'] : [engine];
  const all = {};
  for(const e of list){
    all[e] = await benchEngine(e);
  }
  if(wantJson) console.log(JSON.stringify(all));
  process.exit(0);
})();
