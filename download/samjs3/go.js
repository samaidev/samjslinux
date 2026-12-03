/* ============================================================
 * SamJS 自研 Go 引擎 — 第 1 部分：词法分析器 + 语法分析器
 * 手写实现: struct/method/defer/panic/goroutine/channel/select
 * ============================================================ */
'use strict';
(function(){
class GLexErr { constructor(msg, line){ this.__glexerr = true; this.msg = msg; this.line = line; } }
class GPanic { constructor(v, msg){ this.__gpanic = true; this.v = v; this.msg = msg; } }
function gerr(msg, line){ throw new GLexErr(msg, line || 0); }

const GO_TYPE_NAMES = new Set(['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','byte','rune','float32','float64','string','bool','uintptr','error','any']);
const GKW = new Set(['break','case','chan','const','continue','default','defer','else','fallthrough',
  'for','func','go','goto','if','import','interface','map','package','range','return','select',
  'struct','switch','type','var']);
const GTYPES = new Set(['bool','byte','complex64','complex128','error','float32','float64','int',
  'int8','int16','int32','int64','rune','string','uint','uint8','uint16','uint32','uint64','uintptr','any']);

function lexGo(src){
  const toks = [];
  let i = 0, line = 1;
  // 自动插入分号: 行尾 / ) ] } 前
  const last = () => toks.length ? toks[toks.length - 1].t : null;
  const autoSemi = () => {
    const t = last();
    if(t && (t === 'NAME' || t === 'INT' || t === 'FLOAT' || t === 'STRING' || t === 'CHAR' ||
      t === ')' || t === ']' || t === '}' || t === '++' || t === '--' ||
      GKW.has(t) && ['break','continue','fallthrough','return'].includes(t))){
      toks.push({t: ';', line});
    }
  };
  while(i < src.length){
    const c = src[i];
    if(c === '\n'){ autoSemi(); line++; i++; continue; }
    if(c === ' ' || c === '\t' || c === '\r'){ i++; continue; }
    if(c === '/' && src[i+1] === '/'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '/' && src[i+1] === '*'){
      i += 2;
      while(i < src.length && !(src[i] === '*' && src[i+1] === '/')){ if(src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    // 字符串
    if(c === '"'){
      i++; let s = '';
      while(i < src.length && src[i] !== '"'){
        if(src[i] === '\\'){
          const e = src[i+1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '\\' ? '\\' : e === '"' ? '"' : e === '0' ? '\0' : e;
          i += 2; continue;
        }
        if(src[i] === '\n') gerr('字符串未闭合', line);
        s += src[i]; i++;
      }
      if(i >= src.length) gerr('字符串未闭合', line);
      i++;
      toks.push({t: 'STRING', v: s, line});
      continue;
    }
    if(c === '`'){
      i++; let s = '';
      while(i < src.length && src[i] !== '`'){ if(src[i] === '\n') line++; s += src[i]; i++; }
      i++;
      toks.push({t: 'STRING', v: s, line});
      continue;
    }
    if(c === "'"){
      i++; let r = '';
      if(src[i] === '\\'){
        const e = src[i+1];
        r = e === 'n' ? '\n' : e === 't' ? '\t' : e === '\\' ? '\\' : e === "'" ? "'" : e;
        i += 2;
      } else { r = src[i]; i++; }
      if(src[i] !== "'") gerr('字符字面量未闭合', line);
      i++;
      toks.push({t: 'CHAR', v: r, line});
      continue;
    }
    // 数字
    if(/[0-9]/.test(c)){
      let s = '';
      if(c === '0' && /[xX]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[0-9a-fA-F_]/.test(src[i])){ s += src[i]; i++; }
        toks.push({t: 'INT', v: parseInt(s.replace(/_/g, ''), 16), line});
        continue;
      }
      if(c === '0' && /[bB]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[01_]/.test(src[i])){ s += src[i]; i++; }
        toks.push({t: 'INT', v: parseInt(s.replace(/_/g, ''), 2), line});
        continue;
      }
      if(c === '0' && /[oO_]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[0-7_]/.test(src[i])){ s += src[i]; i++; }
        toks.push({t: 'INT', v: parseInt(s.replace(/_/g, ''), 8), line});
        continue;
      }
      let isFloat = false;
      while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      if(src[i] === '.' && /[0-9]/.test(src[i+1] || '')){ isFloat = true; s += '.'; i++; while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; } }
      if(/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i+1] || '')){ isFloat = true; s += src[i]; i++; if(/[+-]/.test(src[i])){ s += src[i]; i++; } while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; } }
      const clean = s.replace(/_/g, '');
      toks.push(isFloat ? {t: 'FLOAT', v: parseFloat(clean), line} : {t: 'INT', v: parseInt(clean, 10), line});
      continue;
    }
    // 标识符
    if(/[A-Za-z_]/.test(c)){
      let s = '';
      while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s += src[i]; i++; }
      toks.push({t: GKW.has(s) ? s : 'NAME', v: s, line});
      continue;
    }
    // 运算符
    const OPS3 = ['<<=', '>>=', '&^=', '...'];
    const OPS2 = ['==','!=','<=','>=','&&','||','<-','++','--','+=','-=','*=','/=','%=','&=','|=','^=','<<','>>','&^',':=','..'];
    let matched = null;
    for(const op of OPS3){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(!matched) for(const op of OPS2){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(matched){ toks.push({t: matched, line}); i += matched.length; continue; }
    if('+-*/%<>=!&|^()[]{},;:.'.includes(c)){
      toks.push({t: c, line}); i++; continue;
    }
    gerr('无法识别的字符: ' + JSON.stringify(c), line);
  }
  autoSemi();
  toks.push({t: 'EOF', line});
  return toks;
}

function parseGo(src){
  const toks = lexGo(src);
  let p = 0;
  let valueCtx = 0; // >0 表示处于"值位置"(赋值右值/实参/return 等), { 才可能是复合字面量
  let complitOff = 0; // >0 表示 if/for/switch 头部 — Go 规定此处复合字面量必须加括号, { 是语句块
  const peek = () => toks[p];
  const at = (t) => toks[p].t === t;
  const atv = (t, v) => toks[p].t === t && toks[p].v === v;
  const next = () => toks[p++];
  const expect = (t) => {
    if(toks[p].t !== t) gerr('语法错误: 需要 ' + t + ' 但遇到 ' + tokDesc(toks[p]), toks[p].line);
    return toks[p++];
  };
  function tokDesc(t){
    if(t.t === 'EOF') return '文件结束';
    return JSON.stringify(t.v !== undefined ? String(t.v) : t.t);
  }
  const skipSemis = () => { while(at(';')) next(); };

  function parseProgram(){
    let pkg = 'main';
    if(at('package')){ next(); pkg = expect('NAME').v; skipSemis(); }
    const decls = [];
    while(!at('EOF')){
      const d = parseTopDecl();
      if(d) decls.push(d);
      skipSemis();
    }
    return {pkg, decls};
  }

  function parseTopDecl(){
    switch(peek().t){
      case 'import': return parseImport();
      case 'func': return parseFunc();
      case 'var': return parseVar(false);
      case 'const': return parseConst();
      case 'type': return parseTypeDecl();
      case ';': next(); return null;
      default: gerr('语法错误: 顶层声明应为 func/var/const/type/import, 遇到 ' + tokDesc(peek()), peek().line);
    }
  }

  function parseImport(){
    next();
    const specs = [];
    if(at('(')){
      next();
      while(!at(')')){ specs.push(parseImportSpec()); skipSemis(); }
      next();
    } else { specs.push(parseImportSpec()); }
    return {t: 'import', specs};
  }
  function parseImportSpec(){
    let alias = null;
    if(at('NAME') && toks[p+1].t === 'STRING'){ alias = next().v; }
    else if(at('.') || at('_')){ alias = next().t === '.' ? '.' : '_'; }
    const path = expect('STRING').v;
    return {alias: alias !== null ? alias : path.split('/').pop().replace(/\.go$/, ''), path};
  }

  function parseType(){
    const t = peek();
    if(at('*')){ next(); return {t: 'ptr', el: parseType()}; }
    if(at('[')){
      next();
      if(at(']')){ next(); return {t: 'slice', el: parseType()}; }
      // 数组 [N]T
      const n = parseExpr();
      expect(']');
      return {t: 'array', el: parseType()};
    }
    if(at('map')){
      next();
      expect('[');
      const k = parseType();
      expect(']');
      const v = parseType();
      return {t: 'map', k, v};
    }
    if(at('<-') && toks[p+1] && toks[p+1].t === 'chan'){ next(); } // <-chan int
    if(at('chan')){
      next();
      if(at('<-')) next(); // chan<- int
      return {t: 'chan', el: parseType()};
    }
    if(at('func')){
      next();
      const params = parseParams();
      const results = parseResults();
      return {t: 'functype', params, results};
    }
    if(at('(')){
      next();
      const ty = parseType();
      expect(')');
      return ty;
    }
    if(at('struct')) return parseStructType();
    if(at('interface')) return parseInterfaceType();
    if(at('...')){ next(); return {t: 'variadic', el: parseType()}; }
    // 命名类型(含限定名 pkg.T) + 泛型实参 Box[T]
    let name = expect('NAME').v;
    while(at('.') && toks[p+1].t === 'NAME'){ next(); name += '.' + next().v; }
    while(at('[') && !at(']')){
      next();
      let d = 1;
      while(d > 0 && !at('EOF')){ if(at('[')) d++; else if(at(']')) d--; next(); }
    }
    return {t: 'named', name};
  }

  function parseStructType(){
    expect('struct');
    expect('{');
    const fields = [];
    while(!at('}')){
      if(at('*')){ /* 嵌入 *T */ next(); const tn = parseTypeName(); fields.push({embed: tn}); skipSemis(); continue; }
      if(at('NAME') && (toks[p+1].t === 'NAME' || toks[p+1].t === ',' || isTypeStart(toks[p+1]))){
        const names = [expect('NAME').v];
        while(at(',') && toks[p+1].t === 'NAME'){ next(); names.push(expect('NAME').v); }
        const ty = parseType();
        fields.push({names, type: ty});
      } else if(isTypeStart(peek())){
        const tn = parseTypeName();
        fields.push({embed: tn});
      } else gerr('struct 字段语法错误: ' + tokDesc(peek()), peek().line);
      skipSemis();
    }
    next();
    return {t: 'struct', fields};
  }
  function isTypeStart(tok){
    return tok.t === '*' || tok.t === '[' || tok.t === 'map' || tok.t === 'chan' || tok.t === 'func' ||
      tok.t === 'struct' || tok.t === 'interface' || (tok.t === 'NAME' && GTYPES.has(tok.v));
  }
  function parseTypeName(){
    let s = expect('NAME').v;
    while(at('.') && toks[p+1].t === 'NAME'){ next(); s += '.' + next().v; }
    // 泛型类型实参: Box[T] / Map[K, V] — 类型位置上类型名后跟 [ 必为泛型实参
    while(at('[') && !at(']')){
      next();
      let d = 1;
      while(d > 0 && !at('EOF')){ if(at('[')) d++; else if(at(']')) d--; next(); }
    }
    return s;
  }
  function parseInterfaceType(){
    expect('interface');
    expect('{');
    const methods = [], embeds = [];
    while(!at('}')){
      if(at('NAME') && toks[p+1].t === '('){
        const name = next().v;
        const params = parseParams();
        const results = parseResults();
        methods.push({name, params, results});
      } else if(at('NAME')){
        embeds.push(next().v);
      } else if(at('}')) break;
      else if(at(';')) next();
      else gerr('interface 语法错误: ' + tokDesc(peek()), peek().line);
    }
    next();
    return {t: 'interface', methods, embeds};
  }

  function parseParams(){
    expect('(');
    const params = [];
    let prevNames = null;
    while(!at(')')){
      // 可能: name type / type / name ...T
      if(at('...')){ next(); const el = parseType(); params.push({name: prevNames && prevNames.length ? prevNames[prevNames.length-1] : null, type: {t:'variadic', el}, variadic: true}); prevNames = null; }
      else if(at('NAME') && (isTypeStart(toks[p+1]) || toks[p+1].t === 'NAME' || toks[p+1].t === ',' || toks[p+1].t === ')' || toks[p+1].t === '...' || toks[p+1].t === '<-') && toks[p+1].t !== '.' && toks[p+1].t !== '('){
        const names = [next().v];
        while(at(',') && toks[p+1].t === 'NAME' && (isTypeStart(toks[p+2]) || toks[p+2].t === 'NAME')){ next(); names.push(next().v); }
        if(at(',') || at(')')){ // 仅名字(无类型) — 参数列表
          for(const n of names) params.push({name: n, type: null});
          if(at(',')){ next(); continue; }
          break;
        }
        if(at('...')){
          next();
          const el = parseType();
          for(const n of names) params.push({name: n, type: {t: 'variadic', el: el}, variadic: true});
          if(at(',')){ next(); continue; }
          break;
        }
        prevNames = names;
        const ty = parseType();
        for(const n of names) params.push({name: n, type: ty});
      } else {
        const ty = parseType();
        params.push({name: null, type: ty});
      }
      if(at(',')){ next(); continue; }
      break;
    }
    expect(')');
    return params;
  }
  function parseResults(){
    if(at('(')){ const rs = parseParams(); return rs; }
    if(isTypeStart(peek()) || at('NAME')){
      // 单个无名结果 — Go 语法规定无括号结果只能是单个类型
      const ty = parseType();
      return [{name: null, type: ty}];
    }
    return [];
  }

  function parseFunc(){
    const line = next().line;
    let recv = null;
    if(at('(')){
      // 方法接收者
      next();
      let rname = expect('NAME').v;
      let rtype = null;
      if(at('*')){ next(); rtype = '*' + parseTypeName(); }
      else rtype = parseTypeName();
      expect(')');
      recv = {name: rname, type: rtype};
    }
    const name = expect('NAME').v;
    // 泛型类型参数: func Bubble[T constraints.Ordered](...)
    if(at('[')){
      next();
      let d = 1;
      while(d > 0 && !at('EOF')){
        if(at('[')) d++;
        else if(at(']')) d--;
        next();
      }
    }
    const params = parseParams();
    const results = parseResults();
    let body = null;
    if(at('{')) body = parseBlock();
    else expect(';');
    return {t: 'func', name, recv, params, results, body, line};
  }

  function parseVar(isConst){
    next(); // var/const
    const specs = [];
    if(at('(')){
      next();
      while(!at(')')){ specs.push(...parseVarSpec(isConst)); skipSemis(); }
      next();
    } else specs.push(...parseVarSpec(isConst));
    return isConst ? {t: 'const', specs} : {t: 'var', specs};
  }
  function parseConst(){ return parseVar(true); }
  function parseVarSpec(isConst){
    const names = [expect('NAME').v];
    while(at(',') && toks[p+1].t === 'NAME'){ next(); names.push(expect('NAME').v); }
    let ty = null;
    if(isTypeStart(peek()) || (at('NAME') && !at('='))) ty = parseType();
    const values = [];
    if(at('=')){
      next();
      valueCtx++;
      values.push(parseExpr());
      while(at(',') && toks[p+1].t !== ')' && toks[p+1].t !== ';'){ next(); values.push(parseExpr()); }
      valueCtx--;
    }
    return [{names, type: ty, values, isConst}];
  }

  function parseTypeDecl(){
    next(); // type
    const specs = [];
    if(at('(')){
      next();
      while(!at(')')){ specs.push(parseTypeSpec()); skipSemis(); }
      next();
    } else specs.push(parseTypeSpec());
    return {t: 'typedecl', specs};
  }
  function parseTypeSpec(){
    const name = expect('NAME').v;
    // 泛型类型参数: type Singly[T any] struct
    if(at('[')){
      next();
      let d = 1;
      while(d > 0 && !at('EOF')){ if(at('[')) d++; else if(at(']')) d--; next(); }
    }
    let ty = parseType();
    // type MyInt int — 别名/定义
    return {name, type: ty};
  }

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

  function parseStmt(){
    const t = peek();
    switch(t.t){
      case '{': return {t: 'block', body: parseBlock()};
      case 'var': return parseVar(false);
      case 'const': return parseConst();
      case 'type': return parseTypeDecl();
      case 'if': return parseIf();
      case 'for': return parseFor();
      case 'switch': return parseSwitch();
      case 'select': return parseSelect();
      case 'go': { next(); const call = parseExpr(); return {t: 'go', call, line: t.line}; }
      case 'defer': { next(); const call = parseExpr(); return {t: 'defer', call, line: t.line}; }
      case 'return': {
        next();
        const exprs = [];
        if(!at(';') && !at('}')){
          valueCtx++;
          exprs.push(parseExpr());
          while(at(',')){ next(); exprs.push(parseExpr()); }
          valueCtx--;
        }
        return {t: 'return', exprs, line: t.line};
      }
      case 'break': next(); return {t: 'break'};
      case 'continue': next(); return {t: 'continue'};
      case 'goto': next(); expect('NAME'); return {t: 'goto'};
      case 'fallthrough': next(); return {t: 'fallthrough'};
      case ';': next(); return {t: 'empty'};
      case 'func': {
        // func 字面量赋值 f := func(){...} 由表达式处理; 此处 func 开头的语句是闭包调用? 罕见 — 走表达式
        const e = parseExpr();
        return parseStmtTail(e);
      }
    }
    // 简单语句: 表达式/赋值/短声明
    // 先试探: NAME := / NAME, NAME := / NAME[...] = 等
    const e = parseExpr();
    return parseStmtTail(e);
  }

  function parseStmtTail(lhs){
    // 通道发送语句: ch <- v
    if(at('<-')){
      next();
      const v = parseExpr();
      return {t: 'chsend', ch: lhs, v};
    }
    // lhs 可能是 expr / expr list (逗号开头已在 parseExpr 处理? 不 — parseExpr 单个)
    if(at(',')){
      const lhsList = [lhs];
      while(at(',')){ next(); lhsList.push(parseExpr()); }
      if(at(':=') || at('=')){
        const op = next().t;
        const rhs = [];
        valueCtx++;
        rhs.push(parseExpr());
        while(at(',')){ next(); rhs.push(parseExpr()); }
        valueCtx--;
        if(op === ':=') return {t: 'shortvar', lhs: lhsList, rhs};
        return {t: 'assign', op, lhs: lhsList, rhs};
      }
      // range 语法在 for 中处理
      return {t: 'expr', e: lhsList.length === 1 ? lhs : {t: 'tuple', items: lhsList}};
    }
    if(at(':=')){
      next();
      const rhs = [];
      valueCtx++;
      rhs.push(parseExpr());
      while(at(',')){ next(); rhs.push(parseExpr()); }
      valueCtx--;
      return {t: 'shortvar', lhs: [lhs], rhs};
    }
    const ASSIGN_OPS = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '&^='];
    if(ASSIGN_OPS.includes(peek().t)){
      const op = next().t;
      const rhs = [];
      valueCtx++;
      rhs.push(parseExpr());
      while(at(',')){ next(); rhs.push(parseExpr()); }
      valueCtx--;
      return {t: 'assign', op, lhs: [lhs], rhs};
    }
    if(at('++') || at('--')){
      const op = next().t;
      return {t: 'incdec', op, e: lhs};
    }
    return {t: 'expr', e: lhs};
  }

  function parseIf(){
    next();
    complitOff++;
    let init = null;
    const condOrInit = parseExprOrVarDecl();
    if(at(';')){ next(); init = condOrInit; var _cond = parseExpr(); complitOff--; return finishIf(init, _cond); }
    complitOff--;
    return finishIf(null, condOrInit);
    function finishIf(init, cond){
      const then = parseBlock();
      let els = null;
      if(at('else')){
        next();
        if(at('if')) els = [parseIf()];
        else els = parseBlock();
      }
      return {t: 'if', init, cond, then, els};
    }
  }
  function parseExprOrVarDecl(){
    // NAME := expr / NAME, NAME := expr / expr
    const save = p;
    if(at('NAME')){
      try {
        const names = [expect('NAME').v];
        while(at(',') && toks[p+1].t === 'NAME'){ next(); names.push(expect('NAME').v); }
        if(at(':=')){
          next();
          const rhs = [parseExpr()];
          while(at(',')){ next(); rhs.push(parseExpr()); }
          return {t: 'shortvar', lhs: names, rhs};
        }
        p = save;
      } catch(e){ if(!e || !e.__glexerr) throw e; p = save; }
    }
    return parseExpr();
  }

  function parseFor(){
    next();
    complitOff++;
    if(at('{')){ complitOff--; return {t: 'for', init: null, cond: null, post: null, body: parseBlock()}; }
    if(at(';')){
      next();
      const cond0 = at(';') ? null : parseExpr();
      expect(';');
      const post0 = at('{') ? null : parseStmt();
      complitOff--;
      return {t: 'for', init: null, cond: cond0, post: post0, body: parseBlock()};
    }
    if(at('range')){
      // 裸 range: for range ch { }
      next();
      const iter = parseExpr();
      complitOff--;
      return {t: 'range', key: null, val: null, iter, body: parseBlock(), decl: false};
    }
    const save = p;
    // range 探测: for k, v := range x / for v = range ch
    if(at('NAME') || at('_') || at(',')){
      try {
        let key = null, val = null;
        const first0 = peek().t === '_' ? (next(), {t: 'blank'}) : expect('NAME').v;
        if(at(',')){
          next();
          const second0 = peek().t === '_' ? (next(), {t: 'blank'}) : expect('NAME').v;
          key = first0; val = second0;
        } else { key = first0; val = null; }
        if((at(':=') || at('=')) && toks[p+1].t === 'range'){
          const decl = at(':=');
          next(); next();
          const iter = parseExpr();
          complitOff--;
          return {t: 'range', key, val, iter, body: parseBlock(), decl};
        }
        p = save;
      } catch(e){ if(!e || !e.__glexerr) throw e; p = save; }
    }
    // init 语句(可以是 := 赋值) ; cond ; post
    const init = parseStmtTail(parseExpr());
    if(at(';')){
      next();
      const cond = at(';') ? null : parseExpr();
      expect(';');
      const post = at('{') ? null : parseStmt();
      complitOff--;
      return {t: 'for', init, cond, post, body: parseBlock()};
    }
    // for cond {} — 条件是语句包装 {t:'expr'}, 求值时需解包
    complitOff--;
    return {t: 'for', init: null, cond: init && init.t === 'expr' ? init.e : init, post: null, body: parseBlock()};
  }

  function parseSwitch(){
    next();
    complitOff++;
    let init = null;
    let tag = null;
    let isTypeSwitch = false;
    let guardVar = null;
    if(!at('{')){
      const first = parseExprOrVarDecl();
      if(at(';')){
        next();
        init = first;
        if(atv('NAME', 'x') && false){}
        if(peek().t === 'NAME' && toks[p+1].t === ':=' && toks[p+2].t === '.' && toks[p+3].t === '(' && toks[p+4].t === 'type'){
          // v := x.(type)
          guardVar = next().v;
          expect(':=');
          next(); // .
          expect('(');
          expect('type');
          expect(')');
          isTypeSwitch = true;
        } else if(!at('{')) tag = parseExpr();
      } else {
        if(first && first.t === 'shortvar' && first.rhs && first.rhs[0] && first.rhs[0].t === 'typeassert' && first.rhs[0].isTypeSwitch){
          isTypeSwitch = true;
          guardVar = typeof first.lhs[0] === 'string' ? first.lhs[0] : (first.lhs[0] && first.lhs[0].name);
          tag = first.rhs[0].x;
        } else if(first && first.t === 'expr' && first.e && first.e.t === 'typeassert' && first.e.isTypeSwitch){
          isTypeSwitch = true;
          tag = first.e.x;
        } else tag = first;
      }
    }
    complitOff--;
    expect('{');
    const cases = [];
    while(!at('}')){
      if(at('case')){
        next();
        const conds = [];
        if(isTypeSwitch){
          while(!at(':')){
            if(at('nil')){ next(); conds.push({t: 'nilcase'}); }
            else conds.push({t: 'typecase', type: parseType()});
            if(at(',')){ next(); continue; }
            break;
          }
        } else {
          conds.push({t: 'exprcase', e: parseExpr()});
          while(at(',')){ next(); conds.push({t: 'exprcase', e: parseExpr()}); }
        }
        expect(':');
        const body = [];
        while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
        cases.push({conds, body});
      } else if(at('default')){
        next();
        expect(':');
        const body = [];
        while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
        cases.push({conds: null, body});
      } else if(at(';')) next();
      else gerr('switch 语法错误: ' + tokDesc(peek()), peek().line);
    }
    next();
    return {t: isTypeSwitch ? 'typeswitch' : 'switch', init, tag, guardVar, cases};
  }

  function parseSelect(){
    next();
    expect('{');
    const cases = [];
    while(!at('}')){
      if(at('case')){
        next();
        // comm 语句: v := <-ch / v, ok := <-ch / ch <- v / <-ch
        const comm = parseSelectComm();
        expect(':');
        const body = [];
        while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
        cases.push({comm, body});
      } else if(at('default')){
        next(); expect(':');
        const body = [];
        while(!at('case') && !at('default') && !at('}')){ if(at(';')){ next(); continue; } body.push(parseStmt()); }
        cases.push({comm: null, body});
      } else if(at(';')) next();
      else gerr('select 语法错误', peek().line);
    }
    next();
    return {t: 'select', cases};
  }
  function parseSelectComm(){
    // 在 case 表达式位置: v := <-ch / ch <- v / <-ch
    const save = p;
    if(at('NAME') || at('_')){
      try {
        const n1 = next().v !== undefined ? next === null ? null : toks[p-1].v : null;
      } catch(e){}
      p = save;
      try {
        let n1 = peek().t === '_' ? {t: 'blank'} : expect('NAME').v;
        let n2 = null;
        if(at(',')){ next(); n2 = peek().t === '_' ? {t: 'blank'} : expect('NAME').v; }
        if(at(':=') || at('=')){
          const op = next().t;
          expect('<-');
          const ch = parseExpr();
          return {kind: 'recv', key: n1, val: n2, ch, decl: op === ':='};
        }
        p = save;
      } catch(e){ if(!e || !e.__glexerr) throw e; p = save; }
    }
    if(at('<-')){
      next();
      const ch = parseExpr();
      return {kind: 'recvonly', ch};
    }
    // 发送: ch <- v
    const ch = parseExpr();
    expect('<-');
    const v = parseExpr();
    return {kind: 'send', ch, v};
  }

  /* --- 表达式 (优先级, 低到高) ---
     1 ||  2 &&  3 == != < <= > >=  4 + - | ^  5 * / % << >> & &^
     6 一元: + - ! ^ * <- &  7 后缀: () [] . <-  8 原子 */
  function parseExpr(){ return parseBinary(0); }
  const BIN_LEVELS = [
    ['||'],
    ['&&'],
    ['==','!=','<','<=','>','>='],
    ['+','-','|','^'],
    ['*','/','%','<<','>>','&','&^'],
  ];
  function parseBinary(level){
    if(level >= BIN_LEVELS.length) return parseUnary();
    let e = parseBinary(level + 1);
    while(BIN_LEVELS[level].includes(peek().t)){
      const op = next().t;
      const r = parseBinary(level + 1);
      e = {t: 'bin', op, l: e, r};
    }
    return e;
  }
  function parseUnary(){
    const t = peek();
    if(t.t === '+' || t.t === '-' || t.t === '!' || t.t === '^' || t.t === '*' || t.t === '&' || t.t === '<-'){
      next();
      const e = parseUnary();
      return {t: 'un', op: t.t, e};
    }
    return parsePostfix();
  }
  function parsePostfix(){
    let e = parseAtom();
    while(true){
      if(at('(')) e = parseCall(e);
      else if(at('[') && (e.t === 'ident' || e.t === 'sel') && toks[p+1].t === 'NAME' && (/^[A-Z]/.test(toks[p+1].v || '') || GO_TYPE_NAMES.has(toks[p+1].v)) && toks[p+2].t === ']'){
        // 泛型实例化类型实参: NewStack[int](...) / NewStack[int]{...} — 跳过
        next(); next(); next();
        continue;
      }
      else if(at('[')) e = parseIndex(e);
      else if(at('.')){
        next();
        if(at('(')){
          // 类型断言 x.(T) / x.(type)
          next();
          if(at('type')){ next(); expect(')'); e = {t: 'typeassert', x: e, isTypeSwitch: true}; }
          else { const ty = parseType(); expect(')'); e = {t: 'typeassert', x: e, type: ty}; }
        } else {
          const name = expect('NAME').v;
          e = {t: 'sel', x: e, name};
        }
      }
      else if(at('{') && valueCtx > 0 && complitOff === 0 && (e.t === 'ident' || e.t === 'sel')) e = parseComposite(e);
      else break;
    }
    return e;
  }
  function parseCall(f){
    expect('(');
    const args = [];
    let spread = false;
    while(!at(')')){
      if(at('...')){ next(); spread = true; }
      valueCtx++;
      args.push(parseExpr());
      valueCtx--;
      if(at(',')){ next(); continue; }
      break;
    }
    expect(')');
    return {t: 'call', f, args, spread};
  }
  function parseIndex(x){
    expect('[');
    // 可能是切片 a[i:j] a[i:] a[:j] a[:] a[i:j:k]
    let low = null, high = null, max = null, isSlice = false;
    if(!at(':')) low = parseExpr();
    if(at(':')){
      isSlice = true; next();
      if(!at(']') && !at(':')) high = parseExpr();
      if(at(':')){ next(); if(!at(']')) max = parseExpr(); }
    }
    expect(']');
    return isSlice ? {t: 'slice', x, low, high, max} : {t: 'index', x, i: low};
  }
  function parseComposite(x){
    // x 必须是命名类型: []T{...} map[K]V{...} / T{...}
    // x 已解析为 expr: []T 会解析为 index? — 特殊处理: 在 parseAtom/parseUnary 层拦截
    // 此处仅处理命名类型 T{...} — x 是 sel/name
    expect('{');
    const items = [];
    while(!at('}')){
      if(at('NAME') && toks[p+1].t === ':'){
        const key = next().v;
        next();
        valueCtx++;
        items.push({key, v: parseExpr()});
        valueCtx--;
      } else {
        valueCtx++;
        items.push({v: parseExpr()});
        valueCtx--;
      }
      if(at(',')){ next(); if(at('}')) break; continue; }
      break;
    }
    expect('}');
    return {t: 'complit', typeExpr: x, items};
  }

  function parseAtom(){
    const t = peek();
    switch(t.t){
      case 'INT': next(); return {t: 'int', v: t.v};
      case 'FLOAT': next(); return {t: 'float', v: t.v};
      case 'STRING': next(); return {t: 'str', v: t.v};
      case 'CHAR': next(); return {t: 'char', v: t.v};
      case 'NAME': {
        next();
        let e = {t: 'ident', name: t.v};
        while(at('.') && toks[p+1].t === 'NAME' && toks[p+2] && (toks[p+2].t === 'STRING' || true) && false){ /* 不处理 */ break; }
        return e;
      }
      case '(': {
        next();
        const e = parseExpr();
        expect(')');
        return e;
      }
      case 'func': {
        next();
        const params = parseParams();
        const results = parseResults();
        const body = parseBlock();
        return {t: 'func lit', params, results, body};
      }
      case '[': {
        // []T{...} 或 [N]T{...} 类型 + 复合字面量
        next();
        let el;
        if(at(']')){ next(); el = parseType(); }
        else { const n = parseExpr(); expect(']'); el = parseType(); }
        if(at('{')){
          next();
          const items = [];
          while(!at('}')){
            if(at('NAME') && toks[p+1].t === ':'){ const k = next().v; next(); items.push({key: k, v: parseExpr()}); }
            else items.push({v: parseExpr()});
            if(at(',')){ next(); if(at('}')) break; continue; }
            break;
          }
          expect('}');
          return {t: 'complit', typeExpr: {t: 'slice', el}, items};
        }
        return {t: 'typeexpr', ty: {t: 'slice', el}};
      }
      case 'map': {
        next();
        expect('[');
        const k = parseType();
        expect(']');
        const v = parseType();
        if(at('{')){
          next();
          const items = [];
          while(!at('}')){
            const kk = parseExpr();
            expect(':');
            const vv = parseExpr();
            items.push({keyExpr: kk, v: vv});
            if(at(',')){ next(); if(at('}')) break; continue; }
            break;
          }
          expect('}');
          return {t: 'complit', typeExpr: {t: 'map', k, v}, items};
        }
        return {t: 'typeexpr', ty: {t: 'map', k, v}};
      }
      case 'struct': {
        const ty = parseStructType();
        if(at('{')){ /* 匿名 struct 字面量 — 罕见 */ }
        return {t: 'typeexpr', ty};
      }
      case 'interface': { const ty = parseInterfaceType(); return {t: 'typeexpr', ty}; }
      case 'chan': { next(); const el = parseType(); return {t: 'typeexpr', ty: {t: 'chan', el}}; }
      case '*': { next(); const el = parseType(); return {t: 'typeexpr', ty: {t: 'ptr', el}}; }
    }
    gerr('语法错误: 意外的 ' + tokDesc(t), t.line);
    return null;
  }

  skipSemis();
  return parseProgram();
}

