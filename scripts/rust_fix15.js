/* rust_fix15: structlit ok 作用域 + attr 空格归一化 */
'use strict';
const fs = require('fs');
const D = '/home/z/my-project/scripts/samjs3/';
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(D + file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(D + file, src);
  n++;
  console.log('ok', tag);
}

/* 1. ok 声明提到 try 外 */
rep('rust1.js',
`        const save = p;
        next();
        const fields = [];
        let base = null;
        try {
          let ok = true;
          while(!at('}')){`,
`        const save = p;
        next();
        const fields = [];
        let base = null;
        let ok = true;
        try {
          while(!at('}')){`, '1.ok-scope');

/* 2. attr 无空格存储 */
rep('rust1.js',
`      attrs.push(s.trim());`,
`      attrs.push(s.replace(/\s+/g, ''));`, '2.attr-compact');

console.log('fix15 完成:', n);
