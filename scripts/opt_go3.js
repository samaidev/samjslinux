/* opt_go3.js — 静态门控与 exS 严格同形化 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(P, 'utf8');
function rep(from, to, tag){
  if(!s.includes(from)){ console.log('MISS', tag); process.exit(1); }
  s = s.replace(from, to);
  console.log('ok', tag);
}
rep(`    case 'assign':
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length !== st.lhs.length) return false;
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      return st.rhs.every(gSyncable) && st.lhs.every(gSyncable);
    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length !== st.lhs.length) return false;
      return st.rhs.every(gSyncable);`,
`    case 'assign':
      /* 与 exS 严格同形: 仅 [1-2 index-double] 与 [1-1 非chan] */
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length === 1 && st.lhs.length === 1) return !(st.rhs[0].t === 'un' && st.rhs[0].op === '<-') && gSyncable(st.rhs[0]) && gSyncable(st.lhs[0]);
      return false;
    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable(st.rhs[0].x) && gSyncable(st.rhs[0].i);
      if(st.rhs.length === 1 && st.lhs.length === 1) return gSyncable(st.rhs[0]);
      return false;`, '1.shape-align');
fs.writeFileSync(P, s);
console.log('done');
