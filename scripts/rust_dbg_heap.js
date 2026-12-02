/* rust_dbg_heap: heap_sort 中间态追踪 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/rust.js', 'utf8'));
(async () => {
  const src = fs.readFileSync('/home/z/my-project/scripts/realcode_corpus/rust/heap_sort.rs', 'utf8');
  const cap = [];
  const driver = `
fn main() {
    let mut v = vec![5, 2, 9, 1, 7];
    build_heap(&mut v, true);
    println!("after build: {:?}", v);
    heapify(&mut v[..4], 0, true);
    println!("after h4: {:?}", v);
}
`;
  const r = await Rust.run({code: src + driver, out: (s) => cap.push(s), stdin: ''});
  fs.writeSync(1, 'ok:' + r.ok + ' OUT:' + JSON.stringify(cap.join('')) + (r.ok ? '' : ' ERR:' + String(r.error || '').split('\n')[0].slice(0, 90)) + '\n');
  process.exit(0);
})();
