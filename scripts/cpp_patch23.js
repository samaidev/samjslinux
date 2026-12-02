#!/usr/bin/env node
/* cpp_patch23: 真实世界特性 8 项
 * a. static constexpr 成员 (trie_tree)
 * b. 表达式位置容器花括号临时 std::vector<uint64_t>{...} (z_function)
 * c. 类外方法定义 Queue_Array::enqueue(...) (queue_using_array)
 * d. using A::b; 声明别名 (kmp)
 * e. ::npos → -1 (std::string::npos)
 * f. 命名空间内限定调用相对解析 sorting::selection_sort_recursive::findMinIndex (selection_sort)
 * g. delete[] (shell_sort)
 * h. unique_ptr<T[]> 解析 (模板实参 [] 对) + 透明语义
 * i. 方法尾 const/noexcept/override (Queue_Array::display() const)
 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/cpp.js';
let src = fs.readFileSync(P, 'utf8');
let n = 0;
function rep(from, to, tag){
  if(!src.includes(from)){ console.log('MISS', tag); process.exitCode = 1; return; }
  src = src.replace(from, to);
  n++;
  console.log('ok', tag);
}

/* a. parseMember constexpr 修饰符 */
rep(`    let isStatic = false, isVirtual = false, isInline = false, isPure = false, isExplicit = false;
    while(true){
      if(at('virtual')){ isVirtual = true; next(); continue; }
      if(at('static')){ isStatic = true; next(); continue; }
      if(at('inline')){ isInline = true; next(); continue; }
      if(at('explicit')){ isExplicit = true; next(); continue; }`,
`    let isStatic = false, isVirtual = false, isInline = false, isPure = false, isExplicit = false;
    while(true){
      if(at('virtual')){ isVirtual = true; next(); continue; }
      if(at('static')){ isStatic = true; next(); continue; }
      if(at('inline')){ isInline = true; next(); continue; }
      if(at('constexpr')){ next(); continue; }
      if(at('explicit')){ isExplicit = true; next(); continue; }`, '23a.member-constexpr');

/* b. 容器/类型 花括号临时 — 扩展条件 */
rep(`      if(at('{') && (e.t === 'ident') && classSet.has(e.name) && !BUILTIN_TYPES.has(e.name)){
        // 自定义类 T{...} 复合初始化(仅自定义类型)
        e = parseBraceInit(e);
        continue;`,
`      if(at('{') && (e.t === 'ident') && (classSet.has(e.name) || ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','string'].includes(String(e.name).split('::').pop()))){
        // 自定义类/容器 T{...} 复合初始化: std::vector<uint64_t>{10,14} 等
        e = parseBraceInit(e);
        continue;`, '23b.brace-temp');

/* c. 类外方法定义: parseFunc 限定名 + 尾 const; runTop 重定向到类 */
rep(`    while(at('inline') || at('static') || at('constexpr')) next();
    while(at('const')) next();
    const ret = parseType();
    const name = peek().t === 'NAME' || CKW.has(peek().t) ? next().v : expect('NAME').v;
    const params = parseParams();
    let body = null;
    if(at('{')) body = parseBlock();
    else if(at('=') && toks[p+1].t === 'INT' && toks[p+1].v === 0){ next(); next(); expect(';'); }
    else expect(';');
    return {t: 'func', ret, name, params, body, template: isTemplate};
  }`,
`    while(at('inline') || at('static') || at('constexpr')) next();
    while(at('const')) next();
    const ret = parseType();
    let name = peek().t === 'NAME' || CKW.has(peek().t) ? next().v : expect('NAME').v;
    while(at('::')){ next(); name += '::' + expect('NAME').v; }   // 类外方法: Queue_Array::enqueue
    const params = parseParams();
    while(at('const') || at('noexcept') || at('override')) next(); // 方法尾限定
    let body = null;
    if(at('{')) body = parseBlock();
    else if(at('=') && toks[p+1].t === 'INT' && toks[p+1].v === 0){ next(); next(); expect(';'); }
    else expect(';');
    return {t: 'func', ret, name, params, body, template: isTemplate};
  }`, '23c.parseFunc-qualified');

/* c2. runTop: 类外方法重定向 + using 别名声明 */
rep(`        } else if(d.t === 'func'){
          const mk = () => new CppFunc({name: d.name, params: d.params, body: d.body, env: this.globals, iv: this, template: !!d.template, tparams: Array.isArray(d.template) ? d.template : null});`,
`        } else if(d.t === 'usingalias'){
          // using A::b; — 把已注册符号(扁平限定名 A::b)别名导入当前作用域
          const qc = this.globals.cell(d.from + '::' + d.name) || this.funcs.get(d.from + '::' + d.name);
          if(qc) this.globals.declare(d.name, qc.v || qc);
        } else if(d.t === 'func'){
          const qm2 = /^(.+)::([^:]+)$/.exec(d.name);
          if(qm2 && this.classes.has(qm2[1]) && d.body){
            // 类外方法定义 → 挂到类的方法表
            const ci2 = this.classes.get(qm2[1]);
            if(!ci2.methods.has(qm2[2])) ci2.methods.set(qm2[2], []);
            ci2.methods.get(qm2[2]).push(new CppFunc({name: qm2[2], params: d.params, body: d.body, env: this.globals, iv: this}));
            continue;
          }
          const mk = () => new CppFunc({name: d.name, params: d.params, body: d.body, env: this.globals, iv: this, template: !!d.template, tparams: Array.isArray(d.template) ? d.template : null});`, '23c2.runTop-outofclass');

/* d. parseProgram: using A::b 捕获 */
rep(`      if(at('using')){ parseStmt(); continue; }
      if(at('typedef')){ parseStmt(); continue; }`,
`      if(at('using')){
        // using namespace X; 跳过 | using A::b; 捕获为别名声明
        if(toks[p+1] && toks[p+1].t === 'NAME' && toks[p+2] && toks[p+2].t === '::' && !(toks[p+3] && toks[p+3].v === 'namespace')){
          next();
          const from = expect('NAME').v;
          while(at('::')){ next(); from += '::' + expect('NAME').v; }
          const aname = expect('NAME').v;
          expect(';');
          decls.push({t: 'usingalias', from, name: aname});
          continue;
        }
        parseStmt(); continue;
      }
      if(at('typedef')){ parseStmt(); continue; }`, '23d.using-alias');

/* e. ::npos → -1 */
rep(`        if(e.name.includes('::')){
          const parts = e.name.split('::');
          const cls = this.findClass(parts[0]);
          if(cls && cls.statics.has(parts[1])) return cls.statics.get(parts[1]);
        }`,
`        if(e.name.endsWith('::npos')) return -1;   // std::string::npos 等最大无符号哨兵
        if(e.name.includes('::')){
          const parts = e.name.split('::');
          const cls = this.findClass(parts[0]);
          if(cls && cls.statics.has(parts[1])) return cls.statics.get(parts[1]);
        }`, '23e.npos');

/* f. 命名空间内限定调用相对解析 */
rep(`    } else f = await this.eval(e.f, env);
    if(f && f.__emptyctor) return [];`,
`    } else f = await this.eval(e.f, env);
    if(!f && e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){
      // ns 内限定调用相对解析: sorting 体内 selection_sort_recursive::findMinIndex → sorting::selection_sort_recursive::...
      const qn9 = this.nsPrefix + '::' + e.f.name;
      const qc9 = this.globals.cell(qn9);
      if(qc9) f = qc9.v;
    }
    if(f && f.__emptyctor) return [];`, '23f.relative-qualified');


fs.writeFileSync(P, src);
console.log('补丁完成:', n);