globalThis.__goLex = lexGo;
  globalThis.__goParseRaw = parseGo;
  globalThis.__goParse = (src) => parseGo(src);
  globalThis.__goLexErr = GLexErr;
  globalThis.__goPanicCls = GPanic;
  globalThis.__goTypesSet = GTYPES;
})();
/* ============================================================
 * SamJS 自研 Go 引擎 — 第 2 部分：异步解释器核心(整合版)
 * goroutine / channel / select / defer / panic / recover / 指针
 * ============================================================ */
'use strict';
(function(){
const lexGo = globalThis.__goLex, parseGo = globalThis.__goParseRaw;
const GLexErr = globalThis.__goLexErr;
const GPanic = globalThis.__goPanicCls;

function isNum(v){ return typeof v === 'number' && !isNaN(v); }
function GStruct(typeName){ this.__struct = typeName || 'struct'; this.f = new Map(); }
function GChan(cap){ this.__chan = true; this.cap = cap || 0; this.buf = []; this.closed = false; this.sendQ = []; this.recvQ = []; }
function GPtr(cell){ this.__ptr = true; this.cell = cell; }
function GFuncVal(o){ this.__gfunc = true; Object.assign(this, o); }
function GError(msg, wrap){ this.__gerr = true; this.msg = msg; if(wrap !== undefined && wrap !== null) this.wrap = wrap; }
function Cell(v){ this.v = v; }
function GTuple(a){ this.__gtuple = true; this.a = a; }
function GMap(){ this.__gmap = true; this.m = new Map(); }
GMap.idSeq = 1;
function hashGKey(v){
  if(v === null || v === undefined) return 'N';
  if(typeof v === 'boolean') return 'b:' + v;
  if(typeof v === 'number') return 'n:' + v;
  if(typeof v === 'string') return 's:' + v;
  return 'o:' + (v.__id || (v.__id = ++GMap.idSeq));
}
/* ===== 性能: 同步快速路径基建 ===== */
const GSLOW = {__gslow: true};   // 同步求值失败哨兵
const G_SYNC_BUILTINS = new Set(['make','new','append','len','cap','delete','close','panic','recover','copy','print','println','error','nil','min','max','complex','real','imag']);
function gSyncable2(e, iv, bound){
  switch(e.t){
    case 'call': {
      if(e.f.t !== 'ident') return false;         // sel/方法/间接调用 → 异步路径
      const nm = e.f.name;
      if(bound && bound.has(nm)) return false;    // 名字被局部绑定 → 运行期对象不可静态信任
      if(G_SYNC_BUILTINS.has(nm)) return (e.args || []).every((x) => gSyncable2(x, iv, bound));
      const fd = iv && iv.funcs ? iv.funcs.get(nm) : null;
      if(fd && fd.__gfunc && fd.__syncGuess) return (e.args || []).every((x) => gSyncable2(x, iv, bound));
      return false;
    }
    case 'func lit': return true;
    default: return gSyncable2M(e, iv, bound);
  }
}
/* 自镜像: 容器型表达式走 gSyncable2 递归 (含 call 支持) — 供 bin/un/sel/index/slice/typeassert/complit */
function gSyncable2M(e, iv, bound){
  switch(e.t){
    case 'int': case 'float': case 'str': case 'char': case 'tuple': case 'ident': case 'blank': case 'func lit': return true;
    case 'call': return gSyncable2(e, iv, bound);
    case 'bin': return gSyncable2M(e.l, iv, bound) && gSyncable2M(e.r, iv, bound);
    case 'un': return e.op !== '<-' && e.op !== '++' && e.op !== '--' && gSyncable2M(e.e, iv, bound);
    case 'sel': return gSyncable2M(e.x, iv, bound);
    case 'index': return gSyncable2M(e.x, iv, bound) && gSyncable2M(e.i, iv, bound);
    case 'slice': return gSyncable2M(e.x, iv, bound) && (!e.low || gSyncable2M(e.low, iv, bound)) && (!e.high || gSyncable2M(e.high, iv, bound));
    case 'typeassert': return gSyncable2M(e.x, iv, bound);
    case 'complit':
      if(e.typeExpr.t !== 'slice' && e.typeExpr.t !== 'array' && e.typeExpr.t !== 'map' && e.typeExpr.t !== 'struct') return false;
      return e.items.every((it) => (!it.keyExpr || gSyncable2M(it.keyExpr, iv, bound)) && gSyncable2M(it.v, iv, bound));
    default: return gSyncable(e, iv, bound);
  }
}
/* 收集函数体内绑定的名字 (参数/短声明/var/赋值目标/for与if init/函数字面量参数) — 遮蔽防线 */
function gCollectBound(body, out){
  const walkStmt = (st) => {
    if(!st || typeof st !== 'object') return;
    switch(st.t){
      case 'block': for(const x of st.body) walkStmt(x); return;
      case 'expr': {
        const ex = st.expr || st.e;
        walkExpr(ex); return;
      }
      case 'decl':
      case 'shortvar': {
        const lh = st.lhs || (st.specs ? st.specs.flatMap((sp) => sp.names) : null);
        if(lh) for(const l of lh){ if(typeof l === 'string') out.add(l); else if(l && l.t === 'ident') out.add(l.name); }
        const rh = st.rhs || (st.specs ? st.specs.flatMap((sp) => sp.values || []) : null);
        if(rh) for(const r of rh) walkExpr(r);
        return;
      }
      case 'assign': {
        for(const l of st.lhs || []) if(l && l.t === 'ident') out.add(l.name);
        for(const r of st.rhs || []) walkExpr(r);
        return;
      }
      case 'incdec': if(st.e && st.e.t === 'ident') out.add(st.e.name); return;
      case 'if': { if(st.init) walkStmt(st.init); walkExpr(st.cond); for(const x of st.then || []) walkStmt(x); for(const x of st.els || []) walkStmt(x); return; }
      case 'for': { if(st.init) walkStmt(st.init); if(st.cond) walkExpr(st.cond); if(st.post) walkStmt(st.post); for(const x of st.body || []) walkStmt(x); return; }
      case 'range': { for(const l of st.vars || []) if(l && l.t === 'ident') out.add(l.name); walkExpr(st.iter); for(const x of st.body || []) walkStmt(x); return; }
      case 'return': for(const r of st.exprs || []) walkExpr(r); return;
      case 'func': {
        for(const p of st.params || []) out.add(p.name);
        for(const x of st.body || []) walkStmt(x);
        return;
      }
      default: return;
    }
  };
  const walkExpr = (e) => {
    if(!e || typeof e !== 'object') return;
    if(e.t === 'func lit'){ for(const p of e.params || []) out.add(p.name); for(const x of e.body || []) walkStmt(x); return; }
    gSyncWalkChildren(e, walkExpr);
  };
  for(const st of body || []) walkStmt(st);
}
function gSyncWalkChildren(e, walkExpr){
  for(const k of ['l', 'r', 'e', 'x', 'i', 'low', 'high']){
    const c = e[k];
    if(c && typeof c === 'object' && c.t) walkExpr(c);
  }
  if(Array.isArray(e.args)) for(const a of e.args) walkExpr(a);
  if(Array.isArray(e.items)) for(const it of e.items){ if(it && it.v) walkExpr(it.v); if(it && it.keyExpr) walkExpr(it.keyExpr); }
}
function gSyncable(e){
  switch(e.t){
    case 'int': case 'float': case 'str': case 'char': case 'tuple': case 'ident': case 'blank': return true;
    case 'bin': return gSyncable(e.l) && gSyncable(e.r);
    case 'un': return e.op !== '<-' && e.op !== '++' && e.op !== '--' && gSyncable(e.e);
    case 'sel': return gSyncable(e.x);
    case 'index': return gSyncable(e.x) && gSyncable(e.i);
    case 'slice': return gSyncable(e.x) && (!e.low || gSyncable(e.low)) && (!e.high || gSyncable(e.high));
    case 'typeassert': return gSyncable(e.x);
    case 'func lit': return true;
    case 'complit':
      if(e.typeExpr.t !== 'slice' && e.typeExpr.t !== 'array' && e.typeExpr.t !== 'map' && e.typeExpr.t !== 'struct') return false;
      return e.items.every((it) => (!it.keyExpr || gSyncable(it.keyExpr)) && gSyncable(it.v));
    default: return false;
  }
}
function gStmtSyncable(st, iv, bound){
  switch(st.t){
    case 'empty': case 'break': case 'continue': return true;
    case 'expr': return (Array.isArray(st.e) ? st.e : [st.e]).every((x) => gSyncable2(x, iv, bound));
    case 'assign':
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable2(st.rhs[0].x, iv, bound) && gSyncable2(st.rhs[0].i, iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'call') return gSyncable2(st.rhs[0], iv, bound);   // v, ok := f()
      if(st.rhs.length === 1 && st.lhs.length === 1) return !(st.rhs[0].t === 'un' && st.rhs[0].op === '<-') && gSyncable2(st.rhs[0], iv, bound) && gSyncable2(st.lhs[0], iv, bound);
      if(st.rhs.length > 1 && st.rhs.length === st.lhs.length) return st.rhs.every((x) => gSyncable2(x, iv, bound));   // a, b = f(), g()
      return false;
    case 'shortvar':
      if(st.rhs.length === 1 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-') return false;
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index') return gSyncable2(st.rhs[0].x, iv, bound) && gSyncable2(st.rhs[0].i, iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'call') return gSyncable2(st.rhs[0], iv, bound);
      if(st.rhs.length === 1 && st.lhs.length === 1) return gSyncable2(st.rhs[0], iv, bound);
      if(st.rhs.length > 1 && st.rhs.length === st.lhs.length) return st.rhs.every((x) => gSyncable2(x, iv, bound));
      return false;
    case 'if': return (!st.init || gStmtSyncable(st.init, iv, bound)) && gSyncable2(st.cond, iv, bound) && st.then.every((x) => gStmtSyncable(x, iv, bound)) && (!st.els || st.els.every((x) => gStmtSyncable(x, iv, bound)));
    case 'for':
      if(st.cond === null && st.body.length === 0) return false;   // 死循环留给异步路径 (看门狗可观测)
      return (!st.init || gStmtSyncable(st.init, iv, bound)) && (st.cond === null || gSyncable2(st.cond, iv, bound)) && (!st.post || gStmtSyncable(st.post, iv, bound)) && st.body.every((x) => gStmtSyncable(x, iv, bound));
    case 'block': return st.body.every((x) => gStmtSyncable(x, iv, bound));
    case 'return': return bound !== null && st.exprs.every((x) => gSyncable2(x, iv, bound));   // 顶层留异步; __sync 体内 exprs 须全同步
    default: return false;
  }
}
globalThis.__gSyncSlow = GSLOW;
globalThis.__gSyncBuiltins = G_SYNC_BUILTINS;
globalThis.__gSyncableFn = gSyncable;
globalThis.__gStmtSyncableFn = gStmtSyncable;
class GEnv {
  constructor(parent){ this.v = new Map(); this.parent = parent; }
  cell(n, create){
    let e = this;
    while(e){ const c = e.v.get(n); if(c !== undefined) return c; e = e.parent; }
    if(create){ const c = new Cell(undefined); this.v.set(n, c); return c; }
    return null;
  }
  declare(n, v){ const c = new Cell(v); this.v.set(n, c); return c; }
  get(n){
    const c = this.cell(n);
    if(!c){ const e = new Error('undefined: ' + n); e.__gnameerr = true; throw e; }
    return c.v;
  }
  set(n, v){
    const c = this.cell(n);
    if(!c){ const e = new Error('undefined: ' + n); e.__gnameerr = true; throw e; }
    c.v = v;
  }
}
class GBreak { constructor(){ this.__gbrk = true; } }
class GContinue { constructor(){ this.__gcnt = true; } }
class GReturn { constructor(vals){ this.__gret = true; this.vals = vals; } }
class GFall { constructor(){ this.__gfall = true; } }
const GTYPES_STR = new Set(['bool','byte','error','float32','float64','int','int8','int16','int32','int64',
  'rune','string','uint','uint8','uint16','uint32','uint64','uintptr','any']);

class GoInterp {
  constructor(o){
    o = o || {};
    this.out = o.out || (() => {});
    this.errOut = o.err || this.out;
    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.gfiles = Object.assign({}, o.files || {});
    this.ipos = 0;
    this.globals = new GEnv(null);
    this.types = new Map();
    this.methods = new Map();
    this.funcs = new Map();
    this.defers = [];
    this.goroutines = new Set();
    this.vclock = 0;            // 虚拟时钟(纳秒) — time.Sleep/After/Ticker 的确定性时间源
    this.vtimers = [];          // {at, res, ch} 定时器队列
    this._ticks = 0;            // 语句执行计数 — 调度泵的进展探测
    this.modules = new Map();
    this._currentPanic = null;
    this.depth = 0;
  }
  readLine(){
    if(this.ipos >= this.stdin.length) return null;
    const nl = this.stdin.indexOf('\n', this.ipos);
    if(nl < 0){ const s = this.stdin.slice(this.ipos); this.ipos = this.stdin.length; return s; }
    const s = this.stdin.slice(this.ipos, nl);
    this.ipos = nl + 1;
    return s;
  }

  async runTop(src){
    let prog;
    try { prog = parseGo(src); }
    catch(e){
      if(e && (e.__glexerr || e instanceof GLexErr)) return {ok: false, code: 1, error: './main.go:' + (e.line || 1) + ': ' + e.msg + '\n'};
      return {ok: false, code: 1, error: '解析错误: ' + (e && e.message || e) + '\n'};
    }
    try {
      for(const d of prog.decls){
        if(d.t === 'func' && !d.recv){
          const f = new GFuncVal({name: d.name, params: d.params, results: d.results, body: d.body, env: this.globals, iv: this});
          this.funcs.set(d.name, f);
          this.globals.declare(d.name, f);
        } else if(d.t === 'func' && d.recv){
          const clean = d.recv.type.replace(/^\*/, '');
          if(!this.methods.has(clean)) this.methods.set(clean, new Map());
          this.methods.get(clean).set(d.name, new GFuncVal({
            name: d.recv.name, params: d.params, results: d.results, body: d.body, env: this.globals, iv: this,
            recvName: d.recv.name, recvPtr: d.recv.type.startsWith('*'),
          }));
        } else if(d.t === 'typedecl'){
          for(const spec of d.specs) this.types.set(spec.name, spec.type);
        } else if(d.t === 'var' || d.t === 'const'){
          for(const spec of d.specs){
            if(spec.values.length){
              const vals = [];
              for(const v of spec.values) vals.push(await this.eval(v, this.globals));
              for(let i = 0; i < spec.names.length; i++) this.globals.declare(spec.names[i], vals[i % vals.length]);
            } else {
              for(const n of spec.names) this.globals.declare(n, this.zeroValue(spec.type));
            }
          }
        }
      }
      this.computeSyncFuncs();   // 同步函数快速路径标记 (不动点)
      const main = this.funcs.get('main');
      if(!main) return {ok: false, code: 1, error: '# command-line-arguments\n./main.go: undefined: main\n'};
      // 看门狗: 主协程独自阻塞在 channel 上 → deadlock
      const mainTask = this.callFunc(main, []);
      const pumpV = () => {
        // 虚拟时钟泵: 推进到最早到期并触发 (tick 计数停滞时)
        if(!this.vtimers.length) return false;
        this.vtimers.sort((x, y) => x.at - y.at);
        const now = this.vtimers[0].at;
        this.vclock = Math.max(this.vclock, now);
        const due = this.vtimers.filter(t => t.at <= now);
        this.vtimers = this.vtimers.filter(t => t.at > now);
        for(const t of due){
          if(t.ch && t.ch.__chan){ try { this.chanSendDirect(t.ch, t.at); } catch(e2){} }
          if(t.tick) t.tick();
          if(t.res) t.res();
        }
        return true;
      };
      const watchdog = new Promise((res) => {
        let lastT = -1;
        let stalled = 0;
        const check = setInterval(() => {
          if(this._ticks !== lastT){ lastT = this._ticks; stalled = 0; return; }
          if(pumpV()){ lastT = -1; stalled = 0; return; }
          stalled++;
          // 虚拟定时器挂起即不算死锁: pumpV 已推进, 若仍有定时器等待则继续等
          if(this.vtimers.length) return;
          if(this.goroutines.size === 0 && this._mainPending){
            clearInterval(check);
            res('deadlock');
          } else if(stalled > 300){
            // 15s 无任何进展(无定时器可推进) → 真·死锁
            clearInterval(check);
            res('deadlock');
          }
        }, 50);
        setTimeout(() => clearInterval(check), 60000);
      });
      this._mainPending = true;
      const raced = await Promise.race([mainTask, watchdog]);
      this._mainPending = false;
      if(raced === 'deadlock'){
        this.__done = true;
        this.vtimers = [];
        this.errOut('fatal error: all goroutines are asleep - deadlock!\n');
        return {ok: false, code: 2, deadlock: true};
      }
      // Go 语义: main 返回即程序退出 — 残余 goroutine 一并终止(泄漏不判死锁)
      this.__done = true;
      this.vtimers = [];
      this.goroutines.clear();
      return {ok: true, code: 0};
    } catch(e){
      this.__done = true;
      this.vtimers = [];
      this.goroutines.clear();
      return this.formatErr(e);
    }
  }

  formatErr(e){
    if(e && e.__gpanic){
      this.errOut('panic: ' + (e.msg || this.gStr(e.v)) + '\n\ngoroutine 1 [running]:\nmain.main()\n\t./main.go:1 +0x1a\n');
      return {ok: false, code: 2};
    }
    if(e && e.__gnameerr){
      return {ok: false, code: 1, error: './main.go:1:1: ' + e.message + '\n'};
    }
    if(e && (e.__glexerr || e instanceof GLexErr)){
      return {ok: false, code: 1, error: './main.go:' + (e.line || 1) + ': ' + e.msg + '\n'};
    }
    return {ok: false, code: 1, error: '引擎内部错误: ' + (e && e.message || e) + '\n'};
  }

  zeroValue(ty){
    if(!ty) return null;
    if(ty.t === 'named'){
      if(GTYPES_STR.has(ty.name)) return this.zeroValue({t: 'builtin', name: ty.name});
      if(this.types.has(ty.name)){
        const def = this.types.get(ty.name);
        if(def.t === 'struct') return this.newStruct(def);
        if(def.t === 'interface') return null;
        return this.zeroValue(def);
      }
      // 包限定类型: sync.WaitGroup / bytes.Buffer 等 → 调用包内同名构造器
      if(ty.name.includes('.')){
        const parts = ty.name.split('.');
        const mod = this.modules.get(parts[0]);
        if(mod && mod.ns.has(parts[1])){
          const f = mod.ns.get(parts[1]);
          if(f && f.__gnative){
            const r = f.fn([]);
            return r && r.then ? null : r;
          }
        }
      }
      return null;
    }
    if(ty.t === 'builtin'){
      const n = ty.name;
      if(['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','byte','rune','uintptr'].includes(n)) return 0;
      if(n === 'float32' || n === 'float64') return 0.0;
      if(n === 'string') return '';
      if(n === 'bool') return false;
      return null;
    }
    if(ty.t === 'slice' || ty.t === 'array') return [];
    if(ty.t === 'map') return new GMap();
    if(ty.t === 'struct') return this.newStruct(ty);
    if(ty.t === 'variadic') return [];
    return null;
  }
  newStruct(def){
    let name = 'struct';
    for(const [n, ty] of this.types){ if(ty === def){ name = n; break; } }
    const s = new GStruct(name);
    for(const f of def.fields){
      for(const n of f.names || []) s.f.set(n, new Cell(this.zeroValue(f.type)));
    }
    return s;
  }

  /* ---------- channel ---------- */
  async chanSend(ch, v){
    if(ch.closed) throw new GPanic(null, 'send on closed channel');
    if(ch.recvQ.length){ ch.recvQ.shift().res({v, closed: false}); return; }
    if(ch.buf.length < ch.cap){ ch.buf.push(v); return; }
    return new Promise((res) => { ch.sendQ.push({v, res}); });
  }
  async chanRecv(ch){
    if(ch.buf.length){
      const v = ch.buf.shift();
      if(ch.sendQ.length){ const s = ch.sendQ.shift(); ch.buf.push(s.v); if(s.res) s.res(); }
      return {v, closed: false};
    }
    if(ch.sendQ.length){ const s = ch.sendQ.shift(); if(s.res) s.res(); return {v: s.v, closed: false}; }
    if(ch.closed) return {v: null, closed: true};
    return new Promise((res) => { ch.recvQ.push({res}); });
  }
  chanClose(ch){
    if(ch.closed) throw new GPanic(null, 'close of closed channel');
    ch.closed = true;
    while(ch.recvQ.length) ch.recvQ.shift().res({v: null, closed: true});
    while(ch.sendQ.length){ const s = ch.sendQ.shift(); if(s.res) s.res(); }
  }

  /* ---------- 语句 ---------- */
  exec(st, env){
    if(st.__sy === undefined) st.__sy = gStmtSyncable(st, this, null);
    if(st.__sy === true){
      const v = this.exS(st, env);
      if(v !== GSLOW) return v;
      throw new GPanic(null, '内部错误: 同步语句意外回退 (' + st.t + ')');
    }
    return this.execA(st, env);
  }
  exBlockS(body, env){
    for(const s of body) this.exS(s, env);
  }
  /* 同步赋值目标解析: 镜像 assignTo 的同步子集 */
  assignToS(lhs, val, env){
    if(lhs.t === 'ident'){
      const c = env.cell(lhs.name, true);
      c.v = val;
      return;
    }
    if(lhs.t === 'blank') return;
    if(lhs.t === 'index'){
      const obj = this.evS(lhs.x, env);
      if(obj === GSLOW) return GSLOW;
      const idx = this.evS(lhs.i, env);
      if(idx === GSLOW) return GSLOW;
      if(Array.isArray(obj)) obj[typeof idx === 'number' ? idx : parseInt(idx)] = val;
      else if(obj && obj.__gmap) obj.m.set(hashGKey(idx), [idx, val]);
      else if(typeof obj === 'string') throw new GPanic(null, '无法修改字符串内容');
      return;
    }
    if(lhs.t === 'sel'){
      const raw = this.evS(lhs.x, env);
      if(raw === GSLOW) return GSLOW;
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      if(obj && obj.__gprops){ obj[lhs.name] = val; return; }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = this.evS(lhs.e, env);
      if(p === GSLOW) return GSLOW;
      if(p && p.__ptr){ p.cell.v = val; return; }
      throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
    }
    throw new GPanic(null, '无法赋值到该表达式');
  }
  /* 同步语句执行器: 仅被静态判定的语句调用 (整棵子树可同步, 不回退) */
  exS(st, env){
    switch(st.t){
      case 'empty': return;
      case 'block': {
        const be = new GEnv(env);
        this.exBlockS(st.body, be);
        return;
      }
      case 'expr': {
        const items = Array.isArray(st.e) ? st.e : [st.e];
        for(const e of items){
          const v = this.evS(e, env);
          if(v === GSLOW) return GSLOW;
        }
        return;
      }
      case 'incdec': {
        const cur = this.evS(st.e, env);
        if(cur === GSLOW) return GSLOW;
        const r = this.assignToS(st.e, cur + (st.op === '++' ? 1 : -1), env);
        return r === undefined ? undefined : GSLOW;
      }
      case 'assign': {
        if(st.rhs.length === st.lhs.length && st.rhs.length > 1){
          // 多值并行赋值: 先全部求值再逐个赋值 (Go 语义)
          const vals = [];
          for(const r of st.rhs){ const v = this.evS(r, env); if(v === GSLOW) return GSLOW; vals.push(v); }
          for(let i = 0; i < st.lhs.length; i++){
            const rv = this.assignToS(st.lhs[i], vals[i] !== undefined ? vals[i] : null, env);
            if(rv === GSLOW) return GSLOW;
          }
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length > 1 && st.rhs[0].t === 'call'){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const parts = v && v.__gtuple ? v.a : (v === null ? [null] : [v]);
          for(let i = 0; i < st.lhs.length; i++){
            const rv = this.assignToS(st.lhs[i], parts[i] !== undefined ? parts[i] : null, env);
            if(rv === GSLOW) return GSLOW;
          }
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = this.evS(st.rhs[0].x, env);
          if(mobj === GSLOW) return GSLOW;
          if(mobj && mobj.__gmap){
            const mkey = this.evS(st.rhs[0].i, env);
            if(mkey === GSLOW) return GSLOW;
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            const r1 = this.assignToS(st.lhs[0], mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), env);
            if(r1 === GSLOW) return GSLOW;
            const r2 = this.assignToS(st.lhs[1], mhas, env);
            return r2 === undefined ? undefined : GSLOW;
          }
          return GSLOW;
        }
        if(st.rhs.length === 1 && st.lhs.length === 1){
          if(st.op === '='){
            const v = this.evS(st.rhs[0], env);
            if(v === GSLOW) return GSLOW;
            return this.assignToS(st.lhs[0], v, env) === undefined ? undefined : GSLOW;
          }
          const op = st.op.slice(0, -1);
          const cur = this.evS(st.lhs[0], env);
          if(cur === GSLOW) return GSLOW;
          const rv = this.evS(st.rhs[0], env);
          if(rv === GSLOW) return GSLOW;
          return this.assignToS(st.lhs[0], this.binop(op, cur, rv), env) === undefined ? undefined : GSLOW;
        }
        return GSLOW;
      }
      case 'shortvar': {
        if(st.rhs.length === st.lhs.length && st.rhs.length > 1){
          const vals = [];
          for(const r of st.rhs){ const v = this.evS(r, env); if(v === GSLOW) return GSLOW; vals.push(v); }
          this.bindNames(st.lhs, vals, env);
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length > 1 && st.rhs[0].t === 'call'){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const parts = v && v.__gtuple ? v.a : [v];
          this.bindNames(st.lhs, parts, env);
          return;
        }
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = this.evS(st.rhs[0].x, env);
          if(mobj === GSLOW) return GSLOW;
          if(mobj && mobj.__gmap){
            const mkey = this.evS(st.rhs[0].i, env);
            if(mkey === GSLOW) return GSLOW;
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            this.bindNames(st.lhs, [mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), mhas], env);
            return;
          }
          return GSLOW;
        }
        if(st.rhs.length === 1 && st.lhs.length === 1){
          const v = this.evS(st.rhs[0], env);
          if(v === GSLOW) return GSLOW;
          const nm = this.lhsName(st.lhs[0]);
          if(nm === '_') return;
          env.declare(nm, v);
          return;
        }
        return GSLOW;
      }
      case 'if': {
        const ie = st.init ? new GEnv(env) : env;
        if(st.init) this.exS(st.init, ie);
        const c = this.evS(st.cond, ie);
        if(c === GSLOW) return GSLOW;
        if(this.truthy(c)) this.exBlockS(st.then, ie);
        else if(st.els) this.exBlockS(st.els, ie);
        return;
      }
      case 'for': {
        const fe = new GEnv(env);
        if(st.init) this.exS(st.init, fe);
        while(st.cond === null || this.truthy(this.evS(st.cond, fe))){
          try {
            this.exBlockS(st.body, fe);
            if(st.post) this.exS(st.post, fe);
          } catch(e){
            if(e instanceof GBreak) break;
            if(e instanceof GContinue) continue;
            throw e;
          }
        }
        return;
      }
      case 'return': {
        const vals = [];
        if(st.exprs.length){
          if(st.exprs.length === 1){
            const v = this.evS(st.exprs[0], env);
            if(v === GSLOW) return GSLOW;
            const parts = v && v.__gtuple ? v.a : null;
            if(parts) vals.push(...parts);
            else vals.push(v);
          } else {
            for(const e of st.exprs){
              const v = this.evS(e, env);
              if(v === GSLOW) return GSLOW;
              vals.push(v);
            }
          }
        }
        throw new GReturn(vals);
      }
      case 'break': throw new GBreak();
      case 'continue': throw new GContinue();
      default: return GSLOW;
    }
  }
  /* 同步函数执行器: 仅 __sync 函数 (分析保证无 defer/阻塞/未覆盖语句) */
  callFuncS(f, args){
    const env = new GEnv(f.env);
    let ai = 0;
    for(const pp of f.params || []){
      if(pp.type && pp.type.t === 'variadic'){ env.declare(pp.name || 'args', args.slice(ai)); ai = args.length; continue; }
      env.declare(pp.name || ('a' + ai), ai < args.length ? args[ai] : this.zeroValue(pp.type));
      ai++;
    }
    if(f.recvName !== undefined && f.recvName !== null) env.declare(f.recvName, f.recvVal);
    try {
      for(const st of f.body || []){
        const r = this.exS(st, env);
        if(r === GSLOW) throw new GPanic(null, '内部错误: __sync 函数体内语句意外回退 (' + st.t + ')');
      }
      return null;
    } catch(e){
      if(e instanceof GReturn) return e.vals.length === 0 ? null : e.vals.length === 1 ? e.vals[0] : new GTuple(e.vals);
      throw e;
    }
  }
  /* 不动点标记无阻塞函数: 乐观初值 true, 迭代至收敛 (≤8 轮) */
  computeSyncFuncs(){
    const fset = [];
    for(const [, f] of this.funcs){ if(f && f.__gfunc) fset.push(f); }
    for(const [, mm] of this.methods){ for(const [, f] of mm){ if(f && f.__gfunc) fset.push(f); } }
    for(const f of fset) f.__syncGuess = true;
    for(let round = 0; round < 8; round++){
      let changed = false;
      for(const f of fset){
        const bound = new Set();
        for(const p of f.params || []) if(p.name) bound.add(p.name);
        if(f.recvName) bound.add(f.recvName);
        gCollectBound(f.body, bound);
        const ok = (f.body || []).every((st) => gStmtSyncable(st, this, bound));
        if(ok !== f.__syncGuess){ f.__syncGuess = ok; changed = true; }
      }
      if(!changed) break;
    }
    for(const f of fset) f.__sync = f.__syncGuess;
  }
  async execA(st, env){
    this._ticks = (this._ticks || 0) + 1;
    switch(st.t){
      case 'empty': return;
      case 'block': { const be = new GEnv(env); for(const s of st.body) await this.exec(s, be); return; }
      case 'expr': {
        const items = Array.isArray(st.e) ? st.e : [st.e];
        for(const e of items) await this.eval(e, env);
        return;
      }
      case 'chsend': {
        const ch = await this.eval(st.ch, env);
        await this.chanSend(ch, await this.eval(st.v, env));
        return;
      }
      case 'shortvar': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-'){
          const ch = await this.eval(st.rhs[0].e, env);
          const r = await this.chanRecv(ch);
          this.bindNames(st.lhs, [r.v, !r.closed], env);
          return;
        }
        // v, ok := m[k] — map 双值读
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = await this.eval(st.rhs[0].x, env);
          if(mobj && mobj.__gmap){
            const mkey = await this.eval(st.rhs[0].i, env);
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            this.bindNames(st.lhs, [mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), mhas], env);
            return;
          }
        }
        if(st.rhs.length === 1 && st.lhs.length > 1){
          const v = await this.eval(st.rhs[0], env);
          const parts = v && v.__gtuple ? v.a : [v];
          this.bindNames(st.lhs, parts, env);
          return;
        }
        // Go 语义: 先全部求值 RHS (支持 a, b := b, a)
        const svVals = [];
        for(let i = 0; i < st.rhs.length; i++) svVals.push(await this.eval(st.rhs[i], env));
        for(let i = 0; i < st.lhs.length; i++){
          const nm = this.lhsName(st.lhs[i]);
          if(nm === '_') continue;
          env.declare(nm || ('tmp' + i), svVals[i]);
        }
        return;
      }
      case 'assign': {
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'un' && st.rhs[0].op === '<-'){
          const ch = await this.eval(st.rhs[0].e, env);
          const r = await this.chanRecv(ch);
          await this.assignTo(st.lhs[0], r.v, env);
          await this.assignTo(st.lhs[1], !r.closed, env);
          return;
        }
        // v, ok = m[k] — map 双值读
        if(st.rhs.length === 1 && st.lhs.length === 2 && st.rhs[0].t === 'index'){
          const mobj = await this.eval(st.rhs[0].x, env);
          if(mobj && mobj.__gmap){
            const mkey = await this.eval(st.rhs[0].i, env);
            const mh = hashGKey(mkey);
            const mhas = mobj.m.has(mh);
            await this.assignTo(st.lhs[0], mhas ? mobj.m.get(mh)[1] : (mobj.valType ? this.zeroValue(mobj.valType) : null), env);
            await this.assignTo(st.lhs[1], mhas, env);
            return;
          }
        }
        if(st.rhs.length === 1 && st.lhs.length > 1){
          const v = await this.eval(st.rhs[0], env);
          const parts = v && v.__gtuple ? v.a : [v];
          for(let i = 0; i < st.lhs.length; i++) await this.assignTo(st.lhs[i], parts[i] !== undefined ? parts[i] : null, env);
          return;
        }
        // Go 语义: 多重赋值先全部求值 RHS 再逐个赋值 (支持 a, b = b, a 交换)
        const rhVals = st.rhs.map((r) => (st.op === '=' ? null : r));
        if(st.op === '='){
          for(let i = 0; i < st.rhs.length; i++) rhVals[i] = await this.eval(st.rhs[i], env);
        }
        for(let i = 0; i < st.lhs.length; i++){
          if(st.op === '='){ await this.assignTo(st.lhs[i], rhVals[i], env); }
          else {
            const op = st.op.slice(0, -1);
            const cur = await this.eval(st.lhs[i], env);
            await this.assignTo(st.lhs[i], this.binop(op, cur, await this.eval(st.rhs[i], env)), env);
          }
        }
        return;
      }
      case 'incdec': {
        const cur = await this.eval(st.e, env);
        await this.assignTo(st.e, cur + (st.op === '++' ? 1 : -1), env);
        return;
      }
      case 'var': case 'const': {
        for(const spec of st.specs){
          if(spec.values.length){
            for(let i = 0; i < spec.names.length; i++) env.declare(spec.names[i], await this.eval(spec.values[i], env));
          } else {
            for(const n of spec.names) env.declare(n, this.zeroValue(spec.type));
          }
        }
        return;
      }
      case 'typedecl': {
        for(const spec of st.specs) this.types.set(spec.name, spec.type);
        return;
      }
      case 'if': {
        const ie = st.init ? new GEnv(env) : env;
        if(st.init) await this.exec(st.init, ie);
        if(this.truthy(await this.eval(st.cond, ie))) await this.execBlock(st.then, ie);
        else if(st.els) for(const s of st.els) await this.exec(s, ie);
        return;
      }
      case 'for': {
        const fe = new GEnv(env);
        if(st.init) await this.exec(st.init, fe);
        while(st.cond === null || this.truthy(await this.eval(st.cond, fe))){
          try {
            await this.execBlock(st.body, fe);
            if(st.post) await this.exec(st.post, fe);
          } catch(e){
            if(e instanceof GBreak) break;
            if(e instanceof GContinue) continue;
            throw e;
          }
        }
        return;
      }
      case 'range': {
        const re = new GEnv(env);
        const iter = await this.eval(st.iter, re);
        await this.execRange(st, iter, re);
        return;
      }
      case 'switch': {
        const se = new GEnv(env);
        if(st.init) await this.exec(st.init, se);
        const tag = st.tag ? await this.eval(st.tag, se) : null;
        for(let ci = 0; ci < st.cases.length; ci++){
          const cs = st.cases[ci];
          if(cs.conds === null) continue;
          let matched = false;
          for(const cd of cs.conds){
            if(this.gEq(tag, await this.eval(cd.e, se))){ matched = true; break; }
          }
          if(!matched) continue;
          try { await this.execCaseBody(cs.body, se); }
          catch(e){
            if(e instanceof GBreak) return;
            if(e instanceof GFall){
              const next2 = st.cases[ci + 1];
              if(next2){ try { await this.execCaseBody(next2.body, se); } catch(e2){ if(!(e2 instanceof GBreak)) throw e2; } }
              return;
            }
            throw e;
          }
          return;
        }
        for(const cs of st.cases){
          if(cs.conds === null){
            try { await this.execCaseBody(cs.body, se); } catch(e){ if(e instanceof GBreak) return; throw e; }
            return;
          }
        }
        return;
      }
      case 'typeswitch': {
        const te = new GEnv(env);
        if(st.init) await this.exec(st.init, te);
        const x = await this.eval(st.tag, te);
        for(const cs of st.cases){
          if(cs.conds === null){
            if(st.guardVar) te.declare(st.guardVar, x);
            try { await this.execCaseBody(cs.body, te); } catch(e){ if(e instanceof GBreak) return; throw e; }
            return;
          }
          for(const cd of cs.conds){
            let hit = false;
            if(cd.t === 'nilcase') hit = (x === null || x === undefined);
            else hit = this.typeMatches(x, cd.type);
            if(hit){
              if(st.guardVar) te.declare(st.guardVar, x);
              try { await this.execCaseBody(cs.body, te); } catch(e){ if(e instanceof GBreak) return; throw e; }
              return;
            }
          }
        }
        return;
      }
      case 'select': {
        await this.execSelect(st, env);
        return;
      }
      case 'go': {
        // Go 语义: go 语句的函数与实参立即求值
        const preFn = await this.eval(st.call.f, env);
        const preArgs = [];
        for(const a of st.call.args) preArgs.push(await this.eval(a, env));
        this.spawnGoroutinePre(preFn, preArgs);
        return;
      }
      case 'defer': {
        const preFn = await this.eval(st.call.f, env);
        const preArgs = [];
        for(const a of st.call.args) preArgs.push(await this.eval(a, env));
        let e2 = env, dl = null;
        while(e2){ if(e2.__defers !== undefined){ dl = e2.__defers; break; } e2 = e2.parent; }
        if(dl === null) dl = this.defers;
        dl.push({call: st.call, env, preFn, preArgs});
        return;
      }
      case 'return': {
        const vals = [];
        if(st.exprs.length){
          if(st.exprs.length === 1){
            const v = await this.eval(st.exprs[0], env);
            const parts = v && v.__gtuple ? v.a : null;
            if(parts) vals.push(...parts);
            else vals.push(v);
          } else {
            for(const e of st.exprs) vals.push(await this.eval(e, env));
          }
        }
        throw new GReturn(vals);
      }
      case 'break': throw new GBreak();
      case 'continue': throw new GContinue();
      case 'fallthrough': throw new GFall();
      case 'goto': return;
      case 'import': return;
    }
    throw new GPanic(null, '未知语句: ' + st.t);
  }

  lhsName(lhs){
    if(typeof lhs === 'string') return lhs;
    if(lhs && lhs.t === 'ident') return lhs.name;
    if(lhs && lhs.t === 'blank') return '_';
    return null;
  }
  bindNames(lhsList, vals, env){
    for(let i = 0; i < lhsList.length; i++){
      const nm = this.lhsName(lhsList[i]);
      if(nm === '_') continue;
      env.declare(nm || ('tmp' + i), vals[i] !== undefined ? vals[i] : null);
    }
  }
  async execCaseBody(body, env){
    const ce = new GEnv(env);
    for(const s of body) await this.exec(s, ce);
  }
  async execBlock(body, env){
    const be = new GEnv(env);
    for(const s of body) await this.exec(s, be);
  }

  async execRange(st, iter, env){
    const emit = async (k, v) => {
      try {
        if(st.key !== null && st.key !== undefined && st.key !== '_') env.declare(typeof st.key === 'string' ? st.key : this.lhsName(st.key) || 'k', k);
        if(st.val !== null && st.val !== undefined && st.val !== '_') env.declare(typeof st.val === 'string' ? st.val : this.lhsName(st.val) || 'v', v);
        await this.execBlock(st.body, env);
      } catch(e){
        if(e instanceof GBreak) return 'break';
        if(e instanceof GContinue) return 'cont';
        throw e;
      }
      return null;
    };
    if(Array.isArray(iter)){
      for(let i = 0; i < iter.length; i++){
        const r = await emit(i, iter[i]);
        if(r === 'break') return;
      }
      return;
    }
    if(typeof iter === 'string'){
      const chars = [...iter];
      for(let i = 0; i < chars.length; i++){
        const r = await emit(i, chars[i].charCodeAt(0));
        if(r === 'break') return;
      }
      return;
    }
    if(iter && iter.__gmap){
      const entries = [...iter.m.values()];
      for(const pair of entries){
        const r = await emit(pair[0], pair[1]);
        if(r === 'break') return;
      }
      return;
    }
    if(iter && iter.__chan){
      while(true){
        const r = await this.chanRecv(iter);
        if(r.closed) return;
        const rr = await emit(r.v, r.v);
        if(rr === 'break') return;
      }
    }
    if(isNum(iter)){
      for(let i = 0; i < iter; i++){
        const r = await emit(i, i);
        if(r === 'break') return;
      }
      return;
    }
    throw new GPanic(null, 'range 无法遍历该类型');
  }

  async execSelect(st, env){
    const ready = [];
    const chCache = new Map(); // case 下标 → {ch, v} — 通道只求值一次(避免 time.After() 双重求值注册到新通道)
    for(let ci = 0; ci < st.cases.length; ci++){
      const cs = st.cases[ci];
      if(cs.comm === null){ ready.push({cs, kind: 'default'}); continue; }
      const comm = cs.comm;
      const ch = await this.eval(comm.ch, env);
      if(!(ch && ch.__chan)) continue;
      if(comm.kind === 'send'){
        const v = await this.eval(comm.v, env);
        chCache.set(ci, {ch, v});
        if(!ch.closed && (ch.buf.length < ch.cap || ch.recvQ.length)) ready.push({cs, kind: 'send', ch, v});
      } else {
        chCache.set(ci, {ch});
        if(ch.buf.length || ch.sendQ.length || ch.closed) ready.push({cs, kind: 'recv', ch});
      }
    }
    if(ready.length){
      // Go 语义: 有任何可通信 case 就绪时绝不选 default (default 仅在零就绪时兜底)
      const real = ready.filter((p2) => p2.kind !== 'default');
      const pool = real.length ? real : ready;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      await this.execSelectCase(pick, env);
      return;
    }
    for(const cs of st.cases){
      if(cs.comm === null){ await this.execCaseBody(cs.body, env); return; }
    }
    const registrations = [];
    // 显式捕获 resolver: entry 闭包在 executor 作用域之外, 引用 res 会落到未定义变量(TypeError 被泵吞掉 → winner 永不 resolve)
    let resolveWinner = null;
    const winner = new Promise((res) => { resolveWinner = res; });
    let done = false;
    for(let ci = 0; ci < st.cases.length; ci++){
      const cs = st.cases[ci];
      const comm = cs.comm;
      if(comm === null) continue;
      const cached = chCache.get(ci);
      if(!cached) continue;
      const ch = cached.ch;
      if(comm.kind === 'send'){
        const v = cached.v;
        const entry = {v, res: () => {
          if(done) return;
          done = true;
          registrations.forEach(({cancel}) => cancel());
          this.chanSendDirect(ch, v);
          resolveWinner({cs, kind: 'send'});
        }};
        ch.sendQ.push(entry);
        registrations.push({cancel: () => { const i = ch.sendQ.indexOf(entry); if(i >= 0) ch.sendQ.splice(i, 1); }});
      } else {
        const entry = {res: (r) => {
          if(done) return;
          done = true;
          registrations.forEach(({cancel}) => cancel());
          resolveWinner({cs, kind: 'recv', r});
        }};
        ch.recvQ.push(entry);
        registrations.push({cancel: () => { const i = ch.recvQ.indexOf(entry); if(i >= 0) ch.recvQ.splice(i, 1); }});
      }
    }
    const picked = await winner;
    if(!picked) return;
    if(picked.kind === 'send'){ await this.execCaseBody(picked.cs.body, env); return; }
    const comm = picked.cs.comm;
    const r = picked.r;
    if(comm.kind === 'recv'){
      const n1 = comm.key, n2 = comm.val;
      if(n2 !== null && n2 !== undefined){
        if(n1 !== '_') env.declare(n1 === undefined ? 'v' : n1, r.v);
        if(n2 !== '_') env.declare(n2 === undefined ? 'ok' : n2, !r.closed);
      } else if(n1 !== undefined && n1 !== '_') env.declare(n1, r.v);
    }
    await this.execCaseBody(picked.cs.body, env);
  }
  async execSelectCase(pick, env){
    const comm = pick.cs.comm;
    if(pick.kind === 'default'){ await this.execCaseBody(pick.cs.body, env); return; }
    if(pick.kind === 'send'){
      await this.chanSend(pick.ch, pick.v);
      await this.execCaseBody(pick.cs.body, env);
      return;
    }
    const r = pick.r || await this.chanRecv(pick.ch);
    if(comm && comm.kind === 'recv' && comm.key !== undefined){
      const n1 = comm.key, n2 = comm.val;
      if(n2 !== null && n2 !== undefined){
        if(n1 !== '_') env.declare(n1 === undefined ? 'v' : n1, r.v);
        if(n2 !== '_') env.declare(n2 === undefined ? 'ok' : n2, !r.closed);
      } else if(n1 !== undefined && n1 !== '_') env.declare(n1, r.v);
    }
    await this.execCaseBody(pick.cs.body, env);
  }
  chanSendDirect(ch, v){
    if(ch.recvQ.length){ ch.recvQ.shift().res({v, closed: false}); return; }
    if(!ch.closed && ch.buf.length < ch.cap) ch.buf.push(v);
  }

  spawnGoroutinePre(preFn, preArgs){
    const g = {__blocked: false};
    const task = (async () => {
      this.goroutines.add(g);
      try {
        await this.callValue(preFn, preArgs.slice(), false);
      } catch(e){
        if(e && e.__gpanic) this.errOut('panic: ' + (e.msg || this.gStr(e.v)) + '\n');
      }
      finally { this.goroutines.delete(g); }
    })();
    return task;
  }

  async assignTo(lhs, val, env){
    if(lhs.t === 'ident'){
      const c = env.cell(lhs.name, true);
      c.v = val;
      return;
    }
    if(lhs.t === 'blank') return;
    if(lhs.t === 'index'){
      const obj = await this.eval(lhs.x, env);
      const idx = await this.eval(lhs.i, env);
      if(Array.isArray(obj)) obj[typeof idx === 'number' ? idx : parseInt(idx)] = val;
      else if(obj && obj.__gmap) obj.m.set(hashGKey(idx), [idx, val]);
      else if(typeof obj === 'string') throw new GPanic(null, '无法修改字符串内容');
      return;
    }
    if(lhs.t === 'sel'){
      const raw = await this.eval(lhs.x, env);
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(lhs.name)) obj.f.get(lhs.name).v = val;
        else obj.f.set(lhs.name, new Cell(val));
        return;
      }
      if(obj && obj.__gprops){ obj[lhs.name] = val; return; }
      throw new GPanic(null, '无法设置字段 ' + lhs.name);
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const p = await this.eval(lhs.e, env);
      if(p && p.__ptr){ p.cell.v = val; return; }
      throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
    }
    throw new GPanic(null, '无法赋值到该表达式');
  }

  deref(v){
    if(v && v.__ptr) return v.cell.v;
    return v;
  }

  typeMatches(v, ty){
    if(!ty) return false;
    if(ty.t === 'named'){
      const n = ty.name;
      if(n === 'string') return typeof v === 'string';
      if(['int','int8','int16','int32','int64'].includes(n)) return isNum(v) && Number.isInteger(v);
      if(['float32','float64'].includes(n)) return isNum(v);
      if(n === 'bool') return typeof v === 'boolean';
      if(n === 'error') return !!(v && (v.__gerr || (v.__struct && this.methods.has(v.__struct) && this.methods.get(v.__struct).has('Error'))));
      if(n === 'any') return true;
      if(v && v.__struct && v.__struct === n) return true;
      return false;
    }
    if(ty.t === 'slice') return Array.isArray(v);
    if(ty.t === 'map') return !!(v && v.__gmap);
    if(ty.t === 'ptr') return !!(v && v.__ptr);
    if(ty.t === 'chan') return !!(v && v.__chan);
    if(ty.t === 'struct') return !!(v && v.__struct);
    return false;
  }

  truthy(v){ return v === true; }
  gEq(a, b){
    if(a === b) return true;
    if(isNum(a) && isNum(b)) return a === b;
    if(typeof a === 'string' && typeof b === 'string') return a === b;
    if(typeof a === 'boolean' && typeof b === 'boolean') return a === b;
    if((a === null && b === undefined) || (a === undefined && b === null)) return true;
    if(a && a.__gerr && b && b.__gerr) return a.msg === b.msg;
    return false;
  }
  binop(op, a, b){
    if(typeof a === 'number' && typeof b === 'number'){
      switch(op){
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '%': return b === 0 ? null : a % b;
      }
    }
    if(op === '+'){
      if(typeof a === 'string' && typeof b === 'string') return a + b;
      if(typeof a === 'number' && typeof b === 'number') return a + b;
      throw new GPanic(null, 'invalid operation: 类型不匹配');
    }
    if(op === '-') return a - b;
    if(op === '*') return a * b;
    if(op === '/'){
      if(b === 0) throw new GPanic(null, 'runtime error: integer divide by zero');
      if(Number.isInteger(a) && Number.isInteger(b)) return Math.trunc(a / b);
      return a / b;
    }
    if(op === '%'){
      if(b === 0) throw new GPanic(null, 'runtime error: integer divide by zero');
      return a % b;
    }
    if(op === '==') return this.gEq(a, b);
    if(op === '!=') return !this.gEq(a, b);
    if(op === '<') return a < b;
    if(op === '<=') return a <= b;
    if(op === '>') return a > b;
    if(op === '>=') return a >= b;
    if(op === '&&') return this.truthy(a) && this.truthy(b);
    if(op === '||') return this.truthy(a) || this.truthy(b);
    if(op === '&') return a & b;
    if(op === '|') return a | b;
    if(op === '^') return a ^ b;
    if(op === '&^') return a & ~b;
    if(op === '<<') return a << b;
    if(op === '>>') return a >> b;
    throw new GPanic(null, '未知运算符 ' + op);
  }

  gStr(v){
    if(v === null || v === undefined) return '<nil>';
    if(typeof v === 'string') return v;
    if(typeof v === 'number') return String(v);
    if(typeof v === 'boolean') return v ? 'true' : 'false';
    if(Array.isArray(v)) return '[' + v.map(x => this.gStr(x)).join(' ') + ']';
    if(v && v.__gerr) return v.msg;
    if(v && v.__struct){
      const m = this.methods.get(v.__struct);
      if(m && (m.has('String') || m.has('Error'))){
        const mn = m.has('String') ? 'String' : 'Error';
        const f = m.get(mn);
        try {
          const r = this.callFuncSyncGeneric({...f, recvVal: v}, []);
          if(typeof r === 'string') return r;
        } catch(e){}
      }
      const parts = [];
      for(const [k, c] of v.f) parts.push(k + ':' + this.gStr(c.v));
      return '{' + parts.join(' ') + '}';
    }
    if(v && v.__gmap) return 'map[' + [...v.m.values()].map(p => this.gStr(p[0]) + ':' + this.gStr(p[1])).join(' ') + ']';
    if(v && v.__chan) return v.cap ? 'chan with buffer ' + v.cap : 'unbuffered chan';
    if(v && v.__ptr) return '0x' + (v.__id || (v.__id = ++GMap.idSeq)).toString(16);
    if(v && v.__gtuple) return '(' + v.a.map(x => this.gStr(x)).join(', ') + ')';
    return String(v);
  }
  callFuncSyncGeneric(f, args){
    const env = new GEnv(f.env);
    let ai = 0;
    for(const pp of f.params || []){
      env.declare(pp.name || ('a' + ai), args[ai] !== undefined ? args[ai] : (f.recvVal !== undefined ? f.recvVal : null));
      ai++;
    }
    if(f.recvName) env.declare(f.recvName, f.recvVal);
    const run = (st, env2) => {
      switch(st.t){
        case 'return': {
          const v = this.evalSync(st.exprs[0], env2);
          return v && v.__gtuple ? v.a : [v];
        }
        case 'expr': return this.evalSync(st.e, env2);
        case 'shortvar': {
          if(st.rhs.length === 1 && st.lhs.length > 1){
            const parts = this.evalSync(st.rhs[0], env2);
            for(let i = 0; i < st.lhs.length; i++) env2.declare(this.lhsName(st.lhs[i]) || ('t' + i), parts[i] !== undefined ? parts[i] : null);
            return null;
          }
          env2.declare(this.lhsName(st.lhs[0]) || 't0', this.evalSync(st.rhs[0], env2));
          return null;
        }
        case 'assign': {
          const c = env2.cell(this.lhsName(st.lhs[0]), true);
          if(c) c.v = this.evalSync(st.rhs[0], env2);
          return null;
        }
        case 'incdec': {
          const c = env2.cell(this.lhsName(st.e), true);
          if(c) c.v += st.op === '++' ? 1 : -1;
          return null;
        }
        case 'if': return this.truthy(this.evalSync(st.cond, env2)) ? runBlock(st.then, new GEnv(env2)) : (st.els ? runBlock(st.els, new GEnv(env2)) : null);
        case 'block': return runBlock(st.body, new GEnv(env2));
        case 'for': {
          const fe = new GEnv(env2);
          if(st.init) run(st.init, fe);
          let guard = 0;
          while((st.cond === null || this.evalSync(st.cond, fe)) && guard++ < 100000){
            runBlock(st.body, fe);
            if(st.post) run(st.post, fe);
          }
          return null;
        }
        case 'range': {
          const iter = this.evalSync(st.iter, env2);
          if(Array.isArray(iter)){
            for(let i = 0; i < iter.length; i++){
              const r2 = new GEnv(env2);
              if(st.key !== '_') r2.declare(this.lhsName(st.key) || 'k', i);
              if(st.val !== '_') r2.declare(this.lhsName(st.val) || 'v', iter[i]);
              runBlock(st.body, r2);
            }
          }
          return null;
        }
        default: return null;
      }
    };
    const runBlock = (body, env2) => { for(const s of body) run(s, env2); };
    let result = null;
    try {
      for(const s of f.body || []){
        const r2 = run(s, env);
        if(r2 !== null && r2 !== undefined){
          if(Array.isArray(r2)) result = r2.length === 1 ? r2[0] : new GTuple(r2);
          else if(r2 && r2.__gtuple) result = r2.a.length === 1 ? r2.a[0] : r2;
          else result = r2;
        }
      }
    } catch(e){ return null; }
    return result;
  }
  evalSync(e, env){
    switch(e.t){
      case 'int': case 'float': return e.v;
      case 'str': return e.v;
      case 'char': return typeof e.v === 'string' ? e.v.charCodeAt(0) : e.v;
      case 'ident': { if(e.name === 'nil') return null; if(e.name === 'true') return true; if(e.name === 'false') return false; const c = env.cell(e.name); return c ? c.v : (this.modules.get(e.name) || null); }
      case 'sel': {
        const raw = this.evalSync(e.x, env);
        const obj = raw && raw.__ptr ? raw.cell.v : raw;
        if(obj && obj.__struct){
          if(obj.f.has(e.name)) return obj.f.get(e.name).v;
          const ms = this.methods.get(obj.__struct);
          if(ms && ms.has(e.name)) return {...ms.get(e.name), recvVal: obj};
        }
        if(obj && obj.__gomod) return obj.ns.get(e.name) || null;
        if(obj && typeof obj === 'object' && typeof obj[e.name] !== 'function' && e.name in obj) return obj[e.name];
        return null;
      }
      case 'bin': {
        if(e.op === '&&') return this.truthy(this.evalSync(e.l, env)) && this.truthy(this.evalSync(e.r, env));
        if(e.op === '||') return this.truthy(this.evalSync(e.l, env)) || this.truthy(this.evalSync(e.r, env));
        return this.binop(e.op, this.evalSync(e.l, env), this.evalSync(e.r, env));
      }
      case 'un': {
        const v = this.evalSync(e.e, env);
        if(e.op === '-') return -v;
        if(e.op === '!') return !this.truthy(v);
        if(e.op === '^') return ~v;
        if(e.op === '*') return v && v.__ptr ? v.cell.v : v;
        return v;
      }
      case 'index': {
        const obj = this.evalSync(e.x, env);
        const idx = this.evalSync(e.i, env);
        if(Array.isArray(obj)) return obj[idx];
        if(obj && obj.__gmap){ const h = hashGKey(idx); return obj.m.has(h) ? obj.m.get(h)[1] : 0; }
        if(typeof obj === 'string') return obj.charCodeAt(idx);
        return null;
      }
      case 'call': {
        const f = this.evalSync(e.f, env);
        const args = e.args.map(a => this.evalSync(a, env));
        if(f && f.__gfunc) return this.callFuncSyncGeneric(f, args);
        if(f && f.__gnative) return f.fn(args);
        return null;
      }
      case 'complit': {
        const ty = e.typeExpr;
        if(ty.t === 'slice' || ty.t === 'array') return e.items.map(it => this.evalSync(it.v, env));
        if(ty.t === 'map'){
          const m = new GMap();
          for(const it of e.items){
            const k = it.keyExpr ? this.evalSync(it.keyExpr, env) : it.key;
            m.m.set(hashGKey(k), [k, this.evalSync(it.v, env)]);
          }
          return m;
        }
        if(ty.t === 'named' || ty.t === 'sel'){
          const def = this.types.get(ty.name);
          if(def && def.t === 'struct'){
            const s = new GStruct(ty.name);
            // 先按声明播种全部字段(位置式字面量/零值访问)
            const ordered = [];
            for(const fd of def.fields || []){
              if(fd.embed){ continue; }
              const nm = (fd.names && fd.names[0]) || fd.name;
              if(nm){ s.f.set(nm, new Cell(null)); ordered.push(nm); }
            }
            let pos = 0;
            for(const it of e.items){
              if(it.key !== undefined) s.f.set(it.key, new Cell(this.evalSync(it.v, env)));
              else { const nm = ordered[pos++]; if(nm) s.f.set(nm, new Cell(this.evalSync(it.v, env))); }
            }
            return s;
          }
        }
        return null;
      }
      default: return null;
    }
  }
}

