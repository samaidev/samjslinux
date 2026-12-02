/* prof.js — 画像驱动: node --cpu-prof --cpu-prof-dir=/tmp/prof prof.js <engine> <program index 0-4> [times]
 * 取 bench 的第 idx 个程序连跑 times 次, 让热点充分显形 */
'use strict';
const fs = require('fs');
const BASE = '/home/z/my-project/download/samjs3';
const engine = process.argv[2] || 'py';
const idx = parseInt(process.argv[3] || '1', 10);
const times = parseInt(process.argv[4] || '12', 10);

// 与 bench.js 相同的程序表(去 print, 保纯计算)
const PROG = {
  py: [
    `def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

fib(22)`,
    `s = 0
for i in range(300000):
    s = s + i % 3
s`,
    `d = {}
for i in range(50000):
    d[str(i * 31 % 100003)] = i
tot = 0
for i in range(50000):
    k = str(i * 31 % 100003)
    if k in d:
        tot = tot + d[k]
tot`,
    `def f(x):
    return x + 1

s = 0
for i in range(100000):
    s = f(s)
s`,
  ],
  go: [
    `package main

func fib(n int) int {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}

func main() {
	_ = fib(22)
}`,
    `package main

func main() {
	s := 0
	for i := 0; i < 300000; i++ {
		s = s + i%3
	}
	_ = s
}`,
    `package main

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
	_ = tot
}`,
    `package main

func f(x int) int {
	return x + 1
}

func main() {
	s := 0
	for i := 0; i < 100000; i++ {
		s = f(s)
	}
	_ = s
}`,
  ],
  cpp: [
    `#include <iostream>
using namespace std;
int fib(int n) {
	if (n < 2) return n;
	return fib(n - 1) + fib(n - 2);
}
int main() {
	int x = fib(22);
	return 0;
}`,
    `#include <iostream>
using namespace std;
int main() {
	int s = 0;
	for (int i = 0; i < 300000; i++) s = s + i % 3;
	return s;
}`,
    `#include <iostream>
#include <map>
using namespace std;
int main() {
	map<int, int> m;
	for (int i = 0; i < 50000; i++) m[i * 31 % 100003] = i;
	int tot = 0;
	for (int i = 0; i < 50000; i++) {
		if (m.count(i * 31 % 100003)) tot += m[i * 31 % 100003];
	}
	return tot;
}`,
    `#include <iostream>
using namespace std;
int f(int x) { return x + 1; }
int main() {
	int s = 0;
	for (int i = 0; i < 100000; i++) s = f(s);
	return s;
}`,
  ],
  rust: [
    `fn fib(n: i64) -> i64 {
    if n < 2 { return n; }
    fib(n - 1) + fib(n - 2)
}

fn main() {
    let _x = fib(22);
}`,
    `fn main() {
    let mut s = 0i64;
    for i in 0..300000 {
        s = s + i % 3;
    }
}`,
    `use std::collections::HashMap;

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
}`,
    `fn f(x: i64) -> i64 { x + 1 }

fn main() {
    let mut s = 0i64;
    for i in 0..100000 {
        s = f(s);
    }
}`,
  ],
};

const LOAD = {
  py: () => eval(fs.readFileSync(BASE + '/py.js', 'utf8')),
  go: () => eval(fs.readFileSync(BASE + '/go.js', 'utf8')),
  cpp: () => eval(fs.readFileSync(BASE + '/cpp.js', 'utf8')),
  rust: () => eval(fs.readFileSync(BASE + '/rust.js', 'utf8')),
};
const ENG = { py: 'Py', go: 'Go3', cpp: 'Cpp', rust: 'Rust' };
const code = PROG[engine][idx];
LOAD[engine]();
(async () => {
  const cap = [];
  for(let i = 0; i < times; i++){
    await globalThis[ENG[engine]].run({code, out: (s) => cap.push(s)});
  }
  process.exit(0);
})();
