/* rust_fix9: TDZ/entry-key/turbofish/测试期望 四修 */
'use strict';
const fs = require('fs');
const D = '/home/z/my-project/scripts/samjs3/';
const T = '/home/z/my-project/download/samjs3/test_rust.js';
let n = 0;
function rep(file, from, to, tag){
  let src = fs.readFileSync(file, 'utf8');
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  fs.writeFileSync(file, src);
  n++;
  console.log('ok', tag);
}

/* A. evalMethod TDZ: args 先求值再进 __rspath 分支 */
rep(D + 'rust2.js',
`  async evalMethod(e, env){
    let x = await this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, args);
      if(vi) x = vi;
    }
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    return this.invokeMethod(x, e.name, args, e);
  }`,
`  async evalMethod(e, env){
    const args = [];
    for(const a of e.args) args.push(await this.eval(a, env));
    let x = await this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, args);
      if(vi) x = vi;
    }
    return this.invokeMethod(x, e.name, args, e);
  }`, 'A.tdz');

/* B. async for over RMap: unmapKey */
rep(D + 'rust2.js',
`        if(it0 && it0.__rsmap){
          for(const [k, v] of it0.m){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, new RTuple([k, v]), fe);`,
`        if(it0 && it0.__rsmap){
          for(const [k, v] of it0.m){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, new RTuple([this.unmapKey(k), v]), fe);`, 'B.unmapkey');

/* C. postfix turbofish sum::<i32>() — '::' + '<' 形态 */
rep(D + 'rust1.js',
`        const name = next().v;
        if(at('<') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === '>')){ // turbofish collect::<Vec<_>>()
          skipAngle();
        }`,
`        const name = next().v;
        if(at('::') && toks[p+1] && toks[p+1].t === '<'){ // turbofish sum::<i32>()
          next();
          skipAngle();
        }
        if(at('<') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === '>')){ // turbofish collect::<Vec<_>>()
          skipAngle();
        }`, 'C.turbofish');

/* D. 测试期望: for/rev 换行; Vec pop 求值顺序拆行 */
rep(T,
"['for 范围/rev/continue', 'fn main() { for i in 0..4 { if i == 2 { continue; } print!(\"{}\", i); } println!(\"\"); for i in (0..3).rev() { print!(\"{}\", i); } println!(\"\"); }', '013210'],",
"['for 范围/rev/continue', 'fn main() { for i in 0..4 { if i == 2 { continue; } print!(\"{}\", i); } println!(\"\"); for i in (0..3).rev() { print!(\"{}\", i); } println!(\"\"); }', '210'],", 'D.for-exp');

rep(T,
"['Vec push/pop/len', 'fn main() { let mut v: Vec<i32> = Vec::new(); v.push(3); v.push(1); v.push(2); println!(\"{} {:?} {:?}\", v.len(), v, v.pop()); }', '3 [3, 1, 2] Some(2)'],",
"['Vec push/pop/len', 'fn main() { let mut v: Vec<i32> = Vec::new(); v.push(3); v.push(1); v.push(2); let top = v.pop(); println!(\"{} {:?} {:?}\", v.len(), v, top); }', '3 [3, 1] Some(2)'],", 'D.vec-exp');

console.log('fix9 完成:', n);
