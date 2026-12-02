/* rust_fix5: 赋值写入定义环境 (沿 env 链找到绑定所在层, 不再子层遮蔽) */
'use strict';
const fs = require('fs');
function patch(P, tag){
  let s = fs.readFileSync(P, 'utf8');
  const fromA = `    if(lhs.t === 'ident'){
      const cur = env.lookup(lhs.name);
      if(cur && cur.__rsref){ cur.set(val); return; }
      env.declare(lhs.name, val);
      return;
    }`;
  const toA = `    if(lhs.t === 'ident'){
      let e9 = env;
      while(e9){
        if(e9.v.has(lhs.name)){
          const cur = e9.v.get(lhs.name);
          if(cur && cur.__rsref){ cur.set(val); } else { e9.v.set(lhs.name, val); }
          return;
        }
        e9 = e9.parent;
      }
      env.declare(lhs.name, val);
      return;
    }`;
  if(!s.includes(fromA)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(fromA, toA);
  fs.writeFileSync(P, s);
  console.log('ok', tag);
}
patch('/home/z/my-project/scripts/samjs3/rust2.js', 'rust2-assignTo');
patch('/home/z/my-project/scripts/samjs3/rust3.js', 'rust3-assignSync');
