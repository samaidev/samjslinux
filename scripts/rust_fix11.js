/* rust_fix11: 通用字符字面量 + 内建 Option/Result 变体预注册 */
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

/* 1. lexer: 任意单字符 + 转义字符字面量 */
rep('rust1.js',
`    if(c === "'"){
      // 生命周期 'a / 字符 'x'
      if(/[A-Za-z_]/.test(src[i+1] || '') && src[i+2] === "'"){
        push('CHR', src[i+1]); i += 3; continue;
      }`,
`    if(c === "'"){
      // 生命周期 'a / 字符 'x' — 任意字符 + 转义
      if(src[i+1] === '\\\\' && src[i+3] === "'"){
        const e = src[i+2];
        push('CHR', e === 'n' ? '\\n' : e === 't' ? '\\t' : e === 'r' ? '\\r' : e === '0' ? '\\0' : e);
        i += 4; continue;
      }
      if(src[i+2] === "'" && src[i+1] !== "'"){
        push('CHR', src[i+1]); i += 3; continue;
      }`, '1.general-char');

/* 2. 构造器预注册内建变体 */
rep('rust2.js',
`    this.knownVariants = new Set(['Some','None','Ok','Err']);
    this.deadline = o.deadline || 0;`,
`    this.knownVariants = new Set(['Some','None','Ok','Err']);
    this.enumAliases.set('Some', {enum: 'Option', variant: 'Some'});
    this.enumAliases.set('None', {enum: 'Option', variant: 'None'});
    this.enumAliases.set('Ok', {enum: 'Result', variant: 'Ok'});
    this.enumAliases.set('Err', {enum: 'Result', variant: 'Err'});
    this.deadline = o.deadline || 0;`, '2.preseed-variants');

console.log('fix11 完成:', n);
