#!/usr/bin/env node
/* cpp.js 补丁 7: 花括号行递归数组化(保护 pair 行) */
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

rep(`  async evalBraceContainer(type, items, env){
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
    }`,
`  async evalBraceContainer(type, items, env){
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){
      const arr = [];
      // 行上下文: 元素类型是 pair 时保持 pair 语义, 否则 {1,2} 是子容器
      const targs = type.args ? type.args.filter(x => x && x.t === 'targ') : [];
      const firstTargName = targs.length && targs[0].type ? targs[0].type.name : null;
      const rowMode = firstTargName !== 'pair';
      const evalRow = async (node) => {
        if(node.t === 'bracelit'){
          const row = [];
          for(const sub of node.items) row.push(await evalRow(sub));
          return row;
        }
        return await this.eval(node, env);
      };
      for(const it of items){
        if(rowMode && it.t === 'bracelit' && it.items.some(x => x.t === 'bracelit')) arr.push(await evalRow(it));
        else {
          const v = await this.eval(it, env);
          // 单层 bracelit 行: {1,2} 按上下文区分子容器/pair
          if(rowMode && it.t === 'bracelit' && v && v.__pair) arr.push([v.first, v.second]);
          else arr.push(v);
        }
      }
      if(type.name === 'list') arr.__islist = true;
      return arr;
    }`, 'brace-rows-recursive');

/* braceinit 表达式求值: 传完整 type (含模板实参) */
rep(`        return this.evalBraceContainer(e.type ? {name: e.type.name} : {name: 'vector'}, e.items, env);`,
`        return this.evalBraceContainer(e.type ? e.type : {name: 'vector'}, e.items, env);`, 'braceinit-fulltype');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
