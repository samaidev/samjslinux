/* rust_dbg_heap2: comparator/swap/Ordering 逐件测试 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/rust.js', 'utf8'));
(async () => {
  const cap = [];
  const code = `
fn cmp2(a: &i32, b: &i32) -> Ordering { a.cmp(b) }
fn main() {
    let arr = [7, 2];
    let c = arr[0].cmp(&arr[1]);
    println!("direct cmp: {:?}", c);
    println!("fn cmp: {:?}", cmp2(&arr[0], &arr[1]));
    let f = |a: &i32, b: &i32| a.cmp(b);
    println!("closure cmp: {:?}", f(&arr[0], &arr[1]));
    println!("eq greater: {}", c == Ordering::Greater);
    let mut v = vec![1, 2];
    v.swap(0, 1);
    println!("swap: {:?}", v);
    let mut w = [9, 1];
    let s = &mut w[..];
    s.swap(0, 1);
    println!("slice swap: {:?}", w);
}
`;
  const r = await Rust.run({code, out: (s) => cap.push(s), stdin: ''});
  fs.writeSync(1, 'ok:' + r.ok + '\n' + cap.join('') + (r.ok ? '' : ' ERR:' + String(r.error || '').split('\n')[0].slice(0, 90)) + '\n');
  process.exit(0);
})();
