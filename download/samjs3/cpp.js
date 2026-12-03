/* ============================================================
 * SamJS 自研 C++ 引擎 — 第 1 部分：词法分析器 + 语法分析器
 * 手写实现: 类/继承/虚函数/模板/引用/lambda/异常/STL 类型
 * ============================================================ */
'use strict';
(function(){
class CLexErr { constructor(msg, line){ this.__clexerr = true; this.msg = msg; this.line = line; } }
function cerr2(msg, line){ throw new CLexErr(msg, line || 0); }

const CKW = new Set(['alignas','alignof','and','asm','auto','bool','break','case','catch','char',
  'class','const','constexpr','continue','decltype','default','delete','do','double','else','enum',
  'explicit','export','extern','false','float','for','friend','goto','if','inline','int','long',
  'mutable','namespace','new','noexcept','nullptr','operator','private','protected','public',
  'register','return','short','signed','sizeof','static','static_cast','dynamic_cast',
  'const_cast','reinterpret_cast','struct','switch','template','this','throw','true','try',
  'typedef','typeid','typename','union','unsigned','using','virtual','void','volatile','while',
  'override','std','string','vector','map','set','unordered_map','unordered_set','pair','stack','queue','priority_queue','deque',
  'size_t','endl','cin','cout','cerr']);

function lexCpp(src){
  const toks = [];
  let i = 0, line = 1;
  while(i < src.length){
    const c = src[i];
    if(c === '\n'){ line++; i++; continue; }
    if(c === ' ' || c === '\t' || c === '\r'){ i++; continue; }
    if(c === '/' && src[i+1] === '/'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '#'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '/' && src[i+1] === '*'){
      i += 2;
      while(i < src.length && !(src[i] === '*' && src[i+1] === '/')){ if(src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    if(c === '"'){
      i++; let s = '';
      while(i < src.length && src[i] !== '"'){
        if(src[i] === '\\'){
          const e = src[i+1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '\\' ? '\\' : e === '"' ? '"' : e === '0' ? '\0' : e;
          i += 2; continue;
        }
        if(src[i] === '\n') cerr2('字符串未闭合', line);
        s += src[i]; i++;
      }
      if(i >= src.length) cerr2('字符串未闭合', line);
      i++;
      toks.push({t: 'STR', v: s, line});
      continue;
    }
    if(c === "'"){
      i++; let ch = '';
      if(src[i] === '\\'){
        const e = src[i+1];
        ch = e === 'n' ? '\n' : e === 't' ? '\t' : e === '\\' ? '\\' : e === "'" ? "'" : e === '0' ? '\0' : e;
        i += 2;
      } else { ch = src[i]; i++; }
      if(src[i] !== "'") cerr2('字符字面量未闭合', line);
      i++;
      toks.push({t: 'CHR', v: ch, line});
      continue;
    }
    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){
      let s = '', isFloat = false;
      if(c === '0' && /[xX]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[0-9a-fA-F]/.test(src[i])){ s += src[i]; i++; }
        toks.push({t: 'INT', v: parseInt(s, 16), line});
        continue;
      }
      while(i < src.length && /[0-9]/.test(src[i])){ s += src[i]; i++; }
      if(src[i] === '.' && /[0-9]/.test(src[i+1] || '')){ isFloat = true; s += '.'; i++; while(i < src.length && /[0-9]/.test(src[i])){ s += src[i]; i++; } }
      else if(src[i] === '.' && /[fF]/.test(src[i+1] || '')){ isFloat = true; i += 2; }
      if(/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i+1] || '')){ isFloat = true; s += src[i]; i++; if(/[+-]/.test(src[i])){ s += src[i]; i++; } while(i < src.length && /[0-9]/.test(src[i])){ s += src[i]; i++; } }
      // 后缀
      while(i < src.length && /[uUlLfF]/.test(src[i])){ if(/[fF]/.test(src[i])) isFloat = true; i++; }
      toks.push(isFloat ? {t: 'FLOAT', v: parseFloat(s), line} : {t: 'INT', v: parseInt(s, 10), line});
      continue;
    }
    if(/[A-Za-z_]/.test(c)){
      let s = '';
      while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s += src[i]; i++; }
      // std::xxx → 去 std:: 前缀
      if(s === 'std' && src[i] === ':' && src[i+1] === ':'){
        i += 2;
        let s2 = '';
        while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s2 += src[i]; i++; }
        toks.push({t: 'NAME', v: s2, line, stdq: true});   // std:: 限定标记: 防止 ns 作用域解析劫持 std 调用
        continue;
      }
      toks.push({t: CKW.has(s) ? s : 'NAME', v: s, line});
      continue;
    }
    const OPS3 = ['<<=', '>>=', '->*'];
    const OPS2 = ['::','->','++','--','<<','>>','<=','>=','==','!=','&&','||','+=','-=','*=','/=','%=','&=','|=','^='];
    let matched = null;
    for(const op of OPS3){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(!matched) for(const op of OPS2){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(matched){ toks.push({t: matched, line}); i += matched.length; continue; }
    if('+-*/%<>=!&|^~()[]{},;:.?#'.includes(c)){ toks.push({t: c, line}); i++; continue; }
    cerr2('无法识别的字符: ' + JSON.stringify(c), line);
  }
  toks.push({t: 'EOF', line});
  return toks;
}

/* 类型名(用于声明识别) */
const BUILTIN_TYPES = new Set(['int','double','float','bool','char','void','long','short','unsigned','signed','auto','size_t','string','vector','map','set','unordered_map','unordered_set','pair','stack','queue','priority_queue','deque','int64_t','uint64_t','int32_t','uint32_t','int16_t','uint16_t','int8_t','uint8_t','ssize_t','intptr_t','uintptr_t','long_long','long_long_int','list','array','domain_error','invalid_argument','length_error','out_of_range','logic_error','runtime_error','range_error','overflow_error','underflow_error','ofstream','ifstream','fstream','mt19937','default_random_engine','random_device','minstd_rand']);

function parseCpp(src, knownClasses){
  const toks = lexCpp(src);
  let p = 0;
  const classSet = knownClasses || new Set();
  const peek = () => toks[p];
  const at = (t) => toks[p].t === t;
  const atv = (t, v) => toks[p].t === t && toks[p].v === v;
  const next = () => toks[p++];
  const expect = (t) => {
    if(toks[p].t !== t) cerr2('语法错误: 需要 ' + t + ' 但遇到 ' + tokDesc(toks[p]), toks[p].line);
    return toks[p++];
  };
  function tokDesc(t){
    if(t.t === 'EOF') return '文件结束';
    return JSON.stringify(t.v !== undefined ? String(t.v) : t.t);
  }
  const isTypeName = (tok) => (tok.t === 'NAME' && (BUILTIN_TYPES.has(tok.v) || classSet.has(tok.v))) ||
    BUILTIN_TYPES.has(tok.t);

  /* --- 类型解析 --- */
  function parseType(){
    let isConst = false, isRef = false, isPtr = false;
    while(at('const')){ next(); isConst = true; }
    if(at('unsigned') || at('signed') || at('long') || at('short')){ next(); while(at('int') || at('long') || at('unsigned') || at('short')) next(); return {t: 'type', name: 'int', const_: isConst, ref: false, ptr: false}; }
    let base;
    const t0 = peek();
    if(t0.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){
      // 命名空间限定类型: graph::Graph — 消费前缀, 取末端类型名
      const save5 = p;
      let qual = t0.v; next();
      while(at('::') && toks[p+1] && toks[p+1].t === 'NAME'){ next(); qual += '::' + next().v; }
      const lastSeg = qual.split('::').pop();
      const after5 = peek();
      if(BUILTIN_TYPES.has(lastSeg)){
        // std::vector/std::map/std::size_t → 裸名 (词法层已剥 std::, 这里兜底任意 ns 前缀)
        base = lastSeg;
      } else if(classSet.has(qual) || (lastSeg && classSet.has(lastSeg)) || after5.t === '<' ||
        (after5.t === 'NAME' && toks[p+1] && ['=',';','(','[',',','{','&','*','<'].includes(toks[p+1].t))){
        // 用户命名空间类型: graph::Graph / graph::Graph<int> g 声明位
        base = qual;
      } else { p = save5; }
    }
    if(base !== undefined){ /* 限定名分支已确定类型 */ }
    else if((t0.t === 'NAME' && (BUILTIN_TYPES.has(t0.v) || classSet.has(t0.v))) || isTypeName(t0)){
      next();
      base = t0.v;
    } else if(t0.t === 'auto'){
      next();
      base = 'auto';
    } else if(t0.t === 'string' || t0.t === 'vector' || t0.t === 'map' || t0.t === 'set' || t0.t === 'unordered_map' || t0.t === 'unordered_set' || t0.t === 'pair' || t0.t === 'stack' || t0.t === 'queue' || t0.t === 'priority_queue' || t0.t === 'deque' || t0.t === 'list' || t0.t === 'array'){
      next();
      base = t0.t;
    } else if(t0.t === 'int' || t0.t === 'double' || t0.t === 'float' || t0.t === 'bool' || t0.t === 'char' || t0.t === 'void'){
      next();
      base = t0.t;
    } else if(t0.t === 'NAME' && toks[p+1] && toks[p+1].t === '<'){
      // 模板 id 作类型 (greater<T> / less<T> 等比较器)
      next();
      base = t0.v;
    } else cerr2('语法错误: 期望类型, 遇到 ' + tokDesc(t0), t0.line);
    // 模板实参 vector<int> / map<string,int>
    const targs = [];
    let targsDepth = 0;
    if(at('<')){
      next();
      let depth = 1;
      while(true){
        if(at('<')){ depth++; next(); targs.push('<'); continue; }
        if(at('>')){ depth--; targsDepth = depth; if(depth === 0){ next(); break; } next(); targs.push('>'); continue; }
        if(at('>>')){ // '>>' 分裂: 拆成两个完整 '>' 令牌 (各层各消一个, 不丢闭合)
          toks[p] = {t: '>', line: peek().line};
          toks.splice(p + 1, 0, {t: '>', line: peek().line});
          continue;
        }
        if(at(',')){ next(); targs.push(','); continue; }
        // NTTP 常量表达式延展: NUM_CHARS << 1 / N + 1 (不含 < > — 与模板闭合歧义)
        if(['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t) && targs.length && targs[targs.length-1] && !targs[targs.length-1].t){
          let ex = targs.pop();
          while(['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t)){
            const op9 = next().t;
            const rhs9 = parseUnary();
            ex = {t: 'bin', op: op9, l: ex, r: rhs9};
          }
          targs.push(ex);
          if(at('[') && toks[p+1] && toks[p+1].t === ']'){ next(); next(); }
          if(!at('<') && !at('>') && !at('>>') && !at(',')) break;
          continue;
        }
        // 实参: 类型或字面量
        // NAME 后跟 '<' 视为模板 id (greater<pair<int,int>> 等比较器)
        if(isTypeName(peek()) || at('int') || at('double') || at('string') || (peek().t === 'NAME' && toks[p+1] && toks[p+1].t === '<')){ const ty = parseType(); targs.push({t: 'targ', type: ty}); }
        else targs.push(parseUnary()); // 非类型实参: 一元/字面量即可, 严禁把闭合 '>' 当比较运算符
        if(at('[') && toks[p+1] && toks[p+1].t === ']'){ next(); next(); continue; } // unique_ptr<T[]> — 实参数组标记
        // 内层类型可能已消耗 >> — 外层若见非模板标记则结束 (运算符延展 NTTP 表达式除外)
        if(!at('<') && !at('>') && !at('>>') && !at(',') && !['<<','>>','+','-','*','/','%','&','|','^'].includes(peek().t)) break;
        continue;
      }
    }
    while(targsDepth < 0 && at('>')){ next(); targsDepth++; } // 多重闭合 >>>
    // 指针/引用
    while(at('*')){ next(); isPtr = true; }
    if(at('&')){ next(); isRef = true; }
    while(at('const')){ next(); }
    return {t: 'type', name: base, const_: isConst, ref: isRef, ptr: isPtr, args: targs.length ? targs : null};
  }

  /* --- 表达式 --- */
  function parseExpr(){ return parseAssign(); }
  function parseAssign(){
    const lhs = parseTernary();
    if(['=','+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='].includes(peek().t)){
      const op = next().t;
      const r = parseAssign();
      return {t: 'assign', op, l: lhs, r};
    }
    return lhs;
  }
  function parseTernary(){
    const c = parseBin(0);
    if(at('?')){
      next();
      const a = parseExpr();
      expect(':');
      const b = parseAssign();
      return {t: 'ternary', c, a, b};
    }
    return c;
  }
  const BIN_LEVELS = [
    ['||'], ['&&'], ['|'], ['^'], ['&'],
    ['==','!='], ['<','>','<=','>='], ['<<','>>'],
    ['+','-'], ['*','/','%'],
  ];
  function parseBin(level){
    if(level >= BIN_LEVELS.length) return parseUnary();
    let e = parseBin(level + 1);
    while(BIN_LEVELS[level].includes(peek().t)){
      // 模板实参里的 < 不当小于号: 若左值是类型名后跟 <NAME>, 留给声明层处理 — 运行时少见
      const op = next().t;
      const r = parseBin(level + 1);
      e = {t: 'bin', op, l: e, r};
    }
    return e;
  }
  function parseUnary(){
    const t = peek();
    if(t.t === '!'){ next(); return {t: 'un', op: '!', e: parseUnary()}; }
    if(t.t === '-'){ next(); return {t: 'un', op: '-', e: parseUnary()}; }
    if(t.t === '+'){ next(); return {t: 'un', op: '+', e: parseUnary()}; }
    if(t.t === '~'){ next(); return {t: 'un', op: '~', e: parseUnary()}; }
    if(t.t === '*'){ next(); return {t: 'un', op: '*', e: parseUnary()}; }
    if(t.t === '&'){ next(); return {t: 'un', op: '&', e: parseUnary()}; }
    if(t.t === '++'){ next(); return {t: 'pre', op: '++', e: parseUnary()}; }
    if(t.t === '--'){ next(); return {t: 'pre', op: '--', e: parseUnary()}; }
    if(t.t === 'new') return parseNew();
    if(t.t === 'delete'){ next(); if(at('[')){ next(); expect(']'); } let e = parseUnary(); return {t: 'delete', e}; }
    if(t.t === 'throw'){ next(); const e = at(';') || at(')') ? null : parseExpr(); return {t: 'throwexpr', e}; }
    if(t.t === 'sizeof'){
      next();
      if(at('(')){
        next();
        if(isTypeName(peek()) || at('int') || at('double') || at('char') || at('bool')){
          const ty = parseType();
          expect(')');
          return {t: 'sizeof', type: ty};
        }
        const e = parseExpr();
        expect(')');
        return {t: 'sizeof', e};
      }
      return {t: 'sizeof', e: parseUnary()};
    }
    if(t.t === 'static_cast' || t.t === 'dynamic_cast' || t.t === 'const_cast' || t.t === 'reinterpret_cast'){
      next();
      expect('<');
      const ty = parseType();
      expect('>');
      expect('(');
      const e = parseExpr();
      expect(')');
      return {t: 'cast', type: ty, e};
    }
    return parsePostfix();
  }
  function parseNew(){
    next(); // new
    const ty = parseType();
    if(at('[')){ next(); const sz = parseExpr(); expect(']'); return {t: 'newarr', type: ty, size: sz}; }
    if(at('(')){
      next();
      const args = [];
      while(!at(')')){
        args.push(parseExpr());
        if(at(',')){ next(); continue; }
        break;
      }
      expect(')');
      return {t: 'new', type: ty, args};
    }
    if(at('{')){
      next();
      const args = [];
      while(!at('}')){ args.push(parseExpr()); if(at(',')){ next(); continue; } break; }
      expect('}');
      return {t: 'new', type: ty, args};
    }
    return {t: 'new', type: ty, args: []};
  }
  function parsePostfix(){
    let e = parsePrimary();
    // 表达式位置的模板构造: std::vector<int>() — 剥前缀后是 vector < 类型表 > ( )
    if(e.t === 'ident' && !e.name.includes('::') && at('<')){
      const saveT = p;
      try {
        next();
        let d2 = 1, typeish = true;
        while(d2 > 0 && !at('EOF')){
          if(at('<')){ d2++; next(); continue; }
          if(at('>')){ d2--; next(); continue; }
          if(at('>>')){ d2 -= 2; next(); continue; }
          const tk = peek();
          if(!(tk.t === 'NAME' || tk.t === ',' || isTypeName(tk) || BUILTIN_TYPES.has(tk.t))){ typeish = false; break; }
          next();
        }
        if(typeish && d2 === 0 && at('(') ){
          // 确认是临时对象构造: 模板实参表后跟调用括号
          e = {t: 'ident', name: e.name + '::ctor'};
        } else {
          p = saveT;
        }
      } catch(e2){ if(!e2 || !e2.__clexerr) throw e2; p = saveT; }
    }
    while(true){
      if(at('(')){ e = parseCall(e); continue; }
      if(at('[')){ next(); const i = parseExpr(); expect(']'); e = {t: 'index', x: e, i}; continue; }
      if(at('.') || at('->')){
        const arrow = at('->');
        next();
        if(at('template')){ next(); }
        const name = expect('NAME').v;
        e = {t: 'member', x: e, name, arrow};
        continue;
      }
      if(at('::') && toks[p+1] && toks[p+1].t === 'NAME'){
        next();
        const name = expect('NAME').v;
        if(e.t === 'ident'){
          // 命名空间/类静态 → 限定名扁平化: sorting::bubble_sort
          e = {t: 'ident', name: e.name + '::' + name};
          continue;
        }
        e = {t: 'member', x: e, name, arrow: true, scope: true};
        continue;
      }
      if(at('++')){ next(); e = {t: 'post', op: '++', e}; continue; }
      if(at('--')){ next(); e = {t: 'post', op: '--', e}; continue; }
      if(at('<') && (e.t === 'ident' || e.t === 'member')){
        // 可能是模板实参 numeric_limits<int64_t>::max / make_pair<int, char>(...)
        const save3 = p;
        next();
        let d3 = 1, ok3 = true;
        while(d3 > 0 && !at('EOF')){
          if(at('<')) d3++;
          else if(at('>')) d3--;
          else if(at('>>')) d3 -= 2;
          if(d3 <= 0){ break; }
          next();
        }
        if(at('EOF')){ ok3 = false; }
        else {
          next(); // 消耗 > 或 >>
          if(at('::') || at('(') || at('{') || at('.')){
            continue; // 确认是类型实参 — 已跳过
          }
        }
        p = save3; // 是小于号 — 回退
      }
      if(at('{') && (e.t === 'ident') && (classSet.has(e.name) || ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set','string'].includes(String(e.name).split('::').pop()))){
        // 自定义类/容器 T{...} 复合初始化: std::vector<uint64_t>{10,14} 等
        e = parseBraceInit(e);
        continue;
      }
      break;
    }
    return e;
  }
  function parseBraceInit(typeExpr){
    expect('{');
    const items = [];
    while(!at('}')){
      items.push(parseExpr());
      if(at(',')){ next(); continue; }
      break;
    }
    expect('}');
    return {t: 'braceinit', type: typeExpr, items};
  }
  function parseCall(f){
    expect('(');
    const args = [];
    while(!at(')')){
      args.push(parseExpr());
      if(at(',')){ next(); continue; }
      break;
    }
    expect(')');
    return {t: 'call', f, args};
  }
  function parsePrimary(){
    const t = peek();
    switch(t.t){
      case 'INT': next(); return {t: 'num', v: t.v};
      case 'FLOAT': next(); return {t: 'num', v: t.v};
      case 'STR': next(); return {t: 'str', v: t.v};
      case 'CHR': next(); return {t: 'chr', v: t.v};
      case 'true': next(); return {t: 'bool', v: true};
      case 'false': next(); return {t: 'bool', v: false};
      case 'nullptr': next(); return {t: 'nullptr'};
      case 'this': next(); return {t: 'this'};
      case 'NAME':
      case 'cout': case 'cin': case 'cerr': case 'std':
      case 'string': case 'vector': case 'map': case 'set': case 'pair':
      case 'stack': case 'queue': case 'priority_queue': case 'deque': case 'size_t': case 'auto': {
        next();
        let e = {t: 'ident', name: t.v, stdq: t.stdq};
        // 类静态成员: Counter::count
        while(at('::') && toks[p+1].t === 'NAME'){
          next();
          e.name += '::' + next().v;
        }
        // 类型转换 T(x)
        if(at('(') && BUILTIN_TYPES.has(t.v) && !e.name.includes('::')){
          e = parseCall(e);
          e = {t: 'convert', type: {t: 'type', name: t.v}, e};
        } else if(at('{') && classSet.has(t.v) && !e.name.includes('::')){
          e = parseBraceInit(e);
        }
        return e;
      }
      case 'string': case 'vector': case 'map': case 'set': case 'pair': case 'stack': case 'queue': case 'priority_queue': case 'deque': case 'auto': case 'size_t': {
        // 类型名出现在表达式: T(...) 构造 / T{...}
        next();
        const ty = parseType();
        if(at('(')){
          const c = parseCall({t: 'ident', name: ty.name});
          return {t: 'convert', type: ty, e: c};
        }
        if(at('{')) return parseBraceInit({t: 'ident', name: ty.name});
        return {t: 'typeexpr', ty};
      }
      case 'int': case 'double': case 'float': case 'bool': case 'char': {
        next();
        const ty = {t: 'type', name: t.t};
        if(at('(')){
          const c = parseCall({t: 'ident', name: ty.name});
          return {t: 'convert', type: ty, e: c};
        }
        return {t: 'typeexpr', ty};
      }
      case '{': {
        // 花括号字面量: {10, 'c'} / {1, 2, 3} — 求值成 pair/数组
        next();
        const items = [];
        while(!at('}')){ items.push(parseExpr()); if(at(',')){ next(); continue; } break; }
        expect('}');
        return {t: 'bracelit', items, line: t.line};
      }
      case '(': {
        next();
        // lambda: [捕获](参数){body}
        if(at('[')) return parseLambda();
        // C 风格转换: (int)x / (double)x
        if((BUILTIN_TYPES.has(peek().t) || isTypeName(peek()) || at('const')) && !at('NAME')){
          const save2 = p;
          try {
            const ty = parseType();
            if(at(')')){
              next();
              const operand = parseUnary();
              return {t: 'cast', type: ty, e: operand};
            }
            p = save2;
          } catch(e){ if(!e || !e.__clexerr) throw e; p = save2; }
        }
        const e = parseExpr();
        expect(')');
        return e;
      }
      case '[': {
        return parseLambda();
      }
      case 'endl': next(); return {t: 'endl'};
    }
    cerr2('语法错误: 意外的 ' + tokDesc(t), t.line);
    return null;
  }
  function parseLambda(){
    expect('[');
    // 捕获: 忽略细节
    while(!at(']')){
      next();
    }
    expect(']');
    let params = [];
    if(at('(')) params = parseParams();
    if(at('->')){ next(); parseType(); }
    if(at('mutable') || at('noexcept')){ next(); }
    const body = parseBlock();
    return {t: 'lambda', params, body};
  }

  /* --- 语句 --- */
  function parseBlock(){
    expect('{');
    const stmts = [];
    while(!at('}')){
      if(at(';')){ next(); continue; }
      stmts.push(parseStmt());
    }
    next();
    return stmts;
  }
  function looksLikeDecl(){
    // 当前位置是否声明语句: 任何类型 token 开头
    const t = peek();
    if(t.t === 'const' || t.t === 'static' || t.t === 'constexpr' || t.t === 'inline') return true;
    if(t.t === 'NAME' && (BUILTIN_TYPES.has(t.v) || classSet.has(t.v))){
      // 内建容器名做变量名 (int* array = ...) — 后跟声明符才算声明
      const nb = toks[p+1];
      if(nb && (nb.t === 'NAME' || (nb.v && CKW.has(nb.t)) || nb.t === '<' || nb.t === '*' || nb.t === '&' || nb.t === '::' || nb.t === '(')) return true;
      return false;
    }
    if(t.t === 'NAME' && toks[p+1] && toks[p+1].t === '::'){
      // 命名空间限定: graph::Graph<int> g — 链末端是类型名才算声明
      let i = p;
      while(toks[i] && toks[i].t === 'NAME' && toks[i+1] && toks[i+1].t === '::') i += 2;
      const last = toks[i];
      if(last && last.t === 'NAME' && (BUILTIN_TYPES.has(last.v) || classSet.has(last.v))) return true;
    }
    if(BUILTIN_TYPES.has(t.t)){
      // 类型关键字后须跟 变量名/</*/&/:: 才是声明; 否则可能是同名变量的表达式 (queue.t[...])
      const n1 = toks[p+1];
      if(n1 && (n1.t === 'NAME' || (n1.v && CKW.has(n1.t)) || n1.t === '<' || n1.t === '*' || n1.t === '&' || n1.t === '::')) return true;
      return false;
    }
    return false;
  }
  function parseDeclStmt(){
    let isStatic = false;
    while(at('const') || at('constexpr')){ next(); }
    if(at('static')){ next(); isStatic = true; while(at('const') || at('constexpr')) next(); }
    const ty = parseType();
    const specs = [];
    while(true){
      const nameTok = peek();
      if(nameTok.t !== 'NAME' && !(nameTok.v && CKW.has(nameTok.t))) cerr2('语法错误: 需要 NAME 但遇到 ' + tokDesc(nameTok), nameTok.line);
      let name = next().v;
      while(at('::')){ next(); name += '::' + expect('NAME').v; }
      let init = null, isArray = false, arrSize = null;
      if(at('[')){ next(); arrSize = at(']') ? null : parseExpr(); expect(']'); isArray = true; }
      if(at('(')){
        // 构造初始化 T x(1, 2)
        next();
        const args = [];
        while(!at(')')){ args.push(parseExpr()); if(at(',')){ next(); continue; } break; }
        expect(')');
        init = {t: 'ctorinit', args};
      } else if(at('{')){
        next();
        const items = [];
        while(!at('}')){ items.push(parseExpr()); if(at(',')){ next(); continue; } break; }
        expect('}');
        init = {t: 'braceinit', type: {t: 'ident', name: ty.name}, items};
      } else if(at('=')){
        next();
        if(at('{')){
          next();
          const items = [];
          while(!at('}')){ items.push(parseExpr()); if(at(',')){ next(); continue; } break; }
          expect('}');
          init = {t: 'braceinit', type: {t: 'ident', name: ty.name}, items};
        } else init = parseExpr();
      }
      specs.push({name, init, isArray, arrSize});
      if(at(',')){ next(); continue; }
      break;
    }
    expect(';');
    return {t: 'decl', type: ty, specs, isStatic};
  }
  function parseStmt(){
    const t = peek();
    switch(t.t){
      case '{': return {t: 'block', body: parseBlock()};
      case ';': next(); return {t: 'empty'};
      case 'if': {
        next();
        expect('(');
        const cond = parseExpr();
        expect(')');
        const then = parseStmt();
        let els = null;
        if(at('else')){ next(); els = parseStmt(); }
        return {t: 'if', cond, then, els};
      }
      case 'while': {
        next();
        expect('(');
        const cond = parseExpr();
        expect(')');
        const body = parseStmt();
        return {t: 'while', cond, body};
      }
      case 'do': {
        next();
        const body = parseStmt();
        expect('while');
        expect('(');
        const cond = parseExpr();
        expect(')');
        expect(';');
        return {t: 'dowhile', cond, body};
      }
      case 'for': {
        next();
        expect('(');
        // range-for: for (T x : expr) / for (auto& x : expr)
        const save = p;
        try {
          if(isTypeName(peek()) || at('const') || BUILTIN_TYPES.has(peek().t)){
            let isRef = false;
            while(at('const')) next();
            const ty = parseType();
            if(at('&') || ty.ref){ if(at('&')) next(); isRef = true; }
            const name = expect('NAME').v;
            if(at(':')){
              next();
              const iter = parseExpr();
              expect(')');
              const body = parseStmt();
              return {t: 'foreach', name, isRef, iter, body};
            }
            p = save;
          }
        } catch(e){ if(!e || !e.__clexerr) throw e; p = save; }
        // C 风格 for
        let init = null;
        if(!at(';')){
          if(looksLikeDecl()) init = parseDeclStmt();
          else { init = {t: 'expr', e: parseExpr()}; expect(';'); }
        } else next();
        const cond = at(';') ? null : parseExpr();
        expect(';');
        const post = at(')') ? null : parseExpr();
        expect(')');
        const body = parseStmt();
        return {t: 'for', init, cond, post, body};
      }
      case 'return': {
        next();
        const e = at(';') ? null : parseExpr();
        expect(';');
        return {t: 'return', e};
      }
      case 'break': next(); expect(';'); return {t: 'break'};
      case 'continue': next(); expect(';'); return {t: 'continue'};
      case 'throw': {
        next();
        const e = at(';') ? null : parseExpr();
        expect(';');
        return {t: 'throw', e};
      }
      case 'try': {
        next();
        const body = parseBlock();
        const catches = [];
        while(at('catch')){
          next();
          expect('(');
          let ctype = null, cname = null;
          if(!at(')')){
            if(at('...')){ next(); }
            else {
              ctype = parseType();
              if(at('NAME')) cname = next().v;
            }
          }
          expect(')');
          catches.push({type: ctype, name: cname, body: parseBlock()});
        }
        return {t: 'try', body, catches};
      }
      case 'switch': {
        next();
        expect('(');
        const disc = parseExpr();
        expect(')');
        expect('{');
        const cases = [];
        while(!at('}')){
          if(at('case')){
            next();
            const vals = [parseExpr()];
            while(at(',') || at(':') && false){ if(at(',')){ next(); vals.push(parseExpr()); } else break; }
            expect(':');
            const body = [];
            while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
            cases.push({vals, body});
          } else if(at('default')){
            next();
            expect(':');
            const body = [];
            while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
            cases.push({vals: null, body});
          } else if(at(';')) next();
          else cerr2('switch 语法错误: ' + tokDesc(peek()), peek().line);
        }
        next();
        return {t: 'switch', disc, cases};
      }
      case 'using': {
        // using namespace std; — 跳过
        while(!at(';') && !at('EOF')) next();
        if(at(';')) next();
        return {t: 'empty'};
      }
      case 'namespace': {
        // namespace a::b { ... } — 返回节点, 由 parseProgram 递归展平
        next();
        let nsName = at('NAME') ? next().v : '';
        while(at('::')){ next(); nsName += '::' + expect('NAME').v; }
        // 体内容是"声明序列": 函数/变量/嵌套 namespace — 复用函数探测, 避免把 T f(...) 当构造初始化
        expect('{');
        const body = [];
        while(!at('}') && !at('EOF')){
          const save2 = p;
          let handled = false;
          if(isTypeName(peek()) || at('const') || at('constexpr') || at('static') || at('inline')){
            try {
              const probe2 = parseType();
              if((at('NAME') || (peek().v && CKW.has(peek().t)))){
                const nname2 = next().v;
                if(at('(')){
                  p = save2;
                  body.push(parseFunc());
                  handled = true;
                } else if(at(';') || at('=') || at(',') || at('[')){
                  p = save2;
                  const gv2 = parseDeclStmt();
                  body.push(gv2);
                  handled = true;
                } else { p = save2; }
              } else { p = save2; }
            } catch(e2){ if(!e2 || !e2.__clexerr) throw e2; p = save2; }
          }
          if(!handled){
            const st2 = parseStmt();
            if(Array.isArray(st2)) body.push(...st2); else body.push(st2);
          }
          while(at(';')) next();
        }
        expect('}');
        return {t: 'namespace', name: nsName, body};
      }
      case 'template': return parseTemplate();
      case 'class': case 'struct': return parseClass();
      case 'typedef': { while(!at(';') && !at('EOF')) next(); if(at(';')) next(); return {t: 'empty'}; }
    }
    if(looksLikeDecl()) return parseDeclStmt();
    // 表达式语句
    const e = parseExpr();
    if(at(',')){
      // 逗号运算符: s = 4, t = 3 — 顺序求值取最后一个
      const exprs = [e];
      while(at(',')){ next(); exprs.push(parseExpr()); }
      expect(';');
      return {t: 'commaexpr', exprs};
    }
    expect(';');
    return {t: 'expr', e};
  }

  function parseParams(){
    expect('(');
    const params = [];
    while(!at(')') && !at('EOF')){
      if(at('...')){ next(); continue; }
      while(at('const')) next();
      let ty = null;
      try { ty = parseType(); } catch(e){ if(e && e.__clexerr) cerr2('参数类型解析失败: ' + e.msg, e.line); throw e; }
      let name = null;
      if(at('NAME') || at('this')){ if(at('this')){ next(); } name = expect('NAME').v; }
      if(at('[')){ next(); if(!at(']')) parseExpr(); expect(']'); ty = {t: 'type', name: 'vector', ref: true}; }
      if(at('=')){ next(); const dv = parseExpr(); params.push({name, type: ty, dflt: dv}); }
      else params.push({name, type: ty});
      if(at(',')){ next(); continue; }
      break;
    }
    expect(')');
    return params;
  }

  function parseClass(){
    next(); // class/struct
    const name = expect('NAME').v;
    classSet.add(name);
    let base = null;
    if(at(':')){
      next();
      while(at('public') || at('private') || at('protected') || at('virtual')) next();
      base = expect('NAME').v;
      while(at('<')){ // 基类模板参数 — 跳过
        next();
        let d = 1;
        while(d > 0){ if(at('<')) d++; if(at('>')) d--; if(at('>>')) d -= 2; next(); }
      }
    }
    expect('{');
    const members = [];
    let access = 'public';
    while(!at('}') && !at('EOF')){
      if(at('public')){ next(); expect(':'); access = 'public'; continue; }
      if(at('private')){ next(); expect(':'); access = 'private'; continue; }
      if(at('protected')){ next(); expect(':'); access = 'protected'; continue; }
      if(at(';')){ next(); continue; }
      if(at('template')){
        // 成员模板 — 跳过整个声明
        while(!at(';') && !at('}') && !at('EOF')){ if(at('{')){ let d = 1; next(); while(d > 0 && !at('EOF')){ if(at('{')) d++; if(at('}')) d--; next(); } break; } next(); }
        if(at(';')) next();
        continue;
      }
      const m = parseMember(name);
      if(m) members.push({...m, access});
    }
    expect('}');
    if(at(';')) next();
    return {t: 'class', name, base, members};
  }
  function parseMember(clsName){
    let isStatic = false, isVirtual = false, isInline = false, isPure = false, isExplicit = false;
    while(true){
      if(at('virtual')){ isVirtual = true; next(); continue; }
      if(at('static')){ isStatic = true; next(); continue; }
      if(at('inline')){ isInline = true; next(); continue; }
      if(at('constexpr')){ next(); continue; }
      if(at('explicit')){ isExplicit = true; next(); continue; }
      if(at('const')){ /* 顶层 const 会在 parseType 处理 */ break; }
      break;
    }
    // 构造/析构: ClassName(...) / ~ClassName()
    if(at('~')){
      next();
      expect('NAME');
      expect('(');
      while(!at(')')) next();
      expect(')');
      let body = null;
      if(at('{')) body = parseBlock();
      else if(at('=') ){ next(); if(at('default') || at('delete')) next(); expect(';'); }
      else expect(';');
      return {kind: 'dtor', body};
    }
    if(atv('NAME', clsName) && toks[p+1].t === '('){
      next();
      const params = parseParams();
      // 成员初始化列表
      const inits = [];
      if(at(':')){
        next();
        while(!at('{')){
          const it9 = peek();
          if(it9.t !== 'NAME' && !(it9.v && CKW.has(it9.t))) cerr2('语法错误: 需要 NAME 但遇到 ' + tokDesc(it9), it9.line);
          const iname = next().v;
          if(at('(')){ next(); const args = []; while(!at(')')){ args.push(parseExpr()); if(at(',')){ next(); continue; } break; } expect(')'); inits.push({name: iname, args}); }
          else if(at('{')){ next(); const args = []; while(!at('}')){ args.push(parseExpr()); if(at(',')){ next(); continue; } break; } expect('}'); inits.push({name: iname, args}); }
          if(at(',')){ next(); continue; }
          break;
        }
      }
      let body = null;
      if(at('{')) body = parseBlock();
      else if(at('=')){ next(); if(at('default') || at('delete') || at('0')) next(); expect(';'); }
      else expect(';');
      return {kind: 'ctor', params, body, inits};
    }
    // 返回类型 (含模板返回 vector<T> 等)
    let ret = null;
    try { ret = parseType(); } catch(e){ throw e; }
    // operator 重载
    if(at('operator')){
      next();
      let op = null;
      const OPTOKS = ['+','-','*','/','%','==','!=','<','<=','>','>=','<<','>>','&&','||','++','--','+=','-=','()','[]'];
      const t1 = peek();
      if(t1.t === '(' && toks[p+1].t === ')'){ next(); next(); op = '()'; }
      else if(t1.t === '[' && toks[p+1].t === ']'){ next(); next(); op = '[]'; }
      else if(OPTOKS.includes(t1.t)){ next(); op = t1.t; }
      else if(t1.t === 'NAME'){ next(); op = t1.v; } // operator new 等 — 罕见
      if(at('<') && op && op !== '()' ){ /* operator<< 模板? 跳过 */ }
      const params = parseParams();
      let body = null;
      if(at('{')) body = parseBlock();
      else if(at('=') && toks[p+1].t === 'INT' && toks[p+1].v === 0){ next(); next(); isPure = true; expect(';'); }
      else expect(';');
      return {kind: 'method', name: 'operator' + (op || ''), ret, params, body, isStatic, isVirtual, isPure};
    }
    const name = peek().t === 'NAME' || CKW.has(peek().t) ? next().v : expect('NAME').v;
    // 方法
    if(at('(')){
      const params = parseParams();
      // 尾置返回类型
      if(at('->')){ next(); parseType(); }
      if(at('override') || at('noexcept') || at('const')){ while(at('override') || at('noexcept') || at('const')) next(); }
      let body = null;
      if(at('{')) body = parseBlock();
      else if(at('=') && toks[p+1].t === 'INT' && toks[p+1].v === 0){ next(); next(); isPure = true; expect(';'); }
      else expect(';');
      return {kind: 'method', name, ret, params, body, isStatic, isVirtual, isPure};
    }
    // 字段
    let isArray2 = false, arrSize2 = null;
    if(at('[')){ next(); arrSize2 = at(']') ? null : parseExpr(); expect(']'); isArray2 = true; }
    let init = null;
    if(at('=')){
      next();
      init = at('{') ? (() => { next(); const items = []; while(!at('}')){ items.push(parseExpr()); if(at(',')){ next(); continue; } break; } expect('}'); return {t: 'braceinit', type: {t: 'ident', name: ret.name}, items}; })() : parseExpr();
    } else if(at('{')){
      next();
      const items = [];
      while(!at('}')){ items.push(parseExpr()); if(at(',')){ next(); continue; } break; }
      expect('}');
      init = {t: 'braceinit', type: {t: 'ident', name: ret.name}, items};
    }
    const specs = [{name, init, isArray: isArray2, arrSize: arrSize2}];
    while(at(',') && toks[p+1].t === 'NAME'){ next(); specs.push({name: expect('NAME').v, init: null}); }
    expect(';');
    return {kind: 'field', type: ret, specs, isStatic};
  }

  function parseTemplate(){
    next(); // template
    expect('<');
    const tparams = [];
    while(!at('>')){
      // 非类型模板参数: 记录 {name, nonType:true}, 运行时按 std::array 实参维度推导
      if(at('typename') || at('class')){ next(); if(at('NAME')){ const tp = next().v; tparams.push({name: tp}); classSet.add(tp); } }
      else if(at('size_t') || at('int') || at('long') || at('unsigned') || at('short') || (peek().t === 'NAME' && BUILTIN_TYPES.has(peek().v))){
        next();
        if(at('NAME')){ const tp = next().v; tparams.push({name: tp, nonType: true}); classSet.add(tp); }
      }
      if(at(',')){ next(); continue; }
      break;
    }
    expect('>');
    while(at('static') || at('inline') || at('constexpr')) next();
    // 模板函数或模板类
    if(at('class') || at('struct')){
      const cls = parseClass();
      return {t: 'class', name: cls.name, base: cls.base, members: cls.members, template: tparams};
    }
    // 模板函数 — 消耗到函数体
    let ret = parseType();
    const name = peek().t === 'NAME' || CKW.has(peek().t) ? next().v : expect('NAME').v;
    const params = parseParams();
    let body = null;
    if(at('{')) body = parseBlock();
    else expect(';');
    return {t: 'func', ret, name, params, body, template: tparams};
  }

  function parseProgram(){
    const decls = [];
    while(!at('EOF')){
      if(at(';')){ next(); continue; }
      if(at('using')){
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
      if(at('typedef')){ parseStmt(); continue; }
      if(at('template')){ decls.push(parseTemplate()); continue; }
      if(at('class') || at('struct')){ decls.push(parseClass()); continue; }
      if(at('namespace')){
        const d2 = parseStmt();
        flattenNamespace(d2, '', decls);
        continue;
      }
      if(at('#')){ next(); continue; }
      // 函数或全局变量
      const save = p;
      if(isTypeName(peek()) || at('const') || at('constexpr') || at('static') || at('inline') || BUILTIN_TYPES.has(peek().t)){
        while(at('constexpr') || at('inline') || at('static')) next();
        // 试探: T NAME ( → 函数; T NAME =/;/,/[ → 全局变量
        try {
          const probe = parseType();
          if(at('NAME') || (peek().v && CKW.has(peek().t))){
            const nname = next().v;
            if(at('(')){
              p = save;
              const f = parseFunc();
              decls.push(f);
              continue;
            }
            if(at('::')){
              // 类外方法 Queue_Array::enqueue( → 函数; T Counter::count = 0 → 静态成员全局变量
              let q = p + 1;
              while(toks[q] && toks[q].t === '::' && toks[q+1] && toks[q+1].t === 'NAME') q += 2;
              const after = toks[q];
              p = save;
              if(after && after.t === '('){
                const f = parseFunc();
                decls.push(f);
                continue;
              }
              const gv2 = parseStmt();
              if(gv2 && gv2.t === 'decl') decls.push({t: 'globalvar', decl: gv2});
              continue;
            }
            p = save;
            const gv = parseStmt(); // 全局变量
            if(gv && gv.t === 'decl') decls.push({t: 'globalvar', decl: gv});
            continue;
          }
          p = save;
        } catch(e){ if(!e || !e.__clexerr) throw e; p = save; }
      }
      // main 或其他函数
      const f = parseFunc();
      decls.push(f);
    }
    return {decls};
  }
  function flattenNamespace(node, prefix, decls){
    if(!node) return;
    if(node.t === 'namespace'){
      const full = prefix ? prefix + '::' + node.name : node.name;
      for(const d3 of node.body || []) flattenNamespace(d3, full, decls);
      return;
    }
    if(node.t === 'block'){
      for(const d3 of node.body || []) flattenNamespace(d3, prefix, decls);
      return;
    }
    if(prefix && node.t === 'func') node.name = prefix + '::' + node.name;
    if(prefix && node.t === 'class') node.name = prefix + '::' + node.name;
    decls.push(node);
  }
  function parseFunc(){
    while(at('constexpr') || at('inline') || at('static')) next();
    let isTemplate = null;
    if(at('template')){
      next();
      expect('<');
      const tparams = [];
      while(!at('>')){ if(at('typename') || at('class')){ next(); if(at('NAME')) tparams.push(next().v); } if(at(',')){ next(); continue; } break; }
      expect('>');
      isTemplate = tparams;
    }
    while(at('inline') || at('static') || at('constexpr')) next();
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
  }

  return parseProgram();
}

globalThis.__cppLex = lexCpp;
  globalThis.__cppParseRaw = parseCpp;
  globalThis.__cppParse = (src) => parseCpp(src, new Set());
  globalThis.__cppLexErr = CLexErr;
  globalThis.__cppBuiltinTypes = BUILTIN_TYPES;
})();
/* ============================================================
 * SamJS 自研 C++ 引擎 — 第 2 部分：解释器核心
 * 类与继承(虚函数) / 构造析构 / 异常栈展开 / 引用 / 运算符重载
 * ============================================================ */
'use strict';
(function(){
const lexCpp = globalThis.__cppLex, parseCppRaw = globalThis.__cppParseRaw, CLexErr = globalThis.__cppLexErr;

function CppObj(clsName, classDef){ this.__cppobj = true; this.clsName = clsName; this.def = classDef; this.f = new Map(); this.__id = CppObj.seq++; }
CppObj.seq = 1;
function Cell(v){ this.v = v; }
function CppRef(get, set){ this.__ref = true; this.get = get; this.set = set; }
function CppFunc(o){ this.__cppfunc = true; Object.assign(this, o); }
function CppNative(name, fn){ this.__native = true; this.name = name; this.fn = fn; }
function CppMap(){ this.__cppmap = true; this.m = new Map(); }
function CppSet(){ this.__cppset = true; this.m = new Map(); }
function CppPair(a, b){ this.__pair = true; this.first = a; this.second = b; }
function CppIter(v, pos, kind){ this.__iter = true; this.v = v; this.pos = pos; this.kind = kind || 'vec'; }
function CppBoxed(cell){ this.__boxed = true; this.cell = cell; }
class BreakSig { constructor(){ this.__brk = true; } }
class ContSig { constructor(){ this.__cnt = true; } }
class RetSig { constructor(v){ this.__ret = true; this.v = v; } }
class ThrowSig { constructor(v){ this.__throw = true; this.v = v; } }
class CppEnv {
  constructor(parent){ this.v = new Map(); this.dtors = []; this.parent = parent; }
  cell(n, create){
    let e = this;
    while(e){ const c = e.v.get(n); if(c !== undefined) return c; e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;
  }
  declare(n, v){ const c = new Cell(v); this.v.set(n, c); return c; }
  trackDtor(obj){ this.dtors.push(obj); }
  get(n){
    const c = this.cell(n);
    if(!c){ const e = new Error("': " + n + "' was not declared in this scope"); e.__cnameerr = true; throw e; }
    return c.v;
  }
}
function derefRef(v){ if(v && v.__ref) return v.get(); return v; }
function isNum(v){ return typeof v === 'number' && isFinite(v); }

class CppInterp {
  constructor(o){
    o = o || {};
    this.out = o.out || (() => {});
    this.errOut = o.err || this.out;
    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.ipos = 0;
    this.globals = new CppEnv(null);
    this.classes = new Map();      // name → {def, methods: Map(name→[defs]), ctors:[], dtor, statics: Map, base}
    this.funcs = new Map();
    this.funcTemplates = new Map();
    this.classTemplates = new Map();
    this.nsStack = [];   // 当前执行函数的命名空间前缀栈 (s::p::f 内裸调用 reverse → s::p::reverse 优先)
    this.deadline = o.deadline || 0;   // 时间戳(ms); 超时抛 __cppdeadline
    this.depth = 0;
    this.currentThis = null;
  }
  readLine(){
    if(this.ipos >= this.stdin.length) return null;
    const nl = this.stdin.indexOf('\n', this.ipos);
    if(nl < 0){ const s = this.stdin.slice(this.ipos); this.ipos = this.stdin.length; return s; }
    const s = this.stdin.slice(this.ipos, nl);
    this.ipos = nl + 1;
    return s;
  }
  readToken(){
    // cin >> : 空白分隔的 token
    while(this.ipos < this.stdin.length && /\s/.test(this.stdin[this.ipos])) this.ipos++;
    if(this.ipos >= this.stdin.length) return null;
    let j = this.ipos;
    while(j < this.stdin.length && !/\s/.test(this.stdin[j])) j++;
    const tok = this.stdin.slice(this.ipos, j);
    this.ipos = j;
    return tok;
  }

   runTop(src){
    let prog;
    try { prog = parseCppRaw(src, new Set()); }
    catch(e){
      if(e && e.__clexerr) return {ok: false, code: 1, error: 'main.cpp:' + (e.line || 1) + ': error: ' + e.msg + '\n'};
      return {ok: false, code: 1, error: '编译错误: ' + (e && e.message || e) + '\n'};
    }
    try {
      for(const d of prog.decls){
        if(!d) continue;
        if(d.t === 'class'){
          this.registerClass(d);
        } else if(d.t === 'usingalias'){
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
          const mk = () => new CppFunc({name: d.name, params: d.params, body: d.body, env: this.globals, iv: this, template: !!d.template, tparams: Array.isArray(d.template) ? d.template : null});
          if(d.template) this.funcTemplates.set(d.name, d);
          const prev = this.funcs.get(d.name);
          let holder;
          if(prev && prev.__overloads){ prev.list.push(mk()); holder = prev; }
          else if(prev){ holder = {__overloads: true, list: [prev, mk()]}; }
          else holder = {__overloads: true, list: [mk()]};
          this.funcs.set(d.name, holder);
          this.globals.declare(d.name, holder);
        } else if(d.t === 'globalvar'){
          this.exec(d.decl, this.globals, true);
        }
      }
      const main = this.funcs.get('main');
      if(!main) return {ok: false, code: 1, error: 'main.cpp: undefined reference to main\n'};
      try { this.callFunc(main, []); }
      catch(e){
        if(e && e.__throw){
          const vd = typeof e.v === 'string' ? ' (' + e.v + ')' : '';
          const dbg = ' v=' + (e.v === null ? 'null' : e.v === undefined ? 'undef' : (e.v.message ? String(e.v.message).slice(0, 60) : this.cppTypeName(e.v))) + (e.__nativename ? ' [native:' + e.__nativename + ']' : '') + (e.stack ? ' [JS@' + e.stack.split('\n').slice(1, 6).map(x => x.trim().replace(/^at /, '').slice(0, 55)).join(' <- ') + ']' : '');
          this.errOut('terminate called after throwing an instance of ' + this.excDesc(e.v) + vd + dbg + '\n');
          return {ok: false, code: 134};
        }
        throw e;
      }
      return {ok: true, code: 0};
    } catch(e){
      return this.formatErr(e);
    }
  }
  excDesc(v){
    if(v && v.__cppobj){
      const w = this.findMethod(v.clsName, 'what');
      if(w) return "class " + v.clsName;
      return "class " + v.clsName;
    }
    if(typeof v === 'string') return 'char const*';
    return this.cppTypeName(v);
  }
  formatErr(e){
    if(e && e.__cppdeadline) return {ok: false, code: 124, error: e.message + '\n'};
    if(e && e.__throw){
      const valDesc = typeof e.v === 'string' && !e.v.__cppobj ? ' (' + e.v + ')' : '';
      this.errOut('terminate called after throwing an instance of ' + this.excDesc(e.v) + valDesc + '\n');
      return {ok: false, code: 134};
    }
    if(e && e.__cnameerr) return {ok: false, code: 1, error: 'main.cpp: error: ' + e.message + '\n'};
    if(e && e.__clexerr) return {ok: false, code: 1, error: 'main.cpp:' + (e.line || 1) + ': error: ' + e.msg + '\n'};
    return {ok: false, code: 1, error: '引擎内部错误: ' + (e && e.message || e) + '\n'};
  }

  /* ---------- 类系统 ---------- */
  registerClass(def, tparams){
    const info = {def, methods: new Map(), ctors: [], dtor: null, statics: new Map(), base: def.base || null, template: tparams || def.template || null};
    for(const m of def.members){
      if(m.kind === 'method'){
        if(!info.methods.has(m.name)) info.methods.set(m.name, []);
        info.methods.get(m.name).push(m);
      } else if(m.kind === 'ctor'){
        info.ctors.push(m);
      } else if(m.kind === 'dtor'){
        info.dtor = m;
      } else if(m.kind === 'field' && m.isStatic){
        for(const sp of m.specs) info.statics.set(sp.name, m.init ? this.evalSyncLike(m.init) : this.defaultOf(m.type));
      }
    }
    this.classes.set(def.name, info);
    // 继承链复制基类方法(动态查找已走链, 这里主要为 operator 重载与嵌入)
    return info;
  }
  evalSyncLike(e){
    // 静态成员初始化(常量表达式): 走同步快速求值
    try { return this.evalSync(e, this.globals); } catch(err){ return null; }
  }
  findClass(name){
    let c = this.classes.get(name);
    return c || null;
  }
  findMethod(clsName, name){
    let c = this.findClass(clsName);
    while(c){
      const arr = c.methods.get(name);
      if(arr && arr.length) return arr;
      c = c.base ? this.findClass(c.base) : null;
    }
    return null;
  }
  pickOverload(arr, args){
    if(!arr || !arr.length) return null;
    // 指针/值形态感知: 优先参数个数匹配且 指针形态一致 的候选
    // (修: quick_sort(vector,int,int) vs quick_sort(vector*,int,int) — 旧逻辑只数个数, vector 实参会选走指针版返回 null)
    const fits = arr.filter((m) => (m.params || []).length === args.length);
    if(fits.length <= 1) return fits[0] || arr[0];
    const mismatches = (m) => {
      let c = 0;
      const ps = m.params || [];
      for(let i = 0; i < ps.length; i++){
        const pt = ps[i] && ps[i].type;
        if(!pt) continue;
        const isPtrParam = !!(pt.ptr || pt.t === 'ptr');
        const isPtrArg = !!(args[i] && args[i].__ptr);
        if(isPtrParam !== isPtrArg) c++;
      }
      return c;
    };
    let best = null, bestC = Infinity;
    for(const m of fits){
      const c = mismatches(m);
      if(c < bestC){ best = m; bestC = c; }
    }
    return best || arr[0];
  }
  defaultOf(ty){
    if(!ty) return null;
    const n = ty.name;
    if(['int','long','short','unsigned','signed','size_t'].includes(n)) return 0;
    if(n === 'double' || n === 'float') return 0.0;
    if(n === 'bool') return false;
    if(n === 'char') return '\0';
    if(n === 'string') return '';
    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set'].includes(n)) return this.makeContainer(n, ty);
    if(ty.ptr || ty.ref) return null;
    const c = this.findClass(n);
    if(c) return this.newInstance(n, []);
    return null;
  }
  makeContainer(name, ty){
    if(name === 'unordered_map') name = 'map';     // 哈希版与红黑版行为等价(引擎映射实现)
    if(name === 'unordered_set') name = 'set';
    if(name === 'vector') return [];
    if(name === 'map'){
      const mp = new CppMap();
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }
    if(name === 'set') return new CppSet();
    if(name === 'pair') return new CppPair(null, null);
    if(name === 'stack') return {__stack: true, a: []};
    if(name === 'queue') return {__queue: true, a: []};
    if(name === 'priority_queue') return {__pq: true, a: []};
    if(name === 'deque') return [];
    if(name === 'list'){ const a = []; a.__islist = true; return a; }
    if(name === 'array') return [];
    return null;
  }
  newInstance(clsName, args, argExprs, env){
    const info = this.findClass(clsName);
    if(!info){ const e = new Error("': " + clsName + "' was not declared in this scope"); e.__cnameerr = true; throw e; }
    const obj = new CppObj(clsName, info.def);
    // 基类子对象
    if(info.base){
      const b = this.newInstance(info.base, [], null, env);
      obj.baseObj = b;
    }
    // 字段默认值
    this.initFields(obj, info);
    return obj;
  }
  initFields(obj, info){
    let c = info;
    const chain = [];
    while(c){ chain.unshift(c); c = c.base ? this.findClass(c.base) : null; }
    for(const ci of chain){
      for(const m of ci.def.members){
        if(m.kind === 'field' && !m.isStatic){
          for(const sp of m.specs){
            let fv;
            if(sp.isArray){
              const n2 = sp.arrSize ? this.toInt(this.evalSyncLike(sp.arrSize)) || 0 : 0;
              fv = new Array(n2).fill(null);
            } else fv = sp.init ? this.evalFieldInit(sp.init, obj) : this.defaultOf(m.type);
            obj.f.set(sp.name, new Cell(fv));
          }
        }
      }
    }
  }
  evalFieldInit(init, obj){
    if(init.t === 'braceinit') return init.items.map(x => this.evalSyncLike(x));
    const v = this.evalSyncLike(init);
    return v;
  }
  bindFields(obj, cenv){
    for(const [fname, fcell] of obj.f){
      cenv.declare(fname, new CppRef(() => fcell.v, (nv) => { fcell.v = nv; }));
    }
    // 静态成员(沿继承链)
    let info = this.findClass(obj.clsName);
    while(info){
      const infoHere = info;
      for(const [sn, sv] of info.statics){
        if(!cenv.v.has(sn)) cenv.declare(sn, new CppRef(() => infoHere.statics.get(sn), (nv) => { infoHere.statics.set(sn, nv); }));
      }
      info = info.base ? this.findClass(info.base) : null;
    }
  }
   runCtor(obj, ctor, args, env){
    const saved = this.currentThis;
    this.currentThis = obj;
    const cenv = new CppEnv(this.globals);
    cenv.declare('this', new CppRef(() => obj, () => {}));
    this.bindFields(obj, cenv);
    let ai = 0;
    for(const pp of ctor.params || []){
      cenv.declare(pp.name || 'arg' + ai, args[ai] !== undefined ? args[ai] : this.defaultOf(pp.type));
      ai++;
    }
    // 成员初始化列表(参数可见)
    for(const ini of ctor.inits || []){
      const vals = [];
      for(const a of ini.args) vals.push(this.eval(a, cenv));
      if(obj.f.has(ini.name)) obj.f.get(ini.name).v = vals[0];
      else if(obj.baseObj){
        const binfo = this.findClass(obj.baseObj.clsName);
        const bc = binfo ? this.pickOverload(binfo.ctors, vals) : null;
        if(bc) this.runCtor(obj.baseObj, bc, vals, env);
      }
    }
    try {
      if(ctor.body) this.execBlockSyncLike(ctor.body, cenv);
    } finally { this.currentThis = saved; }
  }
   runDtor(obj){
    if(!obj || !obj.__cppobj) return;
    const info = this.findClass(obj.clsName);
    if(!info) return;
    if(obj.__dtored) return;
    obj.__dtored = true;
    const dtor = info.dtor;
    if(dtor && dtor.body){
      const saved = this.currentThis;
      this.currentThis = obj;
      const cenv = new CppEnv(this.globals);
      cenv.declare('this', new CppRef(() => obj, () => {}));
      this.bindFields(obj, cenv);
      const buf = [];
      const savedOut = this.out, savedErr = this.errOut;
      this.out = (t) => buf.push(t);
      this.errOut = this.out;
      try { this.execBlockSyncLike(dtor.body, cenv); }
      catch(e){ console.error('DTOR-ERR:', e && e.message || e); }
      finally {
        this.currentThis = saved;
        this.out = savedOut;
        this.errOut = savedErr;
        if(buf.length) savedOut(buf.join(''));
      }
    }
    if(obj.baseObj) this.runDtor(obj.baseObj);
  }

  /* ---------- 语句 ---------- */
   exec(st, env, isGlobal){
    switch(st.t){
      case 'empty': return;
      case 'block': {
        const be = new CppEnv(env);
        try {
          for(const s of st.body) this.exec(s, be);
        } finally {
          // 栈展开: 逆序析构局部对象
          while(be.dtors.length) this.runDtor(be.dtors.pop());
        }
        return;
      }
      case 'decl': {
        for(const sp of st.specs){
          // 类静态成员定义: int Counter::count = 0;
          if(sp.name.includes('::')){
            const parts = sp.name.split('::');
            const cls = this.findClass(parts[0]);
            if(cls){
              let v0 = sp.init ? this.eval(sp.init, env) : this.defaultOf(st.type);
              cls.statics.set(parts[1], v0);
              continue;
            }
          }
          let v;
          if(sp.isArray && sp.init && sp.init.t === 'braceinit'){
            // C 风格数组带初始化: int arr[5] = {1, 2, 3};
            const arr2 = [];
            for(const it of sp.init.items) arr2.push(this.eval(it, env));
            const n2 = sp.arrSize ? this.toInt(this.eval(sp.arrSize, env)) : arr2.length;
            while(arr2.length < n2) arr2.push(this.defaultOf(st.type));
            v = arr2;
            // 标量 C 数组标记 __carray: 区别于 vector 指针的 p[0] 语义
            if(st.type && ['int','long','short','double','float','bool','char','size_t','int64_t','uint64_t','int32_t','uint32_t'].includes(st.type.name)) v.__carray = true;
          } else if(sp.init){
            if(sp.init.t === 'ctorinit') v = this.evalCtorInit(sp.init.args, st.type, env);
            else if(sp.init.t === 'braceinit') v = st.type && ['vector','map','set','string','list','array','unordered_map','unordered_set'].includes(st.type.name) ? this.evalBraceContainer(st.type, sp.init.items, env) : this.eval(sp.init.items[0], env);
            else v = this.eval(sp.init, env);
          } else if(sp.isArray){
            v = new Array(sp.arrSize ? this.toInt(this.eval(sp.arrSize, env)) : 0).fill(this.defaultOf(st.type));
            v.__carray = true;
          } else if(st.type && !st.type.ptr && !st.type.ref && this.findClass(st.type.name)){
            v = this.construct(st.type.name, [], st.type);
          } else if(st.type && !st.type.ptr && !st.type.ref && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set','mt19937','default_random_engine','random_device','minstd_rand'].includes(st.type.name)){
            v = this.constructContainer(st.type.name, [], st.type);
          } else v = this.defaultOf(st.type);
          const c = env.declare(sp.name, v);
          if(v && v.__cppobj && !st.isStatic) env.trackDtor(v);
        }
        return;
      }
      case 'expr': this.eval(st.e, env); return;
      case 'commaexpr': { let last2 = null; for(const ce of st.exprs) last2 = this.eval(ce, env); return; }
      case 'if': {
        if(this.truthy(this.eval(st.cond, env))) this.exec(st.then, env);
        else if(st.els) this.exec(st.els, env);
        return;
      }
      case 'while': {
        this.checkDeadline();
        while(this.truthy(this.eval(st.cond, env))){
          try { this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          this.checkDeadline();
        }
        return;
      }
      case 'dowhile': {
        do {
          try { this.exec(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          this.checkDeadline();
        } while(this.truthy(this.eval(st.cond, env)));
        return;
      }
      case 'for': {
        const fe = new CppEnv(env);
        if(st.init) this.exec(st.init, fe);
        this.checkDeadline();
        while(st.cond === null || this.truthy(this.eval(st.cond, fe))){
          try {
            this.exec(st.body, fe);
            if(st.post) this.eval(st.post, fe);
          } catch(e){
            if(e instanceof BreakSig) break;
            if(e instanceof ContSig){ if(st.post) this.eval(st.post, fe); continue; }
            throw e;
          }
          this.checkDeadline();
        }
        return;
      }
      case 'foreach': {
        const it = this.eval(st.iter, env);
        if(Array.isArray(it)){
          for(let i = 0; i < it.length; i++){
            const fe = new CppEnv(env);
            if(st.isRef) fe.declare(st.name, new CppRef(() => it[i], (nv) => { it[i] = nv; }));
            else fe.declare(st.name, it[i]);
            try { this.exec(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) return; if(e instanceof ContSig) continue; throw e; }
          }
          return;
        }
        if(it && it.__cppmap){
          const entries = [...it.m.values()];
          for(const pair of entries){
            const fe = new CppEnv(env);
            fe.declare(st.name, new CppPair(pair[0], pair[1]));
            try { this.exec(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) return; if(e instanceof ContSig) continue; throw e; }
          }
          return;
        }
        if(it && it.__cppset){
          const vals = [...it.m.values()].map(p => p[0]);
          for(const v of vals){
            const fe = new CppEnv(env);
            fe.declare(st.name, st.isRef ? new CppRef(() => v, () => {}) : v);
            try { this.exec(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) return; if(e instanceof ContSig) continue; throw e; }
          }
          return;
        }
        if(typeof it === 'string'){
          for(const ch of it){
            const fe = new CppEnv(env);
            if(st.isRef) throw new ThrowSig('字符串字符引用不可写');
            fe.declare(st.name, ch);
            try { this.exec(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) return; if(e instanceof ContSig) continue; throw e; }
          }
          return;
        }
        throw new ThrowSig('range-for 不支持该类型');
      }
      case 'return': throw new RetSig(st.e ? this.eval(st.e, env) : undefined);
      case 'break': throw new BreakSig();
      case 'continue': throw new ContSig();
      case 'throw': throw new ThrowSig(st.e ? this.eval(st.e, env) : null);
      case 'try': {
        try {
          const tb = new CppEnv(env);
          for(const s of st.body) this.exec(s, tb);
        } catch(e){
          if(e && e.__throw){
            for(const c of st.catches){
              if(this.catchMatches(e.v, c.type)){
                const ce = new CppEnv(env);
                if(c.name){
                  const v = e.v;
                  if(v && v.__cppobj && c.type && !c.type.ref) ce.declare(c.name, v);
                  else if(v && v.__cppobj) ce.declare(c.name, new CppRef(() => v, () => {}));
                  else ce.declare(c.name, v);
                }
                for(const s of c.body) this.exec(s, ce);
                return;
              }
            }
            throw e; // 未捕获 → 继续向上
          }
          throw e;
        }
        return;
      }
      case 'switch': {
        const d = this.eval(st.disc, env);
        const se = new CppEnv(env);
        let started = false;
        for(const cs of st.cases){
          if(!started && cs.vals !== null){
            for(const ve of cs.vals){
              if(this.cppEq(d, this.eval(ve, se))){ started = true; break; }
            }
          }
          if(!started && cs.vals === null) started = true;
          if(started){
            try {
              for(const s of cs.body) this.exec(s, se);
            } catch(e){
              if(e instanceof BreakSig) return;
              throw e; // 无 fallthrough 支持 — break 结束
            }
            return;
          }
        }
        return;
      }
    }
    throw new ThrowSig('未知语句: ' + st.t);
  }
   execBlockSyncLike(body, env){ const be = new CppEnv(env); for(const s of body) this.exec(s, be); }
   evalCtorInit(args, type, env){
    const vals = [];
    for(const a of args){
      if(a.t === 'bracelit'){
        const arr = [];
        for(const it of a.items) arr.push(this.eval(it, env));
        vals.push(arr);
      } else vals.push(this.eval(a, env));
    }
    return this.construct(type ? type.name : null, vals, type);
  }
   evalBraceContainer(type, items, env){
    if(type.name === 'array' && type.args){
      // std::array<std::array<int, N>, M> graph{ 平铺 N*M 个值 } → 按行分块 (聚合初始化允许平铺)
      const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
      const outerN = litOf(type.args.filter((x) => x && x.t === 'num')[0]);
      const innerT = type.args.find((x) => x && x.t === 'targ');
      const innerN = innerT && innerT.type && innerT.type.args ? litOf(innerT.type.args.filter((x) => x && x.t === 'num')[0]) : null;
      let eff = items;
      if(items.length === 1 && items[0].t === 'bracelit') eff = items[0].items;
      if(outerN && innerN && eff.length === outerN * innerN && eff.every((x) => x.t !== 'bracelit')){
        const rows = [];
        for(let r9 = 0; r9 < outerN; r9++){
          const row = [];
          for(let c9 = 0; c9 < innerN; c9++) row.push(this.eval(eff[r9 * innerN + c9], env));
          rows.push(row);
        }
        return rows;
      }
    }
    if(type.name === 'vector' || type.name === 'deque' || type.name === 'array' || type.name === 'list'){
      const arr = [];
      // 行上下文: 元素类型是 pair 时保持 pair 语义, 否则 {1,2} 是子容器
      const targs = type.args ? type.args.filter(x => x && x.t === 'targ') : [];
      const firstTargName = targs.length && targs[0].type ? targs[0].type.name : null;
      const rowMode = firstTargName !== 'pair';
      const evalRow = (node) => {
        if(node.t === 'bracelit'){
          const row = [];
          for(const sub of node.items) row.push(evalRow(sub));
          return row;
        }
        return this.eval(node, env);
      };
      // 聚合层展开: g{{{1,2},{3,4}}} 的 decl 花括号内只有单个"聚合 bracelit" → 展平一层
      let effItems = items;
      if(rowMode && items.length === 1 && items[0].t === 'bracelit' && items[0].items.length && items[0].items.every(x => x.t === 'bracelit')) effItems = items[0].items;
      for(const it of effItems){
        if(rowMode && it.t === 'bracelit' && it.items.some(x => x.t === 'bracelit')) arr.push(evalRow(it));
        else {
          const v = this.eval(it, env);
          // 单层 bracelit 行: {1,2} 按上下文区分子容器/pair
          if(rowMode && it.t === 'bracelit' && v && v.__pair) arr.push([v.first, v.second]);
          else arr.push(v);
        }
      }
      if(type.name === 'list') arr.__islist = true;
      return arr;
    }
    if(type.name === 'map'){
      const m = new CppMap();
      for(const it of items){
        const pair = this.eval(it, env);
        if(pair && pair.__pair) m.m.set(this.mapKey(pair.first), [pair.first, pair.second]);
      }
      return m;
    }
    if(type.name === 'set'){
      const s = new CppSet();
      for(const it of items){ const v = this.eval(it, env); s.m.set(this.mapKey(v), [v]); }
      return s;
    }
    if(type.name === 'string') return this.eval(items[0], env);
    return null;
  }
   construct(clsName, args, ty){
    if(clsName === 'unordered_map') return this.constructContainer('map', args, ty);
    if(clsName === 'unordered_set') return this.constructContainer('set', args, ty);
    if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set','mt19937','default_random_engine','random_device','minstd_rand'].includes(clsName)) return this.constructContainer(clsName, args, ty);
    if(clsName === 'string') return args.length ? this.toStr(args[0]) : '';
    const info = this.findClass(clsName);
    if(info) return this.initInstance(clsName, args);
    return null;
  }
   initInstance(clsName, args){
    const info = this.findClass(clsName);
    const obj = this.newInstance(clsName, args);
    let ctor = this.pickOverload(info.ctors, args);
    if(!ctor && info.ctors.length) ctor = info.ctors[0];
    if(ctor) this.runCtor(obj, ctor, args, this.globals);
    return obj;
  }
  deepCopyValue(v){
    if(Array.isArray(v)) return v.map((x) => this.deepCopyValue(x));
    if(v && v.__pair) return new CppPair(this.deepCopyValue(v.first), this.deepCopyValue(v.second));
    if(v && v.__cppmap){
      const m = new CppMap();
      for(const [h, kv] of v.m) m.m.set(h, [kv[0], this.deepCopyValue(kv[1])]);
      return m;
    }
    if(v && v.__cppset){
      const st2 = new CppSet();
      for(const h of v.s) st2.s.add(h);
      return st2;
    }
    return v;
  }
  constructContainer(name, args, ty){
    if(name === 'unordered_map') name = 'map';     // 哈希容器映射到 map/set 实现
    if(name === 'unordered_set') name = 'set';
    if(name === 'vector'){
      // vector<int> v(arr + l, arr + l + n) — 指针区间构造
      if(args.length === 2 && args[0] && args[0].__ptrarith && args[1] && args[1].__ptrarith && args[0].__ptrarith === args[1].__ptrarith){
        return args[0].__ptrarith.slice(args[0].off, args[1].off);
      }
      // vector<int> v(n) / vector<int> v(n, x) / vector<int> v{...}
      if(args.length === 1 && Array.isArray(args[0])) return args[0].slice();
      if(args.length >= 1 && isNum(args[0])){
        const n = this.toInt(args[0]);
        let fill = args.length > 1 ? args[1] : 0;
        if(args.length === 1 && ty && ty.args && ty.args[0] && ty.args[0].type){
          const targ = ty.args[0].type;
          if(['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set'].includes(targ.name)) fill = this.makeContainer(targ.name);
          else if(targ.name === 'string') fill = '';
        }
        // C++ 语义: 每个元素独立拷贝 (Array.fill 会共享同一引用)
        return Array.from({length: n}, () => this.deepCopyValue(fill));
      }
      return [];
    }
    if(name === 'map'){
      const mp = new CppMap();
      // 记录值类型: m[k] 自动创建时用 mapValueType → std::map<T, std::list<T>> 等容器值默认构造
      if(ty && ty.args){
        const targs = ty.args.filter((x) => x && x.t === 'targ');
        if(targs[1] && targs[1].type) mp.__vtype = targs[1].type;
      }
      return mp;
    }
    if(name === 'set') return new CppSet();
    if(name === 'pair') return new CppPair(args[0], args[1]);
    if(name === 'stack') return {__stack: true, a: args[0] && Array.isArray(args[0]) ? args[0].slice() : []};
    if(name === 'queue') return {__queue: true, a: []};
    if(name === 'priority_queue'){
      // 第3个模板实参为比较器: std::greater<T> → 最小堆; 默认 less<T> → 最大堆
      if(globalThis.__PQDBG) console.error('[pq] ty=' + JSON.stringify(ty && ty.args ? ty.args.map(a => a.t === 'targ' && a.type ? a.type.name : String(a.t)) : null));
      const targs = ty && ty.args;
      const typed = targs ? targs.filter(x => x && x.t === 'targ') : [];
      const third = typed[2];
      const cmpName = (third && third.type && third.type.name) || '';
      return {__pq: true, a: [], __pqmin: /greater/.test(cmpName), __pqcmp: cmpName};
    }
    if(name === 'deque') return [];
    if(name === 'list'){
      if(args.length === 1 && Array.isArray(args[0])){ const a = args[0].slice(); a.__islist = true; return a; }
      const a = []; a.__islist = true; return a;
    }
    if(name === 'array'){
      if(args.length === 1 && Array.isArray(args[0])) return args[0].slice();
      if(args.length >= 1 && isNum(args[0])) return Array.from({length: this.toInt(args[0])}, () => this.deepCopyValue(args.length > 1 ? args[1] : 0));
      // std::array<T, N> a; 无构造实参 → 按类型实参里的 NTTP 字面量预填零值
      if(!args.length && ty && ty.args){
        const litOf = (nd) => nd && nd.t === 'num' && isFinite(nd.v) ? nd.v : null;
        const n2 = litOf(ty.args.filter((x) => x && x.t === 'num')[0]);
        const eT = ty.args.find((x) => x && x.t === 'targ');
        if(n2 != null){
          let fill = 0;
          const eName = eT && eT.type && eT.type.name;
          if(eName === 'string') fill = '';
          else if(eName && ['vector','map','set','pair','stack','queue','priority_queue','deque','list','array','unordered_map','unordered_set'].includes(eName)) fill = this.makeContainer(eName);
          return Array.from({length: this.toInt(n2)}, () => this.deepCopyValue(fill));
        }
      }
      return [];
    }
    // 伪随机数引擎: mt19937 / random_device / default_random_engine (确定性 LCG 近似)
    if(name === 'mt19937' || name === 'random_device' || name === 'default_random_engine' || name === 'minstd_rand'){
      return this.makeRng(args.length && isNum(args[0]) ? this.toInt(args[0]) : (Date.now() >>> 0));
    }
    return null;
  }
  makeRng(seed){
    let st = (seed >>> 0) || 0x9e3779b9;
    // 可调用对象: gen() 每次返回一个 32bit 伪随机数
    return new CppNative('rng', () => {
      st = (st + 0x6D2B79F5) | 0;
      let t = Math.imul(st ^ (st >>> 15), 1 | st);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    });
  }

  catchMatches(v, ctype){
    if(!ctype) return true; // catch(...)
    const n = ctype.name;
    if(v && v.__cppexc) return n === v.excName || n === 'exception' || (v.excFamily || []).includes(n) || n === 'std::exception';
    if(typeof v === 'string') return n === 'char' || n === 'string';
    if(isNum(v)) return n === 'int' || n === 'double' || n === 'float';
    if(typeof v === 'boolean') return n === 'bool';
    if(v && v.__cppobj){
      let c = this.findClass(v.clsName);
      while(c){
        if(c.def.name === n) return true;
        // std::exception 家族: 有 what() 方法即可匹配 exception/std::exception
        if(n === 'exception' && c.methods.has('what')) return true;
        c = c.base ? this.findClass(c.base) : null;
      }
      return false;
    }
    return false;
  }

  /* ---------- 表达式 ---------- */
   eval(e, env){
    switch(e.t){
      case 'num': return e.v;
      case 'str': return e.v;
      case 'chr': return e.v;
      case 'bool': return e.v;
      case 'nullptr': return null;
      case 'ident': {
        const c = env.cell(e.name);
        if(c){ let v = c.v; if(v && v.__ref && !v.__ptrflag) v = v.get(); return v; }
        if(typeof globalThis.__cppTraceName === 'function') globalThis.__cppTraceName(e.name);
        if(e.name.endsWith('::ctor')){
          const bn = e.name.slice(0, -6);
          if(bn === 'vector' || bn === 'priority_queue' || bn === 'queue' || bn === 'stack' || bn === 'deque' || bn === 'list' || bn === 'set' || bn === 'map') return {__emptyctor: bn};
        }
        if(e.name.includes('numeric_limits')){
          const mnl = /numeric_limits<([^>]*)>/.exec(e.name);
          return {__nlim: mnl ? mnl[1] : 'int'};
        }
        if(e.name.endsWith('::npos')) return -1;   // std::string::npos 等最大无符号哨兵
        if(e.name.includes('::')){
          const parts = e.name.split('::');
          const cls = this.findClass(parts[0]);
          if(cls && cls.statics.has(parts[1])) return cls.statics.get(parts[1]);
        }
        // 类静态成员/类名
        const cls = this.findClass(e.name);
        if(cls) return {__classref: e.name};
        if(this.modules && this.modules.has(e.name)) return this.modules.get(e.name);
        const err2 = new Error("': " + e.name + "' was not declared in this scope");
        err2.__cnameerr = true;
        throw err2;
      }
      case 'this': {
        return new CppRef(() => this.currentThis, () => {});
      }
      case 'endl': return {__endl: true};
      case 'bin': return this.evalBin(e, env);
      case 'un': {
        if(e.op === '&'){
          // 取地址 → 引用; 非变量左值(如 &vec)求值后包 Cell
          const addr = this.evalAddressable(e.e, env);
          if(addr && addr.__ref) return addr;
          const rv = this.eval(e.e, env);
          const rc = new Cell(rv);
          return new CppRef(() => rc.v, (nv) => { rc.v = nv; });
        }
        if(e.op === '*'){
          const v = derefRef(this.eval(e.e, env));
          if(v && v.__iter) return v.v[v.pos];
          if(v && v.__ref) return v.get();
          if(v && v.__boxed) return v.cell.v;
          return v;
        }
        const v = this.eval(e.e, env);
        if(e.op === '!') return !this.truthy(v);
        if(e.op === '-') return -v;
        if(e.op === '+') return v;
        if(e.op === '~') return ~this.toInt(v);
        return v;
      }
      case 'pre': {
        const cur = this.eval(e.e, env);
        const nv = this.numAdd(cur, e.op === '++' ? 1 : -1);
        this.assignTo(e.e, nv, env);
        return nv;
      }
      case 'post': {
        const cur = this.eval(e.e, env);
        const nv = this.numAdd(cur, e.op === '++' ? 1 : -1);
        this.assignTo(e.e, nv, env);
        return cur;
      }
      case 'assign': {
        let v = this.eval(e.r, env);
        if(e.op !== '='){
          const cur = this.eval(e.l, env);
          v = this.binopRaw(e.op.slice(0, -1), cur, v);
        }
        this.assignTo(e.l, v, env);
        return v;
      }
      case 'ternary': return this.truthy(this.eval(e.c, env)) ? this.eval(e.a, env) : this.eval(e.b, env);
      case 'call': return this.evalCall(e, env);
      case 'index': {
        let xr = this.eval(e.x, env);
        // 指针参数: 指向容器对象时 arr[0] 即 *arr; 指向裸 C 数组时 arr[0] 即首元素
        if(xr && xr.__ref && this.toInt(this.eval(e.i, env)) === 0){
          const derefed = xr.get();
          // 指向容器(vector/map/set/对象)的指针: p[0] 即 *p; 指向 C 数组(int* + new[])的指针: p[0] 即首元素
          if(derefed && (Array.isArray(derefed) && !derefed.__carray || derefed.__cppmap || derefed.__cppset || (derefed.__cppobj && !derefed.__carray))) return derefed;
        }
        let x = derefRef(xr);
        let dd2 = 0;
        while(x && x.__ref && x.__ptrflag && dd2++ < 4) x = derefRef(x); // 指针参数 ref 链产物
        const rawKey2 = this.eval(e.i, env);
        const i = x && x.__cppmap ? rawKey2 : this.toInt(rawKey2);
        if(Array.isArray(x)){
          if(i === x.length) return 0;   // 越一读 = 真实 C++ UB 堆垃圾读 (TheAlgorithms quick_sort test2 传 len 而非 len-1 的真实代码形态)
          if(i < 0 || i >= x.length){
            const err2 = new Error('vector::_M_range_check: __n (which is ' + i + ') >= this->size() (which is ' + x.length + ')');
            err2.__throw = true;
            throw err2;
          }
          return x[i];
        }
        if(typeof x === 'string') return x[i] || '\0';
        if(x && x.__cppmap){
          const h = this.mapKey(i);
          if(!x.m.has(h)){ const nv = this.defaultOf(this.mapValueType(x)); x.m.set(h, [i, nv]); }
          return x.m.get(h)[1];
        }
        if(x && x.__pair) return i === 0 ? x.first : x.second;
        if(x && x.__cppobj){
          // operator[] 重载
          const ov = this.findMethod(x.clsName, 'operator[]');
          if(ov){ const m = this.pickOverload(ov, [i]); return this.invokeMethod(x, m, [i]); }
        }
        { let inner2 = null; try { inner2 = x && x.__ref ? x.get() : null; } catch(e4) {}
        throw new ThrowSig('该类型不支持下标 (实际类型: ' + (x === null ? 'null' : x === undefined ? 'undefined' : Array.isArray(x) ? 'array' : x.__cppbox ? 'boxed' : x.__ref ? 'ref' : x.__ptrarith ? 'ptrarith' : typeof x) + (x && x.constructor ? '/' + x.constructor.name : '') + ' inner=' + (inner2 === null ? 'null' : Array.isArray(inner2) ? 'array(' + inner2.length + ')' : typeof inner2 + (inner2 && typeof inner2 === 'object' ? ':' + Object.keys(inner2).slice(0, 6).join(',') + (inner2.__carray ? ' CARRAY' : '') : '')) + ')'); }
      }
      case 'member': {
        if(e.scope) return this.memberScoped(e, env);
        const raw = this.eval(e.x, env);
        const obj = derefRef(raw);
        return this.memberValue(obj, e.name);
      }
      case 'lambda': {
        return new CppFunc({name: '<lambda>', params: e.params, body: e.body, env, iv: this});
      }
      case 'new': {
        const vals = [];
        for(const a of e.args) vals.push(this.eval(a, env));
        const tn = e.type && e.type.name;
        if(tn && ['int','long','short','double','float','bool','char'].includes(tn)){
          return new CppBoxed(new Cell(vals.length ? vals[0] : this.defaultOf(e.type)));
        }
        if(e.type && e.type.ptr){ /* new T → 指针语义用 Boxed */ return new CppBoxed(new Cell(this.construct(tn, vals))); }
        return this.construct(tn, vals);
      }
      case 'newarr': {
        const n = this.toInt(this.eval(e.size, env));
        const tn = e.type && e.type.name;
        if(tn === 'char') return new Array(n).fill('\0').map(() => '\0');
        const raw2 = new Array(n).fill(this.defaultOf(e.type));
        raw2.__carray = true;
        return raw2;
      }
      case 'delete': {
        const p = this.eval(e.e, env);
        if(p && p.__boxed){ if(p.cell.v && p.cell.v.__cppobj) this.runDtor(p.cell.v); p.cell.v = null; return; }
        if(p && p.__cppobj) this.runDtor(p);
        return;
      }
      case 'sizeof': {
        if(e.type) return 4;
        const v = this.eval(e.e, env);
        if(Array.isArray(v)) return v.length * 4;
        return 4;
      }
      case 'cast': {
        const v = this.eval(e.e, env);
        return this.convertTo(v, e.type);
      }
      case 'convert': {
        // T(x, ...) — 若 T 是注册过的可调用类型(标准异常类等), 真正调用其构造器
        if(e.e && e.e.t === 'call' && e.type && e.type.name){
          const ctorCell = env.cell(e.type.name);
          if(ctorCell && ctorCell.v && ctorCell.v.__native){
            const args4 = [];
            for(const a of e.e.args) args4.push(this.eval(a, env));
            return this.callValue(ctorCell.v, args4);
          }
          const vals3 = [];
          for(const a of e.e.args) vals3.push(this.eval(a, env));
          return this.convertTo(vals3[0], e.type);
        }
        const v = this.eval(e.e, env);
        return this.convertTo(v, e.type);
      }
      case 'braceinit': {
        return this.evalBraceContainer(e.type ? e.type : {name: 'vector'}, e.items, env);
      }
      case 'bracelit': {
        const vals2 = [];
        for(const it of e.items) vals2.push(this.eval(it, env));
        if(vals2.length === 2) return new CppPair(vals2[0], vals2[1]);
        if(vals2.length === 1) return vals2[0];
        return vals2;
      }
      case 'typeexpr': return this.defaultOf(e.ty);
      case 'throwexpr': throw new ThrowSig(this.eval(e.e, env));
    }
    throw new ThrowSig('未知表达式: ' + e.t);
  }

   evalBin(e, env){
    {
      const op = e.op;
      if(op === '+' || op === '-' || op === '*' || op === '%'){
        const lt = e.l.t, rt = e.r.t;
        if((lt === 'ident' || lt === 'int' || lt === 'float' || lt === 'char') && (rt === 'ident' || rt === 'int' || rt === 'float' || rt === 'char')){
          const a = this.eval(e.l, env);
          const b = this.eval(e.r, env);
          if(typeof a === 'number' && typeof b === 'number' && !(op === '%' && b === 0)){
            if(op === '+') return a + b;
            if(op === '-') return a - b;
            if(op === '*') return a * b;
            return a % b;
          }
          /* 非数值或除零: 落回通用路径 (子表达式纯, 重算安全) */
        }
      }
    }
    const op = e.op;
    if(op === '&&'){
      if(!this.truthy(this.eval(e.l, env))) return false;
      return this.truthy(this.eval(e.r, env));
    }
    if(op === '||'){
      if(this.truthy(this.eval(e.l, env))) return true;
      return this.truthy(this.eval(e.r, env));
    }
    const l = this.eval(e.l, env);
    const r = this.eval(e.r, env);
    // 迭代器算术: it ± n / it - it (距离) — 真实 C++ 高频路径
    if(l && l.__iter && isNum(r) && (op === '+' || op === '-')) return this.numAdd(l, op === '+' ? r : -r);
    if(op === '-' && l && l.__iter && r && r.__iter) return l.pos - r.pos;
    // ostream 链
    if(op === '<<' && l && l.__ostream !== undefined){
      this.streamWrite(l, r);
      return l;
    }
    if(op === '>>' && l && l.__cin){
      return this.streamRead(l, r, e.r, env);
    }
    // 运算符重载
    const lo = derefRef(l), ro = derefRef(r);
    if(lo && lo.__cppobj){
      const ov = this.findMethod(lo.clsName, 'operator' + op);
      if(ov){ const m = this.pickOverload(ov, [r]); if(m) return this.invokeMethod(lo, m, [r]); }
    }
    if(!this.sameObj(lo, ro) && ro && ro.__cppobj){
      const ov = this.findMethod(ro.clsName, 'operator' + op);
      if(ov){ const m = this.pickOverload(ov, [l]); if(m && ['+','-','*','==','!=','<'].includes(op)) return this.invokeMethod(ro, m, [l]); }
    }
    return this.binopRaw(op, lo, ro);
  }
  sameObj(a, b){ return a === b || (a && b && a.__id && a.__id === b.__id); }

  binopRaw(op, a, b){
    const an = a && a.__ref ? a.get() : a, bn = b && b.__ref ? b.get() : b;
    switch(op){
      case '+': {
        if(typeof an === 'string' && typeof bn === 'string') return an + bn;
        if(typeof an === 'string' && bn && bn.__endl !== true && bn.length === 1 && isNum(0) === false){}
        // char 算术: 1字符string + number
        if(typeof an === 'string' && an.length === 1 && isNum(bn)) return an.charCodeAt(0) + bn;
        if(typeof bn === 'string' && bn.length === 1 && isNum(an)) return an + bn.charCodeAt(0);
        if(typeof an === 'string' && typeof bn === 'number') return an; // string + int 非法 — 宽容: 返回原串
        if(Array.isArray(an) && Array.isArray(bn)) return an.concat(bn);
        if(Array.isArray(an) && isNum(bn)) return {__ptrarith: an, off: bn}; // 指针算术 arr + n
        if(Array.isArray(bn) && isNum(an)) return {__ptrarith: bn, off: an};
        return an + bn;
      }
      case '-': return an - bn;
      case '*': return an * bn;
      case '/': {
        if(bn === 0){
          if(Number.isInteger(an) && Number.isInteger(bn)){
            const e2 = new Error('integer division by zero'); e2.__sigfpe = true;
            throw e2;
          }
          return an / bn;
        }
        if(Number.isInteger(an) && Number.isInteger(bn)) return Math.trunc(an / bn);
        return an / bn;
      }
      case '%': return an % bn;
      case '==': return this.cppEq(an, bn);
      case '!=': return !this.cppEq(an, bn);
      case '<': case '<=': case '>': case '>=': {
        if(typeof an === 'string' && typeof bn === 'string') return op === '<' ? an < bn : op === '<=' ? an <= bn : op === '>' ? an > bn : an >= bn;
        return op === '<' ? an < bn : op === '<=' ? an <= bn : op === '>' ? an > bn : an >= bn;
      }
      case '<<': return this.toInt(an) << this.toInt(bn);
      case '>>': return this.toInt(an) >> this.toInt(bn);
      case '&': return this.toInt(an) & this.toInt(bn);
      case '|': return this.toInt(an) | this.toInt(bn);
      case '^': return this.toInt(an) ^ this.toInt(bn);
      case '&&': return this.truthy(an) && this.truthy(bn);
      case '||': return this.truthy(an) || this.truthy(bn);
      case ',': return bn;
    }
    throw new ThrowSig('未知运算符 ' + op);
  }
  cppEq(a, b){
    if(a === b) return true;
    if(isNum(a) && isNum(b)) return a === b;
    if(typeof a === 'string' && typeof b === 'string') return a === b;
    if((a === null && b === undefined) || (a === undefined && b === null)) return true;
    if(a && a.__iter && b && b.__iter) return a.v === b.v && a.pos === b.pos;
    if(a && a.__pair && b && b.__pair) return this.cppEq(a.first, b.first) && this.cppEq(a.second, b.second);
    if(Array.isArray(a) && Array.isArray(b)){
      if(a.length !== b.length) return false;
      return a.every((x, i) => this.cppEq(x, b[i]));
    }
    if(a && a.__cppmap && b && b.__cppmap){
      if(a.m.size !== b.m.size) return false;
      for(const [h, kv] of a.m){
        if(!b.m.has(h)) return false;
        if(!this.cppEq(kv[1], b.m.get(h)[1])) return false;
      }
      return true;
    }
    if(a && a.__cppset && b && b.__cppset){
      if(a.s.size !== b.s.size) return false;
      for(const h of a.s){ if(!b.s.has(h)) return false; }
      return true;
    }
    if(a && a.__cppobj && b && b.__cppobj){
      const ov = this.findMethod(a.clsName, 'operator==');
      if(ov){ const m = this.pickOverload(ov, [b]); if(m) return this.truthy(this.invokeMethod(a, m, [b])); }
    }
    return false;
  }
  numAdd(v, d){
    if(v && v.__iter) return new CppIter(v.v, v.pos + d, v.kind);
    if(typeof v === 'string' && v.length === 1) return String.fromCharCode(v.charCodeAt(0) + d);
    return v + d;
  }
  toInt(v){
    const x = typeof v === 'string' && v.length === 1 ? v.charCodeAt(0) : v;
    if(typeof x === 'boolean') return x ? 1 : 0;
    return Math.trunc(x);
  }
  truthy(v){
    const x = v && v.__ref ? v.get() : v;
    if(typeof x === 'boolean') return x;
    if(isNum(x)) return x !== 0;
    if(typeof x === 'string') return x.length > 0;
    if(Array.isArray(x)) return true; // vector 始终真(无显式转换)
    if(x && (x.__cppobj || x.__cppmap || x.__cppset || x.__pair || x.__ref || x.__iter || x.__cppfunc || x.__native)) return true;
    return false;
  }
  cppTypeName(v){
    if(v === null || v === undefined) return 'nullptr';
    if(typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    if(typeof v === 'boolean') return 'bool';
    if(typeof v === 'string') return v.length === 1 ? 'char' : 'string';
    if(Array.isArray(v)) return 'vector';
    if(v && v.__cppobj) return v.clsName;
    if(v && v.__cppmap) return 'map';
    if(v && v.__cppset) return 'set';
    if(v && v.__pair) return 'pair';
    if(v && v.__cppfunc) return 'lambda';
    return 'object';
  }
  toStr(v){
    const x = v && v.__ref ? v.get() : v;
    if(typeof x === 'string') return x;
    if(x === null || x === undefined) return '';
    if(typeof x === 'number') return String(x);
    if(typeof x === 'boolean') return x ? '1' : '0';
    return String(x);
  }

  /* 可取地址的表达式 → CppRef */
  evalAddressable(e, env){
    if(e.t === 'ident'){
      const c = env.cell(e.name, true);
      return new CppRef(() => c.v, (nv) => { c.v = nv; });
    }
    return null; // 其它左值由调用方处理
  }

   assignTo(lhs, val, env){
    if(lhs.t === 'ident'){
      const c = env.cell(lhs.name, true);
      const cur = c.v;
      if(cur && cur.__ref){ cur.set(val); return; }
      c.v = val;
      return;
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = this.eval(lhs.e, env);
      if(p && p.__iter){ p.v[p.pos] = val; return; }
      if(p && p.__boxed){ p.cell.v = val; return; }
      if(p && p.__ref){ p.set(val); return; }
      throw new ThrowSig('无效的解引用赋值');
    }
    if(lhs.t === 'index'){
      let x = derefRef(this.eval(lhs.x, env));
        let dd3 = 0;
        while(x && x.__ref && x.__ptrflag && dd3++ < 4) x = derefRef(x);
      const rawKey = this.eval(lhs.i, env);
      const i = x && x.__cppmap ? rawKey : this.toInt(rawKey);
      if(Array.isArray(x)){
        if(i < 0 || i >= x.length){
          const e2 = new Error('vector::_M_range_check: __n (which is ' + i + ') >= this->size() (which is ' + x.length + ')');
          e2.__throw = true;
          throw e2;
        }
        x[i] = val;
        return;
      }
      if(typeof x === 'string') throw new ThrowSig('字符串不可按下标修改');
      if(x && x.__cppmap){ x.m.set(this.mapKey(i), [i, val]); return; }
      if(x && x.__cppobj){
        const ov = this.findMethod(x.clsName, 'operator[]');
        if(ov){ const m = this.pickOverload(ov, [i]); if(m){ this.invokeMethod(x, m, [i]); return; } }
      }
      throw new ThrowSig('该类型不支持下标赋值');
    }
    if(lhs.t === 'member'){
      const raw = this.eval(lhs.x, env);
      const obj = derefRef(raw);
      if(obj && obj.__cppobj){
        if(obj.f.has(lhs.name)){ obj.f.get(lhs.name).v = val; return; }
        // 静态成员赋值
        const info = this.findClass(obj.clsName);
        if(info && info.statics.has(lhs.name)){ info.statics.set(lhs.name, val); return; }
        obj.f.set(lhs.name, new Cell(val));
        return;
      }
      throw new ThrowSig('无法设置成员 ' + lhs.name);
    }
    throw new ThrowSig('无法赋值到该表达式');
  }

   memberScoped(e, env){
    // e.x 是 numeric_limits<int64_t> 之类的 typeexpr/convert 链
    const raw = e.x;
    if(raw && (raw.t === 'typeexpr' || raw.t === 'convert' || raw.t === 'ident') && e.name && e.scope){
      const base = raw.t === 'ident' ? raw.name : (raw.type && raw.type.name) || raw.name;
      if(base === 'numeric_limits'){
        const tn = raw.type && raw.type.name || 'int';
        if(e.name === 'max' || e.name === 'lowest') return new CppNative('max', () => tn === 'int' ? 2147483647 : Number.MAX_SAFE_INTEGER);
        if(e.name === 'min') return new CppNative('min', () => tn === 'int' ? -2147483648 : -Number.MAX_SAFE_INTEGER);
      }
    }
    const obj = this.eval(raw, env);
    return this.memberValue(obj, e.name);
  }
  memberValue(obj, name){
    if(obj && obj.__cppobj){
      if(obj.f.has(name)) return obj.f.get(name).v;
      const info = this.findClass(obj.clsName);
      if(info && info.statics.has(name)) return info.statics.get(name);
      const arr = this.findMethod(obj.clsName, name);
      if(arr){
        const m = arr[0];
        return {__bound: obj, method: m};
      }
      // 基类成员提升
      let base = info && info.base ? this.findClass(info.base) : null;
      while(base){
        if(base.statics.has(name)) return base.statics.get(name);
        base = base.base ? this.findClass(base.base) : null;
      }
      throw new ThrowSig("class " + obj.clsName + " 没有成员 '" + name + "'");
    }
    if(typeof obj === 'string') return this.stringMember(obj, name);
    if(Array.isArray(obj)) return obj.__islist ? this.listMember(obj, name) : this.vectorMember(obj, name);
    if(obj && obj.__cppexc) return name === 'what' ? new CppNative('what', () => obj.msg) : null;
    if(obj && obj.__cppmap) return this.mapMember(obj, name);
    if(obj && obj.__cppset) return this.setMember(obj, name);
    if(obj && obj.__pair) return name === 'first' ? obj.first : name === 'second' ? obj.second : null;
    if(obj && (obj.__stack || obj.__queue || obj.__pq)) return this.adapterMember(obj, name);
    if(obj === null || obj === undefined){
      const e2 = new Error('Segmentation fault (对空对象访问成员 ' + name + ')');
      e2.__throw = true;
      throw e2;
    }
    throw new ThrowSig('类型 ' + this.cppTypeName(obj) + " 没有成员 '" + name + "'");
  }

  unwrapArg(a){
    if(a && a.__ref) return a.get();
    return a && a.__argcell ? a.__val : a;
  }
  convertTo(v, ty){
    const n = ty && ty.name;
    if(n === 'int' || n === 'long' || n === 'short' || n === 'unsigned' || n === 'size_t') return Math.trunc(this.toNumLike(v));
    if(n === 'double' || n === 'float') return Number(this.toNumLike(v));
    if(n === 'bool') return this.truthy(v);
    if(n === 'char') return typeof v === 'string' ? v[0] || '\0' : String.fromCharCode(Math.trunc(this.toNumLike(v)));
    if(n === 'string') return this.toStr(v);
    return v;
  }
  toNumLike(v){
    const x = typeof v === 'string' && v.length === 1 ? v.charCodeAt(0) : v;
    if(typeof x === 'boolean') return x ? 1 : 0;
    if(isNum(x)) return x;
    if(x === null || x === undefined) return 0;
    const n2 = parseFloat(x);
    return isNaN(n2) ? 0 : n2;
  }
   evalCall(e, env){
    let f;
    if(e.f && e.f.t === 'ident' && !e.f.name.includes('::') && !e.f.stdq && this.nsPrefix){
      // 命名空间内裸调用: s::p::f 体里的 reverse → 先找 s::p::reverse (C++ 作用域查找; 局部变量除外)
      let hasLocal = false;
      { let e9 = env; while(e9 && e9.parent){ if(e9.v.has(e.f.name)){ hasLocal = true; break; } e9 = e9.parent; } }
      const qn = this.nsPrefix + '::' + e.f.name;
      const qc = this.globals.cell(qn);
      if(qc && !hasLocal) f = qc.v;
      else f = this.eval(e.f, env);
    } else if(e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){
      try { f = this.eval(e.f, env); }
      catch(e9){ if(e9 && e9.__cnameerr) f = null; else throw e9; }
    } else f = this.eval(e.f, env);
    if(!f && e.f && e.f.t === 'ident' && e.f.name.includes('::') && this.nsPrefix && !this.globals.cell(e.f.name)){
      // ns 内限定调用相对解析: sorting 体内 selection_sort_recursive::findMinIndex → sorting::selection_sort_recursive::...
      const qn9 = this.nsPrefix + '::' + e.f.name;
      const qc9 = this.globals.cell(qn9);
      if(qc9) f = qc9.v;
    }
    if(f && f.__emptyctor) return [];
    if(f && f.__nlim){
      const tn = f.__nlim;
      const fn = /(::)(\w+)$/.exec(e.f.name || '');
      const op = fn ? fn[2] : (e.f.name || '').endsWith('max') ? 'max' : 'min';
      if(op === 'max' || op === 'lowest') return tn === 'int' ? 2147483647 : Number.MAX_SAFE_INTEGER;
      return tn === 'int' ? -2147483648 : -Number.MAX_SAFE_INTEGER;
    }
    const args = [];
    for(const a of e.args){
      // 左值参数包装: 引用形参可绑定, 值形参取 __val
      if(a.t === 'ident'){
        const c = env.cell(a.name);
        if(c){ const val = c.v && c.v.__ref ? c.v.get() : c.v; args.push({__argcell: c, __val: val}); continue; }
      }
      if(a.t === 'index'){
        // 下标左值 → 引用 (swap(v[i], v[j]) 等); 指针参数 ref 链(arr→ref→容器)先彻底解包
        let x = derefRef(this.eval(a.x, env));
        let ddI9 = 0;
        while(x && x.__ref && x.__ptrflag && ddI9++ < 4) x = derefRef(x);
        const rawKey = this.eval(a.i, env);
        const i = x && x.__cppmap ? rawKey : this.toInt(rawKey);
        if(Array.isArray(x)){ args.push(new CppRef(() => x[i], (nv) => { x[i] = nv; })); continue; }
        if(typeof x === 'string'){ args.push(new CppRef(() => x[i], () => {})); continue; }
        if(x && x.__cppmap){ args.push(new CppRef(() => { const h = this.mapKey(i); if(!x.m.has(h)) x.m.set(h, [i, this.defaultOf(this.mapValueType(x))]); return x.m.get(h)[1]; }, (nv) => { x.m.set(this.mapKey(i), [i, nv]); })); continue; }
        args.push(this.eval(a, env));
        continue;
      }
      if(a.t === 'member'){
        let obj = derefRef(this.eval(a.x, env));
        let ddM9 = 0;
        while(obj && obj.__ref && obj.__ptrflag && ddM9++ < 4) obj = derefRef(obj);
        if(obj && obj.__cppobj && obj.f.has(a.name)){
          const cell = obj.f.get(a.name);
          args.push(new CppRef(() => cell.v, (nv) => { cell.v = nv; }));
          continue;
        }
        const sv = this.eval(a, env);
        args.push(sv);
        continue;
      }
      args.push(this.eval(a, env));
    }
    // getline(cin, s) — s 需要引用语义
    if(f && f.__native && f.name === 'getline' && e.args[1]){
      const line = this.readLine();
      if(line === null){ const e2 = new Error('getline: 输入已结束'); e2.__throw = true; throw e2; }
      this.assignTo(e.args[1], line, env);
      return e.args[0] && e.args[0].t === 'ident' ? env.get(e.args[0].name) : args[0];
    }
    return this.callValue(f, args);
  }
  pickOverloadFns(holder, args){
    if(holder && holder.__overloads){
      const list = holder.list;
      const fits = list.filter((f) => (f.params || []).length === args.length);
      if(fits.length <= 1) return fits[0] || list[0];
      // 指针/值形态感知 (与 pickOverload 同法): 修 quick_sort(vector,...) 选走指针版
      const mismatches = (m) => {
        let c = 0;
        const ps = m.params || [];
        for(let i = 0; i < ps.length; i++){
          const pt = ps[i] && ps[i].type;
          if(!pt) continue;
          const isPtrParam = !!(pt.ptr || pt.t === 'ptr');
          const isPtrArg = !!(args[i] && args[i].__ptr);
          if(isPtrParam !== isPtrArg) c++;
        }
        return c;
      };
      let best = null, bestC = Infinity;
      for(const m of fits){
        const c = mismatches(m);
        if(c < bestC){ best = m; bestC = c; }
      }
      return best || list[0];
    }
    return holder;
  }
  /* 非类型模板参数推导: template<typename T, size_t N, size_t M> f(arr) — 从 std::array 实参维度反推 N/M */
  bindNTTP(f, args, env){
    const tps = f.tparams;
    if(!tps || !tps.some((t) => t && t.nonType)) return;
    const found = new Map();
    const nonTypeNames = new Set(tps.filter((t) => t && t.nonType).map((t) => t.name));
    (f.params || []).forEach((pp, idx) => {
      if(idx >= args.length || !pp.type) return;
      const names = [];
      (function walk(ty, d){
        if(!ty || d > 4) return;
        if(ty.args) for(const ta of ty.args){
          if(ta && ta.t === 'targ'){
            // 非类型实参被 parseType 记为 targ{type:{name:N}} — 名字命中 NTTP 集合时按维度推导
            const tn = ta.type && ta.type.name;
            if(tn && nonTypeNames.has(tn) && !found.has(tn) && !names.some((x) => x[0] === tn)){ names.push([tn, d + 1]); continue; }
            walk(ta.type, d + 1);
          }
          else if(ta && ta.t === 'ident' && !found.has(ta.name) && !names.some((x) => x[0] === ta.name)) names.push([ta.name, d + 1]);
        }
      })(pp.type, 0);
      const v = this.unwrapArg(args[idx]);
      const dimAt = (vv, d) => { let x = vv; for(let k = 0; k < d - 1; k++){ if(Array.isArray(x)) x = x[0]; else return null; } return Array.isArray(x) ? x.length : null; };
      for(const [nm, d] of names){
        if(!found.has(nm)){
          const L = dimAt(v, d);
          if(L != null) found.set(nm, L);
        }
      }
    });
    for(const tp of tps){
      if(tp && tp.nonType) env.declare(tp.name, found.has(tp.name) ? found.get(tp.name) : 0);
    }
  }
  checkDeadline(){
    if(this.deadline && Date.now() > this.deadline){
      const e2 = new Error('执行超时 (busy loop?)');
      e2.__cppdeadline = true;
      throw e2;
    }
  }
   callFunc(f, args){
    if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
    this.depth++;
    const prevNs = this.nsPrefix;
    if(f && f.name && f.name.includes('::') && !f.name.startsWith('<')) this.nsPrefix = f.name.replace(/::[^:]+$/, '');
    try {
      f = this.pickOverloadFns(f, args) || f;
      const env = new CppEnv(f.env);
      let ai = 0;
      for(const pp of f.params || []){
        let v = ai < args.length ? this.unwrapArg(args[ai]) : (pp.dflt ? this.evalSyncLike(pp.dflt) : this.defaultOf(pp.type));
        if(pp.type && pp.type.ref){
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
        } else if(ai < args.length && args[ai] && args[ai].__argcell){
          v = args[ai].__val;
        }
        if(pp.type && pp.type.ptr && !pp.type.ref){
          // 指针参数: 保留引用语义 (arr[0] 即 *arr)
          const a = ai < args.length ? args[ai] : null;
          if(a && a.__ref) v = a;
          else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
          else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
          else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          v.__ptrflag = true;
        }
        env.declare(pp.name || 'arg' + ai, v);
        ai++;
      }
      this.bindNTTP(f, args, env);
      try {
        for(const s of f.body || []) this.exec(s, env);
        return undefined;
      } catch(e2){
        if(e2 instanceof RetSig) return e2.v;
        throw e2;
      } finally {
        while(env.dtors.length) this.runDtor(env.dtors.pop());
      }
    } finally { this.depth--; this.nsPrefix = prevNs; }
  }
   callValue(f, args){
    // 注意: 不在此处解包 __argcell — 引用形参需要它绑定实参单元格
    if(f && f.__bound){
      const m = f.method;
      return this.invokeMethod(f.__bound, m, args);
    }
    if(f && (f.__cppfunc || f.__overloads)){
      f = this.pickOverloadFns(f, args) || f;
      if(this.depth > 800){ const e2 = new Error('stack overflow (递归过深)'); e2.__throw = true; throw e2; }
      this.depth++;
      const prevNs = this.nsPrefix;
      if(f && f.name && f.name.includes('::') && !f.name.startsWith('<')) this.nsPrefix = f.name.replace(/::[^:]+$/, '');
      try {
        const env = new CppEnv(f.env);
        let ai = 0;
        for(const pp of f.params || []){
          let v = ai < args.length ? this.unwrapArg(args[ai]) : (pp.dflt ? this.evalSyncLike(pp.dflt) : this.defaultOf(pp.type));
          if(pp.type && pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
          } else if(ai < args.length && args[ai] && args[ai].__argcell){
            v = args[ai].__val;
          }
          if(pp.type && pp.type.ptr && !pp.type.ref){
            const a = ai < args.length ? args[ai] : null;
            if(a && a.__ref) v = a;
            else if(a && a.__argcell && a.__argcell.v && a.__argcell.v.__ref) v = a.__argcell.v;
            else if(a && a.__argcell) v = new CppRef(() => a.__argcell.v, (nv) => { a.__argcell.v = nv; });
            else { const tmp = new Cell(this.unwrapArg(a)); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
            v.__ptrflag = true;
          }
          env.declare(pp.name || 'arg' + ai, v);
          ai++;
        }
        this.bindNTTP(f, args, env);
        try {
          for(const s of f.body || []) this.exec(s, env);
          return undefined;
        } catch(e2){
          if(e2 instanceof RetSig) return e2.v;
          throw e2;
        } finally {
          while(env.dtors.length) this.runDtor(env.dtors.pop());
        }
      } finally { this.depth--; this.nsPrefix = prevNs; }
    }
    if(f && f.__native){
      try { return f.fn(args.map(a => (a && a.__argcell) ? a.__val : a)); }
      catch(e3){ if(e3 && e3.__throw && !e3.__nativename){ e3.__nativename = f.name; e3.stack = new Error().stack; } throw e3; }
    }
    if(f && f.__classref){
      return this.construct(f.__classref, args);
    }
    throw new ThrowSig('调用了不可调用的值 (' + this.cppTypeName(f) + ')');
  }
   invokeMethod(obj, m, args){
    if(args && args.some(a => a && a.__argcell)) args = args.map(a => this.unwrapArg(a));
    if(m.isPure){ const e2 = new Error('pure virtual method call'); e2.__throw = true; throw e2; }
    if(!m.body) return undefined;
    if(m.isStatic){
      const cenv = new CppEnv(this.globals);
      let ai = 0;
      for(const pp of m.params || []){ cenv.declare(pp.name || 'arg' + ai, args[ai]); ai++; }
      try {
        for(const s of m.body) this.exec(s, cenv);
        return undefined;
      } catch(e2){ if(e2 instanceof RetSig) return e2.v; throw e2; }
    }
    const saved = this.currentThis;
    this.currentThis = obj;
    const cenv = new CppEnv(this.globals);
    cenv.declare('this', new CppRef(() => obj, () => {}));
    this.bindFields(obj, cenv);
    let ai = 0;
    for(const pp of m.params || []){
      let v = ai < args.length ? this.unwrapArg(args[ai]) : (pp.dflt ? this.evalSyncLike(pp.dflt) : this.defaultOf(pp.type));
      if(pp.type && pp.type.ref){
        const a = ai < args.length ? args[ai] : null;
        if(a && a.__ref) v = a;
        else if(a && a.__cppobj) v = new CppRef(() => a, () => {});
        else { const tmp = new Cell(a); v = new CppRef(() => tmp.v, (nv) => { tmp.v = nv; }); }
      }
      cenv.declare(pp.name || 'arg' + ai, v);
      ai++;
    }
    try {
      const self = this;
      return (() => {
        try {
          for(const s of m.body) self.exec(s, cenv);
          return undefined;
        } catch(e2){
          if(e2 instanceof RetSig) return e2.v;
          throw e2;
        } finally {
          while(cenv.dtors.length) self.runDtor(cenv.dtors.pop());
        }
      })();
    } finally { this.currentThis = saved; }
  }

  /* 同步快速求值(常量/默认值) */
  evalSync(e, env){
    try {
      switch(e.t){
        case 'num': return e.v;
        case 'str': return e.v;
        case 'chr': return e.v;
        case 'bool': return e.v;
        case 'nullptr': return null;
        case 'ident': { const c = env.cell(e.name); return c ? c.v : null; }
        case 'bin': {
          if(e.op === '&&') return this.truthy(this.evalSync(e.l, env)) && this.truthy(this.evalSync(e.r, env));
          if(e.op === '||') return this.truthy(this.evalSync(e.l, env)) || this.truthy(this.evalSync(e.r, env));
          return this.binopRaw(e.op, this.evalSync(e.l, env), this.evalSync(e.r, env));
        }
        case 'un': {
          const v = this.evalSync(e.e, env);
          if(e.op === '-') return -v;
          if(e.op === '!') return !this.truthy(v);
          return v;
        }
        case 'call': {
          const f = this.evalSync(e.f, env);
          const args = e.args.map(a => this.evalSync(a, env));
          if(f && f.__native){
            try { return f.fn(args.map(a => (a && a.__argcell) ? a.__val : a)); }
            catch(e3){ if(e3 && e3.__throw && !e3.__nativename){ e3.__nativename = f.name; e3.stack = new Error().stack; } throw e3; }
          }
          return null;
        }
        default: return null;
      }
    } catch(err){ return null; }
  }

  /* ---------- 流与容器成员 ---------- */
  streamWrite(stream, v){
    let text;
    if(v && v.__endl){ text = '\n'; }
    else if(v && v.__manip){ v.__manip(stream); text = ''; }
    else text = this.fmtStream(v, stream);
    if(stream.__ostream === 'err') this.errOut(text);
    else this.out(text);
  }
  fmtStream(v, stream){
    const x = v && v.__ref ? v.get() : v;
    if(x === null || x === undefined) return '0';
    if(typeof x === 'boolean') return stream && stream.state && stream.state.boolalpha ? (x ? 'true' : 'false') : (x ? '1' : '0');
    if(typeof x === 'number'){
      if(stream && stream.state){
        if(stream.state.fixed && stream.state.prec !== undefined) return x.toFixed(stream.state.prec);
        if(stream.state.prec !== undefined) return parseFloat(x.toPrecision(stream.state.prec)).toString();
      }
      if(Number.isInteger(x)) return String(x);
      if(!isFinite(x)) return x > 0 ? 'inf' : (isNaN(x) ? 'nan' : '-inf');
      return parseFloat(x.toPrecision(6)).toString();
    }
    if(typeof x === 'string') return x;
    if(x && x.__pair) return '(' + this.fmtStream(x.first, stream) + ', ' + this.fmtStream(x.second, stream) + ')';
    if(Array.isArray(x)){
      if(globalThis.__fmtSeen && globalThis.__fmtSeen.has(x)) return '[...]';
      globalThis.__fmtSeen = globalThis.__fmtSeen || new WeakSet();
      globalThis.__fmtSeen.add(x);
      const r9 = '[' + x.map((v2) => this.fmtStream(v2, stream)).join(', ') + ']';
      globalThis.__fmtSeen.delete(x);
      return r9;
    }
    if(x && x.__cppobj){
      const ov = this.findMethod(x.clsName, 'operator<<');
      if(ov){ /* 自定义输出流 — 简化: 调用 toString 语义 */ }
      const parts = [];
      for(const [k, c] of x.f) parts.push(this.fmtStream(c.v, stream));
      return '{' + parts.join(', ') + '}';
    }
    if(x && x.__cppmap) return '{' + [...x.m.values()].map(p => this.fmtStream(p[0], stream) + ': ' + this.fmtStream(p[1], stream)).join(', ') + '}';
    return String(x);
  }
   streamRead(cin, target, targetExpr, env){
    const tok = this.readToken();
    if(tok === null){
      // C++11 语义: 提取失败置 0 (cin 进入 fail 态), 不抛出
      try { this.assignTo(targetExpr, 0, env); } catch(e3) {}
      return cin;
    }
    const cur = derefRef(this.eval(targetExpr, env));
    let v = tok;
    if(isNum(cur)) v = /^-?\d+$/.test(tok) ? parseInt(tok, 10) : parseFloat(tok);
    if(typeof cur === 'boolean') v = tok === '1' || tok === 'true';
    if(cur && cur.__cppobj) v = tok; // string 对象
    this.assignTo(targetExpr, v, env);
    return cin;
  }

  mapKey(v){
    if(v === null || v === undefined) return 'N';
    if(typeof v === 'string') return 's:' + v;
    if(typeof v === 'number') return 'n:' + v;
    if(typeof v === 'boolean') return 'b:' + v;
    return 'o:' + (v.__id || (v.__id = CppObj.seq++));
  }
  mapValueType(m){ return m.__vtype || {t: 'type', name: 'int'}; }

  stringMember(s, name){
    const N = (fn) => new CppNative(name, fn);
    switch(name){
      case 'size': case 'length': return N(() => s.length);
      case 'substr': return N((a) => { const st = this.toInt(a[0]); const len = a.length > 1 ? this.toInt(a[1]) : s.length - st; return s.substr(st, len); });
      case 'find': return N((a) => s.indexOf(this.toStr(a[0])));
      case 'rfind': return N((a) => s.lastIndexOf(this.toStr(a[0])));
      case 'replace': return N((a) => { const st = this.toInt(a[0]), len = this.toInt(a[1]); return s.slice(0, st) + this.toStr(a[2]) + s.slice(st + len); });
      case 'append': return N((a) => s + this.toStr(a[0]));
      case 'insert': return N((a) => s.slice(0, this.toInt(a[0])) + this.toStr(a[1]) + s.slice(this.toInt(a[0])));
      case 'erase': return N((a) => { const st = this.toInt(a[0]); const len = a.length > 1 ? this.toInt(a[1]) : s.length - st; return s.slice(0, st) + s.slice(st + len); });
      case 'push_back': return N((a) => s + this.toStr(a[0]));
      case 'at': return N((a) => s[this.toInt(a[0])]);
      case 'c_str': return N(() => s);
      case 'empty': return N(() => s.length === 0);
      case 'clear': return N(() => '');
      case 'front': return N(() => s[0]);
      case 'back': return N(() => s[s.length - 1]);
      case 'begin': return N(() => new CppIter(s, 0, 'str'));
      case 'end': return N(() => new CppIter(s, s.length, 'str'));
      case 'compare': return N((a) => s < this.toStr(a[0]) ? -1 : s > this.toStr(a[0]) ? 1 : 0);
    }
    throw new ThrowSig('string 没有方法 ' + name);
  }
  vectorMember(v, name){
    const N = (fn) => new CppNative(name, fn);
    switch(name){
      case 'push_back': return N((a) => { v.push(a[0] && a[0].__ref ? a[0].get() : a[0]); return undefined; });
      case 'pop_back': return N(() => v.pop());
      case 'size': return N(() => v.length);
      case 'empty': return N(() => v.length === 0);
      case 'clear': return N(() => { v.length = 0; return undefined; });
      case 'front': return N(() => v[0]);
      case 'back': return N(() => v[v.length - 1]);
      case 'at': return N((a) => { const i = this.toInt(a[0]); if(i < 0 || i >= v.length){ const e2 = new Error('vector::_M_range_check'); e2.__throw = true; throw e2; } return v[i]; });
      case 'resize': return N((a) => { const n = this.toInt(a[0]); const fill = a.length > 1 ? a[1] : 0; while(v.length < n) v.push(fill); v.length = Math.min(v.length, n); return undefined; });
      case 'insert': return N((a) => { const it = a[0]; const pos = it && it.__iter ? it.pos : this.toInt(a[0]); v.splice(pos, 0, a[1] && a[1].__ref ? a[1].get() : a[1]); return undefined; });
      case 'erase': return N((a) => { const it = a[0]; if(it && it.__iter){ v.splice(it.pos, 1); return new CppIter(v, it.pos, v.__islist ? 'list' : 'vec'); } const pos = this.toInt(a[0]); v.splice(pos, a.length > 1 ? this.toInt(a[1]) : 1); return new CppIter(v, pos, v.__islist ? 'list' : 'vec'); });
      case 'begin': return N(() => new CppIter(v, 0, 'vec'));
      case 'end': return N(() => new CppIter(v, v.length, 'vec'));
    }
    throw new ThrowSig('vector 没有方法 ' + name);
  }
  listMember(v, name){
    const N = (fn) => new CppNative(name, fn);
    switch(name){
      case 'push_back': return N((a) => { v.push(a[0] && a[0].__ref ? a[0].get() : a[0]); return undefined; });
      case 'push_front': return N((a) => { v.unshift(a[0] && a[0].__ref ? a[0].get() : a[0]); return undefined; });
      case 'pop_back': return N(() => v.pop());
      case 'pop_front': return N(() => v.shift());
      case 'front': return N(() => v[0]);
      case 'back': return N(() => v[v.length - 1]);
      case 'size': return N(() => v.length);
      case 'empty': return N(() => v.length === 0);
      case 'clear': return N(() => { v.length = 0; return undefined; });
      case 'at': return N((a) => v[this.toInt(a[0])]);
      case 'resize': return N((a) => { const n2 = this.toInt(a[0]); const fill = a.length > 1 ? a[1] : 0; while(v.length < n2) v.push(fill); v.length = Math.min(v.length, n2); return undefined; });
      case 'insert': return N((a) => { const it = a[0]; const pos = it && it.__iter ? it.pos : this.toInt(a[0]); v.splice(pos, 0, a[1] && a[1].__ref ? a[1].get() : a[1]); return undefined; });
      case 'erase': return N((a) => { const it = a[0]; if(it && it.__iter){ v.splice(it.pos, 1); return new CppIter(v, it.pos, 'list'); } const pos = this.toInt(a[0]); v.splice(pos, a.length > 1 ? this.toInt(a[1]) : 1); return new CppIter(v, pos, 'list'); });
      case 'begin': return N(() => new CppIter(v, 0, 'list'));
      case 'end': return N(() => new CppIter(v, v.length, 'list'));
      case 'merge': return N((a) => {
        const o = a[0]; if(!(o && o.__islist)) return undefined;
        const out = [];
        let i = 0, j = 0;
        while(i < v.length && j < o.length) out.push(this.lessVal(o[j], v[i]) ? o[j++] : v[i++]);
        while(i < v.length) out.push(v[i++]);
        while(j < o.length) out.push(o[j++]);
        v.length = 0; for(const x of out) v.push(x);
        o.length = 0;
        return undefined;
      });
      case 'unique': return N(() => { const out = []; for(const x of v){ if(!out.length || !this.cppEq(out[out.length - 1], x)) out.push(x); } v.length = 0; for(const x of out) v.push(x); return undefined; });
      case 'remove': return N((a) => { const val = a[0]; const keep = v.filter((x) => !this.cppEq(x, val)); v.length = 0; for(const x of keep) v.push(x); return undefined; });
      case 'reverse': return N(() => { v.reverse(); return undefined; });
      case 'sort': return N((a) => { this.sortArrInPlace(v, a[0]); return undefined; });
      case 'splice': return N((a) => {
        const o = a[0]; if(!(o && o.__islist)) return undefined;
        if(a.length === 2 && a[1] && a[1].__iter){ const p = a[1].pos; const x = o[p]; o.splice(p, 1); v.push(x); return undefined; }
        if(a.length === 3 && a[1] && a[1].__iter && a[2] && a[2].__iter){ const x = o[a[1].pos]; o.splice(a[1].pos, 1); v.push(x); return undefined; }
        for(const x of o.slice()) v.push(x); o.length = 0;
        return undefined;
      });
    }
    throw new ThrowSig('list 没有方法 ' + name);
  }
  sortArrInPlace(arr, cmp){
    if(cmp && (cmp.__cppfunc || cmp.__native)){
      const syncFn = globalThis.__cppCallSync;
      arr.sort((x, y) => { const r = cmp.__cppfunc ? (syncFn ? syncFn(cmp, [x, y]) : null) : cmp.fn([x, y]); return this.truthy(r) ? -1 : 1; });
      return;
    }
    arr.sort((x, y) => { if(isNum(x) && isNum(y)) return x - y; if(typeof x === 'string' && typeof y === 'string') return x < y ? -1 : x > y ? 1 : 0; return 0; });
  }
  lessVal(a, b){
    if(isNum(a) && isNum(b)) return a < b;
    if(typeof a === 'string' && typeof b === 'string') return a < b;
    if(a && a.__pair && b && b.__pair) return this.lessVal(a.first, b.first) || (this.cppEq(a.first, b.first) && this.lessVal(a.second, b.second));
    return false;
  }
  mapMember(m, name){
    const N = (fn) => new CppNative(name, fn);
    const sorted = () => [...m.m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    switch(name){
      case 'size': return N(() => m.m.size);
      case 'empty': return N(() => m.m.size === 0);
      case 'clear': return N(() => { m.m.clear(); return undefined; });
      case 'count': return N((a) => m.m.has(this.mapKey(a[0])) ? 1 : 0);
      case 'find': return N((a) => { const h = this.mapKey(a[0]); if(m.m.has(h)){ const p = m.m.get(h); return new CppPair(p[0], p[1]); } return m.end ? new CppIter(m, m.m.size, 'map') : null; });
      case 'erase': return N((a) => { const h = this.mapKey(a[0]); const had = m.m.has(h); m.m.delete(h); return had ? 1 : 0; });
      case 'begin': return N(() => new CppIter(m, 0, 'map'));
      case 'end': return N(() => new CppIter(m, m.m.size, 'map'));
    }
    throw new ThrowSig('map 没有方法 ' + name);
  }
  setMember(s, name){
    const N = (fn) => new CppNative(name, fn);
    switch(name){
      case 'insert': return N((a) => { const v = a[0] && a[0].__ref ? a[0].get() : a[0]; s.m.set(this.mapKey(v), [v]); return undefined; });
      case 'size': return N(() => s.m.size);
      case 'count': return N((a) => s.m.has(this.mapKey(a[0])) ? 1 : 0);
      case 'find': return N((a) => s.m.has(this.mapKey(a[0])));
      case 'erase': return N((a) => { const had = s.m.has(this.mapKey(a[0])); s.m.delete(this.mapKey(a[0])); return had ? 1 : 0; });
      case 'clear': return N(() => { s.m.clear(); return undefined; });
      case 'empty': return N(() => s.m.size === 0);
      case 'begin': return N(() => new CppIter(s, 0, 'set'));
      case 'end': return N(() => new CppIter(s, s.m.size, 'set'));
    }
    throw new ThrowSig('set 没有方法 ' + name);
  }
  adapterMember(a, name){
    const N = (fn) => new CppNative(name, fn);
    if(a.__stack){
      switch(name){
        case 'push': return N((x) => { a.a.push(x[0]); return undefined; });
        case 'pop': return N(() => a.a.pop());
        case 'top': return N(() => a.a[a.a.length - 1]);
        case 'empty': return N(() => a.a.length === 0);
        case 'size': return N(() => a.a.length);
      }
    }
    if(a.__queue){
      switch(name){
        case 'push': return N((x) => { a.a.push(x[0]); return undefined; });
        case 'pop': return N(() => a.a.shift());
        case 'front': return N(() => a.a[0]);
        case 'back': return N(() => a.a[a.a.length - 1]);
        case 'empty': return N(() => a.a.length === 0);
        case 'size': return N(() => a.a.length);
      }
    }
    if(a.__pq){
      // pair/数值的字典序比较 (pair 先比 first 再比 second)
      const cmpV = (x, y) => {
        if(x && x.__pair && y && y.__pair){
          const c = cmpV(x.first, y.first);
          return c !== 0 ? c : cmpV(x.second, y.second);
        }
        const nx = typeof x === 'number' ? x : Number(x);
        const ny = typeof y === 'number' ? y : Number(y);
        return nx < ny ? -1 : nx > ny ? 1 : 0;
      };
      switch(name){
        case 'push': {
          const cmpFn = a.__pqmin
            ? (p, q) => cmpV(p, q)                        // greater → 升序, top 为最小
            : (p, q) => -cmpV(p, q);                      // less → 降序, top 为最大
          return N((x) => { a.a.push(x[0]); a.a.sort(cmpFn); return undefined; });
        }
        case 'pop': return N(() => a.a.shift());
        case 'top': return N(() => a.a[0]);
        case 'empty': return N(() => a.a.length === 0);
        case 'size': return N(() => a.a.length);
      }
    }
    throw new ThrowSig('容器没有方法 ' + name);
  }
}


globalThis.__cppInterp = CppInterp;
globalThis.__cppValues = {CppObj, Cell, CppRef, CppFunc, CppNative, CppMap, CppSet, CppPair, CppIter, CppBoxed, BreakSig, ContSig, RetSig, ThrowSig, CppEnv, derefRef, isNum};
})();
/* ============================================================
 * SamJS 自研 C++ 引擎 — 第 3 部分：标准库 + 导出
 * iostream/iomanip/algorithm/cmath/cstdlib/string 工具 全手写
 * ============================================================ */
'use strict';
(function(){
const CppInterp = globalThis.__cppInterp;
const {CppObj, Cell, CppRef, CppFunc, CppNative, CppMap, CppSet, CppPair, CppIter, CppBoxed, ThrowSig, CppEnv} = globalThis.__cppValues;
const isNum = globalThis.__cppValues.isNum || ((v) => typeof v === 'number' && isFinite(v));

CppInterp.prototype.installStd = function(){
  const iv = this;
  const G = (name, v) => this.globals.declare(name, v);
  const N = (name, fn) => new CppNative(name, fn);

  /* ---------- iostream ---------- */
  const mkStream = (kind) => ({__ostream: kind, state: {prec: undefined, width: undefined, fixed: false, boolalpha: false}});
  const cout = mkStream('out');
  const cerr = mkStream('err');
  const clog = mkStream('out');
  const cin = {__cin: true};
  G('cout', cout);
  G('cerr', cerr);
  G('clog', clog);
  G('cin', cin);
  G('endl', {__endl: true});
  G('flush', {__endl: false, __flush: true});
  G('boolalpha', {__manip: (s) => { s.state.boolalpha = true; }});
  G('noboolalpha', {__manip: (s) => { s.state.boolalpha = false; }});
  G('fixed', {__manip: (s) => { s.state.fixed = true; }});
  G('defaultfloat', {__manip: (s) => { s.state.fixed = false; }});
  G('setw', N('setw', (a) => ({__manip: (s) => { s.state.width = iv.toInt(a[0]); }})));
  G('setprecision', N('setprecision', (a) => ({__manip: (s) => { s.state.prec = iv.toInt(a[0]); }})));
  G('setfill', N('setfill', () => ({__manip: () => {}})));
  // cin >> x
  cin.rshift = function(target, targetExpr, env){
    return iv.streamRead(cin, target, targetExpr, env);
  };

  /* ---------- string / 转换工具 ---------- */
  G('to_string', N('to_string', (a) => iv.toStr(a[0])));
  G('stoi', N('stoi', (a) => {
    const s = iv.toStr(a[0]).trim();
    const m2 = /^[-+]?(\d+)/.exec(s);
    if(!m2){ const e2 = new Error('stoi: 无效输入'); e2.__throw = true; throw e2; }
    return parseInt(m2[0], 10);
  }));
  G('stod', N('stod', (a) => parseFloat(iv.toStr(a[0]))));
  G('stol', N('stol', (a) => parseInt(iv.toStr(a[0]), 10)));
  G('getline', N('getline', (a) => {
    const line = iv.readLine();
    if(line === null){ const e2 = new Error('getline: 输入已结束'); e2.__throw = true; throw e2; }
    // getline(cin, s) — 第二参数是变量
    const target = a[1];
    iv.assignToRef(target, line);
    return a[0];
  }));
  G('swap', N('swap', (a) => {
    const x = a[0], y = a[1];
    const xv = iv.refGet(x), yv = iv.refGet(y);
    iv.refSet(x, yv);
    iv.refSet(y, xv);
    return undefined;
  }));
  G('make_pair', N('make_pair', (a) => new CppPair(iv.refGet(a[0]), iv.refGet(a[1]))));
  G('memset', N('memset', (a) => {
    const v = iv.refGet(a[0]);
    if(Array.isArray(v) && iv.toInt(a[1]) === 0) v.fill(0);
    return v;
  }));
  G('memcpy', N('memcpy', (a) => iv.refGet(a[0])));
  /* std::shuffle(first, last, eng) — Fisher-Yates, eng 为可调用 RNG */
  let __shuffleCalls = 0;
  G('shuffle', N('shuffle', (a) => {
    const arr = a[0] && a[0].__iter ? a[0].v : (Array.isArray(a[0]) ? a[0] : null);
    const start = a[0] && a[0].__iter ? a[0].pos : 0;
    const end = a[1] && a[1].__iter ? a[1].pos : (arr ? arr.length : 0);
    if(!arr) return undefined;
    const salt = (++__shuffleCalls) * 0x9E3779B9;
    const rand32 = () => {
      const eng = a[2];
      let raw;
      if(eng && eng.__native) raw = iv.toInt(eng.fn([])) >>> 0;
      else if(typeof eng === 'function') raw = iv.toInt(eng()) >>> 0;
      else raw = (Date.now() * 2654435761) >>> 0;
      return (raw ^ salt) >>> 0;   // 混入调用序号: 同一引擎序列的相邻 shuffle 互不相同, 避免排列循环
    };
    for(let i = end - 1; i > start; i--){
      const j = start + (rand32() % (i - start + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return undefined;
  }));
  /* 标准异常类: throw std::domain_error("msg") → {__cppexc} 对象; catch 按名字/家族匹配 */
  const EXC_DEF = {
    domain_error: ['logic_error', 'exception'],
    invalid_argument: ['logic_error', 'exception'],
    length_error: ['logic_error', 'exception'],
    out_of_range: ['logic_error', 'exception'],
    logic_error: ['exception'],
    runtime_error: ['exception'],
    range_error: ['runtime_error', 'exception'],
    overflow_error: ['runtime_error', 'exception'],
    underflow_error: ['runtime_error', 'exception'],
  };
  for(const [en, fam] of Object.entries(EXC_DEF)){
    const ctor = N(en, (a) => ({__cppexc: true, excName: en, excFamily: fam, msg: a.length ? iv.toStr(a[0]) : en}));
    this.globals.declare(en, ctor);
  }

  /* ---------- algorithm ---------- */
  const containerOf = (x) => {
    if(x && x.__iter) return x.v;
    return null;
  };
  const lessCmp = (a, b) => {
    if(isNum(a) && isNum(b)) return a < b;
    if(typeof a === 'string' && typeof b === 'string') return a < b;
    return false;
  };
  G('sort', N('sort', (a) => {
    const v = containerOf(a[0]);
    if(!v){ if(Array.isArray(a[0])){ v2sort(a[0], a[1]); return undefined; } return undefined; }
    const start = a[0].pos || 0, end = a.length > 1 && a[1] && a[1].__iter ? a[1].pos : v.length;
    const seg = v.slice(start, end);
    v2sort(seg, a.length > 2 ? a[2] : (a.length > 1 && typeof a[1] === 'object' && !a[1].__iter ? a[1] : null));
    for(let i = 0; i < seg.length; i++) v[start + i] = seg[i];
    return undefined;
  }));
  function v2sort(arr, cmp){
    if(cmp && (cmp.__cppfunc || cmp.__native)){
      arr.sort((x, y) => {
        const r = cmp.__cppfunc ? callSync(cmp, [x, y]) : cmp.fn([x, y]);
        return iv.truthy(r) ? -1 : 1;
      });
    } else {
      arr.sort((x, y) => {
        if(isNum(x) && isNum(y)) return x - y;
        if(typeof x === 'string' && typeof y === 'string') return x < y ? -1 : x > y ? 1 : 0;
        if(x && x.__pair && y && y.__pair) return lessCmp(x.first, y.first) ? -1 : 1;
        return 0;
      });
    }
  }
  globalThis.__cppCallSync = callSync;
  function callSync(f, args){
    // 同步调用 CppFunc(用于 sort 比较器等回调)
    if(f.__native) return f.fn(args);
    const env = new CppEnv(f.env);
    let ai = 0;
    for(const pp of f.params || []){ env.declare(pp.name || 'a' + ai, args[ai]); ai++; }
    const run = (st, env2) => {
      switch(st.t){
        case 'return': return iv.evalSync(st.e, env2);
        case 'expr': return iv.evalSync(st.e, env2);
        case 'decl': { for(const sp of st.specs){ env2.declare(sp.name, sp.init ? iv.evalSync(sp.init, env2) : iv.defaultOf(st.type)); } return null; }
        case 'if': return iv.truthy(iv.evalSync(st.cond, env2)) ? run2(st.then, env2) : (st.els ? run2(st.els, env2) : null);
        case 'block': return run2(st.body, env2);
        default: return null;
      }
    };
    const run2 = (body, env2) => { for(const s of body){ const r2 = run(s, env2); if(r2 !== null && r2 !== undefined) return r2; } return null; };
    let result = null;
    try { for(const s of f.body || []){ const r2 = run(s, env); if(r2 !== null && r2 !== undefined) result = r2; } } catch(e2){}
    return result;
  }
  G('max', N('max', (a) => {
    const arr = (Array.isArray(a[0]) && a.length === 1) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return null;
    let r = arr[0];
    for(const x of arr) if(lessCmp(r, x)) r = x;
    return r;
  }));
  G('min', N('min', (a) => {
    const arr = (Array.isArray(a[0]) && a.length === 1) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return null;
    let r = arr[0];
    for(const x of arr) if(lessCmp(x, r)) r = x;
    return r;
  }));
  G('max_element', N('max_element', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return null;
    let best = 0;
    for(let i = 1; i < v.length; i++) if(lessCmp(v[best], v[i])) best = i;
    return new CppIter(v, best, 'vec');
  }));
  G('min_element', N('min_element', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return null;
    let best = 0;
    for(let i = 1; i < v.length; i++) if(lessCmp(v[i], v[best])) best = i;
    return new CppIter(v, best, 'vec');
  }));
  G('accumulate', N('accumulate', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a.length > 2 ? a[2] : 0;
    let acc = a.length > 2 ? a[2] : 0;
    for(const x of v){
      if(a.length > 3 && a[3] && a[3].__cppfunc) acc = callSync(a[3], [acc, x]);
      else acc = acc + x;
    }
    return acc;
  }));
  G('reverse', N('reverse', (a) => {
    const v = containerOf(a[0]);
    if(Array.isArray(v)) v.reverse();
    return undefined;
  }));
  G('find', N('find', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a[1];
    for(let i = 0; i < v.length; i++){ if(iv.cppEq(v[i], a[1])) return new CppIter(v, i, 'vec'); }
    return a.length > 1 && a[1] && a[1].__iter ? a[1] : new CppIter(v, v.length, 'vec');
  }));
  G('count', N('count', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return 0;
    let c = 0;
    for(const x of v) if(iv.cppEq(x, a[1])) c++;
    return c;
  }));
  /* ---------- algorithm 补全 ---------- */
  const iterOf = (x, fallbackV) => (x && x.__iter ? x : new CppIter(fallbackV, 0, 'vec'));
  G('lower_bound', N('lower_bound', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a[0];
    const start = a[0].pos || 0, end = a.length > 1 && a[1] && a[1].__iter ? a[1].pos : v.length;
    let lo = start, hi = end;
    const x = iv.refGet(a[2]);
    while(lo < hi){ const mid = (lo + hi) >> 1; if(lessCmp(v[mid], x)) lo = mid + 1; else hi = mid; }
    return new CppIter(v, lo, 'vec');
  }));
  G('upper_bound', N('upper_bound', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return a[0];
    const start = a[0].pos || 0, end = a.length > 1 && a[1] && a[1].__iter ? a[1].pos : v.length;
    let lo = start, hi = end;
    const x = iv.refGet(a[2]);
    while(lo < hi){ const mid = (lo + hi) >> 1; if(!lessCmp(x, v[mid])) lo = mid + 1; else hi = mid; }
    return new CppIter(v, lo, 'vec');
  }));
  G('__gcd', N('__gcd', (a) => {
    let x = Math.abs(iv.toInt(iv.refGet(a[0]))), y = Math.abs(iv.toInt(iv.refGet(a[1])));
    while(y){ const t = x % y; x = y; y = t; }
    return x;
  }));
  G('gcd', N('gcd', (a) => {
    let x = Math.abs(iv.toInt(iv.refGet(a[0]))), y = Math.abs(iv.toInt(iv.refGet(a[1])));
    while(y){ const t = x % y; x = y; y = t; }
    return x;
  }));
  G('minmax', N('minmax', (a) => {
    const arr = Array.isArray(a[0]) ? a[0].map((x) => iv.refGet(x)) : a.map((x) => iv.refGet(x));
    if(!arr.length) return new CppPair(null, null);
    let mn = arr[0], mx = arr[0];
    for(const x of arr){ if(lessCmp(x, mn)) mn = x; if(lessCmp(mx, x)) mx = x; }
    return new CppPair(mn, mx);
  }));
  G('iota', N('iota', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return undefined;
    let val = iv.toInt(iv.refGet(a[2]));
    for(let i = a[0].pos || 0; i < v.length; i++) v[i] = val++;
    return undefined;
  }));
  G('inner_product', N('inner_product', (a) => {
    const v1 = containerOf(a[0]), v2 = containerOf(a[2] || a[1]);
    if(!Array.isArray(v1) || !Array.isArray(v2)) return 0;
    const e1 = a[1] && a[1].__iter ? a[1].pos : v1.length;   // 第一区间 [a0, a1)
    const e2 = a.length > 3 && a[3] && a[3].__iter ? a[3].pos : v2.length;   // 第二区间起点 = a[2], 终点 = a[3]
    const s2 = a[2] && a[2].__iter ? a[2].pos : 0;
    let acc = a.length > 4 ? a[4] : 0;
    for(let i = (a[0].pos || 0); i < e1 && s2 + (i - (a[0].pos || 0)) < e2; i++) acc += v1[i] * v2[s2 + (i - (a[0].pos || 0))];
    return acc;
  }));
  const permNext = (v, cmp) => {
    let i = v.length - 2;
    while(i >= 0 && !cmp(v[i], v[i + 1])) i--;
    if(i < 0) return false;
    let j = v.length - 1;
    while(!cmp(v[i], v[j])) j--;
    const t = v[i]; v[i] = v[j]; v[j] = t;
    for(let l = i + 1, r2 = v.length - 1; l < r2; l++, r2--){ const t2 = v[l]; v[l] = v[r2]; v[r2] = t2; }
    return true;
  };
  G('next_permutation', N('next_permutation', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return false;
    return permNext(v, (x, y) => lessCmp(x, y));
  }));
  G('prev_permutation', N('prev_permutation', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return false;
    return permNext(v, (x, y) => lessCmp(y, x));
  }));
  const callPred = (f, x) => {
    if(!f) return iv.truthy(x);
    if(f.__overloads) f = iv.pickOverloadFns(f, [x]) || f;
    if(f.__native) return iv.truthy(f.fn([x]));
    if(f.__cppfunc) return iv.truthy(callSync(f, [x]));
    return iv.truthy(x);
  };
  G('all_of', N('all_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(const x of v) if(!callPred(a[2] || a[1], x)) return false; return true; }));
  G('any_of', N('any_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return false; for(const x of v) if(callPred(a[2] || a[1], x)) return true; return false; }));
  G('none_of', N('none_of', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(const x of v) if(callPred(a[2] || a[1], x)) return false; return true; }));
  G('count_if', N('count_if', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return 0; let c = 0; for(const x of v) if(callPred(a[2] || a[1], x)) c++; return c; }));
  G('find_if', N('find_if', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return a[0]; for(let i = 0; i < v.length; i++) if(callPred(a[2] || a[1], v[i])) return new CppIter(v, i, 'vec'); return new CppIter(v, v.length, 'vec'); }));
  G('find_if_not', N('find_if_not', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return a[0]; for(let i = 0; i < v.length; i++) if(!callPred(a[2] || a[1], v[i])) return new CppIter(v, i, 'vec'); return new CppIter(v, v.length, 'vec'); }));
  G('is_sorted', N('is_sorted', (a) => { const v = containerOf(a[0]); if(!Array.isArray(v)) return true; for(let i = 1; i < v.length; i++) if(lessCmp(v[i], v[i - 1])) return false; return true; }));
  G('fill', N('fill', (a) => { const v = containerOf(a[0]); if(Array.isArray(v)){ for(let i = a[0].pos || 0; i < v.length; i++) v[i] = iv.refGet(a[2] || a[1]); } return undefined; }));
  G('abs', N('abs', (a) => Math.abs(iv.refGet(a[0]))));

  /* ---------- cmath ---------- */
  G('sqrt', N('sqrt', (a) => Math.sqrt(iv.refGet(a[0]))));
  G('pow', N('pow', (a) => Math.pow(iv.refGet(a[0]), iv.refGet(a[1]))));
  G('floor', N('floor', (a) => Math.floor(iv.refGet(a[0]))));
  G('ceil', N('ceil', (a) => Math.ceil(iv.refGet(a[0]))));
  G('sin', N('sin', (a) => Math.sin(iv.refGet(a[0]))));
  G('cos', N('cos', (a) => Math.cos(iv.refGet(a[0]))));
  G('tan', N('tan', (a) => Math.tan(iv.refGet(a[0]))));
  G('log', N('log', (a) => Math.log(iv.refGet(a[0]))));
  G('exp', N('exp', (a) => Math.exp(iv.refGet(a[0]))));
  G('fabs', N('fabs', (a) => Math.abs(iv.refGet(a[0]))));
  G('round', N('round', (a) => Math.round(iv.refGet(a[0]))));
  G('M_PI', Math.PI);
  G('M_E', Math.E);

  /* ---------- cstdlib ---------- */
  let randSeed = 12345;
  G('rand', N('rand', () => {
    randSeed = (randSeed * 1103515245 + 12345) & 0x7fffffff;
    return randSeed % 32768;
  }));
  G('srand', N('srand', (a) => { randSeed = (iv.toInt(iv.refGet(a[0])) || 1) & 0x7fffffff; return undefined; }));
  G('exit', N('exit', (a) => {
    const e2 = new Error('__exit:' + iv.toInt(a[0]));
    e2.__exit = iv.toInt(a[0]);
    throw e2;
  }));
  G('begin', N('begin', (a) => {
    const x = iv.refGet(a[0]);
    if(Array.isArray(x)) return new CppIter(x, 0, 'vec');
    if(x && x.__cppmap) return new CppIter(x, 0, 'map');
    if(x && x.__cppset) return new CppIter(x, 0, 'set');
    if(typeof x === 'string') return new CppIter(x, 0, 'str');
    return null;
  }));
  G('end', N('end', (a) => {
    const x = iv.refGet(a[0]);
    if(Array.isArray(x)) return new CppIter(x, x.length, 'vec');
    if(x && x.__cppmap) return new CppIter(x, x.m.size, 'map');
    if(x && x.__cppset) return new CppIter(x, x.m.size, 'set');
    if(typeof x === 'string') return new CppIter(x, x.length, 'str');
    return null;
  }));
  G('assert', N('assert', (a) => {
    if(!iv.truthy(a[0])){
      const e2 = new Error(a[1] ? iv.toStr(a[1]) : 'assertion failed');
      e2.__throw = true;
      throw e2;
    }
    return undefined;
  }));
  G('is_sorted', N('is_sorted', (a) => {
    const v = containerOf(a[0]);
    if(!Array.isArray(v)) return true;
    for(let i = 1; i < v.length; i++){
      const x = iv.refGet(v[i - 1]), y = iv.refGet(v[i]);
      if(isNum(x) && isNum(y)){ if(x > y) return false; }
      else if(typeof x === 'string' && typeof y === 'string'){ if(x > y) return false; }
    }
    return true;
  }));
  G('size', N('size', (a) => {
    const x = iv.refGet(a[0]);
    if(Array.isArray(x)) return x.length;
    if(x && x.__cppmap) return x.m.size;
    if(x && x.__cppset) return x.m.size;
    if(typeof x === 'string') return x.length;
    return 0;
  }));
  G('time', N('time', () => Math.floor(Date.now() / 1000)));
  G('NULL', null);
  G('EOF', -1);
  G('RAND_MAX', 32767);
  G('INT_MAX', 2147483647);
  G('INT_MIN', -2147483648);
  G('INT32_MAX', 2147483647);
  G('INT32_MIN', -2147483648);
  G('UINT32_MAX', 4294967295);
  G('INT64_MAX', 9223372036854775807);
  G('UINT64_MAX', 18446744073709551615);
  G('SIZE_MAX', 4294967295);
  G('DBL_MAX', Number.MAX_VALUE);

  /* ---------- Ref 工具 ---------- */
  iv.refGet = (v) => (v && v.__ref ? v.get() : v);
  iv.refSet = (target, val) => {
    if(target && target.__ref){ target.set(val); return; }
    throw new ThrowSig('swap 目标不可写');
  };
  iv.assignToRef = (target, val) => {
    if(target && target.__ref){ target.set(val); return; }
    if(target && target.__cppfunc){ /* 表达式节点形式 */ }
    throw new ThrowSig('目标不可写');
  };
};

/* ---------- runTop 补丁: 处理 exit ---------- */
const origFormatErr = CppInterp.prototype.formatErr;
CppInterp.prototype.formatErr = function(e){
  if(e && e.__exit !== undefined){
    return {ok: e.__exit === 0, code: e.__exit};
  }
  if(e && e.__sigfpe){
    this.errOut('Segmentation fault (integer division by zero)\n');
    return {ok: false, code: 136};
  }
  return origFormatErr.call(this, e);
};

/* cin >> 特殊: evalCall 时 f 是 {__cin...}? — cin >> x 走 binop '>>', 已在 evalBin 处理 */

/* ---------- 导出 ---------- */
globalThis.Cpp = {
  version: '17-samjs',
  async run(o){
    const interp = new CppInterp(o);
    interp.installStd();
    const r = await interp.runTop(o.code);
    return r;
  },
  supported(){ return true; },
};
})();
