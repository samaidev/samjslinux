/* rust_dbg_attr: 解剖 bubble_sort 属性 token 流 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/rust.js', 'utf8'));
const src = fs.readFileSync('/tmp/realcode/rust/bubble_sort.rs', 'utf8');
const i = src.indexOf('#[cfg(test)]');
fs.writeSync(1, 'attr snippet: ' + JSON.stringify(src.slice(i, i + 40)) + '\n');
const lex = globalThis.__rustLex(src);
let out = [];
for(let k = 0; k < lex.length; k++){
  if(lex[k].v === '#'){ out = lex.slice(k, k + 10).map(t => t.t + '(' + (t.v === null ? '' : t.v) + ')'); break; }
}
fs.writeSync(1, 'tokens: ' + out.join(' ') + '\n');
try {
  const p = globalThis.__rustParse(src);
  fs.writeSync(1, 'parse OK items=' + p.items.length + '\n');
} catch(e){ fs.writeSync(1, 'parse ERR: ' + String(e && e.message || e).slice(0, 90) + '\n'); }
process.exit(0);
