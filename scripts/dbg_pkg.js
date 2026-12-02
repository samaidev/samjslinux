/* dbg_pkg.js — 逐包探源码执行 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const interp = new globalThis.__pyInterp({});
const srcs = ['sklearn', 'matplotlib', 'requests'];
for(const name of srcs){
  const src = globalThis.__pyPkgSrc[name];
  if(!src){ console.log(name, 'SRC MISSING'); continue; }
  try {
    const mod = interp.execModuleSource(name, src);
    console.log(name, 'EXEC OK, top:', Array.from(mod.ns.keys()).slice(0, 12).join(','));
  } catch(e){
    console.log(name, 'EXEC FAIL:', String(e && e.message || e).slice(0, 200));
    if(e && e.line) console.log('  at line', e.line);
  }
}
process.exit(0);
