#!/usr/bin/env node
/* 临时插桩: pumpV / recv-entry.res / await winner (跑完用 /tmp/go_backup_dbg.js 还原) */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/go.js';
let s = fs.readFileSync(F, 'utf8');
let ok = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); return; }
  s = s.replace(from, to);
  ok++;
  console.log('ok  ', tag);
};
rep(`      const pumpV = () => {`,
`      const pumpV = () => { console.error('[PUMP] vtimers=' + this.vtimers.length);`);
rep(`        const entry = {res: (r) => {
          if(done) return;`,
`        const entry = {res: (r) => {
          console.error('[ENT] recv entry res, done=' + done);
          if(done) return;`);
rep(`    const picked = await winner;`,
`    console.error('[SEL] awaiting winner');
    const picked = await winner;
    console.error('[SEL] winner picked=' + (picked && picked.kind));`);
fs.writeFileSync(F, s);
console.log('dbg', ok);
