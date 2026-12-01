#!/usr/bin/env node
/* cpp.js 补丁 5: RNG 类型过 gate + 嵌套花括号行数组化 (pair→array) */
const fs = require('fs');
const F = '/home/z/my-project/download/samjs3/cpp.js';
let s = fs.readFileSync(F, 'utf8');
let n = 0;
const rep = (from, to, tag) => {
  if(!s.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  s = s.replace(from, to);
  n++;
  console.log('ok  ', tag);
};

/* 1. construct() 的容器 gate 加 RNG 类型 */
rep(`    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array'].includes(clsName)) return this.constructContainer(clsName, args, ty);`,
`    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','mt19937','default_random_engine','random_device','minstd_rand'].includes(clsName)) return this.constructContainer(clsName, args, ty);`, 'construct-gate-rng');

/* 2. evalBraceContainer: bracelit 二元组 → 行数组 (嵌套数组初始化) */
rep(`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){
      const arr = [];
      for(const it of items) arr.push(await this.eval(it, env));
      if(type.name === 'list') arr.__islist = true;
      return arr;
    }`,
`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){
      const arr = [];
      for(const it of items){
        const v = await this.eval(it, env);
        // 嵌套数组行: {1,2} 在行上下文中是子容器而非 pair
        if(it.t === 'bracelit' && v && v.__pair) arr.push([v.first, v.second]);
        else if(it.t === 'bracelit' && Array.isArray(v)) { const row = v.slice(); arr.push(row); }
        else arr.push(v);
      }
      if(type.name === 'list') arr.__islist = true;
      return arr;
    }`, 'brace-rows');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
