#!/usr/bin/env node
/* cpp.js 补丁 4: 模板非类型实参不被 '>' 吞 + decl 花括号容器 + RNG 类型注册 */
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

/* 1. 非类型模板实参: 只解析一元表达式, 不把 '>' 当比较运算符 */
rep(`        if(isTypeName(peek()) || at('int') || at('double') || at('string') || (peek().t === 'NAME' && toks[p+1] && toks[p+1].t === '<')){ const ty = parseType(); targs.push({t: 'targ', type: ty}); }
        else targs.push(parseExpr());`,
`        if(isTypeName(peek()) || at('int') || at('double') || at('string') || (peek().t === 'NAME' && toks[p+1] && toks[p+1].t === '<')){ const ty = parseType(); targs.push({t: 'targ', type: ty}); }
        else targs.push(parseUnary()); // 非类型实参: 一元/字面量即可, 严禁把闭合 '>' 当比较运算符`, 'targ-expr');

/* 2. BUILTIN_TYPES += RNG 类型 */
rep(`'ofstream','ifstream','fstream']);`,
`'ofstream','ifstream','fstream','mt19937','default_random_engine','random_device','minstd_rand']);`, 'rng-types');

/* 3. decl 花括号初始化: list/array 走 evalBraceContainer */
rep(`else if(sp.init.t === 'braceinit') v = st.type && ['vector','map','set','string'].includes(st.type.name) ? await this.evalBraceContainer(st.type, sp.init.items, env) : await this.eval(sp.init.items[0], env);`,
`else if(sp.init.t === 'braceinit') v = st.type && ['vector','map','set','string','list','array'].includes(st.type.name) ? await this.evalBraceContainer(st.type, sp.init.items, env) : await this.eval(sp.init.items[0], env);`, 'decl-brace-list');

fs.writeFileSync(F, s);
console.log('total', n, 'replacements');
