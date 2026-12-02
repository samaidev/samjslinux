/* ---------------- 主线程: 终端 UI + Worker 管理 ---------------- */
const A = {R: '\x1b[0m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m',
  byellow: '\x1b[93m', bcyan: '\x1b[96m', gray: '\x1b[90m', white: '\x1b[97m'};
function ansi2html(s){
  let out = '', i = 0, open = 0;
  while(i < s.length){
    if(s[i] === '\x1b' && s[i+1] === '['){
      const m = /^\x1b\[[0-9;]*m/.exec(s.slice(i));
      if(m){
        const code = m[0].slice(2, -1);
        if(code === '0'){ if(open){ out += '</span>'; open = 0; } }
        else {
          const colors = {'31':'#e05555','32':'#4fc46a','33':'#d9c56a','36':'#56c8d8','90':'#8b949e','93':'#f2cc60','96':'#7ce0e8','97':'#ffffff'};
          const cls = 'fg-' + code;
          if(open){ out += '</span>'; }
          out += '<span class="ansi" style="color:' + (colors[code] || '#d7dad2') + '">';
          open = 1;
        }
        i += m[0].length;
        continue;
      }
    }
    out += s[i] === '<' ? '&lt;' : s[i] === '>' ? '&gt;' : s[i] === '&' ? '&amp;' : s[i];
    i++;
  }
  if(open) out += '</span>';
  return out;
}
const outEl = document.getElementById('out');
const inputEl = document.getElementById('cmd');
const statusEl = document.getElementById('rt-status');
let worker = null, busy = false, history = [], histIdx = 0;
function write(text){
  const html = ansi2html(text).replace(/\n/g, '<br>');
  outEl.insertAdjacentHTML('beforeend', html);
  const w = document.getElementById('termwrap');
  w.scrollTop = w.scrollHeight;
}
function banner(){
  write('\x1b[32m▚▞ SamJS 自研引擎 v3\x1b[0m ─ 三语言引擎全部手写 (词法→语法→AST解释器)\n');
  write('\x1b[36mpython3\x1b[0m = 自研 CPython 方言引擎 · \x1b[36mgo\x1b[0m = 自研 Go 引擎 (goroutine/channel/defer/panic)\n');
  write('零依赖 · 零网络请求 · 完全离线 · 引擎源码见仓库 scripts/samjs3/\n');
  write('输入 \x1b[97mpython3 代码...\x1b[0m 或 \x1b[97mgo 代码...\x1b[0m 直接运行 (多行可粘贴) · 示例按钮在下方\n\n');
}
function ensureWorker(){
  if(worker) return worker;
  const src = document.getElementById('worker-src').textContent;
  worker = new Worker(URL.createObjectURL(new Blob([src], {type: 'application/javascript'})));
  worker.onmessage = (ev) => {
    const m = ev.data || {};
    if(m.type === 'out'){ write(m.stream === 'err' ? '\x1b[31m' + m.text + '\x1b[0m' : m.text); return; }
    if(m.type === 'done'){
      busy = false;
      statusEl.hidden = true;
      document.getElementById('btn-stop').style.display = 'none';
      if(m.error) write('\x1b[31m' + m.error + '\x1b[0m');
      write('\x1b[90m[退出码 ' + (m.code || 0) + ']\x1b[0m\n\n');
      inputEl.focus();
    }
  };
  worker.onerror = () => { write('\x1b[31mworker 崩溃, 已重建\x1b[0m\n'); worker = null; busy = false; statusEl.hidden = true; };
  return worker;
}
function detectLang(code){
  const t = code.trim();
  if(t.includes('#include') || /\bstd::/.test(t)) return 'cpp';
  if(/^(package main|func main)/m.test(t) || /\bfmt\.Print/.test(t)) return 'go';
  if(/\bfn\s+main\s*\(/.test(t) || /println!\s*\(/.test(t) || /\blet\s+mut\s+/.test(t)) return 'rust';
  return 'py';
}
function run(code, lang){
  if(busy){ write('\x1b[33m已有程序在运行 (■停止 中止)\x1b[0m\n'); return; }
  lang = lang || detectLang(code);
  busy = true;
  statusEl.hidden = false;
  const langName = {py: 'python3', go: 'go run', cpp: 'g++', rust: 'rustc'}[lang] || lang;
  const engineName = {py: '自研 Python 引擎', go: '自研 Go 引擎', cpp: '自研 C++ 引擎', rust: '自研 Rust 引擎'}[lang] || lang;
  statusEl.textContent = '运行中 (' + engineName + ')...';
  document.getElementById('btn-stop').style.display = '';
  write('\x1b[90m$ ' + langName + ' <输入>\x1b[0m\n');
  ensureWorker().postMessage({op: 'run', lang, code, stdin: document.getElementById('stdin-ta').value});
}
function stop(){
  if(!busy) return;
  if(worker){ worker.terminate(); worker = null; }
  busy = false;
  statusEl.hidden = true;
  document.getElementById('btn-stop').style.display = 'none';
  write('\x1b[93m^C (已终止)\x1b[0m\n\n');
}
inputEl.addEventListener('keydown', (e) => {
  if(e.key === 'Enter' && !e.shiftKey){
    e.preventDefault();
    const v = inputEl.value.trim();
    if(!v) return;
    if(v === 'clear' || v === '清屏'){ outEl.textContent = ''; inputEl.value = ''; return; }
    if(/^!pip\b/.test(v) || /^%pip\b/.test(v)){
      const parts = v.replace(/^(!|%|%%)\s*pip\s*/i, '').split(/\s+/).filter(Boolean);
      const cmd = (parts[0] || '').toLowerCase();
      const names = parts.slice(1).map((x) => "'" + x.replace(/'/g, '') + "'").join(', ');
      let py;
      if(cmd === 'install' && names) py = 'import pip\npip.install(' + names + ')';
      else if(cmd === 'uninstall' && names) py = 'import pip\npip.uninstall(' + names + ')';
      else if(cmd === 'show' && names) py = 'import pip\nprint(pip.show(' + names + '))';
      else if(cmd === 'list' || cmd === 'freeze') py = 'import pip\nprint(pip.list())';
      else if(cmd === 'search') py = 'import pip\nprint(pip.search())';
      else py = "import pip\nprint('SamJS pip 用法: !pip install <包> | !pip list | !pip show <包> | !pip search | !pip uninstall <包>')\nprint(pip.search())";
      run(py, 'py');
      inputEl.value = '';
      return;
    }
    history.push(v);
    histIdx = history.length;
    run(v);
    inputEl.value = '';
  } else if(e.key === 'ArrowUp' && histIdx > 0){ histIdx--; inputEl.value = history[histIdx] || ''; }
  else if(e.key === 'ArrowDown'){ histIdx = Math.min(history.length, histIdx + 1); inputEl.value = history[histIdx] || ''; }
  else if((e.ctrlKey || e.metaKey) && e.key === 'c'){ stop(); }
});
document.getElementById('btn-stop').addEventListener('click', stop);
document.getElementById('btn-stdin').addEventListener('click', () => {
  const p = document.getElementById('stdin-panel');
  p.hidden = !p.hidden;
  if(!p.hidden) document.getElementById('stdin-ta').focus();
});
const DEMOS = {
  'py1': ['py', [
    'class Animal:',
    '    def __init__(self, name, sound):',
    '        self.name = name',
    '        self.sound = sound',
    '    def speak(self):',
    '        return f"{self.name} 说: {self.sound}"',
    '',
    'for a in [Animal("猫", "喵"), Animal("狗", "汪")]:',
    '    print(a.speak())',
    '',
    'try:',
    '    1 / 0',
    'except ZeroDivisionError as e:',
    '    print("捕获异常:", e)',
    '',
    'import hashlib, json',
    'print("md5(samjs) =", hashlib.md5(b"samjs").hexdigest())',
    'print(json.dumps({"engine": "自研Python"}, ensure_ascii=False))',
    '',
    'def primes(n):',
    '    return [x for x in range(2, n) if all(x % p for p in range(2, int(x**0.5) + 1))]',
    'print("100以内素数:", primes(100))',
  ].join('\n')],
  'go1': ['go', [
    'package main',
    '',
    'import (',
    '\t"fmt"',
    '\t"sync"',
    ')',
    '',
    'func worker(id int, ch chan int, wg *sync.WaitGroup) {',
    '\tdefer wg.Done()',
    '\tch <- id * id',
    '}',
    '',
    'func main() {',
    '\tch := make(chan int, 3)',
    '\tvar wg sync.WaitGroup',
    '\tfor i := 1; i <= 3; i++ {',
    '\t\twg.Add(1)',
    '\t\tgo worker(i, ch, &wg)',
    '\t}',
    '\twg.Wait()',
    '\tclose(ch)',
    '\ttotal := 0',
    '\tfor v := range ch {',
    '\t\ttotal += v',
    '\t}',
    '\tfmt.Println("平方和 =", total)',
    '\tdefer fmt.Println("defer: LIFO 顺序")',
    '}',
  ].join('\n')],
  'cpp1': ['cpp', [
    '#include <iostream>',
    '#include <vector>',
    '#include <algorithm>',
    '#include <string>',
    'using namespace std;',
    '',
    'class Animal {',
    'public:',
    '\tstring name;',
    '\tAnimal(string n) : name(n) {}',
    '\tvirtual string speak() { return name + " ..."; }',
    '};',
    '',
    'class Cat : public Animal {',
    'public:',
    '\tCat(string n) : Animal(n) {}',
    '\tstring speak() { return name + " 喵~"; }',
    '};',
    '',
    'class Dog : public Animal {',
    'public:',
    '\tDog(string n) : Animal(n) {}',
    '\tstring speak() { return name + " 汪!"; }',
    '};',
    '',
    'int main() {',
    '\tvector<Animal*> zoo;',
    '\tCat cat("咪咪");',
    '\tDog dog("旺财");',
    '\tzoo.push_back(&cat);',
    '\tzoo.push_back(&dog);',
    '\tfor (Animal* a : zoo) cout << a->speak() << endl;',
    '\tvector<int> nums;',
    '\tnums.push_back(3); nums.push_back(1); nums.push_back(2);',
    '\tsort(nums.begin(), nums.end());',
    '\tcout << "排序: ";',
    '\tfor (int x : nums) cout << x << " ";',
    '\tcout << endl;',
    '\ttry {',
    '\t\tthrow "演示异常";',
    '\t} catch (const char* msg) {',
    '\t\tcout << "捕获: " << msg << endl;',
    '\t}',
    '\treturn 0;',
    '}',
  ].join('\n')],
  'rust1': ['rust', [
    'fn main() {',
    '\t// 结构体 + impl + match + 迭代器',
    '\tstruct Shape {',
    '\t\tname: String,',
    '\t\tw: f64,',
    '\t\th: f64,',
    '\t}',
    '',
    '\timpl Shape {',
    '\t\tfn new(name: &str, w: f64, h: f64) -> Self {',
    '\t\t\tShape { name: name.to_string(), w, h }',
    '\t\t}',
    '\t\tfn area(&self) -> f64 { self.w * self.h }',
    '\t}',
    '',
    '\tenum Op {',
    '\t\tAdd,',
    '\t\tMul,',
    '\t}',
    '',
    '\timpl Op {',
    '\t\tfn apply(&self, a: i32, b: i32) -> i32 {',
    '\t\t\tmatch self {',
    '\t\t\t\tOp::Add => a + b,',
    '\t\t\t\tOp::Mul => a * b,',
    '\t\t\t}',
    '\t\t}',
    '\t}',
    '',
    '\tlet shapes = vec![Shape::new("矩形", 3.0, 4.0), Shape::new("方形", 5.0, 5.0)];',
    '\tfor s in &shapes {',
    '\t\tprintln!("{} 面积 = {}", s.name, s.area());',
    '\t}',
    '',
    '\tlet squares: Vec<i32> = (1..6).map(|x| x * x).collect();',
    '\tprintln!("平方: {:?}", squares);',
    '\tprintln!("Add: {} Mul: {}", Op::Add.apply(2, 3), Op::Mul.apply(2, 3));',
    '',
    '\tlet mut v = vec![5, 1, 4, 2, 8];',
    '\tv.sort();',
    '\tprintln!("排序: {:?}", v);',
    '',
    '\tlet sum: i32 = squares.iter().sum();',
    '\tprintln!("平方和 = {}", sum);',
    '}',
  ].join('\n')],
  'go2': ['go', [
    'package main',
    '',
    'import (',
    '\t"errors"',
    '\t"fmt"',
    ')',
    '',
    'type Stack struct {',
    '\titems []int',
    '}',
    '',
    'func (s *Stack) Push(v int) {',
    '\ts.items = append(s.items, v)',
    '}',
    '',
    'func (s *Stack) Pop() (int, error) {',
    '\tif len(s.items) == 0 {',
    '\t\treturn 0, errors.New("栈为空")',
    '\t}',
    '\tv := s.items[len(s.items)-1]',
    '\ts.items = s.items[:len(s.items)-1]',
    '\treturn v, nil',
    '}',
    '',
    'func main() {',
    '\ts := &Stack{}',
    '\ts.Push(1)',
    '\ts.Push(2)',
    '\ts.Push(3)',
    '\ta, _ := s.Pop()',
    '\tb, _ := s.Pop()',
    '\t_, err := s.Pop()',
    '\t_, err2 := s.Pop()',
    '\tfmt.Println(a, b, err == nil, err2)',
    '}',
  ].join('\n')],
};
document.querySelectorAll('[data-demo]').forEach((b) => {
  b.addEventListener('click', () => {
    const [lang, code] = DEMOS[b.dataset.demo];
    run(code, lang);
  });
});
banner();
inputEl.focus();
