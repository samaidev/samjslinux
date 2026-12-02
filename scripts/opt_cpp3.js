'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let lines = fs.readFileSync(P, 'utf8').split('\n');
let n = 0;
for(let i = 1103; i < 2868; i++){
  const b = lines[i];
  let l = b.replace(/async\s*\(/g, '(');          // async (node) => / async () =>
  l = l.replace(/\(async\s*\(\)\s*=>\s*\{/g, '(() => {');
  if(l !== b){ lines[i] = l; n++; }
}
fs.writeFileSync(P, lines.join('\n'));
console.log('fixed lines:', n);
