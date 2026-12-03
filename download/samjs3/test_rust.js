/* SamJS Rust 引擎自动化测试 — node test_rust.js */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/rust.js', 'utf8'));
let pass = 0, fail = 0;
const fails = [];
function T(name, code, expect){
  const cap = [];
  return Rust.run({code, out: (s) => cap.push(s), stdin: ''}).then((r) => {
    const out = cap.join('');
    const ok = r.ok && (!expect || out.includes(expect));
    if(ok){ pass++; console.log('ok  ', name); }
    else {
      fail++;
      fails.push(name);
      console.log('FAIL', name, '::', String(r.error || '').split('\n')[0].slice(0, 110), 'OUT:' + JSON.stringify(out.slice(0, 90)));
    }
  });
}
const tests = [
  ['变量/遮蔽/类型注解', 'fn main() { let x = 5; let x = x + 1; let mut y: i32 = 2; y += 3; println!("{} {}", x, y); }', '6 5'],
  ['整数除法截断/取余', 'fn main() { println!("{} {} {} {}", 7 / 2, -7 / 2, 7 % 3, -7 % 3); }', '3 -3 1 -1'],
  ['运算符/位运算', 'fn main() { println!("{} {} {} {}", 1 << 4, 255 & 15, 1 | 2, 3 ^ 1); }', '16 15 3 2'],
  ['hex/后缀/分隔符', 'fn main() { let a = 0xFF; let b = 1_000_000u64; let c = 42usize; println!("{} {} {}", a, b, c); }', '255 1000000 42'],
  ['if/else 表达式值', 'fn main() { let n = 7; let s = if n % 2 == 0 { "even" } else { "odd" }; println!("{}", s); }', 'odd'],
  ['while/loop/break 值', 'fn main() { let mut i = 0; while i < 3 { print!("{} ", i); i += 1; } let r = loop { i += 1; if i > 8 { break i * 10; } }; println!("| {}", r); }', '0 1 2 | 90'],
  ['for 范围/rev/continue', 'fn main() { for i in 0..4 { if i == 2 { continue; } print!("{}", i); } println!(""); for i in (0..3).rev() { print!("{}", i); } println!(""); }', '210'],
  ['递归函数', 'fn fib(n: u32) -> u64 { if n < 2 { n as u64 } else { fib(n - 1) + fib(n - 2) } }\nfn main() { println!("{}", fib(10)); }', '55'],
  ['泛型语法/多参', 'fn max_of<T: PartialOrd>(a: T, b: T) -> T { if a > b { a } else { b } }\nfn main() { println!("{} {}", max_of(3, 9), max_of("ab", "aa")); }', '9 ab'],
  ['match 字面量/通配', 'fn main() { for n in 0..4 { let s = match n { 0 => "zero", 1 => "one", _ => "many" }; print!("{} ", s); } println!(""); }', 'zero one many many'],
  ['match 范围/or/守卫', 'fn main() { let x = 7; let s = match x { 1..=3 => "low", 4 | 5 => "mid", n if n > 5 => "high", _ => "?" }; println!("{}", s); }', 'high'],
  ['match 元组解构', 'fn main() { let p = (1, 2); let s = match p { (0, y) => "x0", (x, 0) => "y0", (x, y) if x == y => "diag", _ => "free" }; println!("{}", s); }', 'free'],
  ['enum 定义/变体数据', 'enum Shape { Circle(f64), Rect(f64, f64), Empty }\nfn area(s: &Shape) -> f64 { match s { Shape::Circle(r) => 3.0 * r * r, Shape::Rect(w, h) => w * h, Shape::Empty => 0.0 } }\nfn main() { println!("{} {}", area(&Shape::Circle(2.0)), area(&Shape::Rect(3.0, 4.0))); }', '12 12'],
  ['Option/unwrap_or', 'fn find(v: &[i32], t: i32) -> Option<usize> { for (i, x) in v.iter().enumerate() { if *x == t { return Some(i); } } None }\nfn main() { let v = vec![5, 7, 9]; println!("{} {}", find(&v, 7).unwrap(), find(&v, 8).unwrap_or(99)); }', '1 99'],
  ['Result/? 传播', 'fn parse2(s: &str) -> Result<i32, String> { let n: i32 = s.trim().parse().map_err(|e| e.to_string())?; Ok(n * 2) }\nfn main() { println!("{}", parse2("21").unwrap()); }', '42'],
  ['struct/impl 方法', 'struct Rect { w: f64, h: f64 }\nimpl Rect { fn new(w: f64, h: f64) -> Self { Rect { w, h } } fn area(&self) -> f64 { self.w * self.h } fn grow(&mut self, k: f64) { self.w *= k; } }\nfn main() { let mut r = Rect::new(2.0, 3.0); r.grow(2.0); println!("{}", r.area()); }', '12'],
  ['impl enum/自引用方法', 'enum Op { Add, Mul }\nimpl Op { fn apply(&self, a: i32, b: i32) -> i32 { match self { Op::Add => a + b, Op::Mul => a * b } } }\nfn main() { println!("{} {}", Op::Add.apply(2, 3), Op::Mul.apply(2, 3)); }', '5 6'],
  ['Vec push/pop/len', 'fn main() { let mut v: Vec<i32> = Vec::new(); v.push(3); v.push(1); v.push(2); let top = v.pop(); println!("{} {:?} {:?}", v.len(), v, top); }', '2 [3, 1] Some(2)'],
  ['vec!/排序/反转/包含', 'fn main() { let mut v = vec![3, 1, 4, 1, 5]; v.sort(); println!("{:?}", v); v.reverse(); println!("{:?}", v); println!("{}", v.contains(&4)); }', '[1, 1, 3, 4, 5]\n[5, 4, 3, 1, 1]\ntrue'],
  ['vec![x; n]/get', 'fn main() { let v = vec![7; 3]; println!("{:?}", v); println!("{:?} {:?}", v.get(1), v.get(9)); }', '[7, 7, 7]\nSome(7) None'],
  ['切片/写穿/to_vec', 'fn zero_out(a: &mut [i32]) { for v in a { *v = 0; } }\nfn main() { let mut arr = [1, 2, 3, 4]; zero_out(&mut arr[1..3]); println!("{:?}", arr); let s = &arr[..2]; println!("{:?} {}", s, s.to_vec().len()); }', '[1, 0, 0, 4]\n[1, 0] 2'],
  ['字符串拼接/方法', 'fn main() { let s = String::from("Hello") + ", World"; println!("{}", s.to_uppercase()); println!("{} {} {}", s.len(), s.contains("World"), "  trim  ".trim()); }', 'HELLO, WORLD\n12 true trim'],
  ['chars/collect/rev', 'fn main() { let s = "rust"; let r: String = s.chars().rev().collect(); println!("{} {}", r, s.chars().count()); }', 'tsur 4'],
  ['split/join 迭代', 'fn main() { let csv = "a,b,c"; for part in csv.split(\',\') { print!("[{}]", part); } println!(""); let n = csv.split(\',\').count(); println!("{}", n); }', '3'],
  ['HashMap 基础', 'use std::collections::HashMap;\nfn main() { let mut m: HashMap<String, i32> = HashMap::new(); m.insert(String::from("a"), 1); m.insert("b".to_string(), 2); println!("{} {} {}", m.len(), m.contains_key("a"), m["a"] + m["b"]); }', '2 true 3'],
  ['HashMap entry/迭代', 'use std::collections::HashMap;\nfn main() { let mut m: HashMap<i32, i32> = HashMap::new(); for k in 1..4 { *m.entry(k % 2).or_insert(0) += k; } for (k, v) in &m { print!("{}={} ", k, v); } println!(""); }', '1=4 0=2'],
  ['闭包/迭代器链', 'fn main() { let add = |a: i32, b: i32| a + b; println!("{}", add(2, 3)); let sq: Vec<i32> = (1..5).map(|x| x * x).collect(); println!("{:?}", sq); let evs: Vec<i32> = sq.iter().cloned().filter(|x| x % 2 == 0).collect(); println!("{:?}", evs); println!("{}", (1..=10).sum::<i32>()); }', '5\n[1, 4, 9, 16]\n[4, 16]\n55'],
  ['元组/解构/索引', 'fn main() { let t = (1, "two", 3.0); let (a, b, c) = t; println!("{} {} {} {} {}", t.0, b, c, a, t.1); }', '1 two 3 1 two'],
  ['println 格式/print/转义', 'fn main() { println!("{}-{:?}", 5, [1, 2]); print!("a\\tb\\n"); println!("{{}}"); }', '5-[1, 2]\na\tb\n{}'],
  ['assert/panic 捕获', 'fn main() { let v = vec![1, 2, 3]; assert_eq!(v.len(), 3); println!("ok"); }', 'ok'],
  ['可变引用写穿', 'fn bump(xs: &mut Vec<i32>) { for x in xs.iter_mut() { *x += 1; } }\nfn main() { let mut v = vec![1, 2, 3]; bump(&mut v); println!("{:?}", v); }', '[2, 3, 4]'],
  ['swap/嵌套调用', 'fn main() { let mut a = [1, 2]; a.swap(0, 1); println!("{:?}", a); }', '[2, 1]'],
  ['无 main 的库文件', 'pub fn helper(x: i32) -> i32 { x * 2 }', ''],
  ["fs.write + read_to_string", "use std::fs;\n\nfn main() {\n    fs::write(\"/tmp/a.txt\", \"hello rust fs\").unwrap();\n    let s = fs::read_to_string(\"/tmp/a.txt\").unwrap();\n    println!(\"{}\", s);\n}", "hello rust fs"],
  ["fs.exists + remove_file", "use std::fs;\n\nfn main() {\n    fs::write(\"b.txt\", \"x\").unwrap();\n    println!(\"{}\", fs::exists(\"b.txt\"));\n    fs::remove_file(\"b.txt\").unwrap();\n    println!(\"{}\", fs::exists(\"b.txt\"));\n    let r = fs::read_to_string(\"b.txt\");\n    println!(\"{}\", r.is_err());\n}", "true\nfalse\ntrue"],
  ["fs.read 字节读", "use std::fs;\n\nfn main() {\n    fs::write(\"c.bin\", [72, 105]).unwrap();\n    let v = fs::read(\"c.bin\").unwrap();\n    println!(\"{} {} {}\", v[0], v[1], v.len());\n}", "72 105 2"],
  ["run files 预置(自包含)", "use std::fs;\n\nfn main() {\n    fs::write(\"conf.toml\", \"mode=fast\").unwrap();\n    let cfg = fs::read_to_string(\"conf.toml\").unwrap();\n    println!(\"{}\", cfg);\n}", "mode=fast"],
  ["String.split_once/lines", "fn main() {\n    let (k, v) = \"a=1\".split_once('=').unwrap();\n    println!(\"{} {}\", k, v);\n    let n = \"l1\\nl2\\nl3\".lines().count();\n    println!(\"{}\", n);\n    let (x, y) = \"a.b.c\".rsplit_once('.').unwrap();\n    println!(\"{} {}\", x, y);\n}", "a 1\n3\na.b c"],
  ["Option or_else", "fn main() {\n    let a: Option<i64> = None;\n    let v = a.or_else(|| Some(42)).unwrap();\n    let b = Some(1).or_else(|| Some(2)).unwrap();\n    println!(\"{} {}\", v, b);\n}", "42 1"],
  ["Result unwrap_or_else", "fn main() {\n    let e: Result<i64, String> = Err(\"boom\".to_string());\n    let v = e.unwrap_or_else(|msg| msg.len() as i64);\n    println!(\"{}\", v);\n}", "4"],
  ["Vec append/split_off", "fn main() {\n    let mut a = vec![1, 2];\n    let mut b = vec![3, 4];\n    a.append(&mut b);\n    println!(\"{} {} {:?}\", a.len(), b.len(), a);\n    let mut c = vec![1, 2, 3, 4];\n    let tail = c.split_off(2);\n    println!(\"{:?} {:?}\", c, tail);\n}", "4 0 [1, 2, 3, 4]\n[1, 2] [3, 4]"],
  ["process exit", "use std::process;\n\nfn main() {\n    println!(\"before\");\n    process::exit(0);\n}", "before"],
];
(async () => {
  for(const [n, c, e] of tests) await T(n, c, e);
  console.log('==== Rust 测试汇总: ' + pass + ' 通过, ' + fail + ' 失败 ====');
  if(fails.length) console.log('失败项: ' + fails.join(' | '));
})();