globalThis.__goInterp = GoInterp;
globalThis.__goValues = {GStruct, GChan, GPtr, GFuncVal, GError, Cell, GMap, GTuple, GTYPES_STR, GEnv, GReturn, hashGKey, isNum, GBreak, GContinue, GFall};
})();
/* ============================================================
 * SamJS 自研 Go 引擎 — 第 3 部分：表达式求值 / 调用 / 标准库
 * fmt(strings/strconv/sort/math/errors/time/sync) 全部手写
 * ============================================================ */
'use strict';
(function(){
const GoInterp = globalThis.__goInterp;
const GSLOW = globalThis.__gSyncSlow;
const gSyncable = globalThis.__gSyncableFn;
const gStmtSyncable = globalThis.__gStmtSyncableFn;
const {GStruct, GChan, GPtr, GFuncVal, GError, Cell, GMap, GTypeDecl, GTuple, GTYPES_STR, GEnv, GReturn, hashGKey, GNameError} = globalThis.__goValues;
const GLexErr = globalThis.__goLexErr;
const GPanic = globalThis.__goPanicCls;

function GNative(name, fn){ this.__gnative = true; this.name = name; this.fn = fn; }
const isNum = (v) => typeof v === 'number' && !isNaN(v);
function GModule(name){ this.__gomod = true; this.name = name; this.ns = new Map(); }

/* ---------------- Cell 读写辅助 ---------------- */
function ptrGet(p){ const c = p.cell; return c.get ? c.get() : c.v; }
function ptrSet(p, v){ const c = p.cell; if(c.set) c.set(v); else c.v = v; }
function makeCell(getter, setter){ return {get: getter, set: setter}; }

GoInterp.prototype.eval = function(e, env){
  if(e.__sy !== false){
    const v = this.evS(e, env);
    if(v !== GSLOW){ e.__sy = true; return v; }
    e.__sy = false;
  }
  return this.evalA(e, env);
};
/* 同步表达式求值器: 镜像 evalA 语义 (无调用/无阻塞/无副作用); 不支持的形态返回 GSLOW */
GoInterp.prototype.evS = function(e, env){
  switch(e.t){
    case 'int': case 'float': return e.v;
    case 'str': return e.v;
    case 'char': return e.v.charCodeAt ? e.v.charCodeAt(0) : e.v;
    case 'ident': {
      if(e.name === 'nil') return null;
      if(e.name === 'true') return true;
      if(e.name === 'false') return false;
      const c = env.cell(e.name);
      if(c) return c.v;
      if(e.name === 'iota') return this.iotaVal || 0;
      if(this.modules.has(e.name)) return this.modules.get(e.name);
      { const e2 = new Error('undefined: ' + e.name); e2.__gnameerr = true; throw e2; }
    }
    case 'tuple': return e.items;
    case 'bin': {
      if(e.op === '&&'){
        const l = this.evS(e.l, env);
        if(l === GSLOW) return GSLOW;
        if(!this.truthy(l)) return false;
        const r = this.evS(e.r, env);
        return r === GSLOW ? GSLOW : this.truthy(r);
      }
      if(e.op === '||'){
        const l = this.evS(e.l, env);
        if(l === GSLOW) return GSLOW;
        if(this.truthy(l)) return true;
        const r = this.evS(e.r, env);
        return r === GSLOW ? GSLOW : this.truthy(r);
      }
      const l = this.evS(e.l, env);
      if(l === GSLOW) return GSLOW;
      const r = this.evS(e.r, env);
      return r === GSLOW ? GSLOW : this.binop(e.op, l, r);
    }
    case 'un': {
      if(e.op === '&'){
        const x = e.e;
        if(x.t === 'complit' || x.t === 'braceinit'){
          const obj = this.evS(x, env);
          if(obj === GSLOW) return GSLOW;
          return new GPtr(new Cell(obj));
        }
        if(x.t === 'ident'){
          const c = env.cell(x.name, true);
          return new GPtr(c);
        }
        if(x.t === 'sel'){
          const raw = this.evS(x.x, env);
          if(raw === GSLOW) return GSLOW;
          const obj = raw && raw.__ptr ? raw.cell.v : raw;
          if(obj && obj.__struct){
            if(!obj.f.has(x.name)) obj.f.set(x.name, new Cell(null));
            return new GPtr(obj.f.get(x.name));
          }
        }
        if(x.t === 'index'){
          const arr = this.evS(x.x, env);
          if(arr === GSLOW) return GSLOW;
          const idx = this.evS(x.i, env);
          if(idx === GSLOW) return GSLOW;
          if(Array.isArray(arr)) return new GPtr(makeCell(() => arr[idx], (v) => { arr[idx] = v; }));
        }
        throw new GPanic(null, '无法取该表达式的地址');
      }
      if(e.op === '*'){
        const p = this.evS(e.e, env);
        if(p === GSLOW) return GSLOW;
        if(p && p.__ptr) return ptrGet(p);
        if(p === null || p === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
        return p;
      }
      if(e.op === '<-') return GSLOW;
      const v = this.evS(e.e, env);
      if(v === GSLOW) return GSLOW;
      if(e.op === '-') return -v;
      if(e.op === '+') return v;
      if(e.op === '!') return !this.truthy(v);
      if(e.op === '^') return ~v;
      return v;
    }
    case 'sel': {
      const raw = this.evS(e.x, env);
      if(raw === GSLOW) return GSLOW;
      const obj = raw && raw.__ptr ? raw.cell.v : raw;
      if(obj && obj.__struct){
        if(obj.f.has(e.name)) return obj.f.get(e.name).v;
        const ms = this.methods.get(obj.__struct);
        if(ms && ms.has(e.name)){
          const f = ms.get(e.name);
          return {...f, recvVal: obj, name: e.name};
        }
        const def = this.types.get(obj.__struct);
        if(def && def.t === 'struct'){
          for(const fd of def.fields){
            if(fd.embed && fd.embed === e.name){
              const embedded = obj.f.get(e.name) ? obj.f.get(e.name).v : null;
              if(embedded) return embedded;
            }
          }
        }
        throw new GPanic(null, obj.__struct + ' 没有字段或方法 ' + e.name);
      }
      if(obj && obj.__gomod){
        if(!obj.ns.has(e.name)) throw new GNameError(obj.name + '.' + e.name);
        return obj.ns.get(e.name);
      }
      if(obj && typeof obj === 'object' && typeof obj[e.name] !== 'function' && e.name in obj) return obj[e.name];
      if(obj && obj.__gerr){
        if(e.name === 'Error') return new GNative('Error', () => obj.msg);
        return null;
      }
      if(obj && typeof obj === 'object' && typeof obj[e.name] === 'function'){
        const target = obj;
        return new GNative(e.name, (a) => target[e.name](...a));
      }
      if(obj && obj.__ptr) return GSLOW;
      if(obj === null || obj === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
      if(Array.isArray(obj) && e.name === 'len') return obj.length;
      throw new GPanic(null, '类型 ' + this.gStr(obj) + ' 没有成员 ' + e.name);
    }
    case 'index': {
      const obj = this.evS(e.x, env);
      if(obj === GSLOW) return GSLOW;
      const idx = this.evS(e.i, env);
      if(idx === GSLOW) return GSLOW;
      if(Array.isArray(obj)){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj[i];
      }
      if(typeof obj === 'string'){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj.charCodeAt(i);
      }
      if(obj && obj.__gmap){
        const h = hashGKey(idx);
        if(obj.m.has(h)) return obj.m.get(h)[1];
        if(obj.valType) return this.zeroValue(obj.valType);
        return null;
      }
      if(obj && obj.__ptr) return GSLOW;
      throw new GPanic(null, '该类型不支持下标');
    }
    case 'slice': {
      const obj = this.evS(e.x, env);
      if(obj === GSLOW) return GSLOW;
      const low = e.low ? this.evS(e.low, env) : 0;
      if(low === GSLOW) return GSLOW;
      const high = e.high ? this.evS(e.high, env) : (Array.isArray(obj) ? obj.length : obj.length);
      if(high === GSLOW) return GSLOW;
      if(Array.isArray(obj)){
        if(low > high || high > obj.length) throw new GPanic(null, 'runtime error: slice bounds out of range [' + low + ':' + high + ']');
        return obj.slice(low, high);
      }
      if(typeof obj === 'string') return obj.slice(low, high);
      throw new GPanic(null, '该类型不支持切片');
    }
    case 'typeassert': {
      const x = this.evS(e.x, env);
      if(x === GSLOW) return GSLOW;
      if(e.isTypeSwitch) return x;
      if(this.typeMatches(x, e.type)) return x;
      throw new GPanic(null, 'interface conversion: 类型断言失败');
    }
    case 'func lit':
      return new GFuncVal({name: '<closure>', params: e.params, results: e.results, body: e.body, env, iv: this});
    case 'call': {
      // 同步调用快速路径: B 内建直调(非 Promise) / __sync 用户函数 callFuncS
      if(e.f.t === 'ident'){
        const c = env.cell(e.f.name);
        if(c){
          const f = c.v;
          if(f && f.__gfunc && f.__sync){
            const args = [];
            for(const a of e.args || []){ const v = this.evS(a, env); if(v === GSLOW) return GSLOW; args.push(v); }
            return this.callFuncS(f, args);
          }
          if(f && f.__gnative && globalThis.__gSyncBuiltins.has(e.f.name)){
            const args = [];
            for(const a of e.args || []){ const v = this.evS(a, env); if(v === GSLOW) return GSLOW; args.push(v); }
            const rv = f.fn(args);
            return (rv && typeof rv.then === 'function') ? GSLOW : rv;
          }
        }
      }
      return GSLOW;
    }
    case 'complit': {
      const ty = e.typeExpr;
      if(ty.t === 'slice' || ty.t === 'array'){
        const arr = [];
        for(const item of e.items){
          if(item.key !== undefined && item.keyExpr === undefined){
            const idx = parseInt(item.key);
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            arr[idx] = v;
          } else {
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            arr.push(v);
          }
        }
        return arr;
      }
      if(ty.t === 'map'){
        const m = new GMap();
        m.valType = ty.v;
        for(const item of e.items){
          const k = item.keyExpr ? this.evS(item.keyExpr, env) : item.key;
          if(k === GSLOW) return GSLOW;
          const v = this.evS(item.v, env);
          if(v === GSLOW) return GSLOW;
          m.m.set(hashGKey(k), [k, v]);
        }
        return m;
      }
      if(ty.t === 'struct'){
        const st = new GStruct('struct');
        for(const item of e.items){
          if(item.key !== undefined){
            const v = this.evS(item.v, env);
            if(v === GSLOW) return GSLOW;
            st.f.set(item.key, new Cell(v));
          }
        }
        return st;
      }
      return GSLOW;
    }
    default: return GSLOW;
  }
};
GoInterp.prototype.evalA = async function(e, env){
  switch(e.t){
    case 'int': case 'float': return e.v;
    case 'str': return e.v;
    case 'char': return e.v.charCodeAt ? e.v.charCodeAt(0) : e.v;
    case 'ident': {
      // 预声明常量优先: nil/true/false(Go 中不可遮蔽)
      if(e.name === 'nil') return null;
      if(e.name === 'true') return true;
      if(e.name === 'false') return false;
      const c = env.cell(e.name);
      if(c) return c.v;
      if(e.name === 'iota') return this.iotaVal || 0;
      if(this.modules.has(e.name)) return this.modules.get(e.name);
      { const e2 = new Error('undefined: ' + e.name); e2.__gnameerr = true; throw e2; }
    }
    case 'tuple': {
      // 逗号表达式(仅 select/多赋值场景出现)
      return e.items;
    }
    case 'bin': {
      if(e.op === '&&'){
        const l = await this.eval(e.l, env);
        if(!this.truthy(l)) return false;
        return this.truthy(await this.eval(e.r, env));
      }
      if(e.op === '||'){
        const l = await this.eval(e.l, env);
        if(this.truthy(l)) return true;
        return this.truthy(await this.eval(e.r, env));
      }
      return this.binop(e.op, await this.eval(e.l, env), await this.eval(e.r, env));
    }
    case 'un': {
      if(e.op === '&'){
        // 取地址: ident / sel / index / 复合字面量(&T{...})
        const x = e.e;
        if(x.t === 'complit' || x.t === 'braceinit'){
          const obj = await this.eval(x, env);
          return new GPtr(new Cell(obj));
        }
        if(x.t === 'ident'){
          const c = env.cell(x.name, true);
          return new GPtr(c);
        }
        if(x.t === 'sel'){
          const obj = this.deref(await this.eval(x.x, env));
          if(obj && obj.__struct){
            if(!obj.f.has(x.name)) obj.f.set(x.name, new Cell(null));
            return new GPtr(obj.f.get(x.name));
          }
        }
        if(x.t === 'index'){
          const arr = await this.eval(x.x, env);
          const idx = await this.eval(x.i, env);
          if(Array.isArray(arr)) return new GPtr(makeCell(() => arr[idx], (v) => { arr[idx] = v; }));
        }
        throw new GPanic(null, '无法取该表达式的地址');
      }
      if(e.op === '*'){
        const p = await this.eval(e.e, env);
        if(p && p.__ptr) return ptrGet(p);
        if(p === null || p === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
        return p;
      }
      if(e.op === '<-'){
        const ch = await this.eval(e.e, env);
        if(ch && ch.__chan){
          const r = await this.chanRecv(ch);
          return r.v;
        }
        return null;
      }
      const v = await this.eval(e.e, env);
      if(e.op === '-') return -v;
      if(e.op === '+') return v;
      if(e.op === '!') return !this.truthy(v);
      if(e.op === '^') return ~v;
      return v;
    }
    case 'sel': {
      const raw = await this.eval(e.x, env);
      const obj = this.deref(raw);
      // 方法调用绑定
      if(obj && obj.__struct){
        if(obj.f.has(e.name)) return obj.f.get(e.name).v;
        const ms = this.methods.get(obj.__struct);
        if(ms && ms.has(e.name)){
          const f = ms.get(e.name);
          return {...f, recvVal: obj, name: e.name};
        }
        // 嵌入结构体提升字段
        const def = this.types.get(obj.__struct);
        if(def && def.t === 'struct'){
          for(const fd of def.fields){
            if(fd.embed && fd.embed === e.name){
              const embedded = obj.f.get(e.name) ? obj.f.get(e.name).v : null;
              if(embedded) return embedded;
            }
          }
        }
        throw new GPanic(null, obj.__struct + ' 没有字段或方法 ' + e.name);
      }
      if(obj && obj.__gomod){
        if(!obj.ns.has(e.name)) throw new GNameError(obj.name + '.' + e.name);
        return obj.ns.get(e.name);
      }
      if(obj && typeof obj === 'object' && typeof obj[e.name] !== 'function' && e.name in obj) return obj[e.name];
      if(obj && obj.__gerr){
        if(e.name === 'Error') return new GNative('Error', () => obj.msg);
        return null;
      }
      // WaitGroup / Buffer / Mutex 等带方法属性的对象
      if(obj && typeof obj === 'object' && typeof obj[e.name] === 'function'){
        const target = obj;
        return new GNative(e.name, (a) => target[e.name](...a));
      }
      if(obj && obj.__ptr) return this.eval({t: 'sel', x: {t: 'un', op: '*', e: e.x}, name: e.name}, env);
      if(obj === null || obj === undefined) throw new GPanic(null, 'runtime error: invalid memory address or nil pointer dereference');
      if(Array.isArray(obj) && e.name === 'len') return obj.length;
      throw new GPanic(null, '类型 ' + this.gStr(obj) + ' 没有成员 ' + e.name);
    }
    case 'index': {
      const obj = await this.eval(e.x, env);
      const idx = await this.eval(e.i, env);
      if(Array.isArray(obj)){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj[i];
      }
      if(typeof obj === 'string'){
        const i = typeof idx === 'number' ? idx : parseInt(idx);
        if(i < 0 || i >= obj.length) throw new GPanic(null, 'runtime error: index out of range [' + i + '] with length ' + obj.length);
        return obj.charCodeAt(i);
      }
      if(obj && obj.__gmap){
        const h = hashGKey(idx);
        if(obj.m.has(h)) return obj.m.get(h)[1];
        // 缺键返回零值: 值类型为指针时是 nil
        if(obj.valType) return this.zeroValue(obj.valType);
        return null;
      }
      if(obj && obj.__ptr) return this.eval({t: 'index', x: {t: 'un', op: '*', e: e.x}, i: e.i}, env);
      throw new GPanic(null, '该类型不支持下标');
    }
    case 'slice': {
      const obj = await this.eval(e.x, env);
      const low = e.low ? await this.eval(e.low, env) : 0;
      const high = e.high ? await this.eval(e.high, env) : (Array.isArray(obj) ? obj.length : obj.length);
      if(Array.isArray(obj)){
        if(low > high || high > obj.length) throw new GPanic(null, 'runtime error: slice bounds out of range [' + low + ':' + high + ']');
        return obj.slice(low, high);
      }
      if(typeof obj === 'string') return obj.slice(low, high);
      throw new GPanic(null, '该类型不支持切片');
    }
    case 'typeassert': {
      const x = await this.eval(e.x, env);
      if(e.isTypeSwitch) return x;
      if(this.typeMatches(x, e.type)) return x;
      throw new GPanic(null, 'interface conversion: 类型断言失败');
    }
    case 'func lit': {
      return new GFuncVal({name: '<closure>', params: e.params, results: e.results, body: e.body, env, iv: this});
    }
    case 'complit': {
      const ty = e.typeExpr;
      if(ty.t === 'slice' || ty.t === 'array'){
        const arr = [];
        for(const item of e.items){
          if(item.key !== undefined && item.keyExpr === undefined){
            // index: value 形式
            const idx = parseInt(item.key);
            arr[idx] = await this.eval(item.v, env);
          } else arr.push(await this.eval(item.v, env));
        }
        return arr;
      }
      if(ty.t === 'map'){
        const m = new GMap();
        m.valType = ty.v;
        for(const item of e.items){
          const k = item.keyExpr ? await this.eval(item.keyExpr, env) : item.key;
          m.m.set(hashGKey(k), [k, await this.eval(item.v, env)]);
        }
        return m;
      }
      const tname = ty.t === 'named' ? ty.name : (ty.t === 'ident' ? ty.name : (ty.t === 'sel' ? ty.name : null));
      if(tname){
        const def = this.types.get(tname);
        if(def && def.t === 'struct'){
          const s = this.newStruct(def);
          // 位置式复合字面量: 按声明顺序映射到字段
          const ordered = (def.fields || []).filter(fd => !fd.embed).map(fd => (fd.names && fd.names[0]) || fd.name).filter(Boolean);
          let posIdx = 0;
          for(const item of e.items){
            if(item.key !== undefined) s.f.set(item.key, new Cell(await this.eval(item.v, env)));
            else { const nm = ordered[posIdx++]; if(nm) s.f.set(nm, new Cell(await this.eval(item.v, env))); }
          }
          return s;
        }
        if(def && (def.t === 'slice' || def.t === 'map')){
          return this.eval({t: 'complit', typeExpr: def, items: e.items}, env);
        }
        // 自定义命名类型包装基础值
        if(def) return this.eval(e.items[0].v, env);
      }
      if(ty.t === 'struct'){
        const s = new GStruct('struct');
        for(const item of e.items) if(item.key !== undefined) s.f.set(item.key, new Cell(await this.eval(item.v, env)));
        return s;
      }
      return null;
    }
    case 'typeexpr': return {t: 'typeexpr', ty: e.ty};
    case 'call': return this.evalCall(e, env);
  }
  throw new GLexErr('未知表达式: ' + e.t, 0);
};

const GO_BUILTIN_TYPES = new Set(['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','byte','rune','float32','float64','string','bool','uintptr','complex64','complex128']);
GoInterp.prototype.evalCall = async function(e, env){
  let f;
  if(e.f && e.f.t === 'ident' && GO_BUILTIN_TYPES.has(e.f.name) && !env.cell(e.f.name)){
    f = {t: 'named', name: e.f.name}; // 类型转换 uint(2)
  } else {
    f = await this.eval(e.f, env);
  }
  const args = [];
  for(const a of e.args) args.push(await this.eval(a, env));
  return this.callValue(f, args, e.spread);
};

/* go/defer/select 复用: call 已预求值 */
GoInterp.prototype.evalCallExpr = async function(call, env, preArgs, preFn, isGo){
  const f = preFn !== undefined && preFn !== null ? preFn : await this.eval(call.f, env);
  const args = preArgs || [];
  if(!preArgs){
    for(const a of call.args) args.push(await this.eval(a, env));
  }
  return this.callValue(f, args, false);
};

GoInterp.prototype.callValue = async function(f, args, spread){
  if(globalThis.__goDbg && f && f.name === 'Push') globalThis.__goDbg('PUSH arg0 node=' + (args[0] && args[0].f && args[0].f.has && args[0].f.has('node') ? args[0].f.get('node').v : '?') + ' dist=' + (args[0] && args[0].f && args[0].f.has && args[0].f.has('dist') ? args[0].f.get('dist').v : '?'));
  if(f && f.__gfunc){
    if(spread && args.length === 1 && Array.isArray(args[0])) args = args[0].slice();
    return this.callFunc(f, args);
  }
  if(f && f.__gnative){
    if(spread && args.length === 1 && Array.isArray(args[0])) args = args[0].slice();
    return await f.fn(args);
  }
  if(f && f.__gomod){ const e2 = new Error('包不能直接调用'); e2.__gnameerr = true; throw e2; }
  if(f && f.t === 'typeexpr'){
    // 类型转换
    const ty = f.ty;
    const v = args[0];
    return this.convert(ty, v);
  }
  if(f && f.t === 'named') return this.convert(f, args[0]);
  if(f && f.t === 'ident' && ['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','byte','rune','float32','float64','string','bool','uintptr','complex64','complex128'].includes(f.name)){
    return this.convert({t: 'named', name: f.name}, args[0]);
  }
  if(typeof f === 'number' || typeof f === 'string') throw new GPanic(null, '该值不可调用');
  throw new GPanic(null, '调用了一个不可调用的值');
};

GoInterp.prototype.convert = function(ty, v){
  const name = ty.t === 'named' ? ty.name : null;
  if(ty.t === 'slice' && ty.el && ty.el.t === 'named' && ty.el.name === 'byte'){
    if(typeof v === 'string') return [...v].map(c => c.charCodeAt(0));
    if(Array.isArray(v)) return v.slice();
  }
  if(ty.t === 'named' && name === 'string'){
    if(Array.isArray(v)) return v.map(x => typeof x === 'number' ? String.fromCharCode(x) : String(x)).join('');
    if(isNum(v)) return String.fromCharCode(v);
    return this.gStr(v);
  }
  if(ty.t === 'named' && ['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','byte','rune'].includes(name)){
    return Math.trunc(this.toNum(v));
  }
  if(ty.t === 'named' && (name === 'float32' || name === 'float64')) return this.toNum(v);
  if(ty.t === 'named' && name === 'bool') return this.truthy(v);
  if(ty.t === 'ptr' || ty.t === 'chan' || ty.t === 'map') return v;
  return v;
};
GoInterp.prototype.toNum = function(v){
  if(isNum(v)) return v;
  if(typeof v === 'boolean') return v ? 1 : 0;
  if(typeof v === 'string'){
    const n = parseFloat(v);
    if(isNaN(n)) throw new GPanic(null, 'strconvParseFloat: parsing ' + JSON.stringify(v) + ': invalid syntax');
    return n;
  }
  if(v && v.__ptr) return this.toNum(ptrGet(v));
  return 0;
};

/* ---------------- 函数调用 + defer/recover ---------------- */
GoInterp.prototype.callFunc = async function(f, args){
  const env = new GEnv(f.env);
  let ai = 0;
  for(const pp of f.params || []){
    if(pp.type && pp.type.t === 'variadic'){
      env.declare(pp.name || 'args', args.slice(ai));
      ai = args.length;
      continue;
    }
    const v = ai < args.length ? args[ai] : this.zeroValue(pp.type);
    env.declare(pp.name || ('a' + ai), v);
    ai++;
  }
  if(f.recvName !== undefined && f.recvName !== null){
    env.declare(f.recvName, f.recvVal);
  }
  const localDefers = [];
  const savedDefers = this.defers;
  this.defers = localDefers;
  env.__defers = localDefers;   // 帧绑定: goroutine 在 await 点交错时, defer 注册须落回本帧列表 (原全局 this.defers 会串帧丢失)
  try {
    for(const st of f.body || []) await this.exec(st, env);
    await this.runDefersList(localDefers);
    return null;
  } catch(e){
    if(e instanceof GReturn){
      await this.runDefersList(localDefers);
      return e.vals.length === 0 ? null : e.vals.length === 1 ? e.vals[0] : new GTuple(e.vals);
    }
    if(e && e.__gpanic){
      this._currentPanic = e;
      await this.runDefersList(localDefers);
      const recovered = e.__recovered;
      this._currentPanic = null;
      if(recovered) return null;
      throw e;
    }
    await this.runDefersList(localDefers);
    throw e;
  } finally {
    this.defers = savedDefers;
  }
};
GoInterp.prototype.runDefersList = async function(list){
  while(list.length){
    const df = list.pop();
    try { await this.evalCallExpr(df.call, df.env, df.preArgs, df.preFn); }
    catch(e2){ /* defer 内 panic: 继续 */ }
  }
};
GoInterp.prototype.recoverNow = function(){
  if(this._currentPanic){
    const p = this._currentPanic;
    p.__recovered = true;
    this._currentPanic = null;
    return p.v !== undefined && p.v !== null ? p.v : (p.msg || '');
  }
  return null;
};

/* ---------------- 格式化 ---------------- */
GoInterp.prototype.gFormat = function(v, verb, spec){
  let s;
  const hasPrec = /\.\d+/.test(spec || '');
  const prec = hasPrec ? parseInt((spec.match(/\.(\d+)/) || [0, '6'])[1]) : 6;
  switch(verb){
    case 'v': s = this.gStr(v); break;
    case 's': s = typeof v === 'string' ? v : this.gStr(v); break;
    case 'd': s = String(Math.trunc(this.toNum(v))); break;
    case 'f': s = this.toNum(v).toFixed(prec); break;
    case 'e': s = this.toNum(v).toExponential(prec); break;
    case 'g': {
      const n = this.toNum(v);
      s = parseFloat(n.toPrecision(6)).toString();
      break;
    }
    case 't': s = this.truthy(v) ? 'true' : 'false'; break;
    case 'q': s = '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; break;
    case 'x': s = isNum(v) ? (Math.trunc(v) >>> 0).toString(16) : [...String(v)].map(c => c.charCodeAt(0).toString(16)).join(''); break;
    case 'X': s = isNum(v) ? (Math.trunc(v) >>> 0).toString(16).toUpperCase() : [...String(v)].map(c => c.charCodeAt(0).toString(16).toUpperCase()).join(''); break;
    case 'o': s = Math.trunc(this.toNum(v)).toString(8); break;
    case 'b': s = Math.trunc(this.toNum(v)).toString(2); break;
    case 'c': s = String.fromCharCode(this.toNum(v)); break;
    case 'T': s = gTypeName(v); break;
    case '%': s = '%'; break;
    default: s = this.gStr(v);
  }
  // 宽度
  const wm = (spec || '').match(/(^|[^.0-9])(\d+)$/);
  if(wm){
    const w = parseInt(wm[2]);
    if(s.length < w){
      if(spec.includes('-')) s = s.padEnd(w);
      else if(spec.includes('0') && (verb === 'd' || verb === 'f')) s = (s.startsWith('-') ? '-' : '') + s.replace('-', '').padStart(w - (s.startsWith('-') ? 1 : 0), '0');
      else s = s.padStart(w);
    }
  }
  return s;
};

/* ---------------- spawnGoroutine 覆写(等待更优雅) ---------------- */
GoInterp.prototype.spawnGoroutine = function(callExpr, env){
  const g = {blocked: false};
  const task = (async () => {
    this.goroutines.add(g);
    try {
      const f = await this.eval(callExpr.f, env);
      const args = [];
      for(const a of callExpr.args) args.push(await this.eval(a, env));
      await this.callValue(f, args, false);
    } catch(e){
      if(e && e.__gpanic) this.errOut('panic: ' + (e.msg || this.gStr(e.v)) + '\n\ngoroutine [running]:\n\t./main.go:1\n');
      else if(e && e.__gnameerr) this.errOut('goroutine error: ' + e.message + '\n');
    }
    finally { this.goroutines.delete(g); }
  })();
  return task;
};

/* ---------------- 标准库注册 ---------------- */
GoInterp.prototype.installStd = function(){
  const iv = this;
  const reg = (name, factory) => {
    const mod = factory();
    this.modules.set(name, mod);
    const short = name.split('/').pop();
    if(short && short !== name && !this.modules.has(short)) this.modules.set(short, mod);
    GO_STDLIB_PATHS.add(name);
  };
  const mkMod = (name) => {
    const m = new GModule(name);
    const N = (n, fn) => m.ns.set(n, new GNative(n, fn));
    return {m, N};
  };

  // ---- slices (Go 1.21) ----
  reg('slices', () => {
    const {m, N} = mkMod('slices');
    const callCmp = (fn, x, y) => {
      const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [x, y]);
      const v = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw);
      return iv.toNum(v);
    };
    const callBool = (fn, args) => {
      const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, args);
      const v = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw);
      return v === true;
    };
    N('Sort', (a) => { const arr = a[0]; if(Array.isArray(arr)) arr.sort(iv.cmpVals); return null; });
    N('SortFunc', (a) => { const arr = a[0], cmp = a[1]; if(!Array.isArray(arr)) return null; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => callCmp(cmp, arr[ia], arr[ib])); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('SortStableFunc', (a) => { const arr = a[0], cmp = a[1]; if(!Array.isArray(arr)) return null; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { const c = callCmp(cmp, arr[ia], arr[ib]); return c !== 0 ? c : ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('IsSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(iv.cmpVals(arr[i], arr[i-1]) < 0) return false; return true; });
    N('IsSortedFunc', (a) => { const arr = a[0], cmp = a[1]; for(let i = 1; i < arr.length; i++) if(callCmp(cmp, arr[i], arr[i-1]) < 0) return false; return true; });
    N('Contains', (a) => { const arr = a[0] || []; for(const x of arr) if(iv.gEq(x, a[1])) return true; return false; });
    N('Index', (a) => { const arr = a[0] || []; for(let i = 0; i < arr.length; i++) if(iv.gEq(arr[i], a[1])) return i; return -1; });
    N('IndexFunc', (a) => { const arr = a[0], f = a[1]; for(let i = 0; i < arr.length; i++) if(callBool(f, [arr[i]])) return i; return -1; });
    N('Equal', (a) => { const x = a[0] || [], y = a[1] || []; if(x.length !== y.length) return false; for(let i = 0; i < x.length; i++) if(!iv.gEq(x[i], y[i])) return false; return true; });
    N('EqualFunc', (a) => { const x = a[0] || [], y = a[1] || [], f = a[2]; if(x.length !== y.length) return false; for(let i = 0; i < x.length; i++) if(!callBool(f, [x[i], y[i]])) return false; return true; });
    N('Compare', (a) => { const x = a[0] || [], y = a[1] || []; const nn = Math.min(x.length, y.length); for(let i = 0; i < nn; i++){ const c = iv.cmpVals(x[i], y[i]); if(c !== 0) return c < 0 ? -1 : 1; } if(x.length < y.length) return -1; if(x.length > y.length) return 1; return 0; });
    N('CompareFunc', (a) => { const x = a[0] || [], y = a[1] || [], f = a[2]; const nn = Math.min(x.length, y.length); for(let i = 0; i < nn; i++){ const c = callCmp(f, x[i], y[i]); if(c !== 0) return c < 0 ? -1 : 1; } if(x.length < y.length) return -1; if(x.length > y.length) return 1; return 0; });
    N('Clone', (a) => Array.isArray(a[0]) ? a[0].slice() : null);
    N('Concat', (a) => { let out = []; for(const s0 of a) if(Array.isArray(s0)) out = out.concat(s0); return out; });
    N('Min', (a) => { let r = a[0]; for(const x of a) if(iv.cmpVals(x, r) < 0) r = x; return r; });
    N('Max', (a) => { let r = a[0]; for(const x of a) if(iv.cmpVals(x, r) > 0) r = x; return r; });
    N('BinarySearch', (a) => { const arr = a[0] || [], t = a[1]; let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(iv.cmpVals(arr[mid], t) < 0) lo = mid + 1; else hi = mid; } if(lo < arr.length && iv.gEq(arr[lo], t)) return new GTuple([lo, true]); return new GTuple([lo, false]); });
    N('BinarySearchFunc', (a) => { const arr = a[0] || [], t = a[1], cmp = a[2]; let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; const c = iv.toNum(iv.callFuncSyncGeneric({...cmp, recvVal: cmp.recvVal}, [arr[mid], t])); if(c < 0) lo = mid + 1; else hi = mid; } if(lo < arr.length && iv.toNum(iv.callFuncSyncGeneric({...cmp, recvVal: cmp.recvVal}, [arr[lo], t])) === 0) return new GTuple([lo, true]); return new GTuple([lo, false]); });
    N('Compact', (a) => { const arr = a[0] || []; const out = []; for(const x of arr) if(!out.length || !iv.gEq(out[out.length - 1], x)) out.push(x); return out; });
    N('CompactFunc', (a) => { const arr = a[0] || [], eq = a[1]; const out = []; for(const x of arr) if(!out.length || !iv.truthy(iv.callFuncSyncGeneric({...eq, recvVal: eq.recvVal}, [out[out.length - 1], x]))) out.push(x); return out; });
    N('Delete', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]), j = iv.toNum(a[2]); if(i < 0 || j > arr.length || i > j) return arr; arr.splice(i, j - i); return arr; });
    N('DeleteFunc', (a) => { const arr = a[0] || [], del = a[1]; return arr.filter((x) => !iv.truthy(iv.callFuncSyncGeneric({...del, recvVal: del.recvVal}, [x]))); });
    N('Insert', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]); const vs = a.slice(2); arr.splice(i, 0, ...vs); return arr; });
    N('Replace', (a) => { const arr = (a[0] || []).slice(); const i = iv.toNum(a[1]), j = iv.toNum(a[2]); const vs = a.slice(3); arr.splice(i, j - i, ...vs); return arr; });
    N('Reverse', (a) => { const arr = a[0]; if(Array.isArray(arr)) arr.reverse(); return null; });
    return m;
  });

  // ---- maps (Go 1.21) ----
  reg('maps', () => {
    const {m, N} = mkMod('maps');
    N('Keys', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return []; return [...mp.m.values()].map((p) => p[0]); });
    N('Values', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return []; return [...mp.m.values()].map((p) => p[1]); });
    N('Clone', (a) => { const mp = a[0]; if(!mp || !mp.__gmap) return null; const out = new GMap(); out.valType = mp.valType; for(const [k, p] of mp.m) out.m.set(k, [p[0], p[1]]); return out; });
    return m;
  });

  // ---- cmp ----
  reg('cmp', () => {
    const {m, N} = mkMod('cmp');
    N('Compare', (a) => { const c = iv.cmpVals(a[0], a[1]); return c < 0 ? -1 : c > 0 ? 1 : 0; });
    N('Less', (a) => iv.cmpVals(a[0], a[1]) < 0);
    return m;
  });

  // ---- context ----
  reg('context', () => {
    const {m, N} = mkMod('context');
    const canceledErr = () => new GError('context canceled');
    const deadlineErr = () => new GError('context deadline exceeded');
    function mkCtx(parent, opts){
      const ch = new GChan(0);
      const ctx = {
        __gctx: true,
        __gprops: true,
        parent: parent || null,
        doneCh: ch,
        err: null,
        deadline: opts && opts.deadline !== undefined ? opts.deadline : (parent && parent.deadline !== undefined && parent.deadline !== null && parent.__gctx ? parent.deadline : null),
        kv: opts && opts.kv ? opts.kv : null,
        isTodo: !!(opts && opts.todo),
        Done(){ return ch; },
        Err(){ return ctx.err ? (ctx.err.__deadline ? deadlineErr() : canceledErr()) : null; },
        Deadline(){ return ctx.deadline !== null && ctx.deadline !== undefined ? new GTuple([{__gtime: true, ns: ctx.deadline}, true]) : new GTuple([null, false]); },
        Value(key){ let c = ctx; while(c){ if(c.kv && c.kv.has(String(key))) return c.kv.get(String(key)); if(c.parent && c.parent.__gctx){ c = c.parent; continue; } break; } return null; },
      };
      const cancel = () => {
        if(ctx.err) return;
        ctx.err = {__canceled: true};
        iv.chanClose(ch);
        if(opts && opts.timer) clearTimeout(opts.timer);
      };
      return {ctx, cancel};
    }
    const bg = mkCtx(null, {});
    const todo = mkCtx(null, {todo: true});
    m.ns.set('Background', new GNative('Background', () => bg.ctx));
    m.ns.set('TODO', new GNative('TODO', () => todo.ctx));
    N('WithValue', (a) => { const {ctx} = mkCtx(a[0] && a[0].__gctx ? a[0] : bg.ctx, {kv: new Map([[String(a[1]), a[2]]])}); return ctx; });
    N('WithCancel', (a) => { const {ctx, cancel} = mkCtx(a[0] && a[0].__gctx ? a[0] : bg.ctx, {}); return new GTuple([ctx, new GNative('cancel', () => cancel())]); });
    N('WithTimeout', (a) => {
      const parent = a[0] && a[0].__gctx ? a[0] : bg.ctx;
      const durNs = iv.toNum(a[1]);
      const nowNs = Date.now() * 1e6;
      const {ctx, cancel} = mkCtx(parent, {deadline: nowNs + durNs});
      const timer = setTimeout(() => { if(!ctx.err){ ctx.err = {__deadline: true}; iv.chanClose(ctx.doneCh); } }, Math.max(0, Math.min(durNs / 1e6, 3600e3)));
      ctx.__gprops = true;
      return new GTuple([ctx, new GNative('cancel', () => { clearTimeout(timer); cancel(); })]);
    });
    N('WithDeadline', (a) => {
      const parent = a[0] && a[0].__gctx ? a[0] : bg.ctx;
      const dl = a[1] && a[1].__gtime ? a[1].ns : iv.toNum(a[1]);
      const nowNs = Date.now() * 1e6;
      const {ctx, cancel} = mkCtx(parent, {deadline: dl});
      const timer = setTimeout(() => { if(!ctx.err){ ctx.err = {__deadline: true}; iv.chanClose(ctx.doneCh); } }, Math.max(0, Math.min((dl - nowNs) / 1e6, 3600e3)));
      ctx.__gprops = true;
      return new GTuple([ctx, new GNative('cancel', () => { clearTimeout(timer); cancel(); })]);
    });
    const canceledSentinel = canceledErr();
    m.ns.set('Canceled', new GNative('Canceled', () => canceledSentinel));
    m.ns.set('DeadlineExceeded', new GNative('DeadlineExceeded', () => deadlineErr()));
    return m;
  });

  // ---- log ----
  reg('log', () => {
    const {m, N} = mkMod('log');
    const state = {prefix: '', flags: 3};   // LstdFlags: 日期+时间
    const ts = () => {
      const d = new Date();
      const p2 = (x) => String(x).padStart(2, '0');
      return d.getFullYear() + '/' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ' ';
    };
    const emit = (msg) => iv.out(state.prefix + ts() + msg);
    const mkLogger = (pre) => ({__gprops: true, Printf: (a) => { emit((pre || '') + sprintfLike(a) + '\n'); return null; }, Println: (a) => { emit((pre || '') + a.map((x) => iv.gStr(x)).join(' ') + '\n'); return null; }, Print: (a) => { emit((pre || '') + a.map((x) => iv.gStr(x)).join('')); return null; }});
    const sprintfLike = (a) => { const f = String(a[0]); let out = '', ai = 1; for(let i = 0; i < f.length; i++){ if(f[i] === '%' && i + 1 < f.length && f[i+1] !== '%'){ out += iv.gStr(a[ai++]); i++; } else if(f[i] === '%' && f[i+1] === '%'){ out += '%'; i++; } else out += f[i]; } return out; };
    N('Printf', (a) => { emit(sprintfLike(a) + '\n'); return null; });
    N('Println', (a) => { emit(a.map((x) => iv.gStr(x)).join(' ') + '\n'); return null; });
    N('Print', (a) => { emit(a.map((x) => iv.gStr(x)).join('')); return null; });
    N('Fatalf', (a) => { emit(sprintfLike(a) + '\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Fatalln', (a) => { emit(a.map((x) => iv.gStr(x)).join(' ') + '\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Fatal', (a) => { emit(a.map((x) => iv.gStr(x)).join('') + '\n'); const e = new GPanic(null, '__osExit:1'); e.__osExit = 1; throw e; });
    N('Panicf', (a) => { const msg = sprintfLike(a); emit(msg + '\n'); throw new GPanic(null, msg); });
    N('Panicln', (a) => { const msg = a.map((x) => iv.gStr(x)).join(' '); emit(msg + '\n'); throw new GPanic(null, msg); });
    N('Panic', (a) => { const msg = a.map((x) => iv.gStr(x)).join(''); emit(msg + '\n'); throw new GPanic(null, msg); });
    N('SetPrefix', (a) => { state.prefix = String(a[0]); return null; });
    N('SetFlags', (a) => { state.flags = iv.toNum(a[0]); return null; });
    N('SetOutput', () => null);
    N('New', (a) => mkLogger(''));
    m.ns.set('LstdFlags', 3);
    m.ns.set('Ldate', 1);
    m.ns.set('Ltime', 2);
    m.ns.set('Lshortfile', 16);
    m.ns.set('Llongfile', 32);
    m.ns.set('Lmsgprefix', 64);
    return m;
  });

  // ---- encoding/csv ----
  reg('encoding/csv', () => {
    const {m, N} = mkMod('encoding/csv');
    const readerContent = (r) => {
      if(typeof r === 'string') return r;
      if(r && r.__stringsReader) return r.s;
      if(r && r.__gbuffer) return r.String();
      if(r && r.__bytesreader) return r.data.map((c) => String.fromCharCode(c)).join('');
      return '';
    };
    const normComma = (c) => (typeof c === 'number' ? String.fromCharCode(c) : String(c || ','));
    function parseCsv(text, comma, lazyQuotes, trimLead){
      comma = normComma(comma);
      const rows = [];
      let row = [], field = '', inQ = false, i = 0, wasQ = false;
      const pushField = () => {
        let f = field;
        if(trimLead && !wasQ) f = f.replace(/^\s+/, '');
        row.push(f);
        field = ''; wasQ = false;
      };
      const pushRow = () => { if(row.length > 0 || field !== '' || inQ) { if(field !== '' || inQ) pushField(); if(row.length) rows.push(row); } else rows.push(row); row = []; };
      while(i < text.length){
        const c = text[i];
        if(inQ){
          if(c === '"'){
            if(text[i+1] === '"'){ field += '"'; i += 2; continue; }
            inQ = false; wasQ = true; i++; continue;
          }
          field += c; i++; continue;
        }
        if(c === '"' && field === ''){ inQ = true; i++; continue; }
        if(c === comma){ pushField(); i++; continue; }
        if(c === '\n'){ pushRow(); i++; continue; }
        if(c === '\r'){ if(text[i+1] === '\n'){ pushRow(); i += 2; } else { pushRow(); i++; } continue; }
        field += c; i++;
      }
      if(field !== '' || inQ || wasQ) pushField();
      if(row.length) rows.push(row);
      return rows;
    }
    const quoteField = (f, comma) => {
      const cm = normComma(comma);
      const needs = f.includes(cm) || f.includes('"') || f.includes('\n') || f.includes('\r');
      if(!needs) return f;
      return '"' + f.replace(/"/g, '""') + '"';
    };
    N('NewReader', (a) => {
      const content = readerContent(a[0]);
      const r = {
        __gprops: true,
        Comma: ',', LazyQuotes: false, TrimLeadingSpace: false, FieldsPerRecord: 0,
        ReadAll(){ return parseCsv(content, this.Comma, this.LazyQuotes, this.TrimLeadingSpace); },
        Read(){
          const rows = parseCsv(content, this.Comma, this.LazyQuotes, this.TrimLeadingSpace);
          this.__idx = (this.__idx || 0);
          if(this.__idx >= rows.length) return new GTuple([null, false]);
          const row = rows[this.__idx++];
          return new GTuple([row, true]);
        },
      };
      return r;
    });
    N('NewWriter', (a) => {
      let w = a[0];
      if(w && w.__ptr) w = w.cell.v;   // &buf 传入指针 → 解引用
      const writeStr = (str) => {
        if(w && w.__gbuffer){ w.WriteString(str); return; }
        if(w && w.__stringsBuilder){ w.parts.push(str); return; }
        if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      };
      return {
        __gprops: true,
        Comma: ',',
        Write(row){ const cm = normComma(this.Comma); writeStr(row.map((f) => quoteField(iv.gStr(f), cm)).join(cm) + '\n'); return null; },
        WriteAll(rows){ for(const row of rows) this.Write(row); return null; },
        Flush(){ return null; },
        Error(){ return null; },
      };
    });
    const errSyntax = new GError('csv: syntax error');
    m.ns.set('ErrQuote', new GError('csv: bare quote'));
    m.ns.set('ErrFieldCount', new GError('csv: wrong number of fields'));
    return m;
  });

  // ---- path/filepath + path ----
  const filepathReg = (modName) => reg(modName, () => {
    const {m, N} = mkMod(modName);
    const isSep = (c) => c === '/';
    const clean = (p) => {
      if(p === '') return '.';
      const rooted = p[0] === '/';
      let out = [];
      for(const seg of p.split('/')){
        if(seg === '' || seg === '.') continue;
        if(seg === '..'){ if(out.length && out[out.length - 1] !== '..') out.pop(); else if(!rooted) out.push('..'); continue; }
        out.push(seg);
      }
      let r = out.join('/');
      if(rooted) r = '/' + r;
      if(r === '') return '.';
      return r;
    };
    const join = (parts) => clean(parts.filter((x) => x !== '').join('/'));
    const base = (p) => { if(p === '') return '.'; p = clean(p); if(p === '/') return '/'; const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); };
    const dir = (p) => { if(p === '') return '.'; p = clean(p); if(p === '/') return '/'; const i = p.lastIndexOf('/'); if(i < 0) return '.'; if(i === 0) return '/'; return p.slice(0, i); };
    const ext = (p) => { const b = base(p); const i = b.lastIndexOf('.'); if(i <= 0) return ''; return b.slice(i); };
    const split = (p) => { const i = p.lastIndexOf('/'); return new GTuple([i < 0 ? '' : p.slice(0, i + 1), i < 0 ? p : p.slice(i + 1)]); };
    const isAbs = (p) => typeof p === 'string' && p.startsWith('/');
    const match = (pat, str) => {
      // glob: * ? [class]  转义
      let pi = 0, si = 0, starPi = -1, starSi = -1;
      while(si < str.length){
        if(pi < pat.length){
          const pc = pat[pi];
          if(pc === '?'){ pi++; si++; continue; }
          if(pc === '*'){ starPi = pi++; starSi = si; continue; }
          if(pc === '['){
            let j = pi + 1, neg = false, matched = false;
            if(pat[j] === '^' || pat[j] === '!'){ neg = true; j++; }
            let first = true;
            while(j < pat.length && (pat[j] !== ']' || first)){
              if(pat[j] === '-' && j + 1 < pat.length && pat[j+1] !== ']'){
                if(str[si] >= pat[j-1] && str[si] <= pat[j+1]) matched = true;
                j += 2; continue;
              }
              if(pat[j] === str[si]) matched = true;
              j++; first = false;
            }
            if(j >= pat.length) return false;
            if(matched !== neg){ pi = j + 1; si++; continue; }
            // 不匹配 → 回溯到 *
          } else if(pc === '\\' && pi + 1 < pat.length){
            if(pat[pi + 1] === str[si]){ pi += 2; si++; continue; }
          } else if(pc === str[si]){ pi++; si++; continue; }
        }
        if(starPi >= 0){ pi = starPi + 1; si = ++starSi; continue; }
        return false;
      }
      while(pi < pat.length && pat[pi] === '*') pi++;
      return pi === pat.length;
    };
    const rel = (basep, targ) => {
      const b = clean(basep).split('/'), t = clean(targ).split('/');
      if(basep === targ) return '.';
      let i = 0;
      while(i < b.length && i < t.length && b[i] === t[i]) i++;
      if(i === 0) return clean(targ);
      const ups = b.length - i;
      const downs = t.slice(i);
      if(ups === 0 && downs.length === 0) return '.';
      return [...Array(ups).fill('..'), ...downs].join('/') || '.';
    };
    N('Clean', (a) => clean(String(a[0])));
    N('Join', (a) => join(a.map(String)));
    N('Base', (a) => base(String(a[0])));
    N('Dir', (a) => dir(String(a[0])));
    N('Ext', (a) => ext(String(a[0])));
    N('Split', (a) => split(String(a[0])));
    N('IsAbs', (a) => isAbs(a[0]));
    N('Match', (a) => match(String(a[0]), String(a[1])));
    N('Rel', (a) => rel(String(a[0]), String(a[1])));
    N('ToSlash', (a) => String(a[0]).replace(/\\/g, '/'));
    N('FromSlash', (a) => String(a[0]).replace(/\//g, '\\'));
    if(modName === 'path/filepath'){
      N('VolumeName', () => '');
      N('Abs', (a) => (isAbs(a[0]) ? clean(String(a[0])) : clean('/' + String(a[0]))));
      N('Walk', (a) => { const e = new GError('filepath.Walk 需要真实文件系统 (虚拟环境不支持)'); throw e; });
      N('WalkDir', (a) => { const e = new GError('filepath.WalkDir 需要真实文件系统 (虚拟环境不支持)'); throw e; });
    }
    return m;
  });
  filepathReg('path/filepath');
  filepathReg('path');

  // ---- fmt ----
  reg('fmt', () => {
    const {m, N} = mkMod('fmt');
    const sprintf = (args, sink) => {
      const f = String(args[0]);
      let out = '', ai = 1, i = 0;
      while(i < f.length){
        const c = f[i];
        if(c !== '%'){ out += c; i++; continue; }
        let j = i + 1, spec = '';
        while(j < f.length && '0123456789.+-# '.includes(f[j])){ spec += f[j]; j++; }
        const verb = f[j]; j++;
        if(verb === '%'){ out += '%'; i = j; continue; }
        if(ai > args.length){ out += '%!' + verb + '(MISSING)'; i = j; continue; }
        if(verb === 'w'){
          const ev = args[ai++];
          if(ev && ev.__gerr && sink) sink.push(ev);
          out += ev && ev.__gerr ? ev.msg : iv.gStr(ev);
          i = j;
          continue;
        }
        out += iv.gFormat(args[ai++], verb, spec);
        i = j;
      }
      return out;
    };
    const wrStr = (w, str) => {
      if(w && (w.__pystdoutG || w.__pystderrG)){ iv.out(str); return; }
      if(w && typeof w.WriteString === 'function'){ w.WriteString(str); return; }
      if(w && w.__gbuffer){ w.WriteString(str); return; }
      if(w && w.__stringsBuilder){ w.WriteString(str); return; }
      iv.out(str);
    };
    N('Printf', (a) => { iv.out(sprintf(a)); return null; });
    N('Println', (a) => { iv.out(a.map(x => iv.gStr(x)).join(' ') + '\n'); return null; });
    N('Print', (a) => { iv.out(a.map(x => iv.gStr(x)).join('')); return null; });
    N('Sprintf', (a) => sprintf(a));
    N('Sprint', (a) => a.map(x => iv.gStr(x)).join(''));
    N('Sprintln', (a) => a.map(x => iv.gStr(x)).join(' ') + '\n');
    N('Errorf', (a) => { const sink = []; const msg = sprintf(a, sink); return sink.length ? new GError(msg, sink.length === 1 ? sink[0] : sink) : new GError(msg); });
    N('Fprintf', (a) => { wrStr(a[0], sprintf([a[1], ...a.slice(2)])); return null; });
    N('Fprintln', (a) => { wrStr(a[0], a.slice(1).map(x => iv.gStr(x)).join(' ') + '\n'); return null; });
    N('Fprint', (a) => { wrStr(a[0], a.slice(1).map(x => iv.gStr(x)).join('')); return null; });
    return m;
  });

  // ---- strings ----
  reg('strings', () => {
    const {m, N} = mkMod('strings');
    const str = (v) => typeof v === 'string' ? v : iv.gStr(v);
    N('Contains', (a) => str(a[0]).includes(str(a[1])));
    N('HasPrefix', (a) => str(a[0]).startsWith(str(a[1])));
    N('HasSuffix', (a) => str(a[0]).endsWith(str(a[1])));
    N('Join', (a) => (Array.isArray(a[0]) ? a[0] : []).map(str).join(str(a[1])));
    N('Split', (a) => str(a[0]).split(str(a[1])));
    N('SplitN', (a) => { const parts = str(a[0]).split(str(a[1])); const n = iv.toNum(a[2]); if(n > 0 && parts.length > n){ const head = parts.slice(0, n - 1); head.push(parts.slice(n - 1).join(str(a[1]))); return head; } return parts; });
    N('Fields', (a) => str(a[0]).trim().split(/\s+/).filter(x => x !== ''));
    N('Repeat', (a) => str(a[0]).repeat(iv.toNum(a[1])));
    N('Replace', (a) => { const s = str(a[0]); const old = str(a[1]); const nw = str(a[2]); const n = a.length > 3 ? iv.toNum(a[3]) : -1; if(n < 0) return s.split(old).join(nw); let out = '', from = 0, cnt = 0; while(cnt < n){ const idx = s.indexOf(old, from); if(idx < 0){ out += s.slice(from); return out; } out += s.slice(from, idx) + nw; from = idx + old.length; cnt++; } return out + s.slice(from); });
    N('ToUpper', (a) => str(a[0]).toUpperCase());
    N('ToLower', (a) => str(a[0]).toLowerCase());
    N('TrimSpace', (a) => str(a[0]).trim());
    N('Trim', (a) => { const cut = str(a[1]); let s = str(a[0]); while(s.startsWith(cut)) s = s.slice(cut.length); while(s.endsWith(cut)) s = s.slice(0, -cut.length); return s; });
    N('Index', (a) => str(a[0]).indexOf(str(a[1])));
    N('Count', (a) => { const s = str(a[0]), sub = str(a[1]); if(!sub) return s.length + 1; let c = 0, idx = 0; while((idx = s.indexOf(sub, idx)) >= 0){ c++; idx += sub.length; } return c; });
    N('Title', (a) => str(a[0]).toLowerCase().replace(/(^|\s)([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase()));
    N('EqualFold', (a) => str(a[0]).toLowerCase() === str(a[1]).toLowerCase());
    N('NewReader', (a) => ({__stringsReader: true, s: str(a[0]), pos: 0}));
    N('Builder', () => ({__stringsBuilder: true, parts: []}));
    N('Compare', (a) => str(a[0]) < str(a[1]) ? -1 : str(a[0]) > str(a[1]) ? 1 : 0);
    N('TrimPrefix', (a) => { const s = str(a[0]), p = str(a[1]); return s.startsWith(p) ? s.slice(p.length) : s; });
    N('TrimSuffix', (a) => { const s = str(a[0]), p = str(a[1]); return s.endsWith(p) ? s.slice(0, s.length - p.length) : s; });
    N('TrimLeft', (a) => { const cut = str(a[1]); let s = str(a[0]); let k = 0; while(k < s.length && cut.includes(s[k])) k++; return s.slice(k); });
    N('TrimRight', (a) => { const cut = str(a[1]); let s = str(a[0]); let k = s.length; while(k > 0 && cut.includes(s[k - 1])) k--; return s.slice(0, k); });
    N('LastIndex', (a) => str(a[0]).lastIndexOf(str(a[1])));
    N('IndexByte', (a) => str(a[0]).indexOf(String.fromCharCode(iv.toNum(a[1]))));
    N('ContainsAny', (a) => { const chars = str(a[1]); const s = str(a[0]); for(const ch of chars) if(s.includes(ch)) return true; return false; });
    N('Cut', (a) => { const s = str(a[0]), sep = str(a[1]); const i = s.indexOf(sep); if(i < 0) return new GTuple(['', s, false]); return new GTuple([s.slice(0, i), s.slice(i + sep.length), true]); });
    N('CutPrefix', (a) => { const s = str(a[0]), p = str(a[1]); if(!s.startsWith(p)) return new GTuple([s, '', false]); return new GTuple([s.slice(p.length), '', true]); });
    N('ToTitle', (a) => str(a[0]).replace(/(^|[^A-Za-z])([a-z])/g, (mm, p1, p2) => p1 + p2.toUpperCase()));
    N('Map', (a) => { const fn = a[0]; const src = str(a[1]); let out = ''; for(const ch of src){ const raw = iv.callFuncSyncGeneric({...fn, recvVal: fn.recvVal}, [ch.charCodeAt(0)]); const rv = Array.isArray(raw) ? raw[0] : (raw && raw.__gtuple ? raw.a[0] : raw); if(rv !== null && rv !== undefined && rv > 0) out += String.fromCharCode(rv); } return out; });
    N('NewReplacer', (a) => {
      const pairs = [];
      for(let i = 0; i + 1 < a.length; i += 2) pairs.push([String(a[i]), String(a[i + 1])]);
      pairs.sort((x, y) => y[0].length - x[0].length);
      return {__greplacer: true, pairs, Replace(str2){ let out = str2; for(const [o, nw] of this.pairs) out = out.split(o).join(nw); return out; }, WriteString(b, str2){ if(b && b.__gbuffer) b.WriteString(this.Replace(str2)); return null; }};
    });
    N('NewReader', (a) => ({__stringsReader: true, s: str(a[0]), pos: 0}));
    N('Builder', () => ({__stringsBuilder: true, parts: [],
      WriteString(p){ this.parts.push(String(p)); return String(p).length; },
      WriteByte(c){ this.parts.push(String.fromCharCode(iv.toNum(c))); return 1; },
      String(){ return this.parts.join(''); },
      Len(){ return this.parts.join('').length; },
      Reset(){ this.parts = []; return null; },
    }));
    return m;
  });

  // ---- strconv ----
  reg('strconv', () => {
    const {m, N} = mkMod('strconv');
    N('Atoi', (a) => {
      const s = String(a[0]).trim();
      if(!/^-?\d+$/.test(s)) return new GTuple([0, new GError('strconv.Atoi: parsing ' + JSON.stringify(s) + ': invalid syntax')]);
      return new GTuple([parseInt(s, 10), null]);
    });
    N('Itoa', (a) => String(iv.toNum(a[0])));
    N('ParseFloat', (a) => { const n = parseFloat(String(a[0])); if(isNaN(n)) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });
    N('FormatFloat', (a) => { const f = iv.toNum(a[0]); const fmtc = String(a[1]); const prec = iv.toNum(a[2]); return fmtc === 'f' ? f.toFixed(prec) : fmtc === 'e' ? f.toExponential(prec) : String(parseFloat(f.toPrecision(6))); });
    N('Quote', (a) => '"' + String(a[0]).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
    N('ParseInt', (a) => { const s2 = String(a[0]).trim(); const base = iv.toNum(a[1]); const n = parseInt(s2, base || 10); if(isNaN(n)) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });
    N('FormatInt', (a) => Math.trunc(iv.toNum(a[0])).toString(iv.toNum(a[1]) || 10));
    N('ParseBool', (a) => { const s2 = String(a[0]); if(s2 === 'true' || s2 === '1') return new GTuple([true, null]); if(s2 === 'false' || s2 === '0') return new GTuple([false, null]); return new GTuple([false, new GError('invalid syntax')]); });
    N('FormatBool', (a) => (a[0] === true || a[0] === 'true') ? 'true' : 'false');
    N('ParseUint', (a) => { const s2 = String(a[0]).trim(); const base = iv.toNum(a[1]) || 10; if(!/^[0-9a-zA-Z]+$/.test(s2)) return new GTuple([0, new GError('invalid syntax')]); const n = parseInt(s2, base); if(isNaN(n) || n < 0) return new GTuple([0, new GError('invalid syntax')]); return new GTuple([n, null]); });
    N('Unquote', (a) => { const s2 = String(a[0]); if(s2.length < 2) return new GTuple(['', new GError('invalid syntax')]); const q = s2[0]; if((q === '"' || q === '\u0060') && s2[s2.length - 1] === q){ try { return new GTuple([JSON.parse(q === '"' ? s2 : '"' + s2.slice(1, -1).replace(/"/g, '\\"') + '"'), null]); } catch(e){ return new GTuple([s2.slice(1, -1), null]); } } return new GTuple(['', new GError('invalid syntax')]); });
    N('CanBackquote', (a) => { const s2 = String(a[0]); return !s2.includes('\\') && !s2.includes('\u0060') && s2.indexOf('\n') < 0; });
    return m;
  });

  // ---- sort ----
  reg('sort', () => {
    const {m, N} = mkMod('sort');
    N('Ints', (a) => { (a[0] || []).sort((x, y) => x - y); return null; });
    N('Strings', (a) => { (a[0] || []).sort(); return null; });
    N('Float64s', (a) => { (a[0] || []).sort((x, y) => x - y); return null; });
    N('Reverse', (a) => ({__sortiface: true, data: a[0], reversed: true}));
    N('Slice', (a) => { const arr = a[0]; const less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, ia, ib)) return -1; if(iv.truthyLess(less, ib, ia)) return 1; return 0; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('SearchInts', (a) => { const arr = a[0]; const x = iv.toNum(a[1]); let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; });
    N('SliceIsSorted', (a) => { const arr = a[0], less = a[1]; for(let i = 1; i < arr.length; i++) if(iv.truthyLess(less, i, i - 1)) return false; return true; });
    N('SliceStable', (a) => { const arr = a[0], less = a[1]; const idx = arr.map((v, i) => i); idx.sort((ia, ib) => { if(iv.truthyLess(less, ia, ib)) return -1; if(iv.truthyLess(less, ib, ia)) return 1; return ia - ib; }); const cp = arr.slice(); for(let i = 0; i < arr.length; i++) arr[i] = cp[idx[i]]; return null; });
    N('Sort', (a) => { const x = a[0]; if(x && x.__sortiface && Array.isArray(x.data)){ x.data.sort(iv.cmpVals); if(x.reversed) x.data.reverse(); return null; } if(Array.isArray(x)){ x.sort(iv.cmpVals); return null; } return null; });
    N('IsSorted', (a) => { const x = a[0]; if(x && x.__sortiface && Array.isArray(x.data)){ const d = x.data; for(let i = 1; i < d.length; i++){ const c = iv.cmpVals(d[i], d[i-1]); if(x.reversed ? c > 0 : c < 0) return false; } return true; } if(Array.isArray(x)){ for(let i = 1; i < x.length; i++) if(iv.cmpVals(x[i], x[i-1]) < 0) return false; return true; } return false; });
    N('SearchStrings', (a) => { const arr = a[0], x = String(a[1]); let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; });
    N('SearchFloat64s', (a) => { const arr = a[0], x = iv.toNum(a[1]); let lo = 0, hi = arr.length; while(lo < hi){ const mid = (lo + hi) >> 1; if(arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; });
    N('IntsAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    N('StringsAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    N('Float64sAreSorted', (a) => { const arr = a[0] || []; for(let i = 1; i < arr.length; i++) if(arr[i] < arr[i-1]) return false; return true; });
    return m;
  });

  // ---- math ----
  reg('math', () => {
    const {m, N} = mkMod('math');
    m.ns.set('Pi', Math.PI); m.ns.set('E', Math.E); m.ns.set('Phi', (1 + Math.sqrt(5)) / 2);
    m.ns.set('MaxFloat64', Number.MAX_VALUE); m.ns.set('SmallestNonzeroFloat64', Number.MIN_VALUE);
    m.ns.set('MaxInt', 2147483647); m.ns.set('MinInt', -2147483648);
    N('Sqrt', (a) => Math.sqrt(iv.toNum(a[0])));
    N('Abs', (a) => Math.abs(iv.toNum(a[0])));
    N('Floor', (a) => Math.floor(iv.toNum(a[0])));
    N('Ceil', (a) => Math.ceil(iv.toNum(a[0])));
    N('Round', (a) => Math.round(iv.toNum(a[0])));
    N('Trunc', (a) => Math.trunc(iv.toNum(a[0])));
    N('Pow', (a) => Math.pow(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Max', (a) => Math.max(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Min', (a) => Math.min(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Sin', (a) => Math.sin(iv.toNum(a[0])));
    N('Cos', (a) => Math.cos(iv.toNum(a[0])));
    N('Tan', (a) => Math.tan(iv.toNum(a[0])));
    N('Log', (a) => Math.log(iv.toNum(a[0])));
    N('Log2', (a) => Math.log2(iv.toNum(a[0])));
    N('Log10', (a) => Math.log10(iv.toNum(a[0])));
    N('Exp', (a) => Math.exp(iv.toNum(a[0])));
    N('Mod', (a) => iv.toNum(a[0]) % iv.toNum(a[1]));
    N('Sqrt2', () => Math.SQRT2);
    N('IsNaN', (a) => isNaN(iv.toNum(a[0])));
    N('Inf', () => Infinity);
    N('Hypot', (a) => Math.hypot(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Asin', (a) => Math.asin(iv.toNum(a[0])));
    N('Acos', (a) => Math.acos(iv.toNum(a[0])));
    N('Atan', (a) => Math.atan(iv.toNum(a[0])));
    N('Atan2', (a) => Math.atan2(iv.toNum(a[0]), iv.toNum(a[1])));
    N('Sinh', (a) => Math.sinh(iv.toNum(a[0])));
    N('Cosh', (a) => Math.cosh(iv.toNum(a[0])));
    N('Tanh', (a) => Math.tanh(iv.toNum(a[0])));
    N('Signbit', (a) => { const n = iv.toNum(a[0]); return (n < 0 || (n === 0 && 1 / n < 0)); });
    N('Copysign', (a) => { const x = iv.toNum(a[0]), sg = iv.toNum(a[1]); const mag = Math.abs(x); return sg < 0 || (sg === 0 && 1 / sg < 0) ? -mag : mag; });
    N('Exp2', (a) => Math.pow(2, iv.toNum(a[0])));
    N('Dim', (a) => { const x = iv.toNum(a[0]), y = iv.toNum(a[1]); return Math.max(x - y, 0); });
    N('Modf', (a) => { const n = iv.toNum(a[0]); return new GTuple([Math.trunc(n), n - Math.trunc(n)]); });
    N('Gamma', (a) => { const n = iv.toNum(a[0]); if(Number.isInteger(n) && n > 0){ let r = 1; for(let i = 2; i < n; i++) r *= i; return r; } return Math.exp(iv.gLnGamma ? 0 : 0); });
    m.ns.set('MaxInt64', 9223372036854775807); m.ns.set('MinInt64', -9223372036854775808);
    m.ns.set('MaxUint64', 18446744073709551615); m.ns.set('MaxInt32', 2147483647); m.ns.set('MinInt32', -2147483648);
    m.ns.set('MaxInt16', 32767); m.ns.set('MinInt16', -32768); m.ns.set('MaxInt8', 127); m.ns.set('MinInt8', -128);
    m.ns.set('SqrtPi', Math.sqrt(Math.PI));
    return m;
  });

  // ---- errors ----
  reg('errors', () => {
    const {m, N} = mkMod('errors');
    N('New', (a) => new GError(String(a[0])));
    const walkWraps = (err) => {
      const out = [];
      let cur = err, guard = 0;
      while(cur && cur.__gerr && guard < 16){
        out.push(cur);
        const w = cur.wrap;
        if(!w) break;
        if(Array.isArray(w)) { for(const x of w) out.push(x); break; }
        cur = w;
        guard++;
      }
      return out;
    };
    N('Is', (a) => {
      const err = a[0], target = a[1];
      if(err === target) return true;
      if(!err || !err.__gerr) return false;
      for(const e2 of walkWraps(err)){
        if(e2 === target) return true;
        if(target && target.__gerr && e2.msg === target.msg) return true;
      }
      return false;
    });
    N('Unwrap', (a) => {
      const err = a[0];
      if(!err || !err.__gerr || err.wrap === undefined) return null;
      return Array.isArray(err.wrap) ? err.wrap[0] : err.wrap;
    });
    N('As', (a) => false);
    return m;
  });

  // ---- time (虚拟时钟版: 确定性 + 零真实等待) ----
  reg('time', () => {
    const {m, N} = mkMod('time');
    m.ns.set('Second', 1000000000);
    m.ns.set('Millisecond', 1000000);
    m.ns.set('Minute', 60000000000);
    m.ns.set('Hour', 3600000000000);
    const gtime = (ns) => ({__gtime: true, ns,
      Unix(){ return Math.floor(ns / 1e9); },
      UnixMilli(){ return Math.floor(ns / 1e6); },
      UnixNano(){ return ns; },
      Add(d2){ return gtime(ns + iv.toNum(d2)); },
      Sub(t2){ return ns - (t2 && t2.__gtime ? t2.ns : 0); },
    });
    N('Now', () => gtime(iv.vclock || Date.now() * 1000000));
    N('Unix', (a) => gtime(iv.toNum(a[0]) * 1e9 + (a.length > 1 ? iv.toNum(a[1]) : 0)));
    N('Since', (a) => (iv.vclock || 0));
    N('Until', (a) => 0);
    const vSleep = (d) => new Promise((res) => {
      let done = false;
      const fire = () => { if(!done){ done = true; res(); } };
      const at = (iv.vclock || 0) + Math.max(0, d);
      iv.vtimers.push({at, res: fire});
      // 真实定时器兜底: 主协程阻塞期间虚拟泵不可达时仍能唤醒
      const ms2 = Math.min(Math.max(0, d) / 1000000, 5000);
      setTimeout(() => { if(!iv.__done) fire(); }, ms2);
    });
    N('Sleep', (a) => vSleep(iv.toNum(a[0])));
    N('After', (a) => {
      const ch = new GChan(1);
      const d = iv.toNum(a[0]);
      let sent = false;
      const fire = () => { if(!sent){ sent = true; try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} } };
      iv.vtimers.push({at: (iv.vclock || 0) + Math.max(0, d), ch, res: fire});
      setTimeout(() => { if(!iv.__done) fire(); }, Math.min(Math.max(0, d) / 1000000, 5000));
      return ch;
    });
    N('Tick', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      let stopped = false;
      const arm = () => { if(!stopped) iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm}); };
      const realTick = () => { if(!stopped && !iv.__done){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realTick, Math.min(d / 1000000, 5000)); } };
      arm(); setTimeout(realTick, Math.min(d / 1000000, 5000));
      return ch;
    });
    N('NewTimer', (a) => {
      const ch = new GChan(1);
      const t = {C: ch, __at: (iv.vclock || 0) + Math.max(0, iv.toNum(a[0])), __armed: true,
        Stop(){ this.__armed = false; iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); return false; },
        Reset(d2){ this.Stop(); this.__at = (iv.vclock || 0) + Math.max(0, iv.toNum(d2)); this.__armed = true; iv.vtimers.push({at: this.__at, ch}); return true; }};
      let fired2 = false;
      const fire2 = () => { if(!fired2){ fired2 = true; try { iv.chanSendDirect(ch, t.__at); } catch(e2){} } };
      iv.vtimers.push({at: t.__at, ch, res: fire2});
      setTimeout(() => { if(!iv.__done) fire2(); }, Math.min(Math.max(0, iv.toNum(a[0])) / 1000000, 5000));
      return t;
    });
    N('NewTicker', (a) => {
      const ch = new GChan(1);
      const d = Math.max(1, iv.toNum(a[0]));
      const tk = {C: ch, Stop(){ stopped2 = true; iv.vtimers = iv.vtimers.filter(x => x.ch !== ch); }, Reset(d2){ /* 简化 */ }};
      let stopped2 = false;
      const realArm = () => { if(!stopped2 && !iv.__done){ try { iv.chanSendDirect(ch, (iv.vclock || 0) + d); } catch(e2){} setTimeout(realArm, Math.min(d / 1000000, 5000)); } };
      const arm = () => { if(!stopped2) iv.vtimers.push({at: (iv.vclock || 0) + d, ch, tick: arm}); };
      arm(); setTimeout(realArm, Math.min(d / 1000000, 5000));
      return tk;
    });
    N('Duration', (a) => iv.toNum(a[0]));
    N('ParseDuration', (a) => {
      const s2 = String(a[0]).trim();
      const unitNs = { ns: 1, us: 1000, '\u00b5s': 1000, '\u03bcs': 1000, ms: 1000000, s: 1000000000, m: 60000000000, h: 3600000000000 };
      const re = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ns|us|\u00b5s|\u03bcs|ms|s|m|h)/;
      let rest = s2, sign = 1, total = 0;
      if(rest.startsWith('-')){ sign = -1; rest = rest.slice(1); }
      else if(rest.startsWith('+')) rest = rest.slice(1);
      while(rest.length){
        const mm = re.exec(rest);
        if(!mm) return new GTuple([0, new GError('time: invalid duration ' + JSON.stringify(s2))]);
        total += parseFloat(mm[1]) * unitNs[mm[2]];
        rest = rest.slice(mm[0].length);
      }
      return new GTuple([sign * Math.round(total), null]);
    });
    return m;
  });

  // ---- sync (真阻塞互斥 + Once) ----
  reg('sync', () => {
    const {m, N} = mkMod('sync');
    N('WaitGroup', () => ({__waitgroup: true, count: 0, waiters: [],
      Add(n){ this.count += iv.toNum(n); if(this.count <= 0){ this.count = 0; while(this.waiters.length) this.waiters.shift()(); } },
      Done(){ this.Add(-1); },
      Go(fn){ this.Add(1); const self = this; const task = iv.spawnGoroutinePre(fn, []); if(task && task.then) task.then(() => self.Add(-1)); return null; },
      Wait(){ if(this.count <= 0) return Promise.resolve(); return new Promise((res) => this.waiters.push(res)); },
    }));
    N('Mutex', () => ({__mutex: true, held: false, q: [],
      Lock(){ if(!this.held){ this.held = true; return Promise.resolve(); } const self = this; return new Promise((res) => self.q.push(res)); },
      Unlock(){ const w = this.q.shift(); if(w){ w(); } else { this.held = false; } return null; },
      TryLock(){ if(this.held) return false; this.held = true; return true; },
    }));
    N('RWMutex', () => ({__mutex: true, held: false, q: [], rc: 0, wq: [],
      Lock(){ const f = this.Lock; return f.call(this); },
      Unlock(){ const w = this.q.shift(); if(w){ w(); } else { this.held = false; } return null; },
      RLock(){ if(!this.held){ this.rc++; return Promise.resolve(); } const self = this; return new Promise((res) => self.q.push(res)); },
      RUnlock(){ this.rc--; if(this.rc <= 0){ const w = this.q.shift(); if(w) w(); } return null; },
    }));
    N('Once', () => ({__once: true, done: false,
      Do(fn){ if(this.done) return null; this.done = true; const r = fn && fn.call ? fn.call({}) : iv.callFunc(fn, []); return r && r.then ? r : null; },
    }));
    N('NewCond', () => ({__cond: true, waiters: [],
      Wait(){ return new Promise((res) => this.waiters.push(res)); },
      Signal(){ const w = this.waiters.shift(); if(w) w(); return null; },
      Broadcast(){ while(this.waiters.length) this.waiters.shift()(); return null; },
    }));
    return m;
  });

  // ---- sync/atomic ----
  reg('sync/atomic', () => {
    const {m, N} = mkMod('sync/atomic');
    // Go 1.19+ 原子类型: 零值可用 (var n atomic.Uint64) — Add/Load/Store/CAS/ Swap 方法族
    const mkAtomicType = () => ({__atomicv: true, v: 0,
      Add(d){ this.v = this.v + iv.toNum(d); return this.v; },
      Load(){ return this.v; },
      Store(x2){ this.v = iv.toNum(x2); return null; },
      Swap(x2){ const o = this.v; this.v = iv.toNum(x2); return o; },
      CompareAndSwap(o, n2){ if(this.v === iv.toNum(o)){ this.v = iv.toNum(n2); return true; } return false; },
      String(){ return String(this.v); },
    });
    for(const tn of ['Int32', 'Int64', 'Uint32', 'Uint64', 'Uintptr']) N(tn, () => mkAtomicType());
    N('Bool', () => ({__atomicv: true, v: false,
      Load(){ return this.v; },
      Store(x2){ this.v = iv.truthy(x2); return null; },
      Swap(x2){ const o = this.v; this.v = iv.truthy(x2); return o; },
      CompareAndSwap(o, n2){ const ov = iv.truthy(o); if(this.v === ov){ this.v = iv.truthy(n2); return true; } return false; },
      String(){ return this.v ? 'true' : 'false'; },
    }));
    const rd = (p) => {
      if(p && p.__ptr) return iv.toNum(ptrGet(p));
      if(p && p.__ref) return iv.toNum(p.get());
      return iv.toNum(p && typeof p === 'object' && 'v' in p ? p.v : p);
    };
    const wr = (p, val) => {
      if(p && p.__ptr) ptrSet(p, val);
      else if(p && p.__ref) p.set(val);
      else if(p && typeof p === 'object' && 'v' in p) p.v = val;
      return val;
    };
    const mkAdd = (w) => N(w, (a) => { const nv = rd(a[0]) + iv.toNum(a[1]); wr(a[0], nv); return nv; });
    mkAdd('AddInt64'); mkAdd('AddUint64'); mkAdd('AddInt32'); mkAdd('AddUint32');
    const mkLoad = (w) => N(w, (a) => rd(a[0]));
    mkLoad('LoadInt64'); mkLoad('LoadUint64'); mkLoad('LoadInt32'); mkLoad('LoadUint32'); mkLoad('LoadPointer');
    const mkStore = (w) => N(w, (a) => { wr(a[0], iv.toNum(a[1])); return null; });
    mkStore('StoreInt64'); mkStore('StoreUint64'); mkStore('StoreInt32'); mkStore('StoreUint32'); mkStore('StorePointer');
    N('CompareAndSwapInt64', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapUint64', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapInt32', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('CompareAndSwapUint32', (a) => { if(rd(a[0]) === iv.toNum(a[1])){ wr(a[0], iv.toNum(a[2])); return true; } return false; });
    N('SwapUint64', (a) => { const old = rd(a[0]); wr(a[0], iv.toNum(a[1])); return old; });
    N('SwapInt64', (a) => { const old = rd(a[0]); wr(a[0], iv.toNum(a[1])); return old; });
    return m;
  });

  // ---- math/rand (确定性 LCG) ----
  reg('math/rand', () => {
    const {m, N} = mkMod('math/rand');
    let st = 0x2f6e2b1 >>> 0;
    const nxt = () => { st = (Math.imul(st, 1103515245) + 12345) >>> 0; return st; };
    N('Seed', (a) => { st = (iv.toNum(a[0]) >>> 0) || 1; return null; });
    N('Int', () => nxt() >>> 1);
    N('Int63', () => nxt());
    N('Intn', (a) => { const n = iv.toNum(a[0]); if(n <= 0) throw new GPanic(null, 'invalid argument to Intn'); return nxt() % n; });
    N('Int63n', (a) => { const n = iv.toNum(a[0]); if(n <= 0) throw new GPanic(null, 'invalid argument to Int63n'); return nxt() % n; });
    N('Int31', () => nxt() >>> 1);
    N('Float64', () => nxt() / 4294967296);
    N('Float32', () => nxt() / 4294967296);
    N('Perm', (a) => { const n = iv.toNum(a[0]); const p = Array.from({length: n}, (_, i) => i); for(let i = n - 1; i > 0; i--){ const j = nxt() % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } return p; });
    N('Shuffle', (a) => { const arr = a[0]; const sw = a[1]; for(let i = arr.length - 1; i > 0; i--){ const j = nxt() % (i + 1); if(sw && sw.call) iv.callFunc(sw, [i, j]); } return null; });
    N('New', () => ({__rngobj: true, Intn(n2){ const n = iv.toNum(n2); return nxt() % n; }, Float64(){ return nxt() / 4294967296; }, Seed(s2){ st = (iv.toNum(s2) >>> 0) || 1; }}));
    return m;
  });

  // ---- bytes ----
  reg('bytes', () => {
    const {m, N} = mkMod('bytes');
    N('Buffer', () => ({__gbuffer: true, data: [],
      Write(p){ this.data.push(...(Array.isArray(p) ? p : [])); return Array.isArray(p) ? p.length : 0; },
      WriteString(s){ for(const c of String(s)) this.data.push(c.charCodeAt(0)); return String(s).length; },
      Bytes(){ return this.data; },
      String(){ return this.data.map(x => String.fromCharCode(x)).join(''); },
      Len(){ return this.data.length; },
      Reset(){ this.data = []; return null; },
    }));   // bytes.Buffer 零值构造器 (var buf bytes.Buffer 语义: 可直接使用的空缓冲)
    N('NewBuffer', (a) => ({__gbuffer: true, data: Array.isArray(a[0]) ? a[0].slice() : [],
      Write(p){ this.data.push(...(Array.isArray(p) ? p : [])); return Array.isArray(p) ? p.length : 0; },
      WriteString(s){ for(const c of String(s)) this.data.push(c.charCodeAt(0)); return String(s).length; },
      Bytes(){ return this.data; },
      String(){ return this.data.map(x => String.fromCharCode(x)).join(''); },
      Len(){ return this.data.length; },
      Reset(){ this.data = []; return null; },
    }));
    N('NewBufferString', (a) => ({__gbuffer: true, data: [...String(a[0])].map(c => c.charCodeAt(0)),
      Write(p){ this.data.push(...(Array.isArray(p) ? p : [])); return 0; },
      WriteString(s){ for(const c of String(s)) this.data.push(c.charCodeAt(0)); return String(s).length; },
      Bytes(){ return this.data; },
      String(){ return this.data.map(x => String.fromCharCode(x)).join(''); },
      Len(){ return this.data.length; },
      Reset(){ this.data = []; return null; },
    }));
    const bstr = (arr) => (arr || []).map((x) => String.fromCharCode(iv.toNum(x))).join('');
    N('Contains', (a) => bstr(a[0]).includes(bstr(a[1])));
    N('Equal', (a) => JSON.stringify(a[0] || []) === JSON.stringify(a[1] || []));
    N('Index', (a) => bstr(a[0]).indexOf(bstr(a[1])));
    N('Join', (a) => { const arr = a[0] || []; const sep = Array.isArray(a[1]) ? bstr(a[1]) : String(a[1]); return arr.map(p => Array.isArray(p) ? p : []).reduce((acc, p, i) => acc.concat(i ? sep : [], p), []); });
    N('Repeat', (a) => { const b = a[0] || []; const n = iv.toNum(a[1]); const out = []; for(let i = 0; i < n; i++) out.push(...b); return out; });
    N('TrimSpace', (a) => [...bstr(a[0]).trim()].map((c) => c.charCodeAt(0)));
    N('ToUpper', (a) => bstr(a[0]).toUpperCase().split('').map((c) => c.charCodeAt(0)));
    N('NewReader', (a) => ({__bytesreader: true, data: Array.isArray(a[0]) ? a[0].slice() : [], pos: 0,
      Read(){ const v = this.data[this.pos] === undefined ? null : this.data[this.pos]; if(v !== null) this.pos++; return v; },
      Len(){ return this.data.length - this.pos; },
    }));
    return m;
  });

  // ---- os (常用子集) ----
  reg('os', () => {
    const {m, N} = mkMod('os');
    m.ns.set('Args', []);
    m.ns.set('Stdout', {__pystdoutG: true});
    m.ns.set('Stderr', {__pystderrG: true});
    N('Exit', (a) => { const e = new GPanic(null, '__osExit:' + iv.toNum(a[0])); e.__osExit = iv.toNum(a[0]); throw e; });
    N('Getenv', () => '');
    N('Setenv', () => null);
    N('Hostname', () => 'samjs');
    N('Getpid', () => 1);
    N('Chdir', () => null);
    return m;
  });

  // ---- unicode (常用) ----
  reg('unicode', () => {
    const {m, N} = mkMod('unicode');
    N('IsLetter', (a) => /[A-Za-z]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsDigit', (a) => /[0-9]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsUpper', (a) => /[A-Z]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsLower', (a) => /[a-z]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('ToUpper', (a) => String.fromCharCode(iv.toNum(a[0])).toUpperCase().charCodeAt(0));
    N('ToLower', (a) => String.fromCharCode(iv.toNum(a[0])).toLowerCase().charCodeAt(0));
    N('IsSpace', (a) => /\s/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsPunct', (a) => /[!-\/:-@\[-`{-~]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsControl', (a) => { const c = iv.toNum(a[0]); return c < 32 || c === 127; });
    N('IsNumber', (a) => /[0-9]/.test(String.fromCharCode(iv.toNum(a[0]))));
    N('IsGraphic', (a) => { const c = iv.toNum(a[0]); return c >= 32 && c !== 127; });
    N('IsASCII', (a) => iv.toNum(a[0]) < 128);
    return m;
  });

  // ---- regexp (RE2 常用子集, 基于 JS RegExp) ----
  reg('regexp', () => {
    const {m, N} = mkMod('regexp');
    const translate = (pat) => {
      let flags = '', p = String(pat);
      while(p.startsWith('(?i)')){ flags += 'i'; p = p.slice(4); }
      while(p.startsWith('(?s)')){ flags += 's'; p = p.slice(4); }
      return {p, flags};
    };
    const mk = (pat) => {
      const t = translate(pat);
      try { new RegExp(t.p, t.flags); } catch(e){ throw new GPanic(null, 'regexp: Compile(' + JSON.stringify(pat) + '): ' + e.message); }
      return {__gregexp: true, pat: String(pat), src: t.p, flags: t.flags,
        re(){ return new RegExp(this.src, this.flags); },
        reg(){ return new RegExp(this.src, this.flags + 'g'); },
        String(){ return this.pat; },
        NumSubexp(){ const opens = (this.pat.match(/[^\\]\(/g) || []).length; const noncap = (this.pat.match(/\(\?:/g) || []).length; return opens - noncap; },
        MatchString(s2){ return this.re().test(String(s2)); },
        FindString(s2){ const mm = this.re().exec(String(s2)); return mm ? mm[0] : ''; },
        FindStringIndex(s2){ const mm = this.re().exec(String(s2)); return mm ? [mm.index, mm.index + mm[0].length] : null; },
        FindAllString(s2, n2){ const s3 = String(s2); const n = n2 === undefined || n2 === null ? -1 : iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push(mm[0]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        FindAllStringIndex(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push([mm.index, mm.index + mm[0].length]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        FindStringSubmatch(s2){ const mm = this.re().exec(String(s2)); if(!mm) return null; return [...mm]; },
        FindAllStringSubmatch(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const out = []; const re2 = this.reg(); let mm; while((mm = re2.exec(s3)) !== null){ out.push([...mm]); if(mm[0] === '') re2.lastIndex++; if(n >= 0 && out.length >= n) break; } return out; },
        ReplaceAllString(s2, repl){ return String(s2).replace(this.reg(), String(repl)); },
        ReplaceAllLiteralString(s2, repl){ return String(s2).replace(this.reg(), () => String(repl)); },
        Split(s2, n2){ const s3 = String(s2); const n = iv.toNum(n2); const parts = []; let last = 0; const re2 = this.reg(); let mm;
          while((mm = re2.exec(s3)) !== null){ if(mm[0] === ''){ re2.lastIndex++; continue; } parts.push(s3.slice(last, mm.index)); last = mm.index + mm[0].length; if(n > 0 && parts.length >= n - 1) break; }
          parts.push(s3.slice(last));
          return parts; },
      };
    };
    N('Compile', (a) => { const r = mk(a[0]); return new GTuple([r, null]); });
    N('MustCompile', (a) => mk(a[0]));
    N('MatchString', (a) => { try { return mk(a[0]).MatchString(a[1]); } catch(e){ return false; } });
    N('QuoteMeta', (a) => String(a[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return m;
  });

  // ---- bufio (Scanner + Reader) ----
  reg('bufio', () => {
    const {m, N} = mkMod('bufio');
    const srcStr = (r) => {
      if(r && r.__stringsReader) return r.s;
      if(r && r.__gbuffer) return r.String();
      if(r && r.__bytesreader) return r.data.map(String.fromCharCode).join('');
      if(typeof r === 'string') return r;
      return '';
    };
    N('ScanLines', () => null);
    N('ScanWords', () => null);
    N('NewScanner', (a) => ({__gbuscan: true, src: srcStr(a[0]), mode: 'line', lines: null, idx: 0, cur: '',
      prep(){ if(this.lines === null){ if(this.mode === 'word'){ this.lines = this.src.split(/\s+/).filter((x) => x !== ''); } else { this.lines = this.src.split('\n'); if(this.lines.length && this.lines[this.lines.length - 1] === '') this.lines.pop(); } } },
      Scan(){ this.prep(); if(this.idx >= this.lines.length) return false; this.cur = this.lines[this.idx++]; return true; },
      Text(){ return this.cur; },
      Bytes(){ return [...this.cur].map(c => c.charCodeAt(0)); },
      Split(f){ this.mode = (f && f.__gnative && f.name === 'ScanWords') ? 'word' : 'line'; this.lines = null; return null; },
      Err(){ return null; },
    }));
    N('NewReader', (a) => ({__gbufread: true, s: srcStr(a[0]), pos: 0,
      ReadString(d){ const s3 = this.s; if(this.pos >= s3.length) return new GTuple(['', new GError('EOF')]); const dl = typeof d === 'number' ? String.fromCharCode(d) : String(d); const i = s3.indexOf(dl, this.pos); if(i < 0){ const out = s3.slice(this.pos); this.pos = s3.length; return new GTuple([out, null]); } const out = s3.slice(this.pos, i + dl.length); this.pos = i + dl.length; return new GTuple([out, null]); },
      ReadLine(){ if(this.pos >= this.s.length) return new GTuple(['', false, new GError('EOF')]); const i = this.s.indexOf('\n', this.pos); if(i < 0){ const out = this.s.slice(this.pos); this.pos = this.s.length; return new GTuple([out, false, null]); } const out = this.s.slice(this.pos, i); this.pos = i + 1; return new GTuple([out, false, null]); },
    }));
    return m;
  });

  // ---- io (ReadAll/NopCloser) ----
  reg('io', () => {
    const {m, N} = mkMod('io');
    m.ns.set('EOF', new GError('EOF'));
    N('ReadAll', (a) => {
      const r = a[0];
      let str = '';
      if(r && r.__ghttobody) str = r.s;
      else if(r && r.__stringsReader) str = r.s;
      else if(r && r.__gbuffer) str = r.String();
      else if(r && r.__bytesreader) str = r.data.map((x) => String.fromCharCode(iv.toNum(x))).join('');
      else if(typeof r === 'string') str = r;
      return new GTuple([[...str].map((c) => c.charCodeAt(0)), null]);
    });
    N('NopCloser', (a) => ({__gionop: true}));
    N('Copy', () => new GTuple([0, null]));
    return m;
  });
  // ---- net/http (客户端 fetch + 虚拟回环服务端) ----
  reg('net/http', () => {
    const {m, N} = mkMod('net/http');
    const STATUSES = {100:'Continue',101:'Switching Protocols',200:'OK',201:'Created',202:'Accepted',204:'No Content',301:'Moved Permanently',302:'Found',304:'Not Modified',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',408:'Request Timeout',409:'Conflict',410:'Gone',418:"I'm a teapot",429:'Too Many Requests',500:'Internal Server Error',501:'Not Implemented',502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout'};
    m.ns.set('StatusOK', 200);
    m.ns.set('StatusCreated', 201);
    m.ns.set('StatusAccepted', 202);
    m.ns.set('StatusNoContent', 204);
    m.ns.set('StatusBadRequest', 400);
    m.ns.set('StatusUnauthorized', 401);
    m.ns.set('StatusForbidden', 403);
    m.ns.set('StatusNotFound', 404);
    m.ns.set('StatusInternalServerError', 500);
    m.ns.set('MethodGet', 'GET');
    m.ns.set('MethodPost', 'POST');
    m.ns.set('MethodPut', 'PUT');
    m.ns.set('MethodDelete', 'DELETE');
    m.ns.set('MethodPatch', 'PATCH');
    m.ns.set('MethodHead', 'HEAD');
    N('StatusText', (a) => STATUSES[iv.toNum(a[0])] || '');
    N('CanonicalHeaderKey', (a) => String(a[0]).split('-').map((p) => p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p).join('-'));

    /* Header: map[string][]string 语义 */
    const mkHeader = (init) => {
      const h = {__ghttpheader: true, h: new Map(),
        Get(k){ const v = this.h.get(String(k).toLowerCase()); return v && v.length ? v[0] : ''; },
        Set(k, v){ this.h.set(String(k).toLowerCase(), [String(v)]); return null; },
        Add(k, v){ const kk = String(k).toLowerCase(); const cur = this.h.get(kk) || []; cur.push(String(v)); this.h.set(kk, cur); return null; },
        Del(k){ this.h.delete(String(k).toLowerCase()); return null; },
        Values(k){ return this.h.get(String(k).toLowerCase()) || []; },
        Len(){ return this.h.size; },
      };
      if(init) for(const [k, v] of init) h.h.set(k, v);
      return h;
    };
    m.ns.set('Header', new GNative('Header', () => mkHeader()));

    /* 读体源统一取字符串 */
    const bodyStr = (r) => {
      if(r === null || r === undefined) return '';
      if(r.__ghttobody) return r.s;
      if(r.__stringsReader) return r.s;
      if(r.__gbuffer) return r.String();
      if(r.__bytesreader) return r.data.map((x) => String.fromCharCode(iv.toNum(x))).join('');
      if(typeof r === 'string') return r;
      return '';
    };
    const mkBody = (s) => ({__ghttobody: true, s: String(s || ''),
      Read(bs){ if(!this.s.length) return new GTuple([0, new GError('EOF')]); const n = Math.min(this.s.length, Array.isArray(bs) ? bs.length : 1); const chunk = this.s.slice(0, n); for(let i = 0; i < n; i++) bs[i] = chunk.charCodeAt(i); this.s = this.s.slice(n); return new GTuple([n, null]); },
      Close(){ return null; },
      Len(){ return this.s.length; },
    });

    /* 虚拟回环路由 — HandleFunc 注册, localhost 请求本地分发 */
    const routes = iv.__httproutes || (iv.__httproutes = []);
    const matchRoute = (path) => {
      let best = null;
      for(const rt of routes){
        if(rt.pattern === path) return rt;
        if(rt.pattern.endsWith('/') && path.startsWith(rt.pattern)){ if(!best || rt.pattern.length > best.pattern.length) best = rt; }
      }
      if(!best){
        for(const rt of routes){ if(rt.pattern === '/') best = rt; }
      }
      return best;
    };
    const mkWriter = () => ({__ghttppw: true, buf: [], code: 200, hdr: mkHeader(),
      Write(b){ this.buf.push(typeof b === 'string' ? b : (Array.isArray(b) ? b.map((x) => String.fromCharCode(iv.toNum(x))).join('') : String(b))); return null; },
      WriteString(s){ this.buf.push(String(s)); return null; },
      WriteHeader(c){ this.code = iv.toNum(c); return null; },
      Header(){ return this.hdr; },
      text(){ return this.buf.join(''); },
    });
    const mkReq = (method, urlStr, bodySrc, hdr) => {
      let path = '/', query = '', host = '';
      try {
        const u = new URL(urlStr);
        path = u.pathname || '/';
        query = u.search ? u.search.slice(1) : '';
        host = u.host;
      } catch(e){ const m2 = String(urlStr).match(/^https?:\/\/([^\/]+)(\/[^?]*)?(\?(.*))?$/); if(m2){ host = m2[1]; path = m2[2] || '/'; query = m2[4] || ''; } else path = String(urlStr); }
      const qmap = mkHeader();
      for(const kv of query.split('&')){ if(!kv) continue; const [k, v] = kv.split('='); if(k) qmap.Set(k, decodeURIComponent((v || '').replace(/\+/g, ' '))); }
      return {__ghttpreq: true, Method: method, Host: host, RequestURI: path + (query ? '?' + query : ''), Proto: 'HTTP/1.1',
        URL: {__ghttpurl: true, Path: path, RawQuery: query, Host: host, Query(){ return qmap; }, String(){ return path + (query ? '?' + query : ''); }},
        Header: hdr || mkHeader(), Body: mkBody(bodyStr(bodySrc)),
        FormValue(k){ const q = qmap; const gv = q.Get(String(k)); if(gv !== '') return gv; const b = bodyStr(bodySrc); const m3 = new URLSearchParams(b); return m3.get(String(k)) || ''; },
      };
    };
    const runHandler = async (rt, w, r) => {
      try { await iv.callFunc(rt.fn, [w, r]); }
      catch(e){ if(e && e.__gpanic) w.code = 500; else throw e; }
    };
    const virtualDispatch = async (method, urlStr, bodySrc, hdr) => {
      let host = '';
      try { host = new URL(urlStr).host; } catch(e){ const m4 = String(urlStr).match(/^https?:\/\/([^\/]+)/); host = m4 ? m4[1] : ''; }
      const hostname = host.split(':')[0];
      if(!routes.length || !['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname)) return null;
      const r = mkReq(method, urlStr, bodySrc, hdr);
      const rt = matchRoute(r.URL.Path);
      const w = mkWriter();
      if(rt) await runHandler(rt, w, r);
      else { w.code = 404; w.buf.push('404 page not found'); }
      return {StatusCode: w.code, Status: w.code + ' ' + (STATUSES[w.code] || ''), Header: w.hdr, Body: mkBody(w.text()), ContentLength: w.text().length, __ghttresp: true};
    };
    const realFetch = async (method, urlStr, bodySrc, hdr) => {
      const init = {method, headers: {}};
      if(bodySrc !== null && bodySrc !== undefined && method !== 'GET' && method !== 'HEAD') init.body = bodyStr(bodySrc);
      if(hdr && hdr.__ghttpheader){ for(const [k, v] of hdr.h) init.headers[k] = v.join(', '); }
      try {
        const resp = await fetch(urlStr, init);
        const text = await resp.text();
        const h2 = mkHeader();
        if(resp.headers){ for(const [k, v] of resp.headers.entries()) h2.Add(k, v); }
        return {StatusCode: resp.status, Status: resp.status + ' ' + (STATUSES[resp.status] || resp.statusText || ''), Header: h2, Body: mkBody(text), ContentLength: text.length};
      } catch(e){ throw new GError('Get ' + JSON.stringify(urlStr) + ': ' + (e && e.message || e)); }
    };
    const doReq = (method, urlStr, bodySrc, hdr) => virtualDispatch(method, urlStr, bodySrc, hdr).then((v) => v || realFetch(method, urlStr, bodySrc, hdr));

    N('Get', async (a) => { try { return new GTuple([await doReq('GET', String(a[0]), null, null), null]); } catch(e){ return new GTuple([null, e]); } });
    N('Head', async (a) => { try { return new GTuple([await doReq('HEAD', String(a[0]), null, null), null]); } catch(e){ return new GTuple([null, e]); } });
    N('Post', async (a) => { const h2 = mkHeader(); if(a[1] !== null && a[1] !== undefined) h2.Set('Content-Type', String(a[1])); try { return new GTuple([await doReq('POST', String(a[0]), a[2], h2), null]); } catch(e){ return new GTuple([null, e]); } });
    N('PostForm', async (a) => { const h2 = mkHeader(); h2.Set('Content-Type', 'application/x-www-form-urlencoded'); try { return new GTuple([await doReq('POST', String(a[0]), 'application/x-www-form-urlencoded', h2), null]); } catch(e){ return new GTuple([null, e]); } });
    N('NewRequest', (a) => {
      const req = mkReq(String(a[0]), String(a[1]), a[2], null);
      return new GTuple([req, null]);
    });

    /* Client: http.DefaultClient / &http.Client{...} */
    const mkClient = () => ({__ghttpclient: true, Timeout: 0,
      async Do(req){ try { return new GTuple([await doReq(req.Method, 'http://' + (req.Host || 'localhost') + req.URL.Path + (req.URL.RawQuery ? '?' + req.URL.RawQuery : ''), req.Body, req.Header), null]); } catch(e){ return new GTuple([null, e]); } },
      async Get(url){ try { return new GTuple([await doReq('GET', String(url), null, null), null]); } catch(e){ return new GTuple([null, e]); } },
      async Post(url, ct, body){ try { return new GTuple([await doReq('POST', String(url), body, null), null]); } catch(e){ return new GTuple([null, e]); } },
    });
    m.ns.set('DefaultClient', mkClient());
    m.ns.set('Client', new GNative('Client', () => mkClient()));

    /* 服务端: HandleFunc/Handle/ListenAndServe(非阻塞模拟)/ServeMux/Server */
    N('HandleFunc', (a) => { routes.push({pattern: String(a[0]), fn: a[1]}); return null; });
    N('Handle', (a) => { routes.push({pattern: String(a[0]), fn: a[1]}); return null; });
    N('ListenAndServe', async () => null);
    N('ListenAndServeTLS', async () => null);
    N('NewServeMux', () => ({__ghttpservemux: true,
      Handle(p, f){ routes.push({pattern: String(p), fn: f}); return null; },
      HandleFunc(p, f){ routes.push({pattern: String(p), fn: f}); return null; },
    }));
    m.ns.set('Server', new GNative('Server', () => ({__ghttpserver: true, Addr: '', Handler: null,
      async ListenAndServe(){ return null; },
      async ListenAndServeTLS(){ return null; },
      async Serve(){ return null; },
    })));
    return m;
  });

  // ---- io/ioutil (内存文件) ----
  reg('io/ioutil', () => {
    const {m, N} = mkMod('io/ioutil');
    N('ReadFile', (a) => {
      const name = String(a[0]);
      const content = iv.gfiles[name];
      if(content === undefined) return new GTuple([null, new GError('open ' + name + ': no such file or directory')]);
      const bs = [...String(content)].map((c) => c.charCodeAt(0));
      return new GTuple([bs, null]);
    });
    N('WriteFile', (a) => {
      const name = String(a[0]);
      const data = a[1];
      iv.gfiles[name] = Array.isArray(data) ? data.map(x => String.fromCharCode(iv.toNum(x))).join('') : String(data);
      return null;
    });
    N('ReadDir', () => Object.keys(iv.gfiles).sort());
    N('ReadAll', (a) => {
      const r = a[0];
      let str = '';
      if(r && r.__ghttobody) str = r.s;
      else if(r && r.__stringsReader) str = r.s;
      else if(r && r.__gbuffer) str = r.String();
      else if(r && r.__bytesreader) str = r.data.map((x) => String.fromCharCode(iv.toNum(x))).join('');
      else if(typeof r === 'string') str = r;
      return new GTuple([[...str].map((c) => c.charCodeAt(0)), null]);
    });
    return m;
  });

  // ---- unicode/utf8 ----
  reg('unicode/utf8', () => {
    const {m, N} = mkMod('unicode/utf8');
    N('RuneCountInString', (a) => [...String(a[0])].length);
    N('RuneCount', (a) => [...String(a[0])].length);
    N('ValidString', () => true);
    N('RuneLen', (a) => { const c = iv.toNum(a[0]); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; });
    N('DecodeRuneInString', (a) => { const s2 = String(a[0]); if(!s2) return new GTuple([0, 0, false]); const ch = [...s2][0]; return new GTuple([ch.codePointAt(0), ch.length === 2 && ch.codePointAt(0) > 0xffff ? 2 : 1, true]); });
    N('UTF8Max', () => 4);
    return m;
  });

  // ---- math/bits ----
  reg('math/bits', () => {
    const {m, N} = mkMod('math/bits');
    const ones = (n) => { let c = 0, x = n >>> 0; while(x){ c += x & 1; x >>>= 1; } return c; };
    N('OnesCount', (a) => ones(iv.toNum(a[0])));
    N('OnesCount8', (a) => ones(iv.toNum(a[0])));
    N('OnesCount16', (a) => ones(iv.toNum(a[0])));
    N('OnesCount32', (a) => ones(iv.toNum(a[0])));
    N('OnesCount64', (a) => ones(iv.toNum(a[0])));
    N('TrailingZeros8', (a) => { const n = iv.toNum(a[0]) & 0xff; return n === 0 ? 8 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros16', (a) => { const n = iv.toNum(a[0]) & 0xffff; return n === 0 ? 16 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros32', (a) => { const n = iv.toNum(a[0]) >>> 0; return n === 0 ? 32 : 31 - Math.clz32(n & -n); });
    N('TrailingZeros64', (a) => { let n = iv.toNum(a[0]); if(n === 0) return 64; let c = 0; while((n & 1) === 0){ c++; n = Math.floor(n / 2); } return c; });
    N('TrailingZeros', (a) => { const n = iv.toNum(a[0]) >>> 0; return n === 0 ? 32 : 31 - Math.clz32(n & -n); });
    N('Len32', (a) => { const n = iv.toNum(a[0]) >>> 0; return 32 - Math.clz32(n); });
    N('Len64', (a) => { const n = iv.toNum(a[0]); if(n <= 0) return n === 0 ? 0 : 64; let w = 0, x = n; while(x > 0){ w++; x = Math.floor(x / 2); } return w; });
    N('Len', (a) => { const n = iv.toNum(a[0]) >>> 0; return 32 - Math.clz32(n); });
    return m;
  });

  // ---- encoding/json ----
  reg('encoding/json', () => {
    const {m, N} = mkMod('encoding/json');
    const conv = (v) => {
      if(v === null || v === undefined) return null;
      if(Array.isArray(v)) return v.map(conv);
      if(typeof v === 'object' && !v.__gmap){
        const gm = new GMap();
        for(const k of Object.keys(v)) gm.m.set(hashGKey(k), [k, conv(v[k])]);
        gm.valType = null;
        return gm;
      }
      return v;
    };
    const toPlain = (v) => {
      if(v === null || v === undefined) return null;
      if(v && v.__ptr) return toPlain(ptrGet(v));
      if(typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
      if(Array.isArray(v)) return v.map(toPlain);
      if(v && v.__gmap){ const o = {}; for(const [k, val] of v.m.values()) o[String(k)] = toPlain(val); return o; }
      if(v && v.__struct){ const o = {}; for(const [k, c] of v.f) o[k] = toPlain(c.v); return o; }
      if(v && v.__gerr) return v.msg;
      return String(v);
    };
    N('Marshal', (a) => { try { const bs = [...JSON.stringify(toPlain(a[0]))].map((c) => c.charCodeAt(0)); return new GTuple([bs, null]); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });
    N('MarshalIndent', (a) => { try { const ind = a.length > 2 ? String(a[2]) : '  '; const bs = [...JSON.stringify(toPlain(a[0]), null, ind)].map((c) => c.charCodeAt(0)); return new GTuple([bs, null]); } catch(e){ return new GTuple([null, new GError('json: ' + e.message)]); } });
    N('Unmarshal', (a) => {
      const raw = Array.isArray(a[0]) ? a[0].map(x => String.fromCharCode(iv.toNum(x))).join('') : String(a[0]);
      let data;
      try { data = JSON.parse(raw); } catch(e){ return new GError('json: ' + e.message); }
      const tgt = a[1];
      if(tgt && tgt.__ptr){
        const cur = ptrGet(tgt);
        if(cur && cur.__struct && data && !Array.isArray(data) && typeof data === 'object'){
          for(const k of Object.keys(data)){
            if(cur.f.has(k)){ const cell = cur.f.get(k); cell.v = conv(data[k]); }
          }
          return null;
        }
        ptrSet(tgt, conv(data));
        return null;
      }
      return null;
    });
    N('Valid', (a) => { try { JSON.parse(Array.isArray(a[0]) ? a[0].map(x => String.fromCharCode(iv.toNum(x))).join('') : String(a[0])); return true; } catch(e){ return false; } });
    return m;
  });
};

GoInterp.prototype.truthyLess = function(less, x, y){
  // sort.Slice 的 less 闭包(异步) — 简化为同步快速求值
  if(less && less.__gfunc){
    const r = this.callFuncSyncGeneric({...less, recvVal: less.recvVal}, [x, y]);
    return r === true;
  }
  return false;
};
GoInterp.prototype.truthy2 = function(less, x, y){ return this.truthyLess(less, y, x); };
GoInterp.prototype.cmpVals = function(a, b){
  if(typeof a === 'number' && typeof b === 'number') return a - b;
  const sa = this.gStr(a), sb = this.gStr(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
};

/* ---------------- 表达式求值走主 eval, 上面已定义 ---------------- */
/* builtins: make/new/append/len/cap/delete/close/panic/recover/copy */
GoInterp.prototype.evalCallBuiltin = null; // 占位: 内建直接走 modules? 不 — 内建是全局 ident
GoInterp.prototype.installBuiltins = function(){
  const iv = this;
  const B = (name, fn) => this.globals.declare(name, new GNative(name, fn));
  B('make', (a) => {
    const ty = a[0];
    if(!ty || ty.t !== 'typeexpr') {
      // make(chan int) — chan 类型表达式
      if(ty && ty.t === 'typeexpr' && ty.ty.t === 'chan') return new GChan(0);
      throw new GPanic(null, 'make 需要类型参数');
    }
    const t = ty.ty;
    if(t.t === 'chan'){
      const cap = a.length > 1 ? iv.toNum(a[1]) : 0;
      return new GChan(cap);
    }
    if(t.t === 'slice'){
      const len = a.length > 1 ? iv.toNum(a[1]) : 0;
      const capv = a.length > 2 ? iv.toNum(a[2]) : len;
      const arr = new Array(len).fill(iv.zeroValue(t.el));
      arr.__cap = capv;
      return arr;
    }
    if(t.t === 'map'){ const m = new GMap(); m.valType = t.v; return m; }
    throw new GPanic(null, 'make 不支持该类型');
  });
  B('new', (a) => new GPtr(new Cell(iv.zeroValue(a[0] && a[0].ty ? a[0].ty : null))));
  B('append', (a) => {
    const arr = a[0];
    if(!Array.isArray(arr)) throw new GPanic(null, 'append 的第一个参数必须是切片');
    const out = arr.slice();
    for(let i = 1; i < a.length; i++){
      const v = a[i];
      if(Array.isArray(v) && i === a.length - 1 && arr.__spreading) out.push(...v);
      else out.push(v);
    }
    return out;
  });
  B('len', (a) => {
    const v = a[0];
    if(Array.isArray(v)) return v.length;
    if(typeof v === 'string') return v.length;
    if(v && v.__gmap) return v.m.size;
    if(v && v.__chan) return v.buf.length;
    if(v && v.__gbuffer) return v.Len();
    return 0;
  });
  B('cap', (a) => {
    const v = a[0];
    if(Array.isArray(v)) return v.__cap !== undefined ? v.__cap : v.length;
    if(v && v.__chan) return v.cap;
    return 0;
  });
  B('delete', (a) => { if(a[0] && a[0].__gmap) a[0].m.delete(hashGKey(a[1])); return null; });
  B('close', (a) => { iv.chanClose(a[0]); return null; });
  B('panic', (a) => { throw new GPanic(a[0], iv.gStr(a[0])); });
  B('recover', () => iv.recoverNow());
  B('copy', (a) => { const dst = a[0], src = a[1]; if(Array.isArray(dst) && Array.isArray(src)){ const n = Math.min(dst.length, src.length); for(let i = 0; i < n; i++) dst[i] = src[i]; return n; } return 0; });
  B('print', (a) => { iv.errOut(a.map(x => iv.gStr(x)).join('')); return null; });
  B('println', (a) => { iv.errOut(a.map(x => iv.gStr(x)).join(' ') + '\n'); return null; });
  B('Print', (a) => { iv.out(a.map(x => iv.gStr(x)).join('')); return null; });
  B('Println', (a) => { iv.out(a.map(x => iv.gStr(x)).join(' ') + '\n'); return null; });
  B('error', () => null);
  // 错误接口方法
  B('nil', () => null);
};

/* ---------------- 导出 ---------------- */
GoInterp.prototype.runTopPatched = null;
/* ---------------- go build 工作区层 (go.mod/多文件同包/局部包导入/init 链/编译期检查) ---------------- */
const GO_STDLIB_PATHS = new Set();
const goBuildParse = globalThis.__goParseRaw || globalThis.__goParse;
function goBuildWalk(node, cb, depth){
  if(node == null || depth > 60) return;
  if(Array.isArray(node)){ for(const x of node) goBuildWalk(x, cb, depth + 1); return; }
  if(typeof node !== 'object') return;
  cb(node);
  for(const k of Object.keys(node)){
    if(k === 't') continue;
    if(k === 'name' && (node.t === 'ident' || node.t === 'sel')) continue;
    const v = node[k];
    if(v && typeof v === 'object') goBuildWalk(v, cb, depth + 1);
  }
}
class GoBuild {
  constructor(o){
    this.files = {};
    for(const [p, s] of Object.entries(o.files || {})) this.files[p] = String(s);
    this.entry = o.entry || null;
    this.errors = [];
    this.modulePath = '';
    this.pkgs = new Map();       // dir → {dir, name, files: [{path, prog, usedAliases:Map}], decls:Set, inits:[], hasMain}
    this.pkgOrder = [];
    this.checked = false;
  }
  err(path, line, msg){ this.errors.push(path + ':' + line + ': ' + msg); }
  headErr(head, msg){ this.errors.push('# ' + head + '\n' + msg); }
  buildGoMod(){
    const src = this.files['go.mod'];
    if(src === undefined){ this.modulePath = ''; return; }
    const m = /(?:^|\n)\s*module\s+([^\s\n]+)/.exec(src);
    this.modulePath = m ? m[1] : '';
  }
  parseAll(){
    this.buildGoMod();
    for(const [path, src] of Object.entries(this.files)){
      if(!path.endsWith('.go') || path.includes('/_')) continue;
      let prog;
      try { prog = goBuildParse(src); }
      catch(e){
        const line = e && e.line || 1;
        this.err(path, line, e && e.msg || e.message || String(e));
        continue;
      }
      const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
      let pkg = this.pkgs.get(dir);
      if(!pkg){ pkg = {dir, name: prog.pkg, files: [], decls: new Map(), inits: [], hasMain: false, importedBy: new Set()}; this.pkgs.set(dir, pkg); }
      else if(pkg.name !== prog.pkg) this.err(path, 1, 'found packages ' + pkg.name + ' and ' + prog.pkg + ' in ' + dir);
      pkg.files.push({path, prog, usedAliases: new Set(), importLines: new Map()});
    }
    // 顶层声明表 (跨文件合并; 重复声明检测)
    for(const pkg of this.pkgs.values()){
      pkg.files.sort((a, b) => a.path.localeCompare(b.path));
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t === 'func' && !d.recv){
            if(d.name === 'main') pkg.hasMain = true;
            if(d.name === 'init') pkg.inits.push(f.path + '::' + d.name);
            if(d.name !== 'init' && pkg.decls.has(d.name)) this.err(f.path, d.line || 1, d.name + ' redeclared in this block');
            else pkg.decls.set(d.name, f.path);
          } else if(d.t === 'func' && d.recv){
            // 方法: 按类型名收集 (不参与顶层名冲突)
          } else if(d.t === 'typedecl'){
            for(const spec of d.specs || []){
              if(spec.name === undefined) continue;
              if(pkg.decls.has(spec.name)) this.err(f.path, d.line || 1, spec.name + ' redeclared in this block');
              else pkg.decls.set(spec.name, f.path);
            }
          } else if(d.t === 'var' || d.t === 'const'){
            for(const spec of d.specs || []){
              for(const n of spec.names || []){
                if(pkg.decls.has(n)) this.err(f.path, d.line || 1, n + ' redeclared in this block');
                else pkg.decls.set(n, f.path);
              }
            }
          }
        }
      }
    }
  }
  resolveImport(fromDir, path, fileRef){
    if(GO_STDLIB_PATHS.has(path)) return {stdlib: true};
    let rest = null;
    if(this.modulePath && path.startsWith(this.modulePath + '/')) rest = path.slice(this.modulePath.length + 1);
    else if(path.startsWith('./') || path.startsWith('../')) rest = path.replace(/^(\.\/)+/, '');
    else if(this.pkgs.has(path)) rest = path;
    else if(!path.includes('.') && this.pkgs.has(path)) rest = path;
    if(rest !== null && this.pkgs.has(rest)) return {dir: rest};
    return null;
  }
  checkImportsAndSymbols(){
    for(const pkg of this.pkgs.values()){
      for(const f of pkg.files){
        const importMap = new Map();   // alias → {path, resolved, line}
        for(const d of f.prog.decls){
          if(d.t !== 'import') continue;
          for(const spec of d.specs){
            if(spec.path === 'C'){ importMap.set(spec.alias, {path: spec.path, cgo: true, line: d.line || 1}); continue; }
            const res = this.resolveImport(pkg.dir, spec.path, f);
            if(!res){
              this.err(f.path, d.line || 1, 'no required module provides package ' + spec.path + '; to add it:\n\tgo get ' + spec.path);
              continue;
            }
            importMap.set(spec.alias, {path: spec.path, resolved: res, line: d.line || 1});
          }
        }
        // 符号检查: sel 链 (alias.member)
        goBuildWalk(f.prog.decls, (node) => {
          if(node.t !== 'sel' || !node.x || node.x.t !== 'ident') return;
          const imp = importMap.get(node.x.name);
          if(!imp) return;
          f.usedAliases.add(node.x.name);
          if(imp.cgo || imp.resolved.stdlib) return;
          const target = this.pkgs.get(imp.resolved.dir);
          if(!target) return;
          const member = node.name;
          const exists = target.decls.has(member) || this.methodsHas(target, member);
          if(!exists){
            this.err(f.path, node.line || imp.line, 'undefined: ' + node.x.name + '.' + member);
          } else if(/^[a-z]/.test(member)){
            this.err(f.path, node.line || imp.line, node.x.name + '.' + member + ' undefined (cannot refer to unexported name ' + node.x.name + '.' + member + ')');
          }
        }, 0);
        // imported and not used
        for(const [alias, imp] of importMap){
          if(alias === '_') continue;
          if(!f.usedAliases.has(alias)) this.err(f.path, imp.line, JSON.stringify(imp.path) + ' imported and not used');
        }
      }
    }
    // 导入环检测 (DFS)
    const state = new Map();
    const stack = [];
    const dfs = (dir) => {
      state.set(dir, 1);
      stack.push(dir);
      const pkg = this.pkgs.get(dir);
      let cyc = null;
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t !== 'import') continue;
          for(const spec of d.specs){
            if(spec.path === 'C') continue;
            const res = this.resolveImport(pkg.dir, spec.path, f);
            if(!res || res.stdlib || res.dir === dir) continue;
            const st = state.get(res.dir) || 0;
            if(st === 1){
              const at = stack.indexOf(res.dir);
              cyc = stack.slice(at).concat([res.dir]).join(' -> ');
            } else if(st === 0){
              cyc = cyc || dfs(res.dir);
            }
            if(cyc) return cyc;
          }
        }
      }
      stack.pop();
      state.set(dir, 2);
      return cyc;
    };
    for(const dir of this.pkgs.keys()){
      if((state.get(dir) || 0) === 0){
        const cyc = dfs(dir);
        if(cyc){ this.errors.push('import cycle not allowed\n\t' + cyc); break; }
      }
    }
    // 拓扑序 (依赖先行)
    const visited = new Set();
    const order = [];
    const visit = (dir) => {
      if(visited.has(dir)) return;
      visited.add(dir);
      const pkg = this.pkgs.get(dir);
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t !== 'import') continue;
          for(const spec of d.specs){
            if(spec.path === 'C') continue;
            const res = this.resolveImport(pkg.dir, spec.path, f);
            if(res && !res.stdlib && res.dir !== dir) visit(res.dir);
          }
        }
      }
      order.push(dir);
    };
    // entry 目录优先 (main 最后)
    const entryDir = this.entryDir();
    for(const dir of this.pkgs.keys()) if(dir !== entryDir) visit(dir);
    if(entryDir !== null){ visit(entryDir); }
    this.pkgOrder = order;
    // entry 包必须有 func main
    if(entryDir !== null){
      const pkg = this.pkgs.get(entryDir);
      if(pkg && !pkg.hasMain && !this.errors.length){
        this.headErr(entryDir === '.' ? 'command-line-arguments' : entryDir, (pkg.files[0] ? pkg.files[0].path : 'main.go') + ': undefined: main\n');
      }
    }
    this.checked = true;
  }
  methodsHas(pkg, name){
    // 目标包里任意文件的方法名集合
    for(const f of pkg.files){
      for(const d of f.prog.decls){
        if(d.t === 'func' && d.recv && d.name === name) return true;
      }
    }
    return false;
  }
  entryDir(){
    if(this.entryDirCache !== undefined) return this.entryDirCache;
    let ed = null;
    if(this.entry && this.files[this.entry] !== undefined){
      ed = this.entry.includes('/') ? this.entry.slice(0, this.entry.lastIndexOf('/')) : '.';
    } else {
      for(const [dir, pkg] of this.pkgs){ if(pkg.name === 'main'){ ed = dir; break; } }
      if(ed === null && this.pkgs.has('.')) ed = '.';
    }
    this.entryDirCache = ed;
    return ed;
  }
  compile(){
    if(!this.checked){
      this.parseAll();
      this.checkImportsAndSymbols();
    }
    return {ok: this.errors.length === 0, errors: this.errors.join('\n') + (this.errors.length ? '\n' : ''), pkgOrder: this.pkgOrder.slice()};
  }
  async runInto(iv, entryOverride){
    // 依赖序求值各包; 返回 entry 包环境; init 链在最后统一按拓扑序执行
    const envs = new Map();
    const allInits = [];
    for(const dir of this.pkgOrder){
      const pkg = this.pkgs.get(dir);
      const env = new GEnv(iv.globals);   // universe scope: make/append/len 等内建可见
      const funcs = new Map();
      // 两遍式: pass1 声明 func/type (Go 顶层顺序无关), pass2 求值 var/const
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t === 'import') continue;
          if(d.t === 'func' && !d.recv){
            const fv = new GFuncVal({name: d.name, params: d.params, results: d.results, body: d.body, env, iv});
            funcs.set(dir === this.entryDir() ? d.name : dir + '::' + d.name, fv);
            env.declare(d.name, fv);
          } else if(d.t === 'func' && d.recv){
            const clean = d.recv.type.replace(/^\*/, '');
            if(!iv.methods.has(clean)) iv.methods.set(clean, new Map());
            iv.methods.get(clean).set(d.name, new GFuncVal({
              name: d.recv.name, params: d.params, results: d.results, body: d.body, env, iv,
              recvName: d.recv.name, recvPtr: d.recv.type.startsWith('*'),
            }));
          } else if(d.t === 'typedecl'){
            for(const spec of d.specs){
              iv.types.set(spec.name, spec.type);
              const base = dir === '.' ? '' : dir.split('/').pop();
              if(base && !iv.types.has(base + '.' + spec.name)) iv.types.set(base + '.' + spec.name, spec.type);
            }
          }
        }
      }
      // var/const 依赖序初始化 (Go 依赖图; 无值声明先行; 环 → initialization cycle)
      const pending = [];
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t !== 'var' && d.t !== 'const') continue;
          for(const spec of d.specs){
            if(spec.values.length) pending.push({file: f.path, line: d.line || 1, spec});
            else for(const n of spec.names) env.declare(n, iv.zeroValue(spec.type));
          }
        }
      }
      let guard = pending.length + 3;
      while(pending.length && guard-- > 0){
        let progressed = false;
        for(let i = 0; i < pending.length; i++){
          const it = pending[i];
          let vals = null, deferred = false;
          try {
            vals = [];
            for(const v of it.spec.values) vals.push(await iv.eval(v, env));
          } catch(e){
            if(e && e.__gnameerr) deferred = true;   // 传递依赖 (经函数体) — 下一轮重试
            else throw e;
          }
          if(deferred) continue;
          for(let k = 0; k < it.spec.names.length; k++) env.declare(it.spec.names[k], vals[k % vals.length]);
          pending.splice(i, 1); i--;
          progressed = true;
        }
        if(!progressed){
          for(const it of pending) this.err(it.file, it.line, 'initialization cycle for ' + it.spec.names.join(', '));
          for(const it of pending) for(const n of it.spec.names) env.declare(n, iv.zeroValue(it.spec.type));
          pending.length = 0;
        }
      }
      envs.set(dir, {env, funcs});
      // 包命名空间注册: 全路径 + 基名 (+ entry 别名兜底)
      const mod = new GModule(dir);
      for(const [n] of pkg.decls){ const c = env.cell(n); if(c) mod.ns.set(n, c.v); }
      iv.modules.set(dir, mod);
      const base = dir === '.' ? (pkg.name === 'main' ? dir : pkg.name) : dir.split('/').pop();
      if(base && base !== dir && !iv.modules.has(base)) iv.modules.set(base, mod);
      // import alias 注册 (u "demo/tools" → u 可用)
      for(const f of pkg.files){
        for(const d of f.prog.decls){
          if(d.t !== 'import') continue;
          for(const spec of d.specs){
            if(spec.alias && spec.alias !== '_' && spec.alias !== '.'){
              const res = this.resolveImport(dir, spec.path, f);
              if(res && !res.stdlib){
                const amod = iv.modules.get(res.dir) || iv.modules.get(res.dir.split('/').pop());
                if(amod) iv.modules.set(spec.alias, amod);
              }
            }
          }
        }
      }
      // init 收集 (file order = 已排序)
      for(const initKey of pkg.inits){
        const [filePath] = initKey.split('::');
        const f = pkg.files.find(x => x.path === filePath);
        if(!f) continue;
        for(const d of f.prog.decls){
          if(d.t === 'func' && !d.recv && d.name === 'init') allInits.push({dir, fn: new GFuncVal({name: 'init', params: d.params, results: d.results, body: d.body, env, iv})});
        }
      }
    }
    // init 链: 拓扑序 = pkgOrder 已依赖先行, 包内按文件序
    for(const {fn} of allInits) await iv.callFunc(fn, []);
    const ed = entryOverride !== undefined ? entryOverride : this.entryDir();
    return envs.get(ed) || null;
  }
}

function fsReadGo(path, art){ return String(art.build.files[path]); }
globalThis.Go3 = {
  version: '1.23-samjs',
  /* go build 语义: go.mod + 多文件同包 + 局部包导入 + init 链 + 编译期检查 */
  async build(o){
    try {
      if(GO_STDLIB_PATHS.size === 0){ const probe = new GoInterp({}); probe.installStd(); }
      const b = new GoBuild(o || {});
      const r = b.compile();
      return {ok: r.ok, errors: r.errors, artifact: r.ok ? {__gobuild: true, build: b} : null, pkgOrder: r.pkgOrder};
    } catch(e){ return {ok: false, errors: '# build\ninternal error: ' + (e && e.message || e) + '\n', artifact: null}; }
  },
  async runBuilt(art, o){
    o = o || {};
    if(!art || !art.__gobuild) return {ok: false, code: 1, error: 'go: 无有效构建产物, 请先 Go3.build\n'};
    const interp = new GoInterp(o);
    interp.installStd();
    interp.installBuiltins();
    const entry = await art.build.runInto(interp);
    if(!entry) return {ok: false, code: 1, error: '# command-line-arguments\nno main packages for build\n'};
    entry.env.parent = interp.globals;   // 内建环境 (println/len/append 等) 作为父链
    interp.globals = entry.env;
    const pkg = art.build.pkgs.get(art.build.entryDir());
    const concat = pkg.files.map((f, i) => {
      const src = String(art.build.files[f.path]);
      return i === 0 ? src : src.replace(/^([ \t]*package\s+\w+)/m, '// $1');
    }).join('\n\n');
    return await interp.runTop(concat);
  },
  async buildRun(o){
    const b = await this.build(o);
    if(!b.ok) return {ok: false, code: 1, error: b.errors};
    return await this.runBuilt(b.artifact, o);
  },
  async run(o){
    const interp = new GoInterp(o);
    interp.installStd();
    interp.installBuiltins();
    // methods/goroutine 的 sel 解析增强: sel.x 是方法调用链
    const r = await interp.runTop(o.code);
    return r;
  },
  supported(){ return true; },
  __GoBuild: GoBuild,
};
})();
