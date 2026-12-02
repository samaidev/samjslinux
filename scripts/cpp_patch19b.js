#!/usr/bin/env node
/* cpp_patch19b: callValue finally 恢复 nsPrefix (19e 补上) */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
// 行 2437 的 "      } finally { this.depth--; }" 是 callValue 的 (2387 已带恢复)
const lines = src.split('\n');
let done = 0;
for(let i = 0; i < lines.length; i++){
  if(lines[i] === '      } finally { this.depth--; }'){
    lines[i] = '      } finally { this.depth--; this.nsPrefix = prevNs; }';
    done++;
  }
}
if(done !== 1){ console.log('EXPECTED 1 site, got', done); process.exit(1); }
fs.writeFileSync(P, lines.join('\n'));
console.log('ok 19b');
