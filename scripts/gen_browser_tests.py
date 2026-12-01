#!/usr/bin/env python3
# 生成浏览器验证用的测试文件 + agent-browser eval 脚本
import json, os

os.makedirs('/tmp/bt', exist_ok=True)

T1_PY = '''import hashlib, json

class Animal:
    def __init__(self, name, sound):
        self.name = name
        self.sound = sound
    def speak(self):
        return f"{self.name} says {self.sound}"

for a in [Animal("cat", "meow"), Animal("dog", "woof")]:
    print(a.speak())

try:
    1 / 0
except ZeroDivisionError as e:
    print("caught:", e)

print("md5:", hashlib.md5(b"samjs").hexdigest())
print("json:", json.dumps({"engine": "CPython"}))

squares = [x * x for x in range(1, 6)]
print("squares:", squares)
# PY_DONE
'''

T1_CPP = '''#include <iostream>
#include <vector>
#include <string>
#include <map>
using namespace std;

class Counter {
    int value;
public:
    Counter(int v) { value = v; }
    void inc() { value++; }
    int get() { return value; }
};

int main() {
    int n;
    cin >> n;
    vector<string> langs;
    langs.push_back("python3");
    langs.push_back("go");
    langs.push_back("cpp");
    map<string, int> m;
    m["samjs"] = 2026;
    Counter c(41);
    c.inc();
    cout << "count = " << c.get() << endl;
    cout << "n+1 = " << n + 1 << endl;
    cout << "map[samjs] = " << m["samjs"] << " size = " << langs.size() << endl;
    cout << "first = " << langs[0] << endl;
    // CPP_DONE
    return 0;
}
'''

T1_GO = '''package main

import (
	"fmt"
	"sort"
	"strings"
)

func wordFreq(s string) map[string]int {
	m := map[string]int{}
	for _, w := range strings.Fields(s) {
		m[w]++
	}
	return m
}

func main() {
	freq := wordFreq("go is fast go is fun")
	keys := []string{}
	for k := range freq {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		fmt.Printf("%-6s %d\\n", k, freq[k])
	}
	var b strings.Builder
	b.WriteString("GO_DONE ")
	b.WriteString("real go")
	fmt.Println(b.String())
}
'''

T2_PY = '''x = 0
while True:
    x = x + 1
'''

open('/tmp/bt/t1.py', 'w').write(T1_PY)
open('/tmp/bt/t1.cpp', 'w').write(T1_CPP)
open('/tmp/bt/t1.go', 'w').write(T1_GO)
open('/tmp/bt/t2.py', 'w').write(T2_PY)

e1 = 'globalThis.__SAM.FS.write("/root/t1.py", ' + json.dumps(T1_PY) + ');' \
     'globalThis.__SAM.FS.write("/root/t1.cpp", ' + json.dumps(T1_CPP) + ');' \
     'globalThis.__SAM.FS.write("/root/t1.go", ' + json.dumps(T1_GO) + ');' \
     'globalThis.__SAM.FS.write("/root/t2.py", ' + json.dumps(T2_PY) + ');' \
     '"files written"'
open('/tmp/bt/e1.js', 'w').write(e1)

e_stdin = ('[...document.querySelectorAll("#toolbar button")].find(b => b.textContent === "stdin").click();'
           'document.getElementById("stdin-ta").value = "5\\n"; "stdin set"')
open('/tmp/bt/e_stdin.js', 'w').write(e_stdin)

open('/tmp/bt/e_runpy.js', 'w').write('document.getElementById("kb").focus(); globalThis.__SAM.submitLine("python3 t1.py"); "py submitted"')
open('/tmp/bt/e_runcpp.js', 'w').write('document.getElementById("kb").focus(); globalThis.__SAM.submitLine("g++ t1.cpp -o t1 && ./t1"); "cpp submitted"')
open('/tmp/bt/e_rungo.js', 'w').write('document.getElementById("kb").focus(); globalThis.__SAM.submitLine("go run t1.go"); "go submitted"')
open('/tmp/bt/e_runstop.js', 'w').write('document.getElementById("kb").focus(); globalThis.__SAM.submitLine("python3 t2.py"); "stop-sub submitted"')
open('/tmp/bt/e_stop.js', 'w').write('document.getElementById("btn-stop").click(); "stop clicked"')
open('/tmp/bt/e_busy.js', 'w').write('JSON.stringify({busy: globalThis.__SAM.Runtimes.busy, worker: !!globalThis.__SAM.Runtimes.worker})')

print('generated')
