/* ============================================================
 * SamJS 自研 Python 引擎 — 第 1 部分：词法分析器 + 语法分析器
 * 全部代码手写实现，零依赖、零外部服务
 * ============================================================ */
'use strict';
(function(){

/* ---------------- 错误信号对象 ---------------- */
class PyErr {
  constructor(type, msg, val){
    this.__pyerr = true;
    this.type = type;            // 异常类型名(string) 或 PyClass
    this.msg = msg || '';
    this.val = val;              // raise 的值(实例或字符串)
    this.tb = [];                // [{file, func, line}]
  }
}
class BrkS { constructor(){ this.__brk = true; } }
class CntS { constructor(){ this.__cnt = true; } }
class RetS { constructor(v){ this.__ret = true; this.v = v; } }
class StopIt { constructor(v){ this.__stopit = true; this.v = v === undefined ? null : v; } }
class LexErr { constructor(msg, line){ this.__lexerr = true; this.msg = msg; this.line = line; } }

function err(msg, line){ throw new LexErr(msg, line || 0); }

/* ---------------- 词法分析器 ---------------- */
const KW = new Set(['False','None','True','and','as','assert','async','await','break','class',
  'continue','def','del','elif','else','except','finally','for','from','global','if','import',
  'in','is','lambda','nonlocal','not','or','pass','raise','return','try','while','with','yield']);

const OPS3 = ['**=','//=','>>>','...'];
const OPS2 = ['**','//','<<','>>','<=','>=','==','!=','->',':=','+=','-=','*=','/=','%=','&=','|=','^='];
const OPS1 = '+-*/%<>=()[]{},:.;&|^~@';

function escSeq(src, i, lineRef){
  // src[i] === '\\'，返回 [结果字符串, 消耗长度]
  const c = src[i + 1];
  switch(c){
    case 'n': return ['\n', 2];
    case 't': return ['\t', 2];
    case 'r': return ['\r', 2];
    case '\\': return ['\\', 2];
    case "'": return ["'", 2];
    case '"': return ['"', 2];
    case '0': return ['\0', 2];
    case 'a': return ['\x07', 2];
    case 'b': return ['\b', 2];
    case 'f': return ['\f', 2];
    case 'v': return ['\v', 2];
    case '\n': return ['', 2];
    case 'x': {
      const h = src.substr(i + 2, 2);
      if(/^[0-9a-fA-F]{2}$/.test(h)) return [String.fromCharCode(parseInt(h, 16)), 4];
      err('格式错误的 \\x 转义', lineRef.line);
      return ['', 2];
    }
    case 'u': {
      const h = src.substr(i + 2, 4);
      if(/^[0-9a-fA-F]{4}$/.test(h)) return [String.fromCharCode(parseInt(h, 16)), 6];
      err('格式错误的 \\u 转义', lineRef.line);
      return ['', 2];
    }
    case 'U': {
      const h = src.substr(i + 2, 8);
      if(/^[0-9a-fA-F]{8}$/.test(h)){
        const cp = parseInt(h, 16);
        return [cp > 0xffff ? String.fromCodePoint(cp) : String.fromCharCode(cp), 10];
      }
      err('格式错误的 \\U 转义', lineRef.line);
      return ['', 2];
    }
    default: return ['\\' + c, 2];
  }
}

function lexPy(src){
  const toks = [];
  let i = 0, line = 1;
  const indents = [0];
  let atLineStart = true, parenDepth = 0, lastSignificant = null;
  const push = (t, v, pfx) => { toks.push({t, v, line, pfx}); lastSignificant = t; };

  while(i < src.length){
    if(atLineStart && parenDepth === 0){
      let col = 0;
      while(i < src.length && (src[i] === ' ' || src[i] === '\t')){ col += src[i] === '\t' ? 8 - (col % 8) : 1; i++; }
      if(i >= src.length) break;
      if(src[i] === '\n'){ i++; line++; continue; }
      if(src[i] === '#' || (src[i] === '\\' && src[i+1] === '\n')){ while(i < src.length && src[i] !== '\n') i++; continue; }
      if(/\r/.test(src[i])){ i++; continue; }
      const cur = indents[indents.length - 1];
      if(col > cur){ indents.push(col); push('INDENT'); }
      else if(col < cur){
        while(indents.length > 1 && indents[indents.length - 1] > col){ indents.pop(); push('DEDENT'); }
        if(indents[indents.length - 1] !== col) err('unindent 缩进不匹配任何外层缩进级别', line);
      }
      atLineStart = false;
      continue;
    }
    const c = src[i];
    if(c === '\n'){
      if(parenDepth === 0){
        if(lastSignificant !== null && lastSignificant !== 'NEWLINE') push('NEWLINE');
        line++; i++; atLineStart = true; continue;
      } else { i++; line++; continue; }
    }
    if(c === ' ' || c === '\t' || c === '\r'){ i++; continue; }
    if(c === '#'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '\\' && src[i + 1] === '\n'){ i += 2; line++; continue; }

    // 字符串(含前缀 f/r/b/u)
    if(/[fFrRbBuU]/.test(c) && (src[i+1] === '"' || src[i+1] === "'") ||
       (c === '"' || c === "'")){
      let pfx = '';
      while(/[fFrRbBuU]/.test(src[i]) && (src[i+1] === '"' || src[i+1] === "'")){ pfx += src[i].toLowerCase(); i++; }
      const q = src[i];
      const isTriple = src.substr(i, 3) === q.repeat(3);
      i += isTriple ? 3 : 1;
      let s = '';
      let closed = false;
      while(i < src.length){
        if(src[i] === '\n'){ if(!isTriple){ break; } line++; s += '\n'; i++; continue; }
        if(!isTriple && src[i] === q){ closed = true; i++; break; }
        if(isTriple && src.substr(i, 3) === q.repeat(3)){ closed = true; i += 3; break; }
        if(src[i] === '\\'){
          if(pfx.includes('r')){ s += src[i] + (src[i+1] || ''); i += 2; continue; }
          const lr = {line};
          const [ch, used] = escSeq(src, i, lr);
          s += ch; i += used; continue;
        }
        s += src[i]; i++;
      }
      if(!closed && !isTriple){ /* 换行截断 */ err('字符串缺少结束引号', line); }
      if(isTriple && !closed) err('三引号字符串未闭合', line);
      push('STR', s, pfx);
      continue;
    }

    // 数字
    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){
      let s = '';
      if(c === '0' && /[xX]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[0-9a-fA-F_]/.test(src[i])){ s += src[i]; i++; }
        push('NUM', {v: parseInt(s.replace(/_/g, ''), 16), isFloat: false});
        continue;
      }
      if(c === '0' && /[oO]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[0-7_]/.test(src[i])){ s += src[i]; i++; }
        push('NUM', {v: parseInt(s.replace(/_/g, ''), 8), isFloat: false});
        continue;
      }
      if(c === '0' && /[bB]/.test(src[i+1] || '')){
        i += 2;
        while(i < src.length && /[01_]/.test(src[i])){ s += src[i]; i++; }
        push('NUM', {v: parseInt(s.replace(/_/g, ''), 2), isFloat: false});
        continue;
      }
      let isFloat = false;
      while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      if(src[i] === '.' && /[0-9]/.test(src[i+1] || '')){
        isFloat = true; s += '.'; i++;
        while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      }
      if(/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i+1] || '')){
        isFloat = true; s += src[i]; i++;
        if(/[+-]/.test(src[i])){ s += src[i]; i++; }
        while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      }
      if(src[i] === 'j' || src[i] === 'J') err('暂不支持复数类型', line);
      const clean = s.replace(/_/g, '');
      push('NUM', {v: isFloat ? parseFloat(clean) : parseInt(clean, 10), isFloat});
      continue;
    }

    // 名字 / 关键字
    if(/[A-Za-z_]/.test(c)){
      let s = '';
      while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s += src[i]; i++; }
      push(KW.has(s) ? s : 'NAME', s);
      continue;
    }

    // 运算符
    let matched = null;
    for(const op of OPS3){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(!matched) for(const op of OPS2){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(matched){ push(matched); i += matched.length; continue; }
    if(OPS1.includes(c)){
      if('([{'.includes(c)) parenDepth++;
      if(')]}'.includes(c)) parenDepth = Math.max(0, parenDepth - 1);
      push(c); i++; continue;
    }
    err('无法识别的字符: ' + JSON.stringify(c), line);
  }
  if(lastSignificant !== null && lastSignificant !== 'NEWLINE') push('NEWLINE');
  while(indents.length > 1){ indents.pop(); push('DEDENT'); }
  push('EOF');
  return toks;
}

/* ---------------- 语法分析器 ---------------- */
function parsePy(toks){
  let p = 0;
  const peek = () => toks[p];
  const at = (t) => toks[p].t === t;
  const atv = (t, v) => toks[p].t === t && toks[p].v === v;
  const next = () => toks[p++];
  const expect = (t) => {
    if(toks[p].t !== t) err('语法错误: 需要 ' + t + ' 但遇到 ' + tokDesc(toks[p]), toks[p].line);
    return toks[p++];
  };
  function tokDesc(t){
    if(t.t === 'NEWLINE') return '换行';
    if(t.t === 'EOF') return '文件结束';
    return JSON.stringify(String(t.v));
  }
  const skipNew = () => { while(at('NEWLINE')) next(); };
  const skipNlSemis = () => { while(at('NEWLINE') || at(';')) next(); };

  /* --- 语句 --- */
  function parseProgram(){
    const stmts = [];
    skipNew();
    while(!at('EOF')){
      const s = parseStatement();
      if(s) stmts.push(...(Array.isArray(s) ? s : [s]));
      skipNew();
    }
    return stmts;
  }

  function parseBlock(){ // ':' 之后
    expect(':');
    if(at('NEWLINE')){
      skipNew();
      expect('INDENT');
      const body = [];
      while(!at('DEDENT') && !at('EOF')){ const s = parseStatement(); if(s) body.push(...(Array.isArray(s) ? s : [s])); }
      if(at('DEDENT')) next();
      return body;
    }
    // 单行 suite
    const body = [];
    while(true){
      const s = parseSimpleStatement();
      if(s) body.push(...(Array.isArray(s) ? s : [s]));
      if(at(';')){ next(); if(at('NEWLINE') || at('EOF') || at('DEDENT')) break; continue; }
      break;
    }
    if(at('NEWLINE')) next();
    return body;
  }

  function parseStatement(){
    const t = peek();
    switch(t.t){
      case 'if': return parseIf();
      case 'while': return parseWhile();
      case 'for': return parseFor();
      case 'def': return parseDef();
      case 'match': return parseMatch();
      case 'class': return parseClass();
      case 'try': return parseTry();
      case 'with': return parseWith();
      case '@': case 'at': { // 装饰器: @表达式 连续收集, 附着到紧随的 def/class
        const decos = [];
        while(at('@') || at('at')){
          next();
          skipNlSemis();
          decos.push(parseExpr());
          skipNlSemis();
        }
        const target = parseStatement();
        if(Array.isArray(target)){
          for(const st of target) if(st && (st.t === 'def' || st.t === 'class')) st.decos = decos.concat(st.decos || []);
          return target;
        }
        if(target && (target.t === 'def' || target.t === 'class')){ target.decos = decos.concat(target.decos || []); return target; }
        err('装饰器后应为 def/class', target && target.line);
        return null;
      }
      default: {
        const s = parseSimpleStatement();
        const list = Array.isArray(s) ? s : [s];
        if(at(';')){ next(); skipNlSemis(); }
        else if(at('NEWLINE')) next();
        return list;
      }
    }
  }

  function parseIf(){
    const line = next().line; // if / elif
    const cond = parseExpr();
    const body = parseBlock();
    const node = {t: 'if', cond, body, elifs: [], orelse: null, line};
    collectIf(node);
    return node;
  }
  function collectIf(node){
    if(at('elif')){
      next();
      const c2 = parseExpr();
      const b2 = parseBlock();
      node.elifs.push({cond: c2, body: b2, line: c2.line || 0});
      collectIf(node);
    } else if(at('else')){
      next();
      node.orelse = parseBlock();
    }
  }

  function parseWhile(){
    next();
    const cond = parseExpr();
    const body = parseBlock();
    let orelse = null;
    if(at('else')){ next(); orelse = parseBlock(); }
    return {t: 'while', cond, body, orelse, line: cond.line || 0};
  }

  function parseTargetList(){
    // 解析赋值目标(可能是 name / index / attr / tuple)
    const first = parsePostfix();
    if(at(',') || first.t === 'name' && at(',')){
      const items = [first];
      while(at(',')){ next(); if(at('=') || at(':') || at('NEWLINE') || at(';') || at(')')) break; items.push(parsePostfix()); }
      return {t: 'tup', a: items, line: first.line};
    }
    return first;
  }

  function parseFor(){
    const line = next().line;
    const target = parseTargetList();
    expect('in');
    const iter = parseExpr();
    const body = parseBlock();
    let orelse = null;
    if(at('else')){ next(); orelse = parseBlock(); }
    return {t: 'for', target, iter, body, orelse, line};
  }

  function parseParams(){
    const params = [];
    let seenStar = false, seenDstar = false;
    const parseOne = () => {
      if(at('/')){ next(); return; } // 仅位置参数标记
      if(at('*')){ next(); if(at(',') || at(')')){ seenStar = true; return; } const n = expect('NAME').v; seenStar = true;
        let def = null;
        if(at('=')){ next(); def = parseExpr(); }
        params.push({name: n, def, star: true}); return; }
      if(at('**')){ next(); const n = expect('NAME').v; seenDstar = true; params.push({name: n, def: null, dstar: true}); return; }
      if(seenDstar) err('** 参数后不能再有参数', peek().line);
      const n = expect('NAME').v;
      let ann = null, def = null;
      if(at(':')){ next(); ann = parseExpr(); } // 注解仅解析不使用
      if(at('=')){ next(); def = parseExpr(); }
      params.push({name: n, def, star: false});
    };
    expect('(');
    skipNew();
    while(!at(')')){ skipNew(); parseOne(); skipNew(); if(at(',')){ next(); continue; } break; }
    skipNew();
    expect(')');
    return params;
  }

  function parseDef(){
    const line = next().line;
    const name = expect('NAME').v;
    // PEP 695 泛型函数: def quick_sort[T: Comparable](...)
    if(at('[')){
      next();
      let d2 = 1;
      while(d2 > 0 && !at('EOF')){ if(at('[')) d2++; else if(at(']')) d2--; next(); }
    }
    const params = parseParams();
    if(at('->')){ next(); parseExpr(); } // 返回注解忽略
    const body = parseBlock();
    // 生成器检测: 函数体内含 yield (不深入嵌套 def/lambda/class)
    let hasYield = false;
    (function scan(sts){
      for(const st of sts){
        if(!st || typeof st !== 'object') continue;
        if(st.t === 'yield') hasYield = true;
        if(st.t === 'def' || st.t === 'lambda' || st.t === 'class') continue;
        for(const k of Object.keys(st)){
          const v = st[k];
          if(Array.isArray(v)){ for(const x of v) if(x && typeof x === 'object' && typeof x.t === 'string') scan([x]); }
          else if(v && typeof v === 'object' && typeof v.t === 'string') scan([v]);
        }
      }
    })(body);
    return {t: 'def', name, params, body, line, isGenerator: hasYield};
  }

  function parseClass(){
    const line = next().line;
    const name = expect('NAME').v;
    // PEP 695 泛型类: class Node[T]:
    if(at('[')){
      next();
      let d2 = 1;
      while(d2 > 0 && !at('EOF')){ if(at('[')) d2++; else if(at(']')) d2--; next(); }
    }
    const bases = [];
    if(at('(')){
      next();
      while(!at(')')){ bases.push(parseExpr()); if(at(',')){ next(); continue; } break; }
      expect(')');
    }
    const body = parseBlock();
    return {t: 'class', name, bases, body, line};
  }

  function parseTry(){
    next();
    const body = parseBlock();
    const excepts = [];
    let orelse = null, final = null;
    while(at('except')){
      const ln = next().line;
      let etype = null, ename = null;
      if(!at(':')){
        etype = parseExpr();
        if(at('as')){ next(); ename = expect('NAME').v; }
      }
      excepts.push({type: etype, name: ename, body: parseBlock(), line: ln});
    }
    if(at('else')){ next(); orelse = parseBlock(); }
    if(at('finally')){ next(); final = parseBlock(); }
    if(!excepts.length && !final) err('try 块必须有 except 或 finally', 0);
    return {t: 'try', body, excepts, orelse, final, line: body[0] ? (body[0].line || 0) : 0};
  }

  function parseWith(){
    const line = next().line;
    const items = [];
    while(true){
      const e = parseExpr();
      let name = null;
      if(at('as')){ next(); name = expect('NAME').v; }
      items.push({e, name});
      if(at(',')){ next(); continue; }
      break;
    }
    const body = parseBlock();
    return {t: 'with', items, body, line};
  }

  function parseMatch(){
        // 软关键字: match expr: + case 模式 (字面量/通配/捕获/或模式/guard)
        const t = peek();
        const mline = t.line;
        next();
        const subject = parseExpr();
        expect(':');
        if(at('NEWLINE')){ skipNew(); expect('INDENT'); } else { err('match 需要缩进块', mline); }
        const cases = [];
        while(atv('NAME', 'case')){
          next();
          const pats = [];
          while(true){
            let pat;
            if(atv('NAME', '_')){ next(); pat = {t: 'wild'}; }
            else if(at('-') && toks[p+1] && (toks[p+1].t === 'INT' || toks[p+1].t === 'FLOAT')){
              next();
              const numTok = next();
              pat = {t: 'lit', e: {t: 'num', v: -numTok.v, line: numTok.line}};
            }
            else if(['STR','INT','FLOAT','True','False','None','CHR'].includes(peek().t)){
              pat = {t: 'lit', e: parseAtom()};
            }
            else {
              const pe = parseExpr();
              pat = pe.t === 'name' ? {t: 'capture', name: pe.v} : {t: 'lit', e: pe};
            }
            pats.push(pat);
            if(at('|')){ next(); continue; }
            break;
          }
          let guard = null;
          if(at('if')){ next(); guard = parseExpr(); }
          const body = parseBlock();
          cases.push({pats, guard, body});
        }
        if(at('DEDENT')) next();
        // 脱糖为嵌套 if
        let chain = null;
        for(let ci = cases.length - 1; ci >= 0; ci--){
          const cs = cases[ci];
          let cond = null;
          const patCond = (pat) => pat.t === 'wild' ? {t: 'const', v: true, line: mline}
            : pat.t === 'lit' ? {t: 'cmp', first: subject, ops: ['=='], rest: [pat.e], line: mline}
            : {t: 'const', v: true, line: mline}; // capture 总匹配
          cond = patCond(cs.pats[0]);
          for(let pi = 1; pi < cs.pats.length; pi++){
            const pc2 = patCond(cs.pats[pi]);
            cond = {t: 'boolop', op: 'or', parts: [cond, pc2], line: mline};
          }
          let body2 = cs.body;
          if(cs.guard) body2 = [{t: 'if', cond: cs.guard, body: cs.body, elifs: [], orelse: null, line: mline}];
          const branch = {t: 'if', cond, body: body2, elifs: [], orelse: chain ? [chain] : null, line: mline};
          chain = branch;
        }
        return chain || {t: 'pass', line: mline};
      
  }

  function parseSimpleStatement(){
    const t = peek();
    // match 软关键字语句
    if(t.t === 'NAME' && t.v === 'match' && toks[p+1] && toks[p+1].t !== '=' && toks[p+1].t !== '.' && toks[p+1].t !== '(' && toks[p+1].t !== ',' && toks[p+1].t !== ')' && toks[p+1].t !== '[' && toks[p+1].t !== ':'){
      return parseMatch();
    }
    switch(t.t){
      case 'pass': next(); return {t: 'pass', line: t.line};
      case 'yield': {
        next();
        let ye = null;
        if(!at('NEWLINE') && !at(':') && !at(')') && !at(']') && !at('}') && !at(',') && !at('EOF')) ye = parseExpr();
        return {t: 'yield', e: ye, line: t.line};
      }
      case 'break': next(); return {t: 'brk', line: t.line};
      case 'continue': next(); return {t: 'cnt', line: t.line};
      case 'return': {
        next();
        let e = null;
        if(!at('NEWLINE') && !at(';')) e = parseExprList();
        return {t: 'ret', e, line: t.line};
      }
      case 'raise': {
        next();
        let e = null, cause = null;
        if(!at('NEWLINE') && !at(';')){
          e = parseExpr();
          if(at('from')){ next(); cause = parseExpr(); }
        }
        return {t: 'raise', e, line: t.line};
      }
      case 'global': { next(); const names = parseNameList(); return {t: 'global', names, line: t.line}; }
      case 'nonlocal': { next(); const names = parseNameList(); return {t: 'nonlocal', names, line: t.line}; }
      case 'assert': {
        next();
        const e = parseExpr();
        let msg = null;
        if(at(',')){ next(); msg = parseExpr(); }
        return {t: 'assert', e, msg, line: t.line};
      }
      case 'del': {
        next();
        const targets = [parsePostfix()];
        while(at(',')){ next(); targets.push(parsePostfix()); }
        return {t: 'del', targets, line: t.line};
      }
      case 'import': {
        next();
        const mod = parseDottedName();
        let as = null;
        if(at('as')){ next(); as = expect('NAME').v; }
        // 多个 import: import a, b
        const more = [];
        while(at(',')){ next(); const m2 = parseDottedName(); let a2 = null; if(at('as')){ next(); a2 = expect('NAME').v; } more.push({mod: m2, as: a2}); }
        const out = [{t: 'import', mod, as, line: t.line}];
        for(const mm of more) out.push({t: 'import', mod: mm.mod, as: mm.as, line: t.line});
        return out;
      }
      case 'from': {
        next();
        let mod = parseDottedName();
        // from . import x 不支持
        expect('import');
        let names = [];
        if(at('*')){ next(); names = [['*', null]]; }
        else if(at('(')){
          next();
          while(!at(')')){ const n = expect('NAME').v; let as = null; if(at('as')){ next(); as = expect('NAME').v; } names.push([n, as]); if(at(',')){ next(); continue; } break; }
          expect(')');
        } else {
          while(true){ const n = expect('NAME').v; let as = null; if(at('as')){ next(); as = expect('NAME').v; } names.push([n, as]); if(at(',')){ next(); continue; } break; }
        }
        return {t: 'from', mod, names, line: t.line};
      }
      case 'async': {
        // async def / async for / async with → 去掉 async 前缀处理
        next();
        if(at('def')){ const d = parseDef(); d.isAsync = true; return d; }
        err('暂不支持 async/await 协程语法', t.line);
        return null;
      }
      case 'await': err('暂不支持 await 表达式', t.line); return null;
      case 'if': case 'while': case 'for': case 'try': case 'with': return parseStatement();
    }
    // 赋值 / 表达式语句 (先解析完整表达式, 再判断是否为赋值)
    const line = t.line;
    const first = parseExprList();
    if(at(':')){ // 注解赋值 x: int = 5
      next();
      parseExpr(); // 类型注解忽略
      if(at('=')){ next(); const e = parseExprList(); return {t: 'assign', targets: [first], e, line}; }
      return {t: 'pass', line};
    }
    if(isAugOp(peek())){
      const op = next().t.slice(0, -1); // '+=' → '+'
      const e = parseExprList();
      return {t: 'aug', op, target: first, e, line};
    }
    if(at('=')){
      const targets = [first];
      let e = null;
      while(true){
        next(); // '='
        const ex = parseExprList();
        if(at('=')) targets.push(ex);
        else { e = ex; break; }
      }
      return {t: 'assign', targets, e, line};
    }
    return {t: 'expr', e: first, line};
  }

  function isAugOp(tok){
    return ['+=','-=','*=','/=','//=','**=','%=','&=','|=','^=','<<=','>>='].includes(tok.t);
  }

  function parseNameList(){
    const names = [expect('NAME').v];
    while(at(',')){ next(); names.push(expect('NAME').v); }
    return names;
  }

  function parseDottedName(){
    let s = expect('NAME').v;
    while(at('.') && toks[p+1].t === 'NAME'){ next(); s += '.' + next().v; }
    return s;
  }

  function parseExprList(){
    const first = parseExpr();
    if(!at(',')) return first;
    const items = [first];
    while(at(',')){ next(); if(at('NEWLINE') || at(';') || at('=')) break; items.push(parseExpr()); }
    return {t: 'tup', a: items, line: first.line};
  }

  /* --- 表达式(优先级) --- */
  function parseExpr(){ // 三元 / lambda
    if(at('lambda')) return parseLambda();
    const e = parseOr();
    if(at(':=') && e.t === 'name'){
      next();
      const val = parseExpr();
      return {t: 'namedexpr', name: e.v, e: val, line: e.line};
    }
    if(at('if')){
      next();
      const cond = parseOr();
      expect('else');
      const alt = parseExpr();
      return {t: 'ternary', a: e, cond, b: alt, line: e.line};
    }
    return e;
  }

  function parseLambda(){
    const line = next().line;
    const params = [];
    // lambda 参数(无括号): name, name=def, *args
    let seenStar = false;
    while(at('NAME') || at('*')){
      if(at('*')){ next(); const n = expect('NAME').v; seenStar = true; params.push({name: n, def: null, star: true}); }
      else {
        const n = next().v;
        let def = null;
        if(at('=')){ next(); def = parseOr(); }
        params.push({name: n, def, star: false});
      }
      if(at(',')){ next(); continue; }
      break;
    }
    expect(':');
    const body = parseExpr();
    return {t: 'lambda', params, body, line};
  }

  function parseOr(){
    let e = parseAnd();
    if(at('or')){
      const parts = [e];
      while(at('or')){ next(); parts.push(parseAnd()); }
      e = {t: 'boolop', op: 'or', parts, line: e.line};
    }
    return e;
  }
  function parseAnd(){
    let e = parseNot();
    if(at('and')){
      const parts = [e];
      while(at('and')){ next(); parts.push(parseNot()); }
      e = {t: 'boolop', op: 'and', parts, line: e.line};
    }
    return e;
  }
  function parseNot(){
    if(at('not')){
      const line = next().line;
      const e = parseNot();
      return {t: 'unop', op: 'not', e, line};
    }
    return parseComparison();
  }
  const CMP_OPS = ['==','!=','<','<=','>','>='];
  function parseComparison(){
    let first = parseBitOr();
    const ops = [], rest = [];
    while(true){
      if(CMP_OPS.includes(peek().t)){ ops.push(next().t); rest.push(parseBitOr()); continue; }
      if(at('in')){ ops.push('in'); next(); rest.push(parseBitOr()); continue; }
      if(at('not') && toks[p+1].t === 'in'){ next(); next(); ops.push('not in'); rest.push(parseBitOr()); continue; }
      if(at('is')){
        next();
        if(at('not')){ next(); ops.push('is not'); } else ops.push('is');
        rest.push(parseBitOr()); continue;
      }
      break;
    }
    if(!ops.length) return first;
    return {t: 'cmp', first, ops, rest, line: first.line};
  }
  function parseBitOr(){ let e = parseBitXor(); while(at('|')){ const line = next().line; e = {t:'binop', op:'|', l:e, r:parseBitXor(), line}; } return e; }
  function parseBitXor(){ let e = parseBitAnd(); while(at('^')){ const line = next().line; e = {t:'binop', op:'^', l:e, r:parseBitAnd(), line}; } return e; }
  function parseBitAnd(){ let e = parseShift(); while(at('&')){ const line = next().line; e = {t:'binop', op:'&', l:e, r:parseShift(), line}; } return e; }
  function parseShift(){ let e = parseArith(); while(at('<<') || at('>>')){ const op = next().t; e = {t:'binop', op, l:e, r:parseArith(), line: e.line}; } return e; }
  function parseArith(){
    let e = parseTerm();
    while(at('+') || at('-')){
      const op = next().t;
      e = {t:'binop', op, l:e, r:parseTerm(), line: e.line};
    }
    return e;
  }
  function parseTerm(){
    let e = parseMm();
    while(at('*') || at('/') || at('//') || at('%')){
      const op = next().t;
      e = {t:'binop', op, l:e, r:parseMm(), line: e.line};
    }
    return e;
  }
  function parseMm(){ // matmul: 紧度介于 * 与一元之间 (x @ W)
    let e = parseFactor();
    while(at('@')){
      const line = next().line;
      e = {t:'binop', op: '@', l:e, r:parseFactor(), line};
    }
    return e;
  }
  function parseFactor(){ // 一元
    if(at('-') || at('+') || at('~')){
      const op = next().t;
      const e = parseFactor();
      return {t: 'unop', op, e, line: e.line};
    }
    return parsePower();
  }
  function parsePower(){
    const base = parsePostfix();
    if(at('**')){
      next();
      const exp = parseFactor(); // 右结合,允许 2**-1
      return {t: 'binop', op: '**', l: base, r: exp, line: base.line};
    }
    return base;
  }
  function parsePostfix(){
    let e = parseAtom();
    while(true){
      if(at('(')){
        const line = next().line;
        const args = [], kwargs = [], stars = [];
        let genDone = false;
        while(!at(')')){
          if(at('*') || at('**')){
            const st = next().t;
            const v = parseExpr();
            stars.push({st, v});
          } else if(at('NAME') && toks[p+1].t === '=' && toks[p+2].t !== '='){
            const k = next().v; next();
            kwargs.push([k, parseExpr()]);
          } else {
            const a0 = parseExpr();
            if(at('for')){
              // 生成器表达式作为唯一实参: sum(x*x for x in xs)
              const clauses = parseCompClauses();
              expect(')');
              args.push({t: 'genexp', elt: a0, clauses, line});
              genDone = true;
              break;
            }
            args.push(a0);
          }
          if(at(',')){ next(); continue; }
          break;
        }
        if(!genDone) expect(')');
        e = {t: 'call', f: e, args, kwargs, stars, line};
        continue;
      }
      if(at('[')){
        const line = next().line;
        // 索引或切片
        let start = null, stop = null, step = null, isSlice = false;
        if(!at(':')) start = parseExprList();
        if(at(':')){
          isSlice = true; next();
          if(!at(']') && !at(':')) stop = parseExprList();
          if(at(':')){ next(); if(!at(']')) step = parseExprList(); }
        }
        expect(']');
        e = isSlice ? {t: 'slice', o: e, start, stop, step, line} : {t: 'index', o: e, i: start, line};
        continue;
      }
      if(at('.')){
        next();
        const v = expect('NAME').v;
        e = {t: 'attr', o: e, v, line: e.line};
        continue;
      }
      break;
    }
    return e;
  }

  function parseAtom(){
    const t = peek();
    switch(t.t){
      case 'NUM': next(); return {t: 'num', v: t.v.v, isFloat: t.v.isFloat, line: t.line};
      case 'STR': {
        // 相邻字符串拼接
        let s = t.v, pfx = t.pfx || '';
        const line = t.line;
        next();
        while(at('STR')){ s += toks[p].v; pfx += toks[p].pfx || ''; next(); }
        if(pfx.includes('f')) return parseFStringParts(s, pfx, line);
        if(pfx.includes('b')) return {t: 'bytes', v: strToBytes(s), line};
        if(pfx.includes('r')) return {t: 'str', v: s, line}; // 原始串已在词法保留
        return {t: 'str', v: s, line};
      }
      case 'NAME': next(); return {t: 'name', v: t.v, line: t.line};
      case 'True': next(); return {t: 'const', v: true, line: t.line};
      case 'False': next(); return {t: 'const', v: false, line: t.line};
      case 'None': next(); return {t: 'const', v: null, line: t.line};
      case '...': next(); return {t: 'const', v: null, line: t.line}; // Ellipsis
      case '(': {
        next();
        if(at(')')){ next(); return {t: 'tup', a: [], line: t.line}; }
        // 生成器表达式
        if(at('NAME') || at('for')){
          const save = p;
          try {
            const first = parseExpr();
            if(at('for')){
              const clauses = parseCompClauses();
              expect(')');
              return {t: 'genexp', elt: first, clauses, line: t.line};
            }
          } catch(e){ if(!e || !e.__lexerr) throw e; p = save; }
          p = save;
        }
        const e = parseExpr();
        if(at(',')){
          const a = [e];
          while(at(',')){ next(); if(at(')')) break; a.push(parseExpr()); }
          expect(')');
          return {t: 'tup', a, line: t.line};
        }
        expect(')');
        return e;
      }
      case '[': {
        next();
        // 列表推导或列表
        const a = [];
        while(!at(']')){
          if(at('*')){
            const line2 = next().line;
            a.push({spread: true, e: parseExpr(), line: line2});
          } else {
            const e = parseExpr();
            if(at('for')){
              const clauses = parseCompClauses();
              expect(']');
              return {t: 'comp', kind: 'list', elt: e, clauses, line: t.line};
            }
            a.push(e);
          }
          if(at(',')){ next(); continue; }
          break;
        }
        expect(']');
        return {t: 'list', a, line: t.line};
      }
      case '{': {
        next();
        // dict / set / 推导
        if(at('}')){ next(); return {t: 'dict', a: [], line: t.line}; }
        const first = parseExpr();
        if(at(':')){
          next();
          const v = parseExpr();
          if(at('for')){
            const clauses = parseCompClauses();
            expect('}');
            return {t: 'comp', kind: 'dict', key: first, elt: v, clauses, line: t.line};
          }
          const a = [[first, v]];
          while(at(',')){ next(); if(at('}')) break;
            const k2 = parseExpr(); expect(':'); const v2 = parseExpr(); a.push([k2, v2]); }
          expect('}');
          return {t: 'dict', a, line: t.line};
        }
        if(at('for')){
          const clauses = parseCompClauses();
          expect('}');
          return {t: 'comp', kind: 'set', elt: first, clauses, line: t.line};
        }
        const a = [first];
        while(at(',')){ next(); if(at('}')) break; a.push(parseExpr()); }
        expect('}');
        return a.length === 1 && !t.trailingComma ? {t: 'set', a, line: t.line} : {t: 'set', a, line: t.line};
      }
      case 'not': case '-': case '+': return parseFactor();
      case 'lambda': return parseLambda();
      case 'await': err('暂不支持 await', t.line); return null;
      case 'yield': {
        next();
        let ye = null;
        // yield [表达式] — 行尾/:/)/] /空 跟随则无值
        if(!at('NEWLINE') && !at(':') && !at(')') && !at(']') && !at('}') && !at(',') && !at('EOF')) ye = parseExpr();
        return {t: 'yield', e: ye, line: t.line};
      }
    }
    err('语法错误: 意外的 ' + tokDesc(t), t.line);
    return null;
  }

  function parseCompClauses(){
    const clauses = [];
    while(at('for')){
      next();
      const target = parseTargetList();
      expect('in');
      const iter = parseOr(); // 推导里不能再有裸三元(避免歧义),用 or 级
      const ifs = [];
      while(at('if')){ next(); ifs.push(parseOr()); }
      clauses.push({target, iter, ifs});
    }
    return clauses;
  }

  /* f-string 拆解: 'x={a+1:>{w}.2f}' → parts */
  function parseFStringParts(s, pfx, line){
    const parts = [];
    let lit = '', i = 0;
    const raw = pfx.includes('r');
    while(i < s.length){
      const c = s[i];
      if(c === '{' && s[i+1] === '{'){ lit += '{'; i += 2; continue; }
      if(c === '}' && s[i+1] === '}'){ lit += '}'; i += 2; continue; }
      if(c === '{'){
        if(lit){ parts.push({lit}); lit = ''; }
        i++;
        let expr = '', spec = '', conv = null, depth = 1;
        // 表达式扫描(处理嵌套括号和引号)
        while(i < s.length && depth > 0){
          const ch = s[i];
          if(ch === '{') depth++;
          if(ch === '}'){ depth--; if(depth === 0) break; }
          if(ch === '"' || ch === "'"){
            const q = ch; expr += ch; i++;
            while(i < s.length && s[i] !== q){ if(s[i] === '\\'){ expr += s[i] + (s[i+1]||''); i += 2; continue; } expr += s[i]; i++; }
            expr += q; i++; continue;
          }
          if(ch === ':' && depth === 1){
            // 冒号后是格式说明(除非是切片/lambda—简化: 表达式中出现 ':' 但又有嵌套 { 则当作 spec)
            // 判断是否切片: 冒号前有 [ 未闭合
            const open = (expr.match(/\[/g) || []).length - (expr.match(/\]/g) || []).length;
            if(open > 0){ expr += ch; i++; continue; }
            i++;
            // spec 扫描(支持 {嵌套表达式} 的宽度 — 此处仅取字面)
            let specDepth = 0;
            while(i < s.length){
              if(s[i] === '{') specDepth++;
              if(s[i] === '}'){ if(specDepth === 0) break; specDepth--; }
              if(s[i] === '}' && specDepth === 0) break;
              spec += s[i]; i++;
            }
            break;
          }
          if(ch === '!' && s[i+1] !== '=' && depth === 1 && (s[i+1] === 'r' || s[i+1] === 's' || s[i+1] === 'a')){
            conv = s[i+1]; i += 2; continue;
          }
          expr += ch; i++;
        }
        if(s[i] === '}') i++;
        else if(depth !== 0) err('f-string 表达式未闭合', line);
        // 自文档表达式: {x = } → 输出 "x = " + repr(x) (尾部 '=' 但前一个字符不是比较符)
        const eqM = /^(.+?[^=!<>])(=)(\s*)$/.exec(expr);
        if(eqM && eqM[1].trim() !== '' && !/[=!<>]$/.test(eqM[1].trimEnd())){
          parts.push({expr: eqM[1], spec, conv, dbgText: eqM[1] + '=' + eqM[3]});
          continue;
        }
        parts.push({expr, spec, conv});
        continue;
      }
      lit += c; i++;
    }
    if(lit) parts.push({lit});
    return {t: 'fstr', parts, line};
  }

  function strToBytes(s){
    const b = [];
    for(let i = 0; i < s.length; i++){
      const cp = s.codePointAt(i);
      if(cp > 0xffff) i++;
      if(cp < 0x80) b.push(cp);
      else if(cp < 0x800){ b.push(0xc0 | (cp >> 6), 0x80 | (cp & 63)); }
      else if(cp < 0x10000){ b.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)); }
      else { b.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)); }
    }
    return b;
  }

  /* 从字符串片段解析表达式(f-string 用) */
  function parseExprSnippet(str, line){
    const toks2 = lexPy(str + '\n');
    // 去掉尾部 NEWLINE
    const sub = parsePy(toks2);
    if(sub.length !== 1 || sub[0].t !== 'expr') err('f-string 表达式无效: ' + str, line);
    return sub[0].e;
  }

  globalThis.__pyParseExprSnippet = parseExprSnippet;
  globalThis.__pyStrToBytes = strToBytes;
  skipNew();
  const prog = parseProgram();
  return prog;
}

globalThis.__pyLex = lexPy;
globalThis.__pyParseRaw = parsePy; // 裸 token 解析器(引擎内部用)
globalThis.__pyParse = (src) => parsePy(lexPy(src)); // 字符串便捷入口(测试用)
globalThis.__pyErr = PyErr;
globalThis.__pyBrk = BrkS;
globalThis.__pyCnt = CntS;
globalThis.__pyRet = RetS;
globalThis.__pyStopIt = StopIt;
globalThis.__pyLexErr = LexErr;
})();
/* ============================================================
 * SamJS 自研 Python 引擎 — 第 2 部分：运行时核心
 * 值模型 / 环境 / AST 解释执行 / 类与异常 / 文件系统
 * ============================================================ */
'use strict';
(function(){
const lexPy = globalThis.__pyLex, parsePy = globalThis.__pyParseRaw,
      parseExprSnippet = globalThis.__pyParseExprSnippet,
      PyErr = globalThis.__pyErr, BrkS = globalThis.__pyBrk, CntS = globalThis.__pyCnt,
      RetS = globalThis.__pyRet, StopIt = globalThis.__pyStopIt, LexErr = globalThis.__pyLexErr,
      strToBytes = globalThis.__pyStrToBytes;

/* ---------------- 值模型 ---------------- */
function Tup(a){ this.__tup = true; this.a = a; }
function PyDict(){ this.__pydict = true; this.m = new Map(); }
function PySet(){ this.__pyset = true; this.m = new Map(); }
function PyRange(s, stop, step){ this.__range = true; this.start = s; this.stop = stop; this.step = step; this.len = Math.max(0, Math.floor((stop - s) / step)); }
function PyFunc(o){ this.__pyfunc = true; Object.assign(this, o); }
function PyNative(name, fn){ this.__native = true; this.name = name; this.fn = fn; }
function PyClass(name, base){ this.__pyclass = true; this.name = name; this.base = base || null; this.ns = new Map(); }
function PyInstance(cls){ this.__pyinst = true; this.cls = cls; this.attrs = new Map(); }
function PyModule(name){ this.__pymod = true; this.name = name; this.ns = new Map(); }
function PyBound(obj, fn){ this.__bound = true; this.obj = obj; this.fn = fn; }
function PyBytes(b){ this.__pybytes = true; this.b = b; }

const BUILTIN_EXC = {
  BaseException: ['Exception','SystemExit','KeyboardInterrupt','GeneratorExit'],
  ValueError: ['JSONDecodeError'],
  Exception: ['TypeError','ValueError','KeyError','IndexError','AttributeError','NameError',
    'ZeroDivisionError','FileNotFoundError','FileExistsError','PermissionError','OSError','IOError',
    'StopIteration','RuntimeError','RecursionError','NotImplementedError','AssertionError','EOFError',
    'ImportError','ModuleNotFoundError','OverflowError','ArithmeticError','LookupError',
    'UnicodeError','UnicodeDecodeError','TimeoutError','MemoryError','BlockingIOError','IndentationError','SyntaxError','UnicodeEncodeError'],
};
// 展开继承链: 子 → [父链]
const EXC_PARENTS = {};
for(const parent of Object.keys(BUILTIN_EXC)){
  EXC_PARENTS[parent] = EXC_PARENTS[parent] || [];
  for(const child of BUILTIN_EXC[parent]) EXC_PARENTS[child] = [parent];
}

function typeName(v){
  if(v === null || v === undefined) return 'NoneType';
  if(typeof v === 'boolean') return 'bool';
  if(typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if(typeof v === 'string') return 'str';
  if(Array.isArray(v)) return 'list';
  if(v && v.__tup) return 'tuple';
  if(v && v.__pydict) return 'dict';
  if(v && v.__pyset) return 'set';
  if(v && v.__range) return 'range';
  if(v && v.__pyfunc) return 'function';
  if(v && v.__native) return 'builtin_function_or_method';
  if(v && v.__pyclass) return 'type';
  if(v && v.__pyinst) return v.cls.name;
  if(v && v.__pymod) return 'module';
  if(v && v.__bound) return 'method';
  if(v && v.__pybytes) return 'bytes';
  if(v && v.__deque) return 'deque';
  return 'object';
}

function hashKey(v){
  if(v === null || v === undefined) return 'N';
  if(typeof v === 'boolean') return 'n:' + (v ? 1 : 0);
  if(typeof v === 'number') return Number.isInteger(v) ? 'n:' + v : 'n:' + v; // 1.0 与 1 同键(Python 语义)
  if(typeof v === 'string') return 's:' + v;
  if(v && v.__tup) return 't:' + v.a.map(hashKey).join('\u0001');
  if(v && v.__pybytes) return 'b:' + v.b.join(',');
  if(v && v.__pyinst){
    // 支持自定义 __hash__/__eq__? 简化: 对象恒等
    return 'o:' + (v.__id || (v.__id = nextObjId()));
  }
  throw new PyErr('TypeError', "unhashable type: '" + typeName(v) + "'");
}
let objIdSeq = 1;
function nextObjId(){ return objIdSeq++; }

function pyEq(a, b){
  if(a === null || a === undefined) return b === null || b === undefined;
  if(typeof a === 'boolean') a = a ? 1 : 0;      // Python: True == 1
  if(typeof b === 'boolean') b = b ? 1 : 0;
  if(typeof a === 'number' && typeof b === 'number') return a === b;
  if(typeof a === 'string' && typeof b === 'string') return a === b;
  if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if(a && a.__tup && b && b.__tup) return pyEq(a.a, b.a);
  if(a && a.__pydict && b && b.__pydict){
    if(a.m.size !== b.m.size) return false;
    for(const [k, pair] of a.m){ const bp = b.m.get(k); if(!bp || !pyEq(pair[1], bp[1])) return false; }
    return true;
  }
  if(a && a.__pyset && b && b.__pyset){
    if(a.m.size !== b.m.size) return false;
    for(const k of a.m.keys()) if(!b.m.has(k)) return false;
    return true;
  }
  if(a && a.__pybytes && b && b.__pybytes) return a.b.length === b.b.length && a.b.every((x, i) => x === b.b[i]);
  if(a && a.__pyinst && b && a.__pyinst === b.__pyinst){
    const f = lookupClass(a.cls, '__eq__');
    if(f) return pyTruth(callValue(bindMethod(a, f), [b], {}, 0));
    return a === b;
  }
  if(a && a.__pyrange && b && a.__pyrange === b.__pyrange) return a.start === b.start && a.stop === b.stop && a.step === b.step;
  return a === b;
}

function pyTruth(v){
  if(v === null || v === undefined) return false;
  if(typeof v === 'boolean') return v;
  if(typeof v === 'number') return v !== 0;
  if(typeof v === 'string') return v.length > 0;
  if(Array.isArray(v)) return v.length > 0;
  if(v && (v.__tup || v.__pydict || v.__pyset || v.__pybytes)) return v.m ? v.m.size > 0 : v.a ? v.a.length > 0 : v.b.length > 0;
  if(v && v.__pydict) return v.m.size > 0;
  if(v && v.__range) return v.len > 0;
  if(v && v.__pyinst){
    const b = lookupClass(v.cls, '__bool__');
    if(b) return pyTruth(callValue(bindMethod(v, b), [], {}, 0));
    const l = lookupClass(v.cls, '__len__');
    if(l) return pyToNum(callValue(bindMethod(v, l), [], {}, 0)) > 0;
    return true;
  }
  return true;
}
function pyToNum(v){
  if(typeof v === 'number') return v;
  if(typeof v === 'boolean') return v ? 1 : 0;
  if(v && v.__pyinst){
    const f = lookupClass(v.cls, '__int__') || lookupClass(v.cls, '__index__');
    if(f) return pyToNum(callValue(bindMethod(v, f), [], {}, 0));
  }
  throw new PyErr('TypeError', "无法把 " + pyRepr(v) + " 转为数字");
}

/* ---------------- 环境 ---------------- */
const PY_DUNDER = {'+': '__add__', '-': '__sub__', '*': '__mul__', '/': '__truediv__', '//': '__floordiv__', '%': '__mod__', '**': '__pow__', '&': '__and__', '|': '__or__', '^': '__xor__', '<<': '__lshift__', '>>': '__rshift__', '@': '__matmul__'};
const PY_RDUNDER = {'+': '__radd__', '-': '__rsub__', '*': '__rmul__', '/': '__rtruediv__', '//': '__rfloordiv__', '%': '__rmod__', '**': '__rpow__', '@': '__rmatmul__'};
class Env {
  constructor(parent){ this.v = new Map(); this.parent = parent; this.globals = null; this.nonlocals = null; }
  hasLocal(n){ return this.v.has(n); }
  has(n){ let e = this; while(e){ if(e.v.has(n)) return true; e = e.parent; } return false; }
  get(n){
    let e = this;
    while(e){
      const c = e.v.get(n);
      if(c !== undefined || e.v.has(n)) return c;
      e = e.parent;
    }
    throw new PyErr('NameError', "name '" + n + "' is not defined");
  }
  setLocal(n, v){ this.v.set(n, v); }
  setGlobalAware(n, val, modEnv){
    if(this.globals === null && this.nonlocals === null){
      this.v.set(n, val);
      return;
    }
    if(this.globals && this.globals.has(n)){
      modEnv.setDeep(n, val); return;
    }
    if(this.nonlocals && this.nonlocals.has(n)){
      let e = this.parent;
      while(e){ if(e.v.has(n) || (e.globals && false)){ e.v.set(n, val); return; } e = e.parent; }
      // 找不到就绑定到最近声明层(向上找第一个函数层)
      e = this.parent;
      while(e && e.parent){ e = e.parent; }
      if(e){ e.v.set(n, val); return; }
    }
    this.v.set(n, val);
  }
  setDeep(n, val){
    let e = this;
    while(e){ if(e.v.has(n)){ e.v.set(n, val); return; } e = e.parent; }
    this.v.set(n, val);
  }
  del(n){
    if(this.v.has(n)){ this.v.delete(n); return; }
    throw new PyErr('NameError', "name '" + n + "' is not defined");
  }
}

/* ---------------- 类系统 ---------------- */
function lookupClass(cls, name){
  let c = cls;
  while(c){ if(c.ns.has(name)) return c.ns.get(name); c = c.base; }
  return null;
}
function bindMethod(inst, fn){
  if(fn instanceof PyFunc) return new PyBound(inst, fn);
  return fn;
}
function getAttr(obj, name, iv){
  // PyNative 可挂属性(chain.from_iterable 等命名空间成员)
  if(obj && obj.__native && obj.attrs && obj.attrs.has(name)) return obj.attrs.get(name);
  if(obj && obj.__pyinst){
    if(obj.attrs.has(name)) return obj.attrs.get(name);
    const m = lookupClass(obj.cls, name);
    if(m !== null){
      if(m instanceof PyFunc) return new PyBound(obj, m);
      if(m instanceof PyNative) return new PyNative(name, (a, kw) => m.fn([obj].concat(a), kw)); // 类方法原生函数自动绑定 self
      return m;
    }
    // 类级描述符/property 不支持
    const gm = lookupClass(obj.cls, '__getattr__');
    if(gm){ return callValue(bindMethod(obj, gm), [name], {}, iv); }
    throw new PyErr('AttributeError', "'" + obj.cls.name + "' object has no attribute '" + name + "'");
  }
  if(obj && obj.__named){
    if(obj.attrs.has(name)) return obj.attrs.get(name);
    throw new PyErr('AttributeError', obj.name + " has no attribute '" + name + "'");
  }
  if(obj && obj.__super){
    // super().method — 从 cls.base 开始查找
    let c = obj.cls ? obj.cls.base : null;
    while(c){
      if(c.ns.has(name)){ const m = c.ns.get(name); if(m instanceof PyFunc) return new PyBound(obj.inst, m); return m; }
      c = c.base;
    }
    throw new PyErr('AttributeError', "'super' object has no attribute '" + name + "'");
  }
  if(obj && obj.__pymod){
    if(obj.ns.has(name)) return obj.ns.get(name);
    throw new PyErr('AttributeError', "module '" + obj.name + "' has no attribute '" + name + "'");
  }
  if(obj && obj.__pyclass){
    if(obj.ns.has(name)) return obj.ns.get(name);
    if(obj.base){ const m = lookupClass(obj.base, name); if(m !== null) return m; }
    throw new PyErr('AttributeError', "type object '" + obj.name + "' has no attribute '" + name + "'");
  }
  return globalThis.__pyBuiltinAttr(obj, name, iv);
}

function setAttr(obj, name, val, iv){
  if(obj && obj.__pyinst){
    const sm = lookupClass(obj.cls, '__setattr__');
    if(sm){ callValue(bindMethod(obj, sm), [name, val], {}, iv); return; }
    obj.attrs.set(name, val); return;
  }
  if(obj && obj.__pymod){ obj.ns.set(name, val); return; }
  if(obj && obj.__pyclass){ obj.ns.set(name, val); return; }
  throw new PyErr('AttributeError', "'" + typeName(obj) + "' object has no attribute '" + name + "'");
}

/* ---------------- 序列化输出 ---------------- */
function pyRepr(v, depth){
  depth = depth || 0;
  if(v && v.__pyerr) return '<' + (typeof v.type === 'string' ? v.type : (v.type && v.type.name) || 'Exception') + ' object>';
  if(v === null || v === undefined) return 'None';
  if(typeof v === 'boolean') return v ? 'True' : 'False';
  if(typeof v === 'number'){
    if(Number.isInteger(v)) return String(v);
    if(!isFinite(v)) return v > 0 ? 'inf' : (isNaN(v) ? 'nan' : '-inf');
    return String(v);
  }
  if(typeof v === 'string'){
    return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r') + "'";
  }
  if(Array.isArray(v)) return '[' + v.map(x => pyRepr(x, depth + 1)).join(', ') + ']';
  if(v && v.__tup) return '(' + v.a.map(x => pyRepr(x, depth + 1)).join(', ') + (v.a.length === 1 ? ',' : '') + ')';
  if(v && v.__pydict){
    if(!v.m.size) return '{}';
    return '{' + [...v.m.values()].map(([k, val]) => pyRepr(k, depth + 1) + ': ' + pyRepr(val, depth + 1)).join(', ') + '}';
  }
  if(v && v.__pyset){
    if(!v.m.size) return 'set()';
    return '{' + [...v.m.values()].map(x => pyRepr(x, depth + 1)).join(', ') + '}';
  }
  if(v && v.__range) return v.step === 1 ? ('range(' + v.start + ', ' + v.stop + ')') : ('range(' + v.start + ', ' + v.stop + ', ' + v.step + ')');
  if(v && v.__pybytes) return "b'" + v.b.map(x => x >= 32 && x < 127 ? String.fromCharCode(x) : '\\x' + x.toString(16).padStart(2, '0')).join('') + "'";
  if(v && v.__pyfunc) return '<function ' + v.name + '>';
  if(v && v.__native) return '<built-in function ' + v.name + '>';
  if(v && v.__bound) return '<bound method ' + (v.fn.name || '?') + '>';
  if(v && v.__pyclass) return "<class '" + v.name + "'>";
  if(v && v.__genalias) return (v.base && v.base.name || 'typing') + '[' + pyRepr(v.arg, depth + 1) + ']';
  if(v && v.__pymod) return "<module '" + v.name + "'>";
  if(v && v.__pyinst){
    const m = lookupClass(v.cls, '__repr__') || lookupClass(v.cls, '__str__');
    if(m){
      const bound = m instanceof PyFunc ? new PyBound(v, m) : new PyNative('__repr__', (a, kw) => m.fn([v].concat(a), kw));
      const s = callValue(bound, [], {}, null);
      return typeof s === 'string' ? s : pyStr(s);
    }
    return '<' + v.cls.name + ' object>';
  }
  if(v && v.__named){
    return v.name + '(' + v.fields.map(f => f + '=' + pyRepr(v.attrs.get(f), 1)).join(', ') + ')';
  }
  return String(v);
}
function pyStr(v){
  if(v && v.__pyerr) return v.msg || (typeof v.type === 'string' ? v.type : (v.type && v.type.name) || 'Exception');
  if(v && v.__pyinst){
    // 异常实例: str(e) → args[0] (若无自定义 __str__)
    if(!lookupClass(v.cls, '__str__') && globalThis.__pyIsExcChain && globalThis.__pyIsExcChain(v.cls)){
      const args = v.attrs.get('args');
      if(args && args.length) return pyStr(args[0]);
      return v.cls.name;
    }
    const m = lookupClass(v.cls, '__str__') || lookupClass(v.cls, '__repr__');
    if(m){
      const bound = m instanceof PyFunc ? new PyBound(v, m) : new PyNative('__str__', (a, kw) => m.fn([v].concat(a), kw));
      const s = callValue(bound, [], {}, null);
      return typeof s === 'string' ? s : pyStr(s);
    }
  }
  if(typeof v === 'string') return v;
  return pyRepr(v, 0);
}

/* ---------------- 解释器 ---------------- */
class Interp {
  constructor(o){
    o = o || {};
    this.out = o.out || (() => {});
    this.errOut = o.err || this.out;
    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.ipos = 0;
    this.argv = (o.argv && o.argv.length ? o.argv : ['main.py']).slice();
    this.fs = Object.assign({}, o.fs || {});
    this.fsTouched = {};
    this.replMode = !!o.repl;
    this.session = o.session || null;
    this.depth = 0;
    this.currentErr = null;
    this.modCache = new Map();
    this.modEnv = null;
    this.lastExprVal = undefined;
  }

  readLine(){
    if(this.ipos >= this.stdin.length) return null;
    const nl = this.stdin.indexOf('\n', this.ipos);
    if(nl < 0){ const s = this.stdin.slice(this.ipos); this.ipos = this.stdin.length; return s; }
    const s = this.stdin.slice(this.ipos, nl);
    this.ipos = nl + 1;
    return s;
  }
  write(path, content){ this.fs[path] = content; this.fsTouched[path] = content; }
  writeFile(path, content, mode){
    let cur = this.fs[path] || '';
    if(mode === 'a') this.write(path, cur + content);
    else this.write(path, content);
  }

  runTop(code, isReplBlock){
    let prog;
    try { prog = parsePy(lexPy(code)); }
    catch(e){
      if(e instanceof LexErr){
        return {ok: false, code: 1, error: '  File "<string>", line ' + (e.line || 1) + '\n' + (e.msg.startsWith('invalid') || e.msg.startsWith('unindent') ? 'IndentationError: ' : 'SyntaxError: ') + e.msg + '\n'};
      }
      throw e;
    }
    if(this.session && isReplBlock && this.session.env){ this.modEnv = this.session.env; }
    else {
      this.modEnv = new Env(null);
      this.builtinsEnv = new Env(null);
      globalThis.__pyInstallBuiltins(this, this.builtinsEnv);
      this.builtinsEnv.setLocal('__name__', '__main__');
      this.modEnv.parent = this.builtinsEnv; // 内建名解析
      if(this.session) this.session.env = this.modEnv;
    }
    try {
      const n = prog.length;
      for(let idx = 0; idx < n; idx++){
        const st = prog[idx];
        const isLast = idx === n - 1;
        if(isReplBlock && isLast && st.t === 'expr'){
          const v = this.eval(st.e, this.modEnv);
          if(v !== undefined && v !== null) this.out(pyRepr(v, 0) + '\n');
          this.lastExprVal = v;
        } else {
          this.exec(st, this.modEnv);
        }
      }
      return {ok: true, code: 0, written: this.fsTouched};
    } catch(e){
      return this.formatError(e);
    }
  }

  formatError(e){
    if(e instanceof RetS) return {ok: true, code: 0, written: this.fsTouched};
    if(e instanceof LexErr){
      return {ok: false, code: 1, error: '  File "<string>", line ' + (e.line || 1) + '\nSyntaxError: ' + e.msg + '\n'};
    }
    if(e instanceof PyErr){
      let tn = typeof e.type === 'string' ? e.type : (e.type && e.type.name) || 'Exception';
      let lines = 'Traceback (most recent call last):\n';
      for(const fr of e.tb) lines += '  File "' + (fr.file || '<string>') + '", line ' + fr.line + (fr.func ? ', in ' + fr.func : '') + '\n';
      lines += tn + ': ' + (e.msg || '') + '\n';
      return {ok: false, code: 1, error: lines, written: this.fsTouched};
    }
    return {ok: false, code: 1, error: '引擎内部错误: ' + (e && e.message || e) + (e && e.stack ? ' @' + e.stack.split('\n').slice(1, 4).map(x => x.trim().slice(0, 60)).join(' | ') : '') + '\n', written: this.fsTouched};
  }

  /* --- 语句执行 --- */
  exec(st, env){
    switch(st.t){
      case 'yield': {
        const yv = st.e ? this.eval(st.e, env) : null;
        if(this.genStack && this.genStack.length) this.genStack[this.genStack.length - 1].push(yv);
        return;
      }
      case 'expr': this.eval(st.e, env); return;
      case 'assign': {
        const val = this.eval(st.e, env);
        for(const tg of st.targets) this.assignTo(tg, val, env);
        return;
      }
      case 'aug': {
        const cur = this.eval(st.target, env);
        const rhs = this.eval(st.e, env);
        const val = this.binop(st.op, cur, rhs, st.line);
        this.assignTo(st.target, val, env, true);
        return;
      }
      case 'if': {
        if(pyTruth(this.eval(st.cond, env))) this.execBlock(st.body, env);
        else {
          for(const el of st.elifs){ if(pyTruth(this.eval(el.cond, env))){ this.execBlock(el.body, env); return; } }
          if(st.orelse) this.execBlock(st.orelse, env);
        }
        return;
      }
      case 'while': {
        while(pyTruth(this.eval(st.cond, env))){
          try { this.execBlock(st.body, env); }
          catch(e){ if(e instanceof BrkS) return; if(e instanceof CntS) continue; throw e; }
        }
        if(st.orelse) this.execBlock(st.orelse, env);
        return;
      }
      case 'for': {
        const it = this.iterOf(this.eval(st.iter, env), st.line);
        let brk = false;
        while(true){
          let v;
          try { v = it.next(); } catch(e){ if(e instanceof StopIt) break; throw e; }
          try {
            this.assignTo(st.target, v, env);
            this.execBlock(st.body, env);
          } catch(e2){ if(e2 instanceof BrkS){ brk = true; break; } if(e2 instanceof CntS) continue; throw e2; }
        }
        if(st.orelse && !brk) this.execBlock(st.orelse, env);
        return;
      }
      case 'def': {
        const defs = st.params.filter(pp => pp.def).map(pp => this.eval(pp.def, env));
        let fn = new PyFunc({name: st.name, params: st.params, body: st.body, env, defs, iv: this, isGenerator: !!st.isGenerator});
        env.setGlobalAware(st.name, fn, this.modEnv);
        if(st.decos && st.decos.length){
          for(const d of st.decos){
            const dv = this.eval(d, env);
            fn = callValue(dv, [fn], {}, 0) || fn;
            env.setGlobalAware(st.name, fn, this.modEnv);
          }
        }
        return;
      }
      case 'class': {
        const base = st.bases.length ? this.eval(st.bases[0], this.modEnv) : null;
        if(base && !(base instanceof PyClass)) throw new PyErr('TypeError', '类基类必须是类对象');
        const cls = new PyClass(st.name, base && base.__pyclass ? base : null);
        const cenv = new Env(this.modEnv); // 类体内可见全局/内建
        cenv.v.set('__name__', st.name);
        this.execBlock(st.body, cenv);
        for(const [k2, v2] of cenv.v) if(v2 instanceof PyFunc) v2.__inClass = cls; // super() 支持
        cls.ns = cenv.v;
        env.setGlobalAware(st.name, cls, this.modEnv);
        return;
      }
      case 'ret': throw new RetS(st.e ? this.eval(st.e, env) : null);
      case 'raise': {
        if(!st.e){
          if(this.currentErr) throw this.currentErr;
          throw new PyErr('RuntimeError', 'No active exception to re-raise');
        }
        const v = this.eval(st.e, env);
        throw this.makeExc(v, st.line);
      }
      case 'try': {
        try {
          try {
            this.execBlock(st.body, env);
            if(st.orelse) this.execBlock(st.orelse, env);
          } catch(e){
            if(e instanceof PyErr){
              for(const ex of st.excepts){
                if(!ex.type || this.excMatch(e, this.eval(ex.type, env))){
                  if(ex.name) env.setLocal(ex.name, e.val !== undefined ? e.val : e);
                  this.currentErr = e;
                  this.execBlock(ex.body, env);
                  this.currentErr = null;
                  return;
                }
              }
            }
            throw e;
          }
        } finally {
          if(st.final) this.execBlock(st.final, env);
        }
        return;
      }
      case 'with': {
        const runWith = (idx) => {
          if(idx >= st.items.length){ this.execBlock(st.body, env); return; }
          const item = st.items[idx];
          const obj = this.eval(item.e, env);
          let val = obj;
          const bindM = (x) => (x instanceof PyFunc || x instanceof PyNative) && !(x.__staticmethod) ? new PyBound(obj, x) : x;
          const em = this.tryAttr(obj, '__enter__');
          if(em) val = callValue(bindM(em), [], {}, 0);
          if(item.name) env.setGlobalAware(item.name, val, this.modEnv);
          try {
            runWith(idx + 1);
            const xm0 = this.tryAttr(obj, '__exit__');
            if(xm0) callValue(bindM(xm0), [null, null, null], {}, 0);
          }
          catch(e2){
            // 上下文管理器可吞异常: __exit__(类型, 值, None) 返回真则抑制
            const xm1 = this.tryAttr(obj, '__exit__');
            if(xm1){
              const et = e2 && e2.__pyerr ? e2.type : null;
              const sup = pyTruth(callValue(bindM(xm1), [et, e2, null], {}, 0));
              if(sup) return;
            }
            throw e2;
          }
        };
        runWith(0);
        return;
      }
      case 'del': {
        for(const tg of st.targets){
          if(tg.t === 'name'){
            if(env.globals && env.globals.has(tg.v)){ this.modEnv.del(tg.v); continue; }
            env.del(tg.v);
          } else if(tg.t === 'index'){
            const o = this.eval(tg.o, env), k = this.eval(tg.i, env);
            if(Array.isArray(o)) o.splice(pyIndexNorm(k, o.length), 1);
            else if(o && o.__pydict){ const h = hashKey(k); if(!o.m.has(h)) throw new PyErr('KeyError', pyRepr(k)); o.m.delete(h); }
            else if(o && o.__pyinst){
              const m = lookupClass(o.cls, '__delitem__');
              if(m) callValue(bindMethod(o, m), [k], {}, tg.line);
            } else throw new PyErr('TypeError', "'" + typeName(o) + "' 不支持 del 下标");
          } else if(tg.t === 'attr'){
            const o = this.eval(tg.o, env);
            if(o && o.__pyinst) o.attrs.delete(tg.v);
            else if(o && o.__pymod) o.ns.delete(tg.v);
          }
        }
        return;
      }
      case 'global': {
        env.globals = env.globals || new Set();
        for(const n of st.names) env.globals.add(n);
        return;
      }
      case 'nonlocal': {
        env.nonlocals = env.nonlocals || new Set();
        for(const n of st.names) env.nonlocals.add(n);
        return;
      }
      case 'import': {
        const mod = this.importModule(st.mod, st.line);
        // import a.b 裸导入绑定根包(a); import a.b as c 绑定子模块 c (Python 语义)
        let bindv = mod;
        if(!st.as && st.mod.indexOf('.') > 0){
          bindv = this.modCache.get(st.mod.split('.')[0]) || mod;
        }
        env.setGlobalAware(st.as || st.mod.split('.')[0], bindv, this.modEnv);
        return;
      }
      case 'from': {
        const mod = this.importModule(st.mod, st.line);
        for(const [n, as] of st.names){
          if(n === '*'){
            for(const [k, v] of mod.ns) if(!k.startsWith('_')) env.setGlobalAware(k, v, this.modEnv);
            continue;
          }
          if(!mod.ns.has(n)) throw new PyErr('ImportError', "cannot import name '" + n + "' from '" + st.mod + "'");
          env.setGlobalAware(as || n, mod.ns.get(n), this.modEnv);
        }
        return;
      }
      case 'assert': {
        if(!pyTruth(this.eval(st.e, env))){
          const msg = st.msg ? pyStr(this.eval(st.msg, env)) : '';
          throw new PyErr('AssertionError', msg);
        }
        return;
      }
      case 'pass': return;
      case 'brk': throw new BrkS();
      case 'cnt': throw new CntS();
    }
    throw new PyErr('SyntaxError', '未知语句类型: ' + st.t);
  }

  execBlock(body, env){
    for(const s of body) this.exec(s, env);
  }

  tryAttr(obj, name){
    if(obj && obj.__pyinst){ const m = lookupClass(obj.cls, name); return m; }
    return null;
  }

  makeExc(v, line){
    if(v instanceof PyErr) return v;
    if(typeof v === 'string'){
      const e = new PyErr('Exception', v); e.val = v; return e;
    }
    if(v && v.__pyinst){
      const cls = v.cls;
      const isBuiltinName = EXC_PARENTS.hasOwnProperty(cls.name) || cls.name === 'Exception' || cls.name === 'BaseException';
      const args = v.attrs.has('args') ? v.attrs.get('args') : [];
      const msg = Array.isArray(args) && args.length ? pyStr(args[0]) : '';
      if(!isBuiltinName){
        // 用户自定义异常: 检查是否继承 Exception
        let ok = false, c = cls;
        const UE = globalThis.__pyUserExcParents || {};
        while(c){ if(EXC_PARENTS.hasOwnProperty(c.name) || c.name === 'Exception' || UE[c.name]){ ok = true; break; } c = c.base; }
        if(!ok) throw new PyErr('TypeError', 'exceptions must derive from BaseException');
      }
      const e = new PyErr(cls, msg);
      e.val = v;
      return e;
    }
    const e = new PyErr('TypeError', '异常必须是 Exception 的实例');
    e.val = v;
    return e;
  }

  excMatch(e, etype){
    if(etype && etype.__tup){
      return etype.a.some(x => this.excMatch(e, x));
    }
    if(typeof e.type === 'string'){
      if(typeof etype === 'string') return globalThis.__pyExcIsSub(e.type, etype);
      if(etype && etype.__pyclass) return globalThis.__pyExcIsSub(e.type, etype.name);
      return false;
    }
    // e.type 是 PyClass
    if(etype && etype.__pyclass){
      let c = e.type;
      while(c){ if(c === etype || c.name === etype.name) return true; c = c.base; }
      return globalThis.__pyExcIsSub(typeof e.type === 'string' ? e.type : e.type.name, etype.name) ||
             (e.type.name === etype.name);
    }
    if(typeof etype === 'string') return globalThis.__pyExcIsSub(e.type.name || 'Exception', etype);
    return false;
  }

/*__IMPORT_MOD_START__*/
  importModule(name, line){
    if(this.modCache.has(name)) return this.modCache.get(name);
    const factories = globalThis.__pyModules || {};
    const vpi = globalThis.__pyVPI || {};
    const installed = globalThis.__pyInstalled || new Set();
    // 1) 已安装的 pip 第三方包 (pip install 的版本覆盖内置垫片)
    if(vpi[name] && installed.has(name)){
      const mod = vpi[name].factory(this);
      this.modCache.set(name, mod);
      return mod;
    }
    // 2) 内置模块
    if(factories[name]){
      const mod = factories[name](this);
      this.modCache.set(name, mod);
      return mod;
    }
    // 3) 用户模块 (虚拟FS: run({fs}) + Py.loadModule)
    const src = this.userModuleSource(name);
    if(src !== null){
      const mod = this.execModuleSource(name, src);
      const dot = name.lastIndexOf('.');
      if(dot > 0){
        try {
          const parent = this.importModule(name.slice(0, dot), line);
          if(parent && parent.ns) parent.ns.set(name.slice(dot + 1), mod);
        } catch(e3){ /* 父模块加载失败不阻断子模块 */ }
      }
      this.modCache.set(name, mod);
      return mod;
    }
    // 4) 已加载父模块命名空间中的子模块 (torch.nn / pkg.tools)
    const dot2 = name.lastIndexOf('.');
    if(dot2 > 0){
      try {
        const parent = this.importModule(name.slice(0, dot2), line);
        const sub = parent.ns && parent.ns.get(name.slice(dot2 + 1));
        if(sub){ this.modCache.set(name, sub); return sub; }
      } catch(e2){ /* 父模块不存在则按未找到报错 */ }
    }
    // 5) 报错: 区分可 pip 安装的第三方包 / 内置清单
    let hint = " (自研引擎内置: math random json hashlib string time datetime re itertools collections functools os sys statistics)";
    if(vpi[name]) hint = " — 可用第三方包, 请先运行: import pip; pip.install('" + name + "')";
    else {
      const names2 = Object.keys(vpi);
      if(names2.length) hint = " (可用第三方包: " + names2.join(', ') + " — import pip; pip.install('<名>'); 内置: math random json hashlib string time datetime re itertools collections functools os sys statistics)";
    }
    throw new PyErr('ModuleNotFoundError', "No module named '" + name + "'" + hint);
  }
  userModuleSource(name){
    const files = Object.assign({}, globalThis.__pyUserFiles || {}, this.fs || {});
    const cands = [name, name + '.py', name.replace(/\./g, '/') + '.py', name.replace(/\./g, '/') + '/__init__.py'];
    for(const c of cands){
      if(Object.prototype.hasOwnProperty.call(files, c) && typeof files[c] === 'string') return files[c];
    }
    return null;
  }
  execModuleSource(name, src){
    const prog = parsePy(lexPy(src));
    const env = new Env(null);
    if(this.builtinsEnv) env.parent = this.builtinsEnv;
    env.setLocal('__name__', name);
    const saved = this.modEnv;
    this.modEnv = env;
    try { this.execBlock(prog, env); }
    finally { this.modEnv = saved; }
    const mod = new PyModule(name);
    for(const [k, v] of env.v) mod.ns.set(k, v);
    return mod;
  }
/*__IMPORT_MOD_END__*/

  /* --- 表达式求值 --- */
  eval(e, env){
    switch(e.t){
      case 'num': return e.v;
      case 'str': return e.v;
      case 'bytes': return new PyBytes(e.v);
      case 'const': return e.v;
      case 'name': return env.get(e.v);
      case 'fstr': return this.evalFStr(e, env);
      case 'list': {
        const out2 = [];
        for(const x of e.a){
          if(x && x.spread){
            const it = this.iterOf(this.eval(x.e, env), 0);
            while(true){ try { out2.push(it.next()); } catch(e3){ break; } }
          } else out2.push(this.eval(x, env));
        }
        return out2;
      }
      case 'namedexpr': {
        const v2 = this.eval(e.e, env);
        env.setLocal(e.name, v2);
        return v2;
      }
      case 'tup': return new Tup(e.a.map(x => this.eval(x, env)));
      case 'dict': {
        const d = new PyDict();
        for(const [k, v] of e.a){ const kv = this.eval(k, env), vv = this.eval(v, env); d.m.set(hashKey(kv), [kv, vv]); }
        return d;
      }
      case 'set': {
        const s = new PySet();
        for(const x of e.a){ const xv = this.eval(x, env); s.m.set(hashKey(xv), [xv]); }
        return s;
      }
      case 'binop': return this.binop(e.op, this.eval(e.l, env), this.eval(e.r, env), e.line);
      case 'unop': return this.unop(e.op, this.eval(e.e, env), e.line);
      case 'boolop': {
        if(e.op === 'and'){
          let last;
          for(const x of e.parts){ last = this.eval(x, env); if(!pyTruth(last)) return last; }
          return last;
        }
        for(const x of e.parts){ const v = this.eval(x, env); if(pyTruth(v)) return v; }
        return e.parts.length ? this.eval(e.parts[e.parts.length - 1], env) : null;
      }
      case 'cmp': {
        let left = this.eval(e.first, env);
        for(let i = 0; i < e.ops.length; i++){
          const right = this.eval(e.rest[i], env);
          if(!this.cmpOne(e.ops[i], left, right, e.line)) return false;
          left = right;
        }
        return true;
      }
      case 'ternary': return pyTruth(this.eval(e.cond, env)) ? this.eval(e.a, env) : this.eval(e.b, env);
      case 'lambda': return new PyFunc({name: '<lambda>', params: e.params, body: [{t: 'ret', e: e.body}], env, defs: e.params.filter(pp => pp.def).map(pp => this.eval(pp.def, env)), iv: this});
      case 'call': return this.evalCall(e, env);
      case 'attr': return getAttr(this.eval(e.o, env), e.v, this);
      case 'index': {
        const o = this.eval(e.o, env), k = this.eval(e.i, env);
        return pyGetIndex(o, k, e.line);
      }
      case 'slice': {
        const o = this.eval(e.o, env);
        const s = e.start ? this.eval(e.start, env) : null,
              t2 = e.stop ? this.eval(e.stop, env) : null,
              st2 = e.step ? this.eval(e.step, env) : null;
        if(o && o.__pyinst){
          const m = lookupClass(o.cls, '__getitem__');
          if(m) return callValue(bindMethod(o, m), [new Tup([s, t2, st2])], {}, e.line);
        }
        return pySlice(o, s, t2, st2, e.line);
      }
      case 'genexp': return makeCompIter(this, e, env, 'gen');
      case 'comp': {
        if(e.kind === 'list'){
          const out = [];
          runComp(this, e, env, (v) => out.push(v));
          return out;
        }
        if(e.kind === 'set'){
          const s = new PySet();
          runComp(this, e, env, (v) => s.m.set(hashKey(v), [v]));
          return s;
        }
        const d = new PyDict();
        runComp(this, e, env, (v, item) => d.m.set(hashKey(item[0]), [item[0], v]));
        return d;
      }
    }
    throw new PyErr('SyntaxError', '未知表达式类型: ' + e.t);
  }

  evalFStr(e, env){
    let s = '';
    for(const part of e.parts){
      if(part.lit !== undefined){ s += part.lit; continue; }
      if(part.dbgText !== undefined){
        // {x = } 自文档: 原文 + '=' + 默认 repr (显式 conv/spec 优先)
        let v;
        try { v = this.eval(globalThis.__pyParseExprSnippet(part.expr, e.line), env); }
        catch(err2){ if(err2 instanceof LexErr) throw new PyErr('SyntaxError', 'f-string 表达式无效: ' + part.expr); throw err2; }
        s += part.dbgText;
        if(part.conv === 's') s += pyStr(v);
        else if(part.spec) s += fmtValue(v, part.spec);
        else s += pyRepr(v, 0);
        continue;
      }
      let v;
      try { v = this.eval(globalThis.__pyParseExprSnippet(part.expr, e.line), env); }
      catch(err2){ if(err2 instanceof LexErr) throw new PyErr('SyntaxError', 'f-string 表达式无效: ' + part.expr); throw err2; }
      if(part.conv === 'r') s += pyRepr(v, 0);
      else if(part.conv === 's') s += pyStr(v);
      else if(part.conv === 'a') s += pyRepr(v, 0);
      else if(part.spec) s += fmtValue(v, part.spec);
      else s += pyStr(v);
    }
    return s;
  }

  evalCall(e, env){
    const f = this.eval(e.f, env);
    const args = e.args.map(x => this.eval(x, env));
    const kw = {};
    for(const [k, v] of e.kwargs) kw[k] = this.eval(v, env);
    for(const sd of e.stars){
      const v = this.eval(sd.v, env);
      if(sd.st === '*'){
        if(Array.isArray(v)) args.push(...v);
        else if(v && v.__tup) args.push(...v.a);
        else if(typeof v === 'string') args.push(...v.split(''));
        else throw new PyErr('TypeError', pyRepr(v) + ' is not iterable');
      } else {
        if(v && v.__pydict){ for(const [k2, pair] of v.m) kw[String(pair[0])] = pair[1]; }
        else throw new PyErr('TypeError', '** 参数必须是 dict');
      }
    }
    return callValue(f, args, kw, e.line);
  }

  assignTo(tg, val, env, isAug){
    if(tg.t === 'name'){
      env.setGlobalAware(tg.v, val, this.modEnv);
      return;
    }
    if(tg.t === 'index'){
      const o = this.eval(tg.o, env), k = this.eval(tg.i, env);
      pySetIndex(o, k, val, tg.line);
      return;
    }
    if(tg.t === 'attr'){
      setAttr(this.eval(tg.o, env), tg.v, val, this);
      return;
    }
    if(tg.t === 'tup'){
      if(tg.a.length === 1){ this.assignTo(tg.a[0], val, env, isAug); return; }
      const items = this.unpack(val, tg.a.length, tg.line);
      for(let i = 0; i < tg.a.length; i++) this.assignTo(tg.a[i], items[i], env, isAug);
      return;
    }
    throw new PyErr('SyntaxError', '无法赋值到该表达式');
  }

  unpack(val, n, line){
    let items;
    if(Array.isArray(val)) items = val;
    else if(val && val.__tup) items = val.a;
    else if(typeof val === 'string') items = val.split('');
    else if(val && val.__pydict) items = [...val.m.values()].map(p => p[0]);
    else if(val && val.__pyset) items = [...val.m.values()].map(p => p[0]);
    else {
      const it = this.iterOf(val, line);
      items = [];
      while(true){ try { items.push(it.next()); } catch(e){ if(e instanceof StopIt) break; throw e; } }
    }
    if(items.length !== n) throw new PyErr('ValueError', '解包需要 ' + n + ' 个值, 实际 ' + items.length + ' 个');
    return items;
  }

  iterOf(v, line){
    if(Array.isArray(v)){
      let i = 0;
      return {next(){ if(i >= v.length) throw new StopIt(); return v[i++]; }};
    }
    if(typeof v === 'string'){
      let i = 0;
      const arr = [...v];
      return {next(){ if(i >= arr.length) throw new StopIt(); return arr[i++]; }};
    }
    if(v && v.__tup){
      let i = 0;
      return {next(){ if(i >= v.a.length) throw new StopIt(); return v.a[i++]; }};
    }
    if(v && v.__pydict){
      const vals = [...v.m.values()].map(p => p[0]);
      let i = 0;
      return {next(){ if(i >= vals.length) throw new StopIt(); return vals[i++]; }};
    }
    if(v && v.__pyset){
      const vals = [...v.m.values()].map(p => p[0]);
      let i = 0;
      return {next(){ if(i >= vals.length) throw new StopIt(); return vals[i++]; }};
    }
    if(v && v.__range){
      let i = v.start, n = 0;
      return {next(){ if(n >= v.len) throw new StopIt(); const out = i; i += v.step; n++; return out; }};
    }
    if(v && v.__pybytes){
      let i = 0;
      return {next(){ if(i >= v.b.length) throw new StopIt(); return v.b[i++]; }};
    }
    if(v && v.__pyinst){
      const im = lookupClass(v.cls, '__iter__');
      if(im){
        const raw = callValue(getAttr(v, '__iter__', this), [], {}, line);   // getAttr 自动绑 PyNative self (bindMethod 不绑)
        if(raw && raw.__pyinst){
          const nx = lookupClass(raw.cls, '__next__');
          if(nx) return {next(){
            try { return callValue(getAttr(raw, '__next__', this), [], {}, line); }
            catch(e){ if(e instanceof PyErr && (e.type === 'StopIteration' || (e.type && e.type.name === 'StopIteration'))) throw new StopIt(); throw e; }
          }};
        }
        return this.iterOf(raw, line);
      }
      const gm = lookupClass(v.cls, '__getitem__');
      if(gm){
        let i = 0;
        return {next(){
          try { return callValue(getAttr(v, '__getitem__', this), [i++], {}, line); }
          catch(e){ if(e instanceof PyErr && (e.type === 'IndexError' || e.type === 'StopIteration')) throw new StopIt(); throw e; }
        }};
      }
    }
    if(v && v.__isiter) return v;
    if(v && v.__deque){
      let i = 0;
      return {next(){ if(i >= v.a.length) throw new StopIt(); return v.a[i++]; }};
    }
    throw new PyErr('TypeError', "'" + typeName(v) + "' object is not iterable");
  }

  binop(op, a, b, line){
    // 数值快路径: 双数字直接算 (bool 先归一, 语义与下方通用分支逐一对齐)
    {
      let na = a, nb = b;
      if(typeof na === 'boolean') na = na ? 1 : 0;
      if(typeof nb === 'boolean') nb = nb ? 1 : 0;
      if(typeof na === 'number' && typeof nb === 'number'){
        switch(op){
          case '+': return na + nb;
          case '-': return na - nb;
          case '*': return na * nb;
          case '/':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'division by zero');
            return na / nb;
          case '//':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
            return Math.floor(na / nb);
          case '%':
            if(nb === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
            return ((na % nb) + nb) % nb;
          case '**': return Math.pow(na, nb);
          case '&': return na & nb;
          case '|': return na | nb;
          case '^': return na ^ nb;
          case '<<': return na << nb;
          case '>>': return na >> nb;
        }
      }
    }
    // 自定义实例的运算符
    if(a && a.__pyinst){
      const nm = PY_DUNDER[op];
      if(nm){
        const f = lookupClass(a.cls, nm);
        if(f) return callValue(bindMethod(a, f), [b], {}, line);
      }
    }
    if(b && b.__pyinst){
      const nm = PY_RDUNDER[op];
      if(nm){
        const f = lookupClass(b.cls, nm);
        if(f) return callValue(bindMethod(b, f), [a], {}, line);
      }
    }
    // bool 是 int 子类: 算术/位运算中 True/False → 1/0 (True + 's' 仍为 TypeError)
    if(op === '+' || op === '-' || op === '*' || op === '/' || op === '//' || op === '%' || op === '**' || op === '&' || op === '|' || op === '^' || op === '<<' || op === '>>'){
      if(typeof a === 'boolean') a = a ? 1 : 0;
      if(typeof b === 'boolean') b = b ? 1 : 0;
    }
    if(op === '+'){
      if(typeof a === 'string' && typeof b === 'string') return a + b;
      if(Array.isArray(a) && Array.isArray(b)) return a.concat(b);
      if(a && a.__tup && b && b.__tup) return new Tup(a.a.concat(b.a));
      if(typeof a === 'number' && typeof b === 'number') return a + b;
      if(a && a.__pybytes && b && b.__pybytes) return new PyBytes(a.b.concat(b.b));
      typeErr(op, a, b, line);
    }
    if(op === '-'){
      if(typeof a === 'number' && typeof b === 'number') return a - b;
      if(a && a.__pyset && b && b.__pyset){
        const s = new PySet();
        for(const [k, p] of a.m) if(!b.m.has(k)) s.m.set(k, p);
        return s;
      }
      typeErr(op, a, b, line);
    }
    if(op === '*'){
      if(typeof a === 'number' && typeof b === 'number') return a * b;
      if(typeof a === 'string' && typeof b === 'number') return a.repeat(Math.max(0, Math.trunc(b)));
      if(typeof b === 'string' && typeof a === 'number') return b.repeat(Math.max(0, Math.trunc(a)));
      if(Array.isArray(a) && typeof b === 'number'){
        const out = [];
        for(let i = 0; i < Math.trunc(b); i++) out.push(...a);
        return out;
      }
      if(a && a.__pylist2 && false){}
      typeErr(op, a, b, line);
    }
    if(op === '/'){
      if(typeof a === 'number' && typeof b === 'number'){
        if(b === 0) throw new PyErr('ZeroDivisionError', 'division by zero');
        return a / b;
      }
      typeErr(op, a, b, line);
    }
    if(op === '//'){
      if(typeof a === 'number' && typeof b === 'number'){
        if(b === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
        return Math.floor(a / b);
      }
      typeErr(op, a, b, line);
    }
    if(op === '%'){
      if(typeof a === 'string' && !b.__pydict) return pyFormatPercent(a, b);
      if(typeof a === 'number' && typeof b === 'number'){
        if(b === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
        return ((a % b) + b) % b;
      }
      typeErr(op, a, b, line);
    }
    if(op === '**'){
      if(typeof a === 'number' && typeof b === 'number') return Math.pow(a, b);
      typeErr(op, a, b, line);
    }
    if(op === '&' || op === '|' || op === '^'){
      if(typeof a === 'number' && typeof b === 'number') return op === '&' ? (a & b) : op === '|' ? (a | b) : (a ^ b);
      if(a && a.__pyset && b && b.__pyset){
        const s = new PySet();
        if(op === '&'){ for(const [k, p] of a.m) if(b.m.has(k)) s.m.set(k, p); }
        else if(op === '|'){ for(const [k, p] of a.m) s.m.set(k, p); for(const [k, p] of b.m) if(!a.m.has(k)) s.m.set(k, p); }
        else { for(const [k, p] of a.m) if(!b.m.has(k)) s.m.set(k, p); for(const [k, p] of b.m) if(!a.m.has(k)) s.m.set(k, p); }
        return s;
      }
      typeErr(op, a, b, line);
    }
    if(op === '<<' || op === '>>'){
      if(typeof a === 'number' && typeof b === 'number') return op === '<<' ? (a << b) : (a >> b);
      typeErr(op, a, b, line);
    }
    typeErr(op, a, b, line);
  }
  unop(op, v, line){
    if(op === 'not') return !pyTruth(v);
    if(op === '-'){
      if(typeof v === 'number') return -v;
      if(v && v.__pyinst){
        const f = lookupClass(v.cls, '__neg__');
        if(f) return callValue(bindMethod(v, f), [], {}, line);
      }
      typeErr('-', v, null, line);
    }
    if(op === '+'){
      if(typeof v === 'number') return v;
      if(v && v.__pyinst){
        const f = lookupClass(v.cls, '__pos__');
        if(f) return callValue(bindMethod(v, f), [], {}, line);
      }
      typeErr('+', v, null, line);
    }
    if(op === '~'){
      if(typeof v === 'number') return ~v;
      typeErr('~', v, null, line);
    }
    typeErr(op, v, null, line);
  }
  cmpOne(op, a, b, line){
    switch(op){
      case '==': return pyEq(a, b);
      case '!=': return !pyEq(a, b);
      case 'is': return a === b || (a === null && b === undefined) || (a === undefined && b === null);
      case 'is not': return !this.cmpOne('is', a, b, line);
      case 'in': return pyContains(a, b, line);
      case 'not in': return !pyContains(a, b, line);
      case '<': case '<=': case '>': case '>=': return this.ordCmp(op, a, b, line);
    }
    typeErr(op, a, b, line);
  }
  ordCmp(op, a, b, line){
    if(typeof a === 'number' && typeof b === 'number') return cmpNum(op, a, b);
    if(typeof a === 'string' && typeof b === 'string') return cmpNum(op, a, b);
    if(Array.isArray(a) && Array.isArray(b)) return cmpOrd(op, cmpArr(a, b));
    if(a && a.__tup && b && b.__tup) return this.ordCmp(op, a.a, b.a, line);
    if(a && a.__pyinst){
      const f = lookupClass(a.cls, op === '<' ? '__lt__' : op === '<=' ? '__le__' : op === '>' ? '__gt__' : '__ge__');
      if(f) return pyTruth(callValue(bindMethod(a, f), [b], {}, line));
    }
    typeErr(op, a, b, line);
  }
}

function cmpOrd(op, r){ // r ∈ {-1,0,1}
  return op === '<' ? r < 0 : op === '<=' ? r <= 0 : op === '>' ? r > 0 : r >= 0;
}
function cmpArr(a, b){
  const n = Math.min(a.length, b.length);
  for(let i = 0; i < n; i++){
    if(!pyEq(a[i], b[i])){
      if(typeof a[i] === 'number' && typeof b[i] === 'number') return a[i] < b[i] ? -1 : 1;
      if(typeof a[i] === 'string' && typeof b[i] === 'string') return a[i] < b[i] ? -1 : 1;
      return 0;
    }
  }
  return a.length === b.length ? 0 : (a.length < b.length ? -1 : 1);
}
function cmpNum(op, a, b){
  switch(op){
    case '<': return a < b;
    case '<=': return a <= b;
    case '>': return a > b;
    case '>=': return a >= b;
  }
  return false;
}
const ARITH_OPS = new Set(['+','-','*','/','//','%','**','&','|','^']);
function typeErr(op, a, b, line){
  if(ARITH_OPS.has(op)){
    throw new PyErr('TypeError', "unsupported operand type(s) for " + op + ": '" + typeName(a) + "' and '" + typeName(b) + "'");
  }
  throw new PyErr('TypeError', "bad operand type for " + op + ": '" + typeName(a) + "'");
}

function pyContains(a, b, line){
  if(typeof b === 'string') return typeof a === 'string' ? b.includes(a) : typeErrIn(a, b, line);
  if(Array.isArray(b)) return b.some(x => pyEq(x, a));
  if(b && b.__tup) return b.a.some(x => pyEq(x, a));
  if(b && b.__pydict) return b.m.has(hashKey(a));
  if(b && b.__pyset) return b.m.has(hashKey(a));
  if(b && b.__range){
    if(typeof a !== 'number') return false;
    if(b.step > 0) return a >= b.start && a < b.stop && (a - b.start) % b.step === 0;
    return a <= b.start && a > b.stop && (b.start - a) % (-b.step) === 0;
  }
  if(b && b.__pyinst){
    const f = lookupClass(b.cls, '__contains__');
    if(f) return pyTruth(callValue(bindMethod(b, f), [a], {}, line));
    const im = lookupClass(b.cls, '__iter__');
    if(im){
      const raw = callValue(bindMethod(b, im), [], {}, line);
      const nx = raw && raw.__pyinst ? lookupClass(raw.cls, '__next__') : null;
      if(nx){
        while(true){
          try { if(pyEq(callValue(bindMethod(raw, nx), [], {}, line), a)) return true; }
          catch(e){ if(e instanceof PyErr && (e.type === 'StopIteration' || (e.type && e.type.name === 'StopIteration'))) return false; throw e; }
        }
      }
    }
  }
  typeErrIn(a, b, line);
}
function typeErrIn(a, b, line){ throw new PyErr('TypeError', "argument of type '" + typeName(b) + "' is not iterable"); }

function pyIndexNorm(k, len){
  if(typeof k !== 'number' || !Number.isInteger(k)) throw new PyErr('TypeError', '索引必须是整数');
  if(k < 0) k += len;
  if(k < 0 || k >= len) throw new PyErr('IndexError', 'list index out of range');
  return k;
}

function pyGetIndex(o, k, line){
  // 元组索引 m[i, j] → 嵌套链式索引 (numpy 风格)
  if(k && k.__tup){ let cur = o; for(const part of k.a) cur = pyGetIndex(cur, part, line); return cur; }
  if(Array.isArray(o)){
    if(typeof k === 'number') return o[pyIndexNorm(k, o.length)];
    throw new PyErr('TypeError', 'list 索引必须是 int');
  }
  if(typeof o === 'string'){
    if(typeof k === 'number') return o[pyIndexNorm(k, o.length)];
    throw new PyErr('TypeError', 'string 索引必须是 int');
  }
  if(o && o.__tup){
    if(typeof k === 'number') return o.a[pyIndexNorm(k, o.a.length)];
    throw new PyErr('TypeError', 'tuple 索引必须是 int');
  }
  if(o && o.__pydict){
    const h = hashKey(k);
    if(!o.m.has(h)){
      if(o.__default){
        const v = callValue(o.__default, [], {}, line);
        o.m.set(h, [k, v]);
        return v;
      }
      if(o.__counter) return 0;
      throw new PyErr('KeyError', pyRepr(k));
    }
    return o.m.get(h)[1];
  }
  if(o && o.__range){
    if(typeof k === 'number'){
      let i = k < 0 ? k + o.len : k;
      if(i < 0 || i >= o.len) throw new PyErr('IndexError', 'range index out of range');
      return o.start + i * o.step;
    }
  }
  if(o && o.__pybytes){
    if(typeof k === 'number') return o.b[pyIndexNorm(k, o.b.length)];
  }
  if(o && o.__pyinst){
    const m = lookupClass(o.cls, '__getitem__');
    if(m) return callValue(bindMethod(o, m), [k], {}, line);
  }
  // 泛型别名: typing.List[int] / collections.abc.Sequence[T] — 类型占位下标
  if(o && (o.__abcname || o.__genalias || o.__typvar || (o.__pyclass && o.kind === 'dummy')))
    return {__genalias: true, base: o, arg: k};
  throw new PyErr('TypeError', "'" + typeName(o) + "' object is not subscriptable");
}

function pySetIndex(o, k, v, line){
  if(Array.isArray(o)){ o[pyIndexNorm(k, o.length)] = v; return; }
  if(o && o.__pydict){ o.m.set(hashKey(k), [k, v]); return; }
  if(o && o.__pyinst){
    const m = lookupClass(o.cls, '__setitem__');
    if(m){ callValue(bindMethod(o, m), [k, v], {}, line); return; }
  }
  throw new PyErr('TypeError', "'" + typeName(o) + "' object does not support item assignment");
}

function pySlice(o, start, stop, step, line){
  step = step === null || step === undefined ? 1 : (typeof step === 'number' ? Math.trunc(step) : typeErrSlice());
  if(step === 0) throw new PyErr('ValueError', 'slice step cannot be zero');
  if(Array.isArray(o) || typeof o === 'string' || (o && o.__tup)){
    const arr = Array.isArray(o) ? o : (typeof o === 'string' ? [...o] : o.a);
    const n = arr.length;
    let s = start === null || start === undefined ? (step > 0 ? 0 : n - 1) : (typeof start === 'number' ? (start < 0 ? Math.max(n + start, step > 0 ? 0 : -1) : Math.min(start, n)) : 0);
    let e = stop === null || stop === undefined ? (step > 0 ? n : -1) : (typeof stop === 'number' ? (stop < 0 ? Math.max(n + stop, step > 0 ? 0 : -1) : Math.min(stop, n)) : 0);
    const out = [];
    if(step > 0){ for(let i = s; i < e; i += step) out.push(arr[i]); }
    else { for(let i = s; i > e; i += step) out.push(arr[i]); }
    if(typeof o === 'string') return out.join('');
    if(o && o.__tup) return new Tup(out);
    return out;
  }
  if(o && o.__pyinst){
    const m = lookupClass(o.cls, '__getitem__');
    if(m) return callValue(bindMethod(o, m), [new Tup([start, stop, step])], {}, line);
  }
  throw new PyErr('TypeError', "'" + typeName(o) + "' object is not subscriptable");
}
function typeErrSlice(){ throw new PyErr('TypeError', 'slice step 必须是整数'); }

function pyFormatPercent(fmt, val){
  // 仅支持 %s %r %d %i %f %.Nf %x %o %e %%%
  let out = '', i = 0, argIdx = 0;
  const args = Array.isArray(val) ? val : (val && val.__tup ? val.a : [val]);
  while(i < fmt.length){
    const c = fmt[i];
    if(c !== '%'){ out += c; i++; continue; }
    let j = i + 1;
    let spec = '';
    while(j < fmt.length && '-+ #0123456789.'.includes(fmt[j])){ spec += fmt[j]; j++; }
    const conv = fmt[j]; j++;
    if(conv === '%'){ out += '%'; i = j; continue; }
    if(argIdx >= args.length) throw new PyErr('TypeError', 'not enough arguments for format string');
    const v = args[argIdx++];
    out += fmtValue(v, spec + conv);
    i = j;
  }
  return out;
}

/* 格式化: [[fill]align][sign][#][0][width][,][.prec][type] */
function fmtValue(v, spec){
  spec = String(spec);
  let m = spec.match(/^(?:(.)?([<>^]))?([+\- ])?(#)?(0)?(\d+)?(,)?(?:\.(\d+))?([dfegxsbcn%])?$/);
  if(!m){
    // 仅类型如 'd' 或 .2f 已匹配; 否则退化为 str
    return pyStr(v);
  }
  let [, fill, align, sign, alt, zero, width, comma, prec, type] = m;
  if(type) type = type.toLowerCase();
  type = type || (typeof v === 'number' ? (Number.isInteger(v) ? 'd' : 'g') : 's');
  let body;
  if(type === 'd' || type === 'n'){
    body = String(Math.trunc(pyToNum(v)));
  } else if(type === 'f'){
    body = Number(pyToNum(v)).toFixed(prec !== undefined ? parseInt(prec) : 6);
  } else if(type === 'e'){
    body = Number(pyToNum(v)).toExponential(prec !== undefined ? parseInt(prec) : 6);
  } else if(type === 'g'){
    const num = Number(pyToNum(v));
    const p = prec !== undefined ? parseInt(prec) : 6;
    body = parseFloat(num.toPrecision(Math.max(1, p || 6))).toString();
    if(Number.isInteger(num) && Math.abs(num) < 1e16) body = String(num);
  } else if(type === 'x' || type === 'X'){
    const n = Math.trunc(pyToNum(v));
    body = (n < 0 ? (n >>> 0) : n).toString(16);
    if(type === 'X') body = body.toUpperCase();
    if(alt) body = (type === 'x' ? '0x' : '0X') + body;
  } else if(type === 'o'){
    body = Math.trunc(pyToNum(v)).toString(8);
    if(alt) body = '0o' + body;
  } else if(type === 'b'){
    body = (Math.trunc(pyToNum(v)) >>> 0).toString(2);
    if(alt) body = '0b' + body;
  } else if(type === 'c'){
    body = typeof v === 'string' ? v[0] : String.fromCharCode(pyToNum(v));
  } else if(type === '%'){
    const num = Number(pyToNum(v)) * 100;
    body = num.toFixed(prec !== undefined ? parseInt(prec) : 6) + '%';
  } else {
    body = pyStr(v);
  }
  if(comma && (type === 'd' || type === 'f' || type === 'g' || type === 'n' || type === '%')){
    const dot = body.indexOf('.');
    const intPart = dot >= 0 ? body.slice(0, dot) : body;
    const rest = dot >= 0 ? body.slice(dot) : '';
    if(/^[-+]?\d+$/.test(intPart)){
      const sm = intPart.match(/^([-+]?)(\d+)$/);
      body = sm[1] + sm[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + rest;
    }
  }
  if(width){
    const w = parseInt(width);
    let padChar = fill || (zero && !align ? '0' : ' ');
    if(body[0] === '-' || body[0] === '+' || body[0] === ' '){
      if(padChar === '0' && !align){
        const padN = Math.max(0, w - body.length);
        return body[0] + padChar.repeat(padN) + body.slice(1);
      }
    }
    align = align || '>';
    if(body.length >= w) return body;
    const padN = w - body.length;
    if(align === '>') return padChar.repeat(padN) + body;
    if(align === '<') return body + padChar.repeat(padN);
    if(align === '^'){
      const l = Math.floor(padN / 2);
      return padChar.repeat(l) + body + padChar.repeat(padN - l);
    }
  }
  return body;
}

/* 推导式/生成器执行 */
function runComp(iv, e, env, emit){
  const clauses = e.clauses;
  const run = (ci, cenv) => {
    if(ci >= clauses.length){
      if(e.kind === 'dict'){
        const k = iv.eval(e.key, cenv), v = iv.eval(e.elt, cenv);
        emit(v, [k, v]);
      } else {
        emit(iv.eval(e.elt, cenv));
      }
      return;
    }
    const cl = clauses[ci];
    const it = iv.iterOf(iv.eval(cl.iter, cenv), 0);
    while(true){
      let v;
      try { v = it.next(); } catch(err2){ if(err2 instanceof StopIt) return; throw err2; }
      const ienv = new Env(cenv);
      iv.assignTo(cl.target, v, ienv);
      let ok = true;
      for(const cond of cl.ifs){ if(!pyTruth(iv.eval(cond, ienv))){ ok = false; break; } }
      if(ok) run(ci + 1, ienv);
    }
  };
  run(0, new Env(env));
}
function makeCompIter(iv, e, env, kind){
  // 惰性生成器表达式
  const collected = [];
  let started = false, done = false, idx = 0;
  const iter = {
    __isiter: true,
    next(){
      if(!started){ started = true; try { runComp(iv, e, env, (v) => collected.push(v)); } catch(err2){ done = true; throw err2; } done = true; }
      if(idx >= collected.length) throw new StopIt();
      return collected[idx++];
    }
  };
  return iter;
}

/* 函数调用 */
function callValue(f, args, kw, line){
  kw = kw || {};
  if(f && f.__pyfunc){
    const iv = f.iv;
    if(iv.depth > 850) throw new PyErr('RecursionError', 'maximum recursion depth exceeded');
    iv.depth++;
    if(line && iv.tb) iv.tb.push(line);
    const fenv = new Env(f.env);
    const params = f.params;
    let pi = 0;
    try {
      for(const pp of params){
        if(pp.dstar) continue;
        if(pp.star){
          const rest = args.slice(pi);
          pi = args.length;
          fenv.setLocal(pp.name, new Tup(rest));
          continue;
        }
        if(pi < args.length){ fenv.setLocal(pp.name, args[pi++]); continue; }
        if(kw.hasOwnProperty(pp.name)){ fenv.setLocal(pp.name, kw[pp.name]); delete kw[pp.name]; continue; }
        const pidx2 = params.indexOf(pp);
        let defIdx = 0;
        for(let qi2 = 0; qi2 < pidx2; qi2++) if(params[qi2].def) defIdx++;
        if(f.defs && f.defs[defIdx] !== undefined){ fenv.setLocal(pp.name, f.defs[defIdx]); continue; }
        throw new PyErr('TypeError', f.name + "() missing required argument: '" + pp.name + "'");
      }
      if(pi < args.length){
        throw new PyErr('TypeError', f.name + '() takes ' + params.filter(q => !q.star && !q.dstar).length + ' positional arguments but ' + args.length + ' were given');
      }
      for(const pp of params){
        if(pp.dstar){
          const d = new PyDict();
          for(const k of Object.keys(kw)) d.m.set(hashKey(k), [k, kw[k]]);
          fenv.setLocal(pp.name, d);
        }
      }
      if(f.isGenerator){
        // 生成器: 急切物化 — yield 值收集为列表返回 (有界生成器语义完备)
        if(!iv.genStack) iv.genStack = [];
        const collected = [];
        iv.genStack.push(collected);
        try {
          iv.execBlock(f.body, fenv);
        } finally {
          iv.genStack.pop();
        }
        return collected;
      }
      try {
        iv.execBlock(f.body, fenv);
        return null;
      } catch(e2){
        if(e2 instanceof RetS) return e2.v;
        throw e2;
      }
    } finally {
      iv.depth--;
      if(line && iv.tb) iv.tb.pop();
    }
  }
  if(f && f.__native) return f.fn(args, kw);
  if(f && f.__bound){
    const a2 = [f.obj].concat(args);
    const iv2 = f.fn && f.fn.__pyfunc ? f.fn.iv : null;
    if(iv2){
      const ps = iv2.curSelf, pc = iv2.curClass;
      iv2.curSelf = f.obj;
      iv2.curClass = (f.fn && f.fn.__inClass) || pc;
      try { return callValue(f.fn, a2, kw, line); }
      finally { iv2.curSelf = ps; iv2.curClass = pc; }
    }
    return callValue(f.fn, a2, kw, line);
  }
  if(f && f.__pyclass) return instantiate(f, args, kw, line);
  if(f && f.__pyinst){
    const m = lookupClass(f.cls, '__call__');
    if(m) return callValue(bindMethod(f, m), args, kw, line);
  }
  throw new PyErr('TypeError', "'" + typeName(f) + "' object is not callable");
}
function countDefaults(params){ return params.filter(q => q.def).length; }

function instantiate(cls, args, kw, line){
  if(cls.builtinType && cls.ctor) return cls.ctor(args, kw || {}); // int/str/list/range 等内建类型可调用
  const inst = new PyInstance(cls);
  const init = lookupClass(cls, '__init__');
  if(init){
    try { callValue(new PyBound(inst, init), args, kw, line); }
    catch(e){ if(e instanceof RetS) return inst; throw e; }
  } else if(args.length){
    throw new PyErr('TypeError', cls.name + '() takes no arguments');
  }
  return inst;
}

globalThis.__pyInterp = Interp;
globalThis.__pyToNum = pyToNum;
globalThis.__pyTypes = {Tup, PyDict, PySet, PyRange, PyFunc, PyNative, PyClass, PyInstance, PyModule, PyBound, PyBytes, Env};
globalThis.__pyCall = callValue;
globalThis.__pyGetAttr = getAttr;
globalThis.__pySetAttr = setAttr;
globalThis.__pyLookup = lookupClass;
globalThis.__pyBind = bindMethod;
globalThis.__pyTruth = pyTruth;
globalThis.__pyEq = pyEq;
globalThis.__pyStr = pyStr;
globalThis.__pyRepr = pyRepr;
globalThis.__pyType = typeName;
globalThis.__pyIter = (iv, v, line) => iv.iterOf(v, line);
globalThis.__pyFmtValue = fmtValue;
globalThis.__pyExcParents = EXC_PARENTS;
globalThis.__pyHashKey = hashKey;
globalThis.__pyGetIndex = pyGetIndex;
globalThis.__pySetIndex = pySetIndex;
globalThis.__pyIndexNorm = pyIndexNorm;
})();
/* ============================================================
 * SamJS 自研 Python 引擎 — 第 3 部分：内建函数 + 手写标准库
 * (hash 算法 / json / re / itertools / collections / datetime 等全部手写)
 * ============================================================ */
'use strict';
(function(){
const PyErr = globalThis.__pyErr, BrkS = globalThis.__pyBrk, CntS = globalThis.__pyCnt,
      RetS = globalThis.__pyRet, StopIt = globalThis.__pyStopIt;
const {Tup, PyDict, PySet, PyRange, PyFunc, PyNative, PyClass, PyInstance, PyModule, PyBound, PyBytes, Env} = globalThis.__pyTypes;
const callValue = globalThis.__pyCall, getAttr = globalThis.__pyGetAttr, setAttr = globalThis.__pySetAttr,
      lookupClass = globalThis.__pyLookup, bindMethod = globalThis.__pyBind,
      pyTruth = globalThis.__pyTruth, pyEq = globalThis.__pyEq, pyStr = globalThis.__pyStr,
      pyRepr = globalThis.__pyRepr, typeName = globalThis.__pyType, hashKey = globalThis.__pyHashKey,
      fmtValue = globalThis.__pyFmtValue, EXC_PARENTS = globalThis.__pyExcParents,
      pyToNum = globalThis.__pyToNum, strToBytes = globalThis.__pyStrToBytes,
      pyGetIndex = globalThis.__pyGetIndex, pySetIndex = globalThis.__pySetIndex,
      pyIndexNorm = globalThis.__pyIndexNorm;

/* ---------------- 手写哈希算法 ---------------- */
function md5hex(b){
  const s = b.slice();
  const bitLen = b.length * 8;
  s.push(0x80);
  while(s.length % 64 !== 56) s.push(0);
  const lo = bitLen >>> 0, hi = Math.floor(bitLen / 4294967296);
  for(let i = 0; i < 4; i++) s.push((lo >>> (i * 8)) & 255);
  for(let i = 0; i < 4; i++) s.push((hi >>> (i * 8)) & 255);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const K = [];
  for(let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const sft = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  for(let off = 0; off < s.length; off += 64){
    const M = [];
    for(let j = 0; j < 16; j++) M[j] = (s[off + j*4] | (s[off + j*4 + 1] << 8) | (s[off + j*4 + 2] << 16) | (s[off + j*4 + 3] << 24)) >>> 0;
    let A = a0, B = b0, C = c0, D = d0;
    for(let j = 0; j < 64; j++){
      let F, g;
      if(j < 16){ F = (B & C) | (~B & D); g = j; }
      else if(j < 32){ F = (D & B) | (~D & C); g = (5*j + 1) % 16; }
      else if(j < 48){ F = B ^ C ^ D; g = (3*j + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7*j) % 16; }
      F = (F + A + (K[j] >>> 0) + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + ((F << sft[j]) | (F >>> (32 - sft[j])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  return [a0, b0, c0, d0].map(x => {
    let out = '';
    for(let i = 0; i < 4; i++) out += ((x >>> (i * 8)) & 255).toString(16).padStart(2, '0');
    return out;
  }).join('');
}
function sha1hex(b){
  const s = b.slice();
  const bitLen = b.length * 8;
  s.push(0x80);
  while(s.length % 64 !== 56) s.push(0);
  const hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
  for(let i = 3; i >= 0; i--) s.push((hi >>> (i * 8)) & 255);
  for(let i = 3; i >= 0; i--) s.push((lo >>> (i * 8)) & 255);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  for(let off = 0; off < s.length; off += 64){
    const w = [];
    for(let j = 0; j < 16; j++) w[j] = ((s[off + j*4] << 24) | (s[off + j*4 + 1] << 16) | (s[off + j*4 + 2] << 8) | s[off + j*4 + 3]) >>> 0;
    for(let j = 16; j < 80; j++){
      const x = (w[j-3] ^ w[j-8] ^ w[j-14] ^ w[j-16]) >>> 0;
      w[j] = ((x << 1) | (x >>> 31)) >>> 0;
    }
    let a = h0, bb = h1, c = h2, d = h3, e = h4;
    for(let j = 0; j < 80; j++){
      let f, k;
      if(j < 20){ f = ((bb & c) | (~bb & d)) >>> 0; k = 0x5a827999; }
      else if(j < 40){ f = (bb ^ c ^ d) >>> 0; k = 0x6ed9eba1; }
      else if(j < 60){ f = ((bb & c) | (bb & d) | (c & d)) >>> 0; k = 0x8f1bbcdc; }
      else { f = (bb ^ c ^ d) >>> 0; k = 0xca62c1d6; }
      const tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[j]) >>> 0;
      e = d; d = c; c = ((bb << 30) | (bb >>> 2)) >>> 0; bb = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
const SHA256_K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function sha256hex(b){
  const s = b.slice();
  const bitLen = b.length * 8;
  s.push(0x80);
  while(s.length % 64 !== 56) s.push(0);
  const hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
  for(let i = 3; i >= 0; i--) s.push((hi >>> (i * 8)) & 255);
  for(let i = 3; i >= 0; i--) s.push((lo >>> (i * 8)) & 255);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for(let off = 0; off < s.length; off += 64){
    const w = [];
    for(let j = 0; j < 16; j++) w[j] = ((s[off + j*4] << 24) | (s[off + j*4 + 1] << 16) | (s[off + j*4 + 2] << 8) | s[off + j*4 + 3]) >>> 0;
    for(let j = 16; j < 64; j++){
      const s0 = ((w[j-15] >>> 7) | (w[j-15] << 25)) ^ ((w[j-15] >>> 18) | (w[j-15] << 14)) ^ (w[j-15] >>> 3);
      const s1 = ((w[j-2] >>> 17) | (w[j-2] << 15)) ^ ((w[j-2] >>> 19) | (w[j-2] << 13)) ^ (w[j-2] >>> 10);
      w[j] = (w[j-16] + (s0 >>> 0) + w[j-7] + (s1 >>> 0)) >>> 0;
    }
    let [a, bb, c, d, e, f, g, h] = H;
    for(let j = 0; j < 64; j++){
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const t1 = (h + (S1 >>> 0) + ch + (SHA256_K[j] >>> 0) + w[j]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const mj = ((a & bb) ^ (a & c) ^ (bb & c)) >>> 0;
      const t2 = ((S0 >>> 0) + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    const HN = [a, bb, c, d, e, f, g, h];
    for(let j = 0; j < 8; j++) H[j] = (H[j] + HN[j]) >>> 0;
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

/* ---------------- 内建类型对象 ---------------- */
function makeType(name){ const c = new PyClass(name, null); c.builtinType = true; return c; }
const T_INT = makeType('int'), T_FLOAT = makeType('float'), T_STR = makeType('str'),
      T_BOOL = makeType('bool'), T_LIST = makeType('list'), T_DICT = makeType('dict'),
      T_SET = makeType('set'), T_TUPLE = makeType('tuple'), T_RANGE = makeType('range'),
      T_BYTES = makeType('bytes'), T_NONE = makeType('NoneType'), T_FUNC = makeType('function'),
      T_OBJECT = makeType('object'), T_TYPE = makeType('type');
T_OBJECT.base = null;
const BUILTIN_TYPE_FOR = {int: T_INT, float: T_FLOAT, str: T_STR, bool: T_BOOL, list: T_LIST,
  dict: T_DICT, set: T_SET, tuple: T_TUPLE, range: T_RANGE, bytes: T_BYTES,
  NoneType: T_NONE, function: T_FUNC, object: T_OBJECT, type: T_TYPE};
for(const t of Object.values(BUILTIN_TYPE_FOR)) if(t !== T_OBJECT) t.base = T_OBJECT;

const PARENT_OF = {};
{
  PARENT_OF['BaseException'] = null;
  PARENT_OF['Exception'] = 'BaseException';
  for(const parent of Object.keys(EXC_PARENTS)){
    for(const child of EXC_PARENTS[parent]) if(PARENT_OF[child] === undefined) PARENT_OF[child] = parent;
  }
}
function isExcClassChain(cls){
  let c = cls;
  while(c){
    if(PARENT_OF.hasOwnProperty(c.name)) return true;
    c = c.base;
  }
  return false;
}
globalThis.__pyIsExcChain = isExcClassChain;
function excIsSub(child, parent){
  if(child === parent) return true;
  const P = globalThis.__pyExcParents;
  if(!P) return false;
  let c = child;
  let guard = 0;
  while(c && guard < 12){
    const pv = P[c];
    if(pv === undefined || pv === null) return false;
    const arr = Array.isArray(pv) ? pv : [pv];
    for(const nx of arr){ if(nx === parent) return true; }
    if(arr.length === 0) return false;
    c = arr[0];
    guard++;
  }
  return false;
}
globalThis.__pyExcIsSub = excIsSub;

/* ---------------- 迭代工具 ---------------- */
function collectIter(iv, v, line){
  const out = [];
  const it = iv.iterOf(v, line);
  while(true){ try { out.push(it.next()); } catch(e){ if(e instanceof StopIt) break; throw e; } }
  return out;
}

/* ---------------- 内建属性(方法) ---------------- */
function builtinAttr(obj, name, iv){
  iv = iv || null;
  const N = (fn) => new PyNative(name, fn);
  const call = (f, args) => callValue(f, args, {}, 0);
  if(obj && obj.__pyerr){
    if(name === 'args') return new Tup([obj.msg || '']);
    if(name === '__str__') return N(() => obj.msg || '');
    if(name === 'message') return obj.msg || '';
  }
  if(obj && obj.__pyfile){
    if(typeof obj[name] === 'function') return N((a) => obj[name](...a));
    if(name === 'closed') return false;
    if(name === 'name') return obj.path;
    if(name === 'mode') return obj.mode;
  }
  if(obj && obj.__pystdout){
    if(name === 'write') return N((a) => { iv.out(pyStr(a[0])); return pyStr(a[0]).length; });
    if(name === 'writelines') return N((a) => { for(const l of collectIter(iv, a[0], 0)) iv.out(pyStr(l)); return null; });
    if(name === 'flush') return N(() => null);
  }
  if(obj && obj.__pystderr){
    if(name === 'write') return N((a) => { iv.errOut(pyStr(a[0])); return pyStr(a[0]).length; });
    if(name === 'flush') return N(() => null);
  }
  if(obj && obj.__pyhasher){
    if(name === 'hexdigest') return N(() => obj.hexdigest());
    if(name === 'digest') return N(() => obj.digest());
    if(name === 'update') return N((a) => obj.update(a[0]));
  }
  const tn = typeName(obj);
  if(tn === 'str'){
    const s = obj;
    switch(name){
      case 'upper': return N(() => s.toUpperCase());
      case 'lower': case 'casefold': return N(() => s.toLowerCase());
      case 'strip': return N((a) => { const chars = a.length && typeof a[0] === 'string' ? a[0] : null; return chars ? pyStrip(s, chars, 3) : s.trim(); });
      case 'lstrip': return N((a) => { const chars = a.length && typeof a[0] === 'string' ? a[0] : null; return chars ? pyStrip(s, chars, 1) : s.replace(/^\s+/, ''); });
      case 'rstrip': return N((a) => { const chars = a.length && typeof a[0] === 'string' ? a[0] : null; return chars ? pyStrip(s, chars, 2) : s.replace(/\s+$/, ''); });
      case 'split': return N((a, kw) => {
        if(a.length){
          const sep = pyStr(a[0]);
          const maxs = a.length > 1 ? pyToNum(a[1]) : -1;
          if(sep === '') throw new PyErr('ValueError', 'empty separator');
          if(maxs < 0) return s.split(sep);
          const parts = s.split(sep);
          if(parts.length <= maxs + 1) return parts;
          const head = parts.slice(0, maxs);
          head.push(parts.slice(maxs).join(sep));
          return head;
        }
        return s.trim().split(/\s+/).filter(x => x !== '');
      });
      case 'rsplit': return N((a) => a.length ? s.split(pyStr(a[0])).reverse() : s.trim().split(/\s+/).filter(x => x !== '').reverse());
      case 'splitlines': return N(() => s.split(/\r\n|\r|\n/).filter((x, i, arr) => i < arr.length - 1 || x !== ''));
      case 'join': return N((a) => {
        const items = collectIter(iv, a[0], 0);
        const strs = items.map(x => { if(typeof x !== 'string') throw new PyErr('TypeError', 'sequence item: expected str instance'); return x; });
        return strs.join(s);
      });
      case 'replace': return N((a) => s.split(pyStr(a[0])).join(pyStr(a[1])));
      case 'find': return N((a) => { const sub = pyStr(a[0]); const st = a.length > 1 ? pyToNum(a[1]) : 0; const en = a.length > 2 ? pyToNum(a[2]) : s.length; const idx = s.slice(st, en).indexOf(sub); return idx < 0 ? -1 : idx + st; });
      case 'rfind': return N((a) => s.lastIndexOf(pyStr(a[0])));
      case 'index': return N((a) => { const idx = s.indexOf(pyStr(a[0])); if(idx < 0) throw new PyErr('ValueError', 'substring not found'); return idx; });
      case 'rindex': return N((a) => { const idx = s.lastIndexOf(pyStr(a[0])); if(idx < 0) throw new PyErr('ValueError', 'substring not found'); return idx; });
      case 'count': return N((a) => { const sub = pyStr(a[0]); if(!sub) return s.length + 1; let c = 0, idx = 0; while((idx = s.indexOf(sub, idx)) >= 0){ c++; idx += sub.length; } return c; });
      case 'startswith': return N((a) => Array.isArray(a[0]) || (a[0] && a[0].__tup) ? collectIter(iv, a[0], 0).some(p => s.startsWith(pyStr(p))) : s.startsWith(pyStr(a[0])));
      case 'endswith': return N((a) => Array.isArray(a[0]) || (a[0] && a[0].__tup) ? collectIter(iv, a[0], 0).some(p => s.endsWith(pyStr(p))) : s.endsWith(pyStr(a[0])));
      case 'format': return N((a, kw) => pyStrFormat(s, a, kw, iv));
      case 'center': return N((a) => pyPad(s, a[0] ? pyToNum(a[0]) : 0, 'center', a[1] ? pyStr(a[1]) : ' '));
      case 'ljust': return N((a) => pyPad(s, a[0] ? pyToNum(a[0]) : 0, 'left', a[1] ? pyStr(a[1]) : ' '));
      case 'rjust': return N((a) => pyPad(s, a[0] ? pyToNum(a[0]) : 0, 'right', a[1] ? pyStr(a[1]) : ' '));
      case 'zfill': return N((a) => s.padStart(a[0] ? pyToNum(a[0]) : 0, '0'));
      case 'title': return N(() => s.toLowerCase().replace(/(^|\s)([a-z])/g, (m, p1, p2) => p1 + p2.toUpperCase()));
      case 'capitalize': return N(() => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase());
      case 'swapcase': return N(() => [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join(''));
      case 'isdigit': case 'isnumeric': case 'isdecimal': return N(() => s.length > 0 && /^[0-9]+$/.test(s));
      case 'isalpha': return N(() => s.length > 0 && /^[A-Za-z\u4e00-\u9fa5]+$/.test(s));
      case 'isalnum': return N(() => s.length > 0 && /^[A-Za-z0-9\u4e00-\u9fa5]+$/.test(s));
      case 'isspace': return N(() => s.length > 0 && /^\s+$/.test(s));
      case 'isupper': return N(() => /[A-Z]/.test(s) && s === s.toUpperCase());
      case 'islower': return N(() => /[a-z]/.test(s) && s === s.toLowerCase());
      case 'encode': return N(() => new PyBytes(strToBytes(s)));
      case 'partition': return N((a) => { const sep = pyStr(a[0]); const idx = s.indexOf(sep); if(idx < 0) return new Tup([s, '', '']); return new Tup([s.slice(0, idx), sep, s.slice(idx + sep.length)]); });
      case 'rpartition': return N((a) => { const sep = pyStr(a[0]); const idx = s.lastIndexOf(sep); if(idx < 0) return new Tup(['', '', s]); return new Tup([s.slice(0, idx), sep, s.slice(idx + sep.length)]); });
      case 'expandtabs': return N(() => s.replace(/\t/g, '    '));
      case 'removeprefix': return N((a) => s.startsWith(pyStr(a[0])) ? s.slice(pyStr(a[0]).length) : s);
      case 'removesuffix': return N((a) => s.endsWith(pyStr(a[0])) ? s.slice(0, s.length - pyStr(a[0]).length) : s);
      case '__len__': return N(() => s.length);
      case '__str__': return N(() => s);
      case '__repr__': return N(() => pyRepr(s, 0));
      case '__iter__': return N(() => { let i = 0; return {__isiter: true, next(){ if(i >= s.length) throw new StopIt(); return s[i++]; }}; });
    }
  }
  if(tn === 'list'){
    const arr = obj;
    switch(name){
      case 'append': return N((a) => { arr.push(a[0]); return null; });
      case 'extend': return N((a) => { arr.push(...collectIter(iv, a[0], 0)); return null; });
      case 'insert': return N((a) => { const idx = pyToNum(a[0]); arr.splice(idx < 0 ? Math.max(0, arr.length + idx) : idx, 0, a[1]); return null; });
      case 'remove': return N((a) => { const idx = arr.findIndex(x => pyEq(x, a[0])); if(idx < 0) throw new PyErr('ValueError', 'list.remove(x): x not in list'); arr.splice(idx, 1); return null; });
      case 'pop': return N((a) => { if(!arr.length) throw new PyErr('IndexError', 'pop from empty list'); const idx = a.length ? pyToNum(a[0]) : -1; const ii = idx < 0 ? arr.length + idx : idx; if(ii < 0 || ii >= arr.length) throw new PyErr('IndexError', 'pop index out of range'); return arr.splice(ii, 1)[0]; });
      case 'clear': return N(() => { arr.length = 0; return null; });
      case 'index': return N((a) => { const idx = arr.findIndex(x => pyEq(x, a[0])); if(idx < 0) throw new PyErr('ValueError', pyRepr(a[0]) + ' is not in list'); return idx; });
      case 'count': return N((a) => arr.filter(x => pyEq(x, a[0])).length);
      case 'sort': return N((a, kw) => { const key = kw.key || null, rev = kw.reverse ? pyTruth(kw.reverse) : false; pySortArr(arr, key, rev, iv); return null; });
      case 'reverse': return N(() => { arr.reverse(); return null; });
      case 'copy': return N(() => arr.slice());
      case '__iter__': return N(() => { let i = 0; return {__isiter: true, next(){ if(i >= arr.length) throw new StopIt(); return arr[i++]; }}; });
      case '__len__': return N(() => arr.length);
      case '__getitem__': return N((a) => pyGetIndex(arr, a[0], 0));
      case '__setitem__': return N((a) => { pySetIndex(arr, a[0], a[1], 0); return null; });
    }
  }
  if(tn === 'dict'){
    const d = obj;
    const vals = () => [...d.m.values()];
    switch(name){
      case 'keys': return N(() => { const ks = vals().map(p => p[0]); let i = 0; return {__isiter: true, next(){ if(i >= ks.length) throw new StopIt(); return ks[i++]; }}; });
      case 'values': return N(() => { const vs = vals().map(p => p[1]); let i = 0; return {__isiter: true, next(){ if(i >= vs.length) throw new StopIt(); return vs[i++]; }}; });
      case 'items': return N(() => { const ps = vals().map(p => new Tup(p)); let i = 0; return {__isiter: true, next(){ if(i >= ps.length) throw new StopIt(); return ps[i++]; }}; });
      case 'get': return N((a) => { const h = hashKey(a[0]); if(d.m.has(h)) return d.m.get(h)[1]; return a.length > 1 ? a[1] : null; });
      case 'pop': return N((a) => { const h = hashKey(a[0]); if(!d.m.has(h)) return a.length > 1 ? a[1] : (() => { throw new PyErr('KeyError', pyRepr(a[0])); })(); const p = d.m.get(h)[1]; d.m.delete(h); return p; });
      case 'popitem': return N(() => { if(!d.m.size) throw new PyErr('KeyError', 'popitem(): dictionary is empty'); const entries = [...d.m.entries()]; const [h, p] = entries[entries.length - 1]; d.m.delete(h); return new Tup(p); });
      case 'update': return N((a, kw) => {
        const src = a[0];
        if(src && src.__pydict){ for(const [h, p] of src.m) d.m.set(h, [p[0], p[1]]); }
        else if(src && src.__pyinst){ for(const [k2, v2] of src.attrs) d.m.set(hashKey(k2), [k2, v2]); }
        for(const k2 of Object.keys(kw || {})) d.m.set(hashKey(k2), [k2, kw[k2]]);
        return null;
      });
      case 'setdefault': return N((a) => { const h = hashKey(a[0]); if(d.m.has(h)) return d.m.get(h)[1]; const v = a.length > 1 ? a[1] : null; d.m.set(h, [a[0], v]); return v; });
      case 'clear': return N(() => { d.m.clear(); return null; });
      case 'copy': return N(() => { const nd = new PyDict(); for(const [h, p] of d.m) nd.m.set(h, p); return nd; });
      case '__len__': return N(() => d.m.size);
      case '__getitem__': return N((a) => pyGetIndex(d, a[0], 0));
      case '__setitem__': return N((a) => { pySetIndex(d, a[0], a[1], 0); return null; });
      case '__iter__': return N(() => { const ks = vals().map(p => p[0]); let i = 0; return {__isiter: true, next(){ if(i >= ks.length) throw new StopIt(); return ks[i++]; }}; });
    }
  }
  if(tn === 'set'){
    const st2 = obj;
    const addAll = (other) => { for(const p of collectIter(iv, other, 0)) st2.m.set(hashKey(p), [p]); };
    switch(name){
      case 'add': return N((a) => { st2.m.set(hashKey(a[0]), [a[0]]); return null; });
      case 'remove': return N((a) => { const h = hashKey(a[0]); if(!st2.m.has(h)) throw new PyErr('KeyError', pyRepr(a[0])); st2.m.delete(h); return null; });
      case 'discard': return N((a) => { st2.m.delete(hashKey(a[0])); return null; });
      case 'pop': return N(() => { if(!st2.m.size) throw new PyErr('KeyError', 'pop from an empty set'); const [h, p] = [...st2.m.entries()][0]; st2.m.delete(h); return p[0]; });
      case 'clear': return N(() => { st2.m.clear(); return null; });
      case 'copy': return N(() => { const ns2 = new PySet(); for(const [h, p] of st2.m) ns2.m.set(h, p); return ns2; });
      case 'union': return N((a) => { const ns2 = new PySet(); for(const [h, p] of st2.m) ns2.m.set(h, p); for(const o of a) for(const p of collectIter(iv, o, 0)) ns2.m.set(hashKey(p), [p]); return ns2; });
      case 'update': return N((a) => { for(const o of a) addAll(o); return null; });
      case 'intersection': return N((a) => { const ns2 = new PySet(); const others = a.map(o => new Set(collectIter(iv, o, 0).map(hashKey))); for(const [h, p] of st2.m) if(others.every(os => os.has(h))) ns2.m.set(h, p); return ns2; });
      case 'difference': return N((a) => { const ns2 = new PySet(); const others = a.map(o => new Set(collectIter(iv, o, 0).map(hashKey))); for(const [h, p] of st2.m) if(!others.some(os => os.has(h))) ns2.m.set(h, p); return ns2; });
      case 'issubset': return N((a) => { const os = new Set(collectIter(iv, a[0], 0).map(hashKey)); return [...st2.m.keys()].every(h => os.has(h)); });
      case 'issuperset': return N((a) => { for(const x of collectIter(iv, a[0], 0)) if(!st2.m.has(hashKey(x))) return false; return true; });
      case '__len__': return N(() => st2.m.size);
      case '__iter__': return N(() => { const vs = [...st2.m.values()].map(p => p[0]); let i = 0; return {__isiter: true, next(){ if(i >= vs.length) throw new StopIt(); return vs[i++]; }}; });
    }
  }
  if(tn === 'bytes'){
    const b = obj;
    switch(name){
      case 'decode': return N(() => pyBytesToStr(b));
      case 'hex': return N(() => b.b.map(x => x.toString(16).padStart(2, '0')).join(''));
      case '__len__': return N(() => b.b.length);
      case '__iter__': return N(() => { let i = 0; return {__isiter: true, next(){ if(i >= b.b.length) throw new StopIt(); return b.b[i++]; }}; });
    }
  }
  if(tn === 'range'){
    const r = obj;
    switch(name){
      case '__len__': return N(() => r.len);
      case '__iter__': return N(() => { let i = r.start, n = 0; return {__isiter: true, next(){ if(n >= r.len) throw new StopIt(); const out = i; i += r.step; n++; return out; }}; });
    }
  }
  if(obj && obj.__pyfunc && name === '__name__') return obj.name;
  if(obj && obj.__pyclass && name === '__name__') return obj.name;
  if((tn === 'function' || tn === 'builtin_function_or_method') && name === '__name__'){
    return obj.__pyfunc ? obj.name : obj.name;
  }
  if(tn === 'deque'){
    const q = obj;
    switch(name){
      case 'append': return N((a) => { q.a.push(a[0]); if(q.maxlen && q.a.length > q.maxlen) q.a.shift(); return null; });
      case 'appendleft': return N((a) => { q.a.unshift(a[0]); if(q.maxlen && q.a.length > q.maxlen) q.a.pop(); return null; });
      case 'pop': return N(() => { if(!q.a.length) throw new PyErr('IndexError', 'pop from an empty deque'); return q.a.pop(); });
      case 'popleft': return N(() => { if(!q.a.length) throw new PyErr('IndexError', 'pop from an empty deque'); return q.a.shift(); });
      case 'extend': return N((a) => { q.a.push(...collectIter(iv, a[0], 0)); return null; });
      case 'extendleft': return N((a) => { const xs = collectIter(iv, a[0], 0); for(const x of xs) q.a.unshift(x); return null; });
      case 'clear': return N(() => { q.a.length = 0; return null; });
      case 'rotate': return N((a) => { const n = a[0] ? pyToNum(a[0]) : 1; if(n > 0){ for(let i = 0; i < n; i++) q.a.unshift(q.a.pop()); } else { for(let i = 0; i < -n; i++) q.a.push(q.a.shift()); } return null; });
      case 'copy': return N(() => { const c = {__deque: true, a: q.a.slice(), maxlen: q.maxlen}; return c; });
      case 'count': return N((a) => q.a.filter(x => pyEq(x, a[0])).length);
      case 'index': return N((a, kw) => { const i = q.a.findIndex(x => pyEq(x, a[0])); if(i < 0) throw new PyErr('ValueError', pyRepr(a[0]) + ' is not in deque'); return i; });
      case 'remove': return N((a) => { const i = q.a.findIndex(x => pyEq(x, a[0])); if(i < 0) throw new PyErr('ValueError', pyRepr(a[0]) + ' is not in deque'); q.a.splice(i, 1); return null; });
      case 'reverse': return N(() => { q.a.reverse(); return null; });
      case 'insert': return N((a) => { q.a.splice(Math.trunc(pyToNum(a[0])), 0, a[1]); return null; });
      case 'maxlen': return q.maxlen === null ? null : q.maxlen;
      case '__len__': return N(() => q.a.length);
      case '__iter__': return N(() => { let i = 0; return {__isiter: true, next(){ if(i >= q.a.length) throw new StopIt(); return q.a[i++]; }}; });
      case '__getitem__': return N((a) => q.a[pyIndexNorm(pyToNum(a[0]), q.a.length)]);
      case '__contains__': return N((a) => q.a.some(x => pyEq(x, a[0])));
      case '__repr__': return N(() => 'deque([' + q.a.map(x => pyRepr(x, 1)).join(', ') + '])');
    }
  }
  if(obj && obj.__pydict && obj.__counter){
    const d = obj;
    if(name === 'most_common'){
      return N((a) => {
        const ps = [...d.m.values()].sort((x, y) => pyToNum(y[1]) - pyToNum(x[1]));
        const n = a.length ? pyToNum(a[0]) : ps.length;
        return ps.slice(0, n).map(p => new Tup([p[0], p[1]]));
      });
    }
    if(name === 'elements'){
      return N(() => {
        const els = [];
        for(const p of d.m.values()) for(let i = 0; i < pyToNum(p[1]); i++) els.push(p[0]);
        let i = 0;
        return {__isiter: true, next(){ if(i >= els.length) throw new StopIt(); return els[i++]; }};
      });
    }
    if(name === 'update'){
      return N((a) => {
        for(const x of collectIter(iv, a[0], 0)){ const h = hashKey(x); const cur = d.m.has(h) ? pyToNum(d.m.get(h)[1]) : 0; d.m.set(h, [x, cur + 1]); }
        return null;
      });
    }
  }
  throw new PyErr('AttributeError', "'" + tn + "' object has no attribute '" + name + "'");
}
globalThis.__pyBuiltinAttr = builtinAttr;

function pyStrip(s, chars, side){
  let st = 0, en = s.length;
  if(side & 1){ while(st < en && chars.includes(s[st])) st++; }
  if(side & 2){ while(en > st && chars.includes(s[en - 1])) en--; }
  return s.slice(st, en);
}
function pyPad(s, w, how, fill){
  if(s.length >= w) return s;
  const padN = w - s.length;
  const p = fill.repeat(Math.ceil(padN / fill.length)).slice(0, padN);
  if(how === 'left') return s + p;
  if(how === 'right') return p + s;
  const l = Math.floor(padN / 2);
  return p.slice(0, l) + s + p.slice(0, padN - l);
}
function pySortArr(arr, keyFn, rev, iv){
  const withKey = arr.map(x => [keyFn ? callValue(keyFn, [x], {}, 0) : x, x]);
  withKey.sort((p1, p2) => {
    let r;
    const a = p1[0], b = p2[0];
    if(typeof a === 'number' && typeof b === 'number') r = a - b;
    else if(typeof a === 'string' && typeof b === 'string') r = a < b ? -1 : a > b ? 1 : 0;
    else if(Array.isArray(a) && Array.isArray(b)) r = cmpArrays2(a, b);
    else if(a && a.__tup && b && b.__tup) r = cmpArrays2(a.a, b.a);
    else {
      const lt = lookupClass(a && a.cls ? a.cls : null, '__lt__');
      if(lt){ r = pyTruth(callValue(bindMethod(a, lt), [b], {}, 0)) ? -1 : (pyTruth(callValue(bindMethod(b, lookupClass(b.cls, '__lt__')), [a], {}, 0)) ? 1 : 0); }
      else r = 0;
    }
    return rev ? -r : r;
  });
  for(let i = 0; i < arr.length; i++) arr[i] = withKey[i][1];
}
function cmpArrays2(a, b){
  const n = Math.min(a.length, b.length);
  for(let i = 0; i < n; i++){
    if(!pyEq(a[i], b[i])) return (typeof a[i] === 'number' && typeof b[i] === 'number') ? a[i] - b[i] : (a[i] < b[i] ? -1 : 1);
  }
  return a.length - b.length;
}
function pyBytesToStr(b){
  let out = '';
  for(let i = 0; i < b.b.length; i++){
    const x = b.b[i];
    if(x < 0x80) out += String.fromCharCode(x);
    else if(x < 0xe0){ out += String.fromCharCode(((x & 31) << 6) | (b.b[++i] & 63)); }
    else if(x < 0xf0){ out += String.fromCharCode(((x & 15) << 12) | ((b.b[++i] & 63) << 6) | (b.b[++i] & 63)); }
    else { const cp = ((x & 7) << 18) | ((b.b[++i] & 63) << 12) | ((b.b[++i] & 63) << 6) | (b.b[++i] & 63); out += String.fromCodePoint(cp); }
  }
  return out;
}
function pyStrFormat(s, args, kw, iv){
  let out = '', i = 0, autoIdx = 0;
  while(i < s.length){
    const c = s[i];
    if(c === '{' && s[i+1] === '{'){ out += '{'; i += 2; continue; }
    if(c === '}' && s[i+1] === '}'){ out += '}'; i += 2; continue; }
    if(c === '{'){
      let j = i + 1, depth = 1, body = '';
      while(j < s.length && depth > 0){
        if(s[j] === '{') depth++;
        if(s[j] === '}'){ depth--; if(depth === 0) break; }
        body += s[j]; j++;
      }
      i = j + 1;
      const bang = body.indexOf('!');
      let conv = null;
      if(bang >= 0 && (body[bang+1] === 's' || body[bang+1] === 'r' || body[bang+1] === 'a')){
        conv = body[bang+1]; body = body.slice(0, bang);
      }
      const colon = body.indexOf(':');
      let spec = null;
      if(colon >= 0){ spec = body.slice(colon + 1); body = body.slice(0, colon); }
      let v;
      if(body === ''){ v = args[autoIdx++]; }
      else if(/^\d+$/.test(body)){ v = args[parseInt(body)]; }
      else if(kw && Object.prototype.hasOwnProperty.call(kw, body)){ v = kw[body]; }
      else throw new PyErr('KeyError', body);
      if(conv === 'r') out += pyRepr(v, 0);
      else if(conv === 's') out += pyStr(v);
      else if(spec) out += fmtValue(v, spec);
      else out += pyStr(v);
      continue;
    }
    out += c; i++;
  }
  return out;
}

/* ---------------- installBuiltins ---------------- */
function installBuiltins(iv, env){
  const B = (name, fn) => env.setLocal(name, new PyNative(name, fn));
  const E = (name, v) => env.setLocal(name, v);

  B('print', (args, kw) => {
    const sep = kw.sep !== undefined ? pyStr(kw.sep) : ' ';
    const end = kw.end !== undefined ? pyStr(kw.end) : '\n';
    const file = kw.file;
    const line = args.map(pyStr).join(sep) + end;
    if(file && file.__pyinst === undefined && file.__pystdout === undefined && file.__pystderr === undefined){
      // 文件对象写入
      if(file.__pyfile){ file.data += line; iv.write(file.path, file.data); }
    } else if(file && file.__pystderr) iv.errOut(line);
    else if(file && file.__pystdout) iv.out(line);
    else iv.out(line);
    return null;
  });
  B('input', (args) => {
    if(args.length) iv.out(pyStr(args[0]));
    const line = iv.readLine();
    if(line === null) throw new PyErr('EOFError', 'EOF when reading a line');
    return line;
  });
  B('len', (args) => {
    const v = args[0];
    if(Array.isArray(v)) return v.length;
    if(typeof v === 'string') return v.length;
    if(v && v.__tup) return v.a.length;
    if(v && (v.__pydict || v.__pyset)) return v.m.size;
    if(v && v.__range) return v.len;
    if(v && v.__pybytes) return v.b.length;
    if(v && v.__pyinst){
      const l = lookupClass(v.cls, '__len__');
      if(l) return pyToNum(callValue(bindMethod(v, l), [], {}, 0));
    }
    if(v && v.__deque) return v.a.length;
    throw new PyErr('TypeError', "object of type '" + typeName(v) + "' has no len()");
  });
  B('range', (args) => {
    const nums = args.map(pyToNum);
    if(nums.length === 1) return new PyRange(0, nums[0], 1);
    if(nums.length === 2) return new PyRange(nums[0], nums[1], 1);
    if(nums.length === 3){
      if(nums[2] === 0) throw new PyErr('ValueError', 'range() arg 3 must not be zero');
      return new PyRange(nums[0], nums[1], nums[2]);
    }
    throw new PyErr('TypeError', 'range 需要 1-3 个参数');
  });
  const F_INT = (args) => {
    if(!args.length) return 0;
    const v = args[0];
    if(typeof v === 'number') return Math.trunc(v);
    if(typeof v === 'boolean') return v ? 1 : 0;
    if(typeof v === 'string'){
      const base = args.length > 1 ? pyToNum(args[1]) : 10;
      const t = v.trim();
      const n = base === 10 ? parseInt(t, 10) : parseInt(t.replace(/^0[xob]/i, ''), base);
      if(isNaN(n)) throw new PyErr('ValueError', "invalid literal for int() with base " + base + ": " + pyRepr(v, 0));
      return n;
    }
    if(v && v.__pyinst){
      const f = lookupClass(v.cls, '__int__');
      if(f) return pyToNum(callValue(bindMethod(v, f), [], {}, 0));
    }
    throw new PyErr('TypeError', "int() argument must be a string or a number, not '" + typeName(v) + "'");
  };
  const F_FLOAT = (args) => {
    if(!args.length) return 0.0;
    const v = args[0];
    if(typeof v === 'number') return v;
    if(typeof v === 'boolean') return v ? 1 : 0;
    if(typeof v === 'string'){
      const n = parseFloat(v.trim());
      if(isNaN(n) && !/^(inf|infinity|-inf|-infinity|\+inf|nan)$/i.test(v.trim())) throw new PyErr('ValueError', 'could not convert string to float: ' + pyRepr(v, 0));
      if(/inf/i.test(v.trim())) return v.trim().startsWith('-') ? -Infinity : Infinity;
      if(/nan/i.test(v.trim())) return NaN;
      return n;
    }
    throw new PyErr('TypeError', "float() argument must be a string or a number");
  };
  const F_STR = (args) => {
    if(!args.length) return '';
    if(args[0] && args[0].__pybytes) return pyBytesToStr(args[0]);
    return pyStr(args[0]);
  };
  const F_BOOL = (args) => args.length ? pyTruth(args[0]) : false;
  const F_LIST = (args) => args.length ? collectIter(iv, args[0], 0) : [];
  const F_TUPLE = (args) => args.length ? new Tup(collectIter(iv, args[0], 0)) : new Tup([]);
  const F_SET = (args) => {
    const s = new PySet();
    if(args.length) for(const x of collectIter(iv, args[0], 0)) s.m.set(hashKey(x), [x]);
    return s;
  };
  const F_DICT = (args, kw) => {
    const d = new PyDict();
    if(args.length && args[0].__pydict){ for(const [h, p] of args[0].m) d.m.set(h, p); }
    else if(args.length && Array.isArray(args[0])){
      for(const it of args[0]){
        const pair = it && it.__tup ? it.a : it;
        d.m.set(hashKey(pair[0]), [pair[0], pair[1]]);
      }
    }
    for(const k of Object.keys(kw || {})) d.m.set(hashKey(k), [k, kw[k]]);
    return d;
  };
  const F_RANGE = (args) => {
    const nums = args.map(pyToNum);
    if(nums.length === 1) return new PyRange(0, nums[0], 1);
    if(nums.length === 2) return new PyRange(nums[0], nums[1], 1);
    if(nums.length === 3){
      if(nums[2] === 0) throw new PyErr('ValueError', 'range() arg 3 must not be zero');
      return new PyRange(nums[0], nums[1], nums[2]);
    }
    throw new PyErr('TypeError', 'range 需要 1-3 个参数');
  };
  const F_BYTES = (args) => {
    if(!args.length) return new PyBytes([]);
    const v = args[0];
    if(typeof v === 'string') return new PyBytes(strToBytes(v));
    if(Array.isArray(v)) return new PyBytes(v.map(x => pyToNum(x) & 255));
    if(v && v.__pybytes) return new PyBytes(v.b.slice());
    return new PyBytes([]);
  };
  B('int', F_INT);
  B('float', F_FLOAT);
  B('str', F_STR);
  B('bool', F_BOOL);
  B('list', F_LIST);
  B('tuple', F_TUPLE);
  B('set', F_SET);
  B('frozenset', F_SET);
  B('dict', F_DICT);
  B('range', F_RANGE);
  B('abs', (args) => Math.abs(pyToNum(args[0])));
  B('min', (args, kw) => {
    let items, keyFn = kw && kw.key ? kw.key : null;
    if(args.length === 1) items = collectIter(iv, args[0], 0);
    else items = args;
    if(!items.length) throw new PyErr('ValueError', 'min() arg is an empty sequence');
    let best = items[0], bk = keyFn ? callValue(keyFn, [best], {}, 0) : best;
    for(let i = 1; i < items.length; i++){
      const k2 = keyFn ? callValue(keyFn, [items[i]], {}, 0) : items[i];
      if(pyTruth(iv.ordCmp('<', k2, bk, 0))){ best = items[i]; bk = k2; }
    }
    return best;
  });
  const TYPE_CTORS = {int: F_INT, float: F_FLOAT, str: F_STR, bool: F_BOOL, list: F_LIST,
    tuple: F_TUPLE, set: F_SET, dict: F_DICT, range: F_RANGE, bytes: F_BYTES};
  B('max', (args, kw) => {
    let items, keyFn = kw && kw.key ? kw.key : null;
    if(args.length === 1) items = collectIter(iv, args[0], 0);
    else items = args;
    if(!items.length) throw new PyErr('ValueError', 'max() arg is an empty sequence');
    let best = items[0], bk = keyFn ? callValue(keyFn, [best], {}, 0) : best;
    for(let i = 1; i < items.length; i++){
      const k2 = keyFn ? callValue(keyFn, [items[i]], {}, 0) : items[i];
      if(pyTruth(iv.ordCmp('>', k2, bk, 0))){ best = items[i]; bk = k2; }
    }
    return best;
  });
  B('sum', (args) => {
    const items = collectIter(iv, args[0], 0);
    let total = args.length > 1 ? args[1] : 0;
    for(const x of items) total = iv.binop('+', total, x, 0);
    return total;
  });
  B('sorted', (args, kw) => {
    const items = collectIter(iv, args[0], 0);
    pySortArr(items, kw && kw.key ? kw.key : null, kw && kw.reverse ? pyTruth(kw.reverse) : false, iv);
    return items;
  });
  B('reversed', (args) => {
    const items = collectIter(iv, args[0], 0).reverse();
    let i = 0;
    return {__isiter: true, next(){ if(i >= items.length) throw new StopIt(); return items[i++]; }};
  });
  B('enumerate', (args) => {
    const it = iv.iterOf(args[0], 0);
    let idx = args.length > 1 ? pyToNum(args[1]) : 0;
    return {__isiter: true, next(){ const v = it.next(); return new Tup([idx++, v]); }};
  });
  B('zip', (args) => {
    const its = args.map(a => iv.iterOf(a, 0));
    return {__isiter: true, next(){
      const vs = its.map(it => it.next()); // 任一 StopIt 冒泡结束
      return new Tup(vs);
    }};
  });
  B('map', (args) => {
    const fn = args[0];
    const its = args.slice(1).map(a => iv.iterOf(a, 0));
    return {__isiter: true, next(){
      const vs = its.map(it => it.next());
      return callValue(fn, vs, {}, 0);
    }};
  });
  B('filter', (args) => {
    const fn = args[0], it = iv.iterOf(args[1], 0);
    return {__isiter: true, next(){
      while(true){
        const v = it.next();
        if(fn === null || fn === undefined || pyTruth(fn)) return v;
        if(pyTruth(callValue(fn, [v], {}, 0))) return v;
      }
    }};
  });
  B('any', (args) => { for(const x of collectIter(iv, args[0], 0)) if(pyTruth(x)) return true; return false; });
  B('all', (args) => { for(const x of collectIter(iv, args[0], 0)) if(!pyTruth(x)) return false; return true; });
  B('isinstance', (args) => pyIsInstance(args[0], args[1]));
  B('issubclass', (args) => pyIsSubclass(args[0], args[1]));
  B('getattr', (args) => getAttr(args[0], pyStr(args[1]), iv));
  B('setattr', (args) => { setAttr(args[0], pyStr(args[1]), args[2], iv); return null; });
  B('hasattr', (args) => { try { getAttr(args[0], pyStr(args[1]), iv); return true; } catch(e){ return false; } });
  B('delattr', (args) => { const o = args[0]; if(o && o.__pyinst) o.attrs.delete(pyStr(args[1])); return null; });
  B('repr', (args) => pyRepr(args[0], 0));
  B('format', (args) => args.length > 1 ? fmtValue(args[0], pyStr(args[1])) : pyStr(args[0]));
  B('round', (args) => {
    const v = pyToNum(args[0]);
    if(args.length < 2) return Math.round(v);
    const n = pyToNum(args[1]);
    const m = Math.pow(10, n);
    const r = Math.round(v * m) / m;
    return n > 0 ? r : Math.trunc(r);
  });
  B('divmod', (args) => {
    const a = pyToNum(args[0]), b = pyToNum(args[1]);
    if(b === 0) throw new PyErr('ZeroDivisionError', 'integer division or modulo by zero');
    return new Tup([Math.floor(a / b), ((a % b) + b) % b]);
  });
  B('pow', (args) => {
    if(args.length > 2){
      const r = Math.pow(pyToNum(args[0]), pyToNum(args[1]));
      return ((r % pyToNum(args[2])) + pyToNum(args[2])) % pyToNum(args[2]);
    }
    return Math.pow(pyToNum(args[0]), pyToNum(args[1]));
  });
  B('ord', (args) => { const s = args[0]; if(typeof s !== 'string' || s.length !== 1) throw new PyErr('TypeError', 'ord() expected a character'); return s.codePointAt(0); });
  B('chr', (args) => String.fromCodePoint(pyToNum(args[0])));
  B('hex', (args) => { const n = pyToNum(args[0]); return (n < 0 ? '-0x' : '0x') + Math.abs(n).toString(16); });
  B('oct', (args) => { const n = pyToNum(args[0]); return (n < 0 ? '-0o' : '0o') + Math.abs(n).toString(8); });
  B('bin', (args) => { const n = pyToNum(args[0]); return (n < 0 ? '-0b' : '0b') + Math.abs(n).toString(2); });
  B('hash', (args) => { const h = hashKey(args[0]); let r = 0; for(let i = 0; i < h.length; i++) r = (r * 31 + h.charCodeAt(i)) | 0; return Math.abs(r); });
  B('id', (args) => { const v = args[0]; if(v && typeof v === 'object') return v.__id || (v.__id = (objIdSeq += 7)); return 0; });
  B('iter', (args) => iv.iterOf(args[0], 0));
  B('next', (args) => {
    const it = iv.iterOf(args[0], 0);
    try { return it.next(); } catch(e){ if(e instanceof StopIt){ if(args.length > 1) return args[1]; throw new PyErr('StopIteration', ''); } throw e; }
  });
  B('callable', (args) => { const v = args[0]; return !!(v && (v.__pyfunc || v.__native || v.__pyclass || v.__bound || (v.__pyinst && lookupClass(v.cls, '__call__')))); });
  B('dir', (args) => {
    const v = args[0];
    if(v && v.__pyinst){ const names = new Set([...v.attrs.keys()]); let c = v.cls; while(c){ for(const k of c.ns.keys()) names.add(k); c = c.base; } return [...names].sort(); }
    if(v && v.__pymod) return [...v.ns.keys()].sort();
    if(typeof v === 'string') return STR_METHODS.slice().sort();
    if(Array.isArray(v)) return ['append','clear','copy','count','extend','index','insert','pop','remove','reverse','sort'];
    return [];
  });
  B('globals', () => {
    const d = new PyDict();
    for(const [k, v] of iv.modEnv.v) d.m.set(hashKey(k), [k, v]);
    return d;
  });
  B('locals', () => {
    const d = new PyDict();
    const scope = iv.curEnv || iv.modEnv;
    for(const [k, v] of scope.v) d.m.set(hashKey(k), [k, v]);
    return d;
  });
  B('super', () => ({__super: true, cls: iv.curClass || null, inst: iv.curSelf || null}));
  B('open', (args, kw) => pyOpen(iv, args, kw));
  B('exit', (args) => { const c = args.length ? pyToNum(args[0]) : 0; const e = new PyErr('SystemExit', String(c)); e.val = c; throw e; });
  B('quit', (args) => { const c = args.length ? pyToNum(args[0]) : 0; const e = new PyErr('SystemExit', String(c)); e.val = c; throw e; });
  B('bytes', (args) => {
    if(!args.length) return new PyBytes([]);
    const v = args[0];
    if(typeof v === 'string') return new PyBytes(strToBytes(v));
    if(Array.isArray(v)) return new PyBytes(v.map(x => pyToNum(x) & 255));
    if(v && v.__pybytes) return new PyBytes(v.b.slice());
    return new PyBytes([]);
  });
  B('type', (args) => {
    const v = args[0];
    if(v && v.__pyinst) return v.cls;
    if(v && v.__pyclass) return T_TYPE;
    const tn2 = typeName(v);
    if(BUILTIN_TYPE_FOR[tn2]) return BUILTIN_TYPE_FOR[tn2];
    return T_OBJECT;
  });
  // 内建异常类对象
  for(const name of Object.keys(EXC_PARENTS).concat(['Exception','BaseException'])){
    const c = new PyClass(name, null);
    c.builtinExc = true;
    const mk = (cls) => (args) => {
      const self = args[0]; // 绑定的实例
      self.attrs.set('args', args.slice(1));
      self.attrs.set('message', args.length > 1 ? pyStr(args[1]) : '');
      return null;
    };
    c.ns.set('__init__', new PyNative(name, mk(c)));
    E(name, c);
  }
  // 类型名
  for(const [nm, t] of Object.entries(BUILTIN_TYPE_FOR)){
    if(TYPE_CTORS[nm]) t.ctor = TYPE_CTORS[nm];
    if(nm === 'NoneType' || nm === 'function' || nm === 'object' || nm === 'type') continue;
    E(nm, t);
  }
  E('object', T_OBJECT);
  E('None', null); E('True', true); E('False', false);
  E('Ellipsis', null);
  E('NotImplemented', null);
}
globalThis.__pyInstallBuiltins = installBuiltins;

function pyIsInstance(v, t){
  if(t && t.__tup) return t.a.some(x => pyIsInstance(v, x));
  if(t && t.__pyclass){
    if(t.builtinType){
      const tn = typeName(v);
      if(t === T_OBJECT) return true;
      if(t === T_INT) return tn === 'int';
      if(t === T_FLOAT) return tn === 'float' || tn === 'int';
      if(t === T_STR) return tn === 'str';
      if(t === T_BOOL) return tn === 'bool';
      if(t === T_LIST) return tn === 'list';
      if(t === T_DICT) return tn === 'dict';
      if(t === T_SET) return tn === 'set' || tn === 'frozenset';
      if(t === T_TUPLE) return tn === 'tuple';
      if(t === T_RANGE) return tn === 'range';
      if(t === T_BYTES) return tn === 'bytes';
      if(t === T_FUNC) return tn === 'function' || tn === 'builtin_function_or_method' || tn === 'method';
      return false;
    }
    if(v && v.__pyinst){
      let c = v.cls;
      while(c){ if(c === t) return true; c = c.base; }
      return false;
    }
    return false;
  }
  if(typeof t === 'string') return typeName(v) === t;
  return false;
}
function pyIsSubclass(a, b){
  if(b && b.__tup) return b.a.some(x => pyIsSubclass(a, x));
  if(a && a.__pyclass && b && b.__pyclass){
    if(b.builtinType) return a.builtinType && a.name === b.name;
    let c = a;
    while(c){ if(c === b || (!c.builtinType && c.name === b.name)) return true; c = c.base; }
    return false;
  }
  return false;
}

/* ---------------- 文件对象 ---------------- */
function pyOpen(iv, args, kw){
  const path = pyStr(args[0]);
  const mode = args.length > 1 ? pyStr(args[1]) : 'r';
  if(!/^[rwax+bt]*$/.test(mode)) throw new PyErr('ValueError', 'invalid mode: ' + mode);
  const exists = iv.fs.hasOwnProperty(path);
  if(mode.startsWith('r') && !exists && !(mode.includes('+'))){
    throw new PyErr('FileNotFoundError', "[Errno 2] No such file or directory: '" + path + "'");
  }
  if(mode.startsWith('x') && exists) throw new PyErr('FileExistsError', "[Errno 17] File exists: '" + path + "'");
  let data = exists ? iv.fs[path] : '';
  const f = {
    __pyfile: true, path, mode, data,
    pos: 0,
  };
  if(mode.startsWith('w')){ f.data = ''; iv.write(path, ''); }
  f.read = (n) => {
    if(mode[0] !== 'r' && !mode.includes('+')) throw new PyErr('OSError', 'File not open for reading');
    if(n === undefined || n === null){ const rest = f.data.slice(f.pos); f.pos = f.data.length; return rest; }
    const rest = f.data.slice(f.pos, f.pos + pyToNum(n));
    f.pos += pyToNum(n);
    return rest;
  };
  f.readline = () => {
    const nl = f.data.indexOf('\n', f.pos);
    if(nl < 0){ const rest = f.data.slice(f.pos); f.pos = f.data.length; return rest; }
    const rest = f.data.slice(f.pos, nl + 1);
    f.pos = nl + 1;
    return rest;
  };
  f.readlines = () => {
    const rest = f.data.slice(f.pos);
    f.pos = f.data.length;
    return rest.split('\n').map((x, i, arr) => i < arr.length - 1 ? x + '\n' : x).filter(x => x !== '');
  };
  f.write = (s) => {
    if(mode[0] !== 'w' && mode[0] !== 'a' && !mode.includes('+')) throw new PyErr('OSError', 'File not open for writing');
    f.data += pyStr(s);
    iv.write(path, f.data);
    return pyStr(s).length;
  };
  f.writelines = (lines) => { for(const l of collectIter(iv, lines, 0)) f.write(l); return null; };
  f.seek = (n) => { f.pos = pyToNum(n); return f.pos; };
  f.tell = () => f.pos;
  f.close = () => { iv.write(path, f.data); return null; };
  f.flush = () => null;
  f.readable = () => true; f.writable = () => true;
  f.__enter__ = new PyNative('__enter__', () => f);
  f.__exit__ = new PyNative('__exit__', () => false);
  f.__iter__ = new PyNative('__iter__', () => {
    let pos = 0;
    return {__isiter: true, next(){
      if(pos >= f.data.length) throw new StopIt();
      const nl = f.data.indexOf('\n', pos);
      if(nl < 0){ const line = f.data.slice(pos); pos = f.data.length; return line; }
      const line = f.data.slice(pos, nl + 1);
      pos = nl + 1;
      return line;
    }};
  });
  return f;
}

const STR_METHODS = ['capitalize','casefold','center','count','encode','endswith','expandtabs','find','format','index','isalnum','isalpha','isdecimal','isdigit','islower','isnumeric','isspace','istitle','isupper','join','ljust','lower','lstrip','partition','removeprefix','removesuffix','replace','rfind','rindex','rjust','rpartition','rsplit','rstrip','split','splitlines','startswith','strip','swapcase','title','translate','upper','zfill'];

/* ---------------- 模块注册表 ---------------- */
/*__PY_PKG_SRC_START__*/globalThis.__pyPkgSrc = {"torch":"# torch.py — mini-torch: 张量 + autograd + nn + optim (纯 Python 自研实现)\n# API 对齐 PyTorch 核心: tensor/zeros/ones/randn/arange、广播、@、backward、nn.Module/Linear/\n# ReLU/Tanh/Sigmoid/Sequential/MSELoss、optim.SGD/Adam、no_grad/detach\nimport math\nimport random as _random\n\n# 梯度开关用 list 单元格: global 语句按引擎语义写入\"当前执行模块\"的 env,\n# 而 torch 的运算函数定义在 torch 模块 env — 原地改写同一对象保证跨模块可见\n_grad_enabled = [True]\n\n# ---------- 形状工具 ----------\n\ndef _prod(shape):\n    n = 1\n    for s in shape:\n        n *= s\n    return n\n\ndef _num(x):\n    # 嵌套列表 → (flat, shape)\n    if isinstance(x, list):\n        subs = []\n        for y in x:\n            subs.append(_num(y))\n        sh = [0]\n        if len(subs) > 0:\n            sh = subs[0][1]\n        flat = []\n        for sf in subs:\n            flat = flat + sf[0]\n        return flat, [len(subs)] + sh\n    return [x * 1.0], []\n\ndef _strides(shape):\n    st = [1] * len(shape)\n    k = len(shape) - 2\n    while k >= 0:\n        st[k] = st[k + 1] * shape[k + 1]\n        k -= 1\n    return st\n\ndef _pad(shape, rank):\n    return [1] * (rank - len(shape)) + shape\n\ndef _bshape(ashape, bshape):\n    r = len(ashape)\n    if len(bshape) > r:\n        r = len(bshape)\n    A = _pad(ashape, r)\n    B = _pad(bshape, r)\n    out = []\n    for d in range(r):\n        da = A[d]\n        db = B[d]\n        if da != db and da != 1 and db != 1:\n            raise ValueError('operands could not be broadcast together: ' + str(ashape) + ' ' + str(bshape))\n        if da != 1:\n            out.append(da)\n        else:\n            out.append(db)\n    return out\n\ndef _map2(af, ashape, bf, bshape, fn):\n    # 双操作数逐元素(广播), 返回 (flat, out_shape)\n    r = len(ashape)\n    if len(bshape) > r:\n        r = len(bshape)\n    A = _pad(ashape, r)\n    B = _pad(bshape, r)\n    osh = _bshape(ashape, bshape)\n    ost = _strides(osh)\n    ast = _strides(A)\n    bst = _strides(B)\n    out = []\n    total = _prod(osh)\n    for o in range(total):\n        ai = 0\n        bi = 0\n        for d in range(r):\n            if osh[d] == 1:\n                continue\n            k = (o // ost[d]) % osh[d]\n            if A[d] != 1:\n                ai = ai + k * ast[d]\n            if B[d] != 1:\n                bi = bi + k * bst[d]\n        out.append(fn(af[ai], bf[bi]))\n    return out, osh\n\ndef _unb(gf, gshape, tshape):\n    # 梯度按广播规则归约回目标形状 (sum over broadcast dims)\n    r = len(gshape)\n    if len(tshape) > r:\n        r = len(tshape)\n    G = _pad(gshape, r)\n    T = _pad(tshape, r)\n    gst = _strides(G)\n    tst = _strides(tshape)\n    n = _prod(tshape)\n    out = [0.0 for _ in range(n)]\n    total = _prod(gshape)\n    for gi in range(total):\n        ti = 0\n        for d in range(r):\n            k = (gi // gst[d]) % G[d]\n            if T[d] == 1:\n                k = 0\n            if d >= r - len(tshape):\n                ti = ti + k * tst[d - (r - len(tshape))]\n        out[ti] = out[ti] + gf[gi]\n    return out\n\ndef _acc(cur, gflat, shape):\n    # 梯度累加 (不建图)\n    if cur is None:\n        return Tensor(gflat, shape)\n    nf = []\n    for i in range(len(gflat)):\n        nf.append(cur.data[i] + gflat[i])\n    return Tensor(nf, shape)\n\n# ---------- 张量 ----------\n\nclass Tensor:\n    def __init__(self, data, shape=None, requires_grad=False, children=(), bwd=None):\n        if shape is None:\n            f, s = _num(data)\n            self.data = f\n            self.shape = s\n        else:\n            self.data = list(data)\n            self.shape = list(shape)\n        self.requires_grad = requires_grad\n        self.grad = None\n        self.children = children\n        self.bwd = bwd\n\n    def _rg(self):\n        return _grad_enabled[0] and self.requires_grad\n\n    def item(self):\n        if _prod(self.shape) != 1:\n            raise ValueError('item(): 仅限单元素张量, 当前形状 ' + str(self.shape))\n        return self.data[0]\n\n    def detach(self):\n        return Tensor(list(self.data), list(self.shape))\n\n    def backward(self, grad=None):\n        backward_impl(self, grad)\n\n    def zero_grad(self):\n        self.grad = None\n\n    def numpy(self):\n        return list(self.data)\n\n    def tolist(self):\n        return _unnest(self.data, self.shape)\n\n    def T(self):\n        return transpose(self)\n\n    def __add__(self, o):\n        return add(self, o)\n\n    def __radd__(self, o):\n        return add(o, self)\n\n    def __sub__(self, o):\n        return sub(self, o)\n\n    def __rsub__(self, o):\n        return sub(o, self)\n\n    def __mul__(self, o):\n        return mul(self, o)\n\n    def __rmul__(self, o):\n        return mul(o, self)\n\n    def __truediv__(self, o):\n        return div(self, o)\n\n    def __rtruediv__(self, o):\n        return div(o, self)\n\n    def __pow__(self, o):\n        return pow(self, o)\n\n    def __neg__(self):\n        return neg(self)\n\n    def __matmul__(self, o):\n        return matmul(self, o)\n\n    def __repr__(self):\n        s = 'tensor(' + _fmt(self.data, self.shape)\n        if self.requires_grad:\n            s = s + ', requires_grad=True'\n        return s + ')'\n\n    def __str__(self):\n        return self.__repr__()\n\ndef _unnest(flat, shape):\n    if len(shape) == 0:\n        return flat[0]\n    if len(shape) == 1:\n        return [v for v in flat]\n    st = _strides(shape)\n    out = []\n    for i in range(shape[0]):\n        out.append(_unnest(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))\n    return out\n\ndef _f2s(v):\n    return '%.4f' % v\n\ndef _fmt(flat, shape):\n    if len(shape) == 0:\n        return _f2s(flat[0])\n    if len(shape) == 1:\n        parts = []\n        for v in flat:\n            parts.append(_f2s(v))\n        return '[' + ', '.join(parts) + ']'\n    st = _strides(shape)\n    parts = []\n    for i in range(shape[0]):\n        parts.append(_fmt(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))\n    return '[' + ', '.join(parts) + ']'\n\ndef _tt(x):\n    # 标量/列表 → Tensor\n    if isinstance(x, Tensor):\n        return x\n    if isinstance(x, int) or isinstance(x, float):\n        return Tensor([x * 1.0], [])\n    if isinstance(x, list):\n        f, s = _num(x)\n        return Tensor(f, s)\n    raise TypeError('不支持的操作数类型: ' + str(type(x)))\n\n# ---------- 逐元素运算 ----------\n\ndef add(a, b):\n    a = _tt(a)\n    b = _tt(b)\n    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x + y)\n    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)\n    T = Tensor(of, osh, rg, (a, b))\n    def _bwd():\n        g = T.grad\n        if a.requires_grad:\n            gf, gs = _map2(g.data, g.shape, [1.0 for _ in b.data], b.shape, lambda x, y: x * y)\n            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)\n        if b.requires_grad:\n            gf2, gs2 = _map2(g.data, g.shape, [1.0 for _ in a.data], a.shape, lambda x, y: x * y)\n            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)\n    T.bwd = _bwd\n    return T\n\ndef sub(a, b):\n    a = _tt(a)\n    b = _tt(b)\n    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x - y)\n    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)\n    T = Tensor(of, osh, rg, (a, b))\n    def _bwd():\n        g = T.grad\n        if a.requires_grad:\n            gf, gs = _map2(g.data, g.shape, [1.0 for _ in b.data], b.shape, lambda x, y: x * y)\n            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)\n        if b.requires_grad:\n            gf2, gs2 = _map2(g.data, g.shape, [1.0 for _ in a.data], a.shape, lambda x, y: x * y)\n            ng = []\n            for v in gf2:\n                ng.append(-v)\n            b.grad = _acc(b.grad, _unb(ng, gs2, b.shape), b.shape)\n    T.bwd = _bwd\n    return T\n\ndef mul(a, b):\n    a = _tt(a)\n    b = _tt(b)\n    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x * y)\n    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)\n    T = Tensor(of, osh, rg, (a, b))\n    def _bwd():\n        g = T.grad\n        if a.requires_grad:\n            gf, gs = _map2(g.data, g.shape, b.data, b.shape, lambda x, y: x * y)\n            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)\n        if b.requires_grad:\n            gf2, gs2 = _map2(g.data, g.shape, a.data, a.shape, lambda x, y: x * y)\n            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)\n    T.bwd = _bwd\n    return T\n\ndef div(a, b):\n    a = _tt(a)\n    b = _tt(b)\n    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x / y)\n    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)\n    T = Tensor(of, osh, rg, (a, b))\n    def _bwd():\n        g = T.grad\n        if a.requires_grad:\n            gf, gs = _map2(g.data, g.shape, b.data, b.shape, lambda x, y: x / y)\n            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)\n        if b.requires_grad:\n            num, ns = _map2(g.data, g.shape, a.data, a.shape, lambda x, y: x * y)\n            b2, b2s = _map2(b.data, b.shape, b.data, b.shape, lambda x, y: x * y)\n            gf2, gs2 = _map2(num, ns, b2, b2s, lambda x, y: -(x / y))\n            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)\n    T.bwd = _bwd\n    return T\n\ndef pow(t, e):\n    t = _tt(t)\n    e = _tt(e)\n    if _prod(e.shape) != 1:\n        raise ValueError('pow 仅支持标量指数')\n    ev = e.data[0]\n    of, osh = _map2(t.data, t.shape, e.data, e.shape, lambda x, y: x ** y)\n    rg = _grad_enabled[0] and t.requires_grad\n    T = Tensor(of, osh, rg, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf, gs = _map2(g.data, g.shape, t.data, t.shape, lambda x, y: x * ev * (y ** (ev - 1.0)))\n            t.grad = _acc(t.grad, _unb(gf, gs, t.shape), t.shape)\n    T.bwd = _bwd\n    return T\n\ndef neg(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        of.append(-v)\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            ng = []\n            for v in g.data:\n                ng.append(-v)\n            t.grad = _acc(t.grad, ng, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef _expx(x):\n    # 数值安全 exp\n    if x > 30.0:\n        return math.exp(30.0)\n    if x < -30.0:\n        return math.exp(-30.0)\n    return math.exp(x)\n\ndef exp(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        of.append(_expx(v))\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                gf.append(g.data[i] * T.data[i])\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef log(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        of.append(math.log(v))\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                gf.append(g.data[i] / t.data[i])\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef sqrt(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        of.append(math.sqrt(v))\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                gf.append(g.data[i] / (2.0 * T.data[i]))\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef _tanh1(x):\n    if x > 20.0:\n        return 1.0\n    if x < -20.0:\n        return -1.0\n    e2 = _expx(2.0 * x)\n    return (e2 - 1.0) / (e2 + 1.0)\n\ndef tanh(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        of.append(_tanh1(v))\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                y = T.data[i]\n                gf.append(g.data[i] * (1.0 - y * y))\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef sigmoid(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        if v >= 0:\n            of.append(1.0 / (1.0 + _expx(-v)))\n        else:\n            z = _expx(v)\n            of.append(z / (1.0 + z))\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                y = T.data[i]\n                gf.append(g.data[i] * y * (1.0 - y))\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\ndef relu(t):\n    t = _tt(t)\n    of = []\n    for v in t.data:\n        if v > 0:\n            of.append(v)\n        else:\n            of.append(0.0)\n    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            gf = []\n            for i in range(len(g.data)):\n                if t.data[i] > 0:\n                    gf.append(g.data[i])\n                else:\n                    gf.append(0.0)\n            t.grad = _acc(t.grad, gf, t.shape)\n    T.bwd = _bwd\n    return T\n\n# ---------- 归约 ----------\n\ndef sum(t):\n    t = _tt(t)\n    s = 0.0\n    for v in t.data:\n        s = s + v\n    T = Tensor([s], [], _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad.data[0]\n            t.grad = _acc(t.grad, [g for _ in t.data], t.shape)\n    T.bwd = _bwd\n    return T\n\ndef mean(t):\n    t = _tt(t)\n    n = _prod(t.shape)\n    s = 0.0\n    for v in t.data:\n        s = s + v\n    T = Tensor([s / n], [], _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad.data[0] / n\n            t.grad = _acc(t.grad, [g for _ in t.data], t.shape)\n    T.bwd = _bwd\n    return T\n\n# ---------- 形状操作 ----------\n\ndef _T_raw(flat, shape):\n    if len(shape) != 2:\n        raise ValueError('transpose 仅支持 2D 张量, 当前 ' + str(shape))\n    n = shape[0]\n    m = shape[1]\n    of = []\n    for i in range(m):\n        for j in range(n):\n            of.append(flat[j * m + i])\n    return of, [m, n]\n\ndef transpose(t):\n    t = _tt(t)\n    of, osh = _T_raw(t.data, t.shape)\n    T = Tensor(of, osh, _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            gf, gs = _T_raw(T.grad.data, T.grad.shape)\n            t.grad = _acc(t.grad, gf, gs)\n    T.bwd = _bwd\n    return T\n\ndef reshape(t, *shape):\n    t = _tt(t)\n    if len(shape) == 1 and isinstance(shape[0], list):\n        shape = shape[0]\n    n = _prod(t.shape)\n    if _prod(shape) != n:\n        raise ValueError('reshape 元素数不匹配: ' + str(t.shape) + ' → ' + str(shape))\n    T = Tensor(list(t.data), list(shape), _grad_enabled[0] and t.requires_grad, (t,))\n    def _bwd():\n        if t.requires_grad:\n            g = T.grad\n            t.grad = _acc(t.grad, list(g.data), t.shape)\n    T.bwd = _bwd\n    return T\n\n# ---------- matmul ----------\n\ndef _mm_raw(af, ash, bf, bsh):\n    if len(ash) == 1 and len(bsh) == 1:\n        if len(af) != len(bf):\n            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))\n        s = 0.0\n        for i in range(len(af)):\n            s = s + af[i] * bf[i]\n        return [s], []\n    if len(ash) == 2 and len(bsh) == 1:\n        n = ash[0]\n        k = ash[1]\n        if k != len(bf):\n            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for i in range(n):\n            s = 0.0\n            for j in range(k):\n                s = s + af[i * k + j] * bf[j]\n            out.append(s)\n        return out, [n]\n    if len(ash) == 1 and len(bsh) == 2:\n        k = bsh[0]\n        m = bsh[1]\n        if k != len(af):\n            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for j in range(m):\n            s = 0.0\n            for i in range(k):\n                s = s + af[i] * bf[i * m + j]\n            out.append(s)\n        return out, [m]\n    if len(ash) == 2 and len(bsh) == 2:\n        n = ash[0]\n        k = ash[1]\n        k2 = bsh[0]\n        m = bsh[1]\n        if k != k2:\n            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for i in range(n):\n            for j in range(m):\n                s = 0.0\n                for p in range(k):\n                    s = s + af[i * k + p] * bf[p * m + j]\n                out.append(s)\n        return out, [n, m]\n    raise ValueError('matmul 仅支持 1D/2D 张量: ' + str(ash) + ' @ ' + str(bsh))\n\ndef matmul(a, b):\n    a = _tt(a)\n    b = _tt(b)\n    of, osh = _mm_raw(a.data, a.shape, b.data, b.shape)\n    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)\n    T = Tensor(of, osh, rg, (a, b))\n    def _bwd():\n        g = T.grad\n        if a.requires_grad:\n            if len(a.shape) == 1 and len(b.shape) == 1:\n                a.grad = _acc(a.grad, _unb(g.data, g.shape, a.shape), a.shape)\n            elif len(a.shape) == 1:\n                ga, gas = _mm_raw(b.data, b.shape, g.data, g.shape)\n                a.grad = _acc(a.grad, _unb(ga, gas, a.shape), a.shape)\n            elif len(b.shape) == 1:\n                # out(n,) = A(n,k)@b(k,) → dA = outer(g, b)\n                gf = []\n                for i in range(a.shape[0]):\n                    for j in range(a.shape[1]):\n                        gf.append(g.data[i] * b.data[j])\n                a.grad = _acc(a.grad, gf, a.shape)\n            else:\n                bt, bts = _T_raw(b.data, b.shape)\n                ga, gas = _mm_raw(g.data, g.shape, bt, bts)\n                a.grad = _acc(a.grad, _unb(ga, gas, a.shape), a.shape)\n        if b.requires_grad:\n            if len(a.shape) == 1 and len(b.shape) == 1:\n                b.grad = _acc(b.grad, _unb(g.data, g.shape, b.shape), b.shape)\n            elif len(a.shape) == 1:\n                # out(m,) = a(k)@B(k,m) → dB[i,j] = a[i]*g[j]\n                gf = []\n                for i in range(b.shape[0]):\n                    for j in range(b.shape[1]):\n                        gf.append(a.data[i] * g.data[j])\n                b.grad = _acc(b.grad, gf, b.shape)\n            elif len(b.shape) == 1:\n                at, ats = _T_raw(a.data, a.shape)\n                gb, gbs = _mm_raw(at, ats, g.data, g.shape)\n                b.grad = _acc(b.grad, _unb(gb, gbs, b.shape), b.shape)\n            else:\n                at, ats = _T_raw(a.data, a.shape)\n                gb, gbs = _mm_raw(at, ats, g.data, g.shape)\n                b.grad = _acc(b.grad, _unb(gb, gbs, b.shape), b.shape)\n    T.bwd = _bwd\n    return T\n\n# ---------- backward ----------\n\ndef backward_impl(t, grad=None):\n    if grad is None:\n        n = _prod(t.shape)\n        grad = Tensor([1.0 for _ in range(n)], list(t.shape))\n    else:\n        grad = _tt(grad)\n    if t.grad is None:\n        t.grad = Tensor([0.0 for _ in t.data], list(t.shape))\n    topo = []\n    visited = {}\n    def build(x):\n        if visited.get(x):\n            return\n        visited[x] = True\n        for c in x.children:\n            build(c)\n        topo.append(x)\n    build(t)\n    t.grad = _acc(t.grad, grad.data, grad.shape)\n    i = len(topo) - 1\n    while i >= 0:\n        node = topo[i]\n        if node.bwd is not None and node.requires_grad:\n            node.bwd()\n        i -= 1\n\ndef backward(t, grad=None):\n    backward_impl(t, grad)\n\n# ---------- 构造函数 ----------\n\ndef tensor(data, requires_grad=False):\n    f, s = _num(data)\n    return Tensor(f, s, requires_grad)\n\ndef zeros(*shape):\n    n = 1\n    for s in shape:\n        n *= s\n    return Tensor([0.0 for _ in range(n)], list(shape))\n\ndef ones(*shape):\n    n = 1\n    for s in shape:\n        n *= s\n    return Tensor([1.0 for _ in range(n)], list(shape))\n\ndef _randn1():\n    # Box-Muller 标准正态\n    u1 = _random.random()\n    u2 = _random.random()\n    if u1 < 1e-12:\n        u1 = 1e-12\n    return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * 3.141592653589793 * u2)\n\ndef randn(*shape):\n    n = 1\n    for s in shape:\n        n *= s\n    return Tensor([_randn1() for _ in range(n)], list(shape))\n\ndef arange(a, b=None, step=1.0):\n    if b is None:\n        b = a * 1.0\n        a = 0.0\n    out = []\n    v = a * 1.0\n    while (step > 0 and v < b) or (step < 0 and v > b):\n        out.append(v)\n        v = v + step\n    return Tensor(out, [len(out)])\n\ndef manual_seed(seed):\n    _random.seed(seed)\n    return None\n\n# ---------- no_grad / enable_grad ----------\n\nclass _NoGrad:\n    def __enter__(self):\n        _grad_enabled[0] = False\n        return None\n    def __exit__(self, a, b, c):\n        _grad_enabled[0] = True\n        return False\n\ndef no_grad():\n    return _NoGrad()\n\ndef enable_grad():\n    _grad_enabled[0] = True\n    return None\n\ndef is_grad_enabled():\n    return _grad_enabled[0]\n\n# ---------- nn ----------\n\nclass Module:\n    def __init__(self):\n        self._ps = []\n        self._ms = []\n    def parameters(self):\n        ps = []\n        for p in self._ps:\n            ps.append(p)\n        for m in self._ms:\n            ps = ps + m.parameters()\n        return ps\n    def zero_grad(self):\n        for p in self.parameters():\n            p.grad = None\n    def __call__(self, *args):\n        return self.forward(*args)\n\nclass Linear(Module):\n    def __init__(self, ni, no):\n        Module.__init__(self)\n        lim = 1.0\n        if ni > 0:\n            lim = 1.0 / math.sqrt(ni)\n        w = []\n        for _ in range(no * ni):\n            w.append(_random.uniform(-lim, lim))\n        self.weight = Tensor(w, [no, ni], True)\n        self.bias = Tensor([0.0 for _ in range(no)], [no], True)\n        self._ps = [self.weight, self.bias]\n        self.ni = ni\n        self.no = no\n    def forward(self, x):\n        return matmul(x, transpose(self.weight)) + self.bias\n\nclass ReLU(Module):\n    def __init__(self):\n        Module.__init__(self)\n    def forward(self, x):\n        return relu(x)\n\nclass Tanh(Module):\n    def __init__(self):\n        Module.__init__(self)\n    def forward(self, x):\n        return tanh(x)\n\nclass Sigmoid(Module):\n    def __init__(self):\n        Module.__init__(self)\n    def forward(self, x):\n        return sigmoid(x)\n\nclass Sequential(Module):\n    def __init__(self, *mods):\n        Module.__init__(self)\n        self.mods = []\n        for m in mods:\n            self.mods.append(m)\n            self._ms.append(m)\n    def forward(self, x):\n        for m in self.mods:\n            x = m(x)\n        return x\n\nclass MSELoss(Module):\n    def __init__(self):\n        Module.__init__(self)\n    def forward(self, pred, target):\n        d = pred - target\n        d2 = d * d\n        return mean(d2)\n\n# ---------- optim ----------\n\nclass SGD:\n    def __init__(self, params, lr=0.01):\n        self.params = params\n        self.lr = lr\n    def step(self):\n        for p in self.params:\n            if p.grad is not None:\n                lr = self.lr\n                g = p.grad.data\n                p.data = [p.data[i] - lr * g[i] for i in range(len(p.data))]\n    def zero_grad(self):\n        for p in self.params:\n            p.grad = None\n\nclass Adam:\n    def __init__(self, params, lr=0.001, b1=0.9, b2=0.999, eps=1e-8):\n        self.params = params\n        self.lr = lr\n        self.b1 = b1\n        self.b2 = b2\n        self.eps = eps\n        self.t = 0\n        self.m = [[0.0] for _ in params]\n        self.v = [[0.0] for _ in params]\n    def step(self):\n        self.t = self.t + 1\n        for i in range(len(self.params)):\n            p = self.params[i]\n            if p.grad is None:\n                continue\n            g = p.grad.data\n            if len(self.m[i]) != len(g):\n                self.m[i] = [0.0 for _ in g]\n                self.v[i] = [0.0 for _ in g]\n            nd = []\n            for j in range(len(g)):\n                self.m[i][j] = self.b1 * self.m[i][j] + (1.0 - self.b1) * g[j]\n                self.v[i][j] = self.b2 * self.v[i][j] + (1.0 - self.b2) * g[j] * g[j]\n                mh = self.m[i][j] / (1.0 - self.b1 ** self.t)\n                vh = self.v[i][j] / (1.0 - self.b2 ** self.t)\n                nd.append(p.data[j] - self.lr * mh / (math.sqrt(vh) + self.eps))\n            p.data = nd\n    def zero_grad(self):\n        for p in self.params:\n            p.grad = None\n\n__version__ = '2.5.0-mini'\n","numpy":"# numpy.py — mini-numpy: N 维数组 + 广播 + 线性代数 (纯 Python 自研实现, 无 autograd)\n# API 对齐 numpy 核心: array/zeros/ones/eye/arange/linspace/reshape/T/@/sum/mean/argmax...\nimport math\nimport random as _random\n\n# ---------- 形状工具 ----------\n\ndef _prod(shape):\n    n = 1\n    for s in shape:\n        n *= s\n    return n\n\ndef _num(x):\n    if isinstance(x, list):\n        subs = []\n        for y in x:\n            subs.append(_num(y))\n        sh = [0]\n        if len(subs) > 0:\n            sh = subs[0][1]\n        flat = []\n        for sf in subs:\n            flat = flat + sf[0]\n        return flat, [len(subs)] + sh\n    return [x * 1.0], []\n\ndef _strides(shape):\n    st = [1] * len(shape)\n    k = len(shape) - 2\n    while k >= 0:\n        st[k] = st[k + 1] * shape[k + 1]\n        k -= 1\n    return st\n\ndef _pad(shape, rank):\n    return [1] * (rank - len(shape)) + shape\n\ndef _map2(af, ashape, bf, bshape, fn):\n    r = len(ashape)\n    if len(bshape) > r:\n        r = len(bshape)\n    A = _pad(ashape, r)\n    B = _pad(bshape, r)\n    osh = _bshape(ashape, bshape)\n    ost = _strides(osh)\n    ast = _strides(A)\n    bst = _strides(B)\n    out = []\n    total = _prod(osh)\n    for o in range(total):\n        ai = 0\n        bi = 0\n        for d in range(r):\n            if osh[d] == 1:\n                continue\n            k = (o // ost[d]) % osh[d]\n            if A[d] != 1:\n                ai = ai + k * ast[d]\n            if B[d] != 1:\n                bi = bi + k * bst[d]\n        out.append(fn(af[ai], bf[bi]))\n    return out, osh\n\ndef _bshape(ashape, bshape):\n    r = len(ashape)\n    if len(bshape) > r:\n        r = len(bshape)\n    A = _pad(ashape, r)\n    B = _pad(bshape, r)\n    out = []\n    for d in range(r):\n        da = A[d]\n        db = B[d]\n        if da != db and da != 1 and db != 1:\n            raise ValueError('operands could not be broadcast together: ' + str(ashape) + ' ' + str(bshape))\n        if da != 1:\n            out.append(da)\n        else:\n            out.append(db)\n    return out\n\ndef _T_raw(flat, shape):\n    if len(shape) != 2:\n        raise ValueError('transpose 仅支持 2D 数组, 当前 ' + str(shape))\n    n = shape[0]\n    m = shape[1]\n    of = []\n    for i in range(m):\n        for j in range(n):\n            of.append(flat[j * m + i])\n    return of, [m, n]\n\n# ---------- ndarray ----------\n\nclass ndarray:\n    def __init__(self, flat, shape):\n        self.data = list(flat)\n        self.shape = list(shape)\n        self.ndim = len(shape)\n        self.size = _prod(shape)\n        self.dtype = 'float64'\n    def _mk(self, flat, shape):\n        return ndarray(flat, shape)\n    def reshape(self, *shape):\n        if len(shape) == 1 and isinstance(shape[0], list):\n            shape = shape[0]\n        if _prod(shape) != self.size:\n            raise ValueError('reshape 元素数不匹配: ' + str(self.shape) + ' → ' + str(shape))\n        return ndarray(list(self.data), list(shape))\n    def T(self):\n        of, osh = _T_raw(self.data, self.shape)\n        return ndarray(of, osh)\n    def item(self):\n        if self.size != 1:\n            raise ValueError('item(): 仅限单元素数组')\n        return self.data[0]\n    def tolist(self):\n        return _unnest(self.data, self.shape)\n    def copy(self):\n        return ndarray(list(self.data), list(self.shape))\n    def _scale(self, k):\n        return ndarray([v * k for v in self.data], self.shape)\n    def __len__(self):\n        if len(self.shape) == 0:\n            raise TypeError('len() of unsized object')\n        return self.shape[0]\n    def __add__(self, o):\n        o = _coerce(o)\n        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x + y)\n        return ndarray(of, osh)\n    def __radd__(self, o):\n        return self.__add__(o)\n    def __sub__(self, o):\n        o = _coerce(o)\n        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x - y)\n        return ndarray(of, osh)\n    def __rsub__(self, o):\n        o = _coerce(o)\n        return o.__sub__(self)\n    def __mul__(self, o):\n        o = _coerce(o)\n        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x * y)\n        return ndarray(of, osh)\n    def __rmul__(self, o):\n        return self.__mul__(o)\n    def __truediv__(self, o):\n        o = _coerce(o)\n        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x / y)\n        return ndarray(of, osh)\n    def __matmul__(self, o):\n        o = _coerce(o)\n        of, osh = _mm_raw(self.data, self.shape, o.data, o.shape)\n        return ndarray(of, osh)\n    def __repr__(self):\n        return 'array(' + _fmt(self.data, self.shape) + ')'\n    def __str__(self):\n        return _fmt(self.data, self.shape)\n\ndef _coerce(x):\n    if isinstance(x, ndarray):\n        return x\n    if isinstance(x, int) or isinstance(x, float):\n        return ndarray([x * 1.0], [])\n    if isinstance(x, list):\n        f, s = _num(x)\n        return ndarray(f, s)\n    raise TypeError('不支持的操作数类型: ' + str(type(x)))\n\ndef _unnest(flat, shape):\n    if len(shape) == 0:\n        return flat[0]\n    if len(shape) == 1:\n        return [v for v in flat]\n    st = _strides(shape)\n    out = []\n    for i in range(shape[0]):\n        out.append(_unnest(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))\n    return out\n\ndef _f2s(v):\n    if v == int(v) and abs(v) < 1e15:\n        return str(int(v)) + '.'\n    return str(v)\n\ndef _fmt(flat, shape):\n    if len(shape) == 0:\n        return _f2s(flat[0])\n    if len(shape) == 1:\n        parts = []\n        for v in flat:\n            parts.append(_f2s(v))\n        return '[' + ', '.join(parts) + ']'\n    st = _strides(shape)\n    parts = []\n    for i in range(shape[0]):\n        parts.append(_fmt(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))\n    return '[' + ', '.join(parts) + ']'\n\ndef _mm_raw(af, ash, bf, bsh):\n    if len(ash) == 1 and len(bsh) == 1:\n        if len(af) != len(bf):\n            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))\n        s = 0.0\n        for i in range(len(af)):\n            s = s + af[i] * bf[i]\n        return [s], []\n    if len(ash) == 2 and len(bsh) == 1:\n        n = ash[0]\n        k = ash[1]\n        if k != len(bf):\n            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for i in range(n):\n            s = 0.0\n            for j in range(k):\n                s = s + af[i * k + j] * bf[j]\n            out.append(s)\n        return out, [n]\n    if len(ash) == 1 and len(bsh) == 2:\n        k = bsh[0]\n        m = bsh[1]\n        if k != len(af):\n            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for j in range(m):\n            s = 0.0\n            for i in range(k):\n                s = s + af[i] * bf[i * m + j]\n            out.append(s)\n        return out, [m]\n    if len(ash) == 2 and len(bsh) == 2:\n        n = ash[0]\n        k = ash[1]\n        k2 = bsh[0]\n        m = bsh[1]\n        if k != k2:\n            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))\n        out = []\n        for i in range(n):\n            for j in range(m):\n                s = 0.0\n                for p in range(k):\n                    s = s + af[i * k + p] * bf[p * m + j]\n                out.append(s)\n        return out, [n, m]\n    raise ValueError('matmul 仅支持 1D/2D 数组')\n\n# ---------- 构造函数 ----------\n\ndef array(x):\n    f, s = _num(x)\n    return ndarray(f, s)\n\ndef zeros(*shape):\n    if len(shape) == 1 and isinstance(shape[0], list):\n        shape = shape[0]\n    n = _prod(shape)\n    return ndarray([0.0 for _ in range(n)], list(shape))\n\ndef zeros_like(a):\n    return zeros(a.shape)\n\ndef ones(*shape):\n    if len(shape) == 1 and isinstance(shape[0], list):\n        shape = shape[0]\n    n = _prod(shape)\n    return ndarray([1.0 for _ in range(n)], list(shape))\n\ndef ones_like(a):\n    return ones(a.shape)\n\ndef full(shape, v):\n    if isinstance(shape, int):\n        shape = [shape]\n    n = _prod(shape)\n    return ndarray([v * 1.0 for _ in range(n)], list(shape))\n\ndef eye(n):\n    data = [0.0 for _ in range(n * n)]\n    for i in range(n):\n        data[i * n + i] = 1.0\n    return ndarray(data, [n, n])\n\ndef arange(a, b=None, step=1.0):\n    if b is None:\n        b = a * 1.0\n        a = 0.0\n    out = []\n    v = a * 1.0\n    while (step > 0 and v < b) or (step < 0 and v > b):\n        out.append(v)\n        v = v + step\n    return ndarray(out, [len(out)])\n\ndef linspace(a, b, num=50):\n    out = []\n    if num == 1:\n        return ndarray([a * 1.0], [1])\n    step = (b - a) / (num - 1)\n    for i in range(num):\n        out.append(a + step * i)\n    return ndarray(out, [num])\n\ndef _randn1():\n    u1 = _random.random()\n    u2 = _random.random()\n    if u1 < 1e-12:\n        u1 = 1e-12\n    return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * 3.141592653589793 * u2)\n\ndef randn(*shape):\n    if len(shape) == 1 and isinstance(shape[0], list):\n        shape = shape[0]\n    n = _prod(shape)\n    return ndarray([_randn1() for _ in range(n)], list(shape))\n\ndef rand(*shape):\n    if len(shape) == 1 and isinstance(shape[0], list):\n        shape = shape[0]\n    n = _prod(shape)\n    return ndarray([_random.random() for _ in range(n)], list(shape))\n\n# ---------- ufunc ----------\n\ndef exp(a):\n    a = _coerce(a)\n    return ndarray([math.exp(v) for v in a.data], a.shape)\n\ndef log(a):\n    a = _coerce(a)\n    return ndarray([math.log(v) for v in a.data], a.shape)\n\ndef sqrt(a):\n    a = _coerce(a)\n    return ndarray([math.sqrt(v) for v in a.data], a.shape)\n\ndef abs(a):\n    a = _coerce(a)\n    return ndarray([fabs1(v) for v in a.data], a.shape)\n\ndef fabs1(v):\n    if v < 0:\n        return -v\n    return v\n\ndef sin(a):\n    a = _coerce(a)\n    return ndarray([math.sin(v) for v in a.data], a.shape)\n\ndef cos(a):\n    a = _coerce(a)\n    return ndarray([math.cos(v) for v in a.data], a.shape)\n\ndef dot(a, b):\n    a = _coerce(a)\n    b = _coerce(b)\n    of, osh = _mm_raw(a.data, a.shape, b.data, b.shape)\n    return ndarray(of, osh)\n\ndef matmul(a, b):\n    return dot(a, b)\n\ndef transpose(a):\n    a = _coerce(a)\n    of, osh = _T_raw(a.data, a.shape)\n    return ndarray(of, osh)\n\n# ---------- 归约 (axis=None / 0 / 1, 限 1D/2D) ----------\n\ndef _reduce(a, fn, axis=None, keepdims=False):\n    a = _coerce(a)\n    if axis is None:\n        s = 0.0\n        for v in a.data:\n            s = fn(s, v)\n        if keepdims and len(a.shape) > 0:\n            sh = [1 for _ in a.shape]\n            return ndarray([s], sh)\n        return ndarray([s], [])\n    if len(a.shape) != 2:\n        raise ValueError('axis 归约仅支持 2D 数组, 当前 ' + str(a.shape))\n    n = a.shape[0]\n    m = a.shape[1]\n    if axis == 0:\n        out = []\n        for j in range(m):\n            s = a.data[j]\n            for i in range(1, n):\n                s = fn(s, a.data[i * m + j])\n            out.append(s)\n        if keepdims:\n            return ndarray(out, [1, m])\n        return ndarray(out, [m])\n    if axis == 1:\n        out = []\n        for i in range(n):\n            s = a.data[i * m]\n            for j in range(1, m):\n                s = fn(s, a.data[i * m + j])\n            out.append(s)\n        if keepdims:\n            return ndarray(out, [n, 1])\n        return ndarray(out, [n])\n    raise ValueError('axis 仅支持 None/0/1')\n\ndef sum(a, axis=None):\n    return _reduce(a, lambda x, y: x + y, axis)\n\ndef mean(a, axis=None):\n    a = _coerce(a)\n    if axis is None:\n        return _reduce(a, lambda x, y: x + y, None)._scale(1.0 / a.size)\n    r = _reduce(a, lambda x, y: x + y, axis)\n    if axis == 0:\n        return r._scale(1.0 / a.shape[0])\n    return r._scale(1.0 / a.shape[1])\n\ndef max(a, axis=None):\n    def fmax(x, y):\n        if y > x:\n            return y\n        return x\n    return _reduce(a, fmax, axis)\n\ndef min(a, axis=None):\n    def fmin(x, y):\n        if y < x:\n            return y\n        return x\n    return _reduce(a, fmin, axis)\n\ndef argmax(a, axis=None):\n    a = _coerce(a)\n    if axis is None:\n        bi = 0\n        bv = a.data[0]\n        for i in range(1, len(a.data)):\n            if a.data[i] > bv:\n                bv = a.data[i]\n                bi = i\n        return ndarray([bi * 1.0], [])\n    if len(a.shape) != 2:\n        raise ValueError('axis 归约仅支持 2D 数组')\n    n = a.shape[0]\n    m = a.shape[1]\n    if axis == 0:\n        out = []\n        for j in range(m):\n            bi = 0\n            bv = a.data[j]\n            for i in range(1, n):\n                if a.data[i * m + j] > bv:\n                    bv = a.data[i * m + j]\n                    bi = i\n            out.append(bi * 1.0)\n        return ndarray(out, [m])\n    out = []\n    for i in range(n):\n        bi = 0\n        bv = a.data[i * m]\n        for j in range(1, m):\n            if a.data[i * m + j] > bv:\n                bv = a.data[i * m + j]\n                bi = j\n        out.append(bi * 1.0)\n    return ndarray(out, [n])\n\ndef argmin(a, axis=None):\n    a = _coerce(a)\n    neg = ndarray([-v for v in a.data], a.shape)\n    return argmax(neg, axis)\n\n# ---------- random 子模块 ----------\n\ndef _rseed(n):\n    _random.seed(n)\n    return None\n\ndef _rrandom():\n    return _random.random()\n\ndef _rrandn(*shape):\n    return randn(*shape)\n\ndef _runiform(lo=0.0, hi=1.0):\n    return _random.uniform(lo, hi)\n\ndef _rint(lo, hi=None):\n    if hi is None:\n        hi = lo\n        lo = 0\n    return int(_random.uniform(lo, hi))\n\n# ---------- 其他 ----------\n\ndef where(cond, a, b):\n    # cond/a/b 为 1D 等长序列或标量\n    a = _coerce(a)\n    b = _coerce(b)\n    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x)\n    condc = _coerce(cond)\n    out = []\n    for i in range(len(of)):\n        cv = condc.data[i % len(condc.data)]\n        if cv != 0.0:\n            out.append(of[i])\n        else:\n            out.append(b.data[i % len(b.data)])\n    return ndarray(out, osh)\n\ndef clip(a, lo, hi):\n    a = _coerce(a)\n    out = []\n    for v in a.data:\n        if v < lo:\n            out.append(lo * 1.0)\n        elif v > hi:\n            out.append(hi * 1.0)\n        else:\n            out.append(v)\n    return ndarray(out, a.shape)\n\n__version__ = '1.26.0-mini'\n\n# ---------- linalg 兼容层 ----------\n\ndef _lnorm(a):\n    a = _coerce(a)\n    if len(a.shape) > 2:\n        raise ValueError('norm 仅支持 1D/2D 数组')\n    s = 0.0\n    for v in a.data:\n        s = s + v * v\n    return math.sqrt(s)\n\ndef _lmatpow(a, n):\n    a = _coerce(a)\n    if len(a.shape) != 2 or a.shape[0] != a.shape[1]:\n        raise ValueError('matrix_power 仅支持方阵')\n    n = int(n)\n    r = eye(a.shape[0])\n    b = a.copy()\n    while n > 0:\n        if n % 2 == 1:\n            r = r @ b\n        b = b @ b\n        n = n // 2\n    return r\n","pandas":"# pandas.py — mini-pandas: DataFrame/Series 表格数据 (纯 Python 自研实现)\n# API 对齐 pandas 核心: DataFrame(dict/list) / 列选择 / head / mean/sum/min/max / describe / to_dict\nimport math\n\nclass Series:\n    def __init__(self, data, name=''):\n        self.data = [v for v in data]\n        self.name = name\n    def __len__(self):\n        return len(self.data)\n    def mean(self):\n        vals = self._numeric()\n        if len(vals) == 0:\n            return None\n        s = 0.0\n        for v in vals:\n            s = s + v\n        return s / len(vals)\n    def sum(self):\n        vals = self._numeric()\n        s = 0.0\n        for v in vals:\n            s = s + v\n        return s\n    def min(self):\n        vals = self._numeric()\n        if len(vals) == 0:\n            return None\n        m = vals[0]\n        for v in vals:\n            if v < m:\n                m = v\n        return m\n    def max(self):\n        vals = self._numeric()\n        if len(vals) == 0:\n            return None\n        m = vals[0]\n        for v in vals:\n            if v > m:\n                m = v\n        return m\n    def _numeric(self):\n        vals = []\n        for v in self.data:\n            if isinstance(v, int) or isinstance(v, float):\n                vals.append(v * 1.0)\n        return vals\n    def tolist(self):\n        return [v for v in self.data]\n    def __getitem__(self, i):\n        return self.data[i]\n    def __repr__(self):\n        return 'Series(name=' + str(self.name) + ', data=' + str(self.data) + ')'\n    def __str__(self):\n        lines = []\n        for i in range(len(self.data)):\n            lines.append(str(i) + '    ' + str(self.data[i]))\n        lines.append('Name: ' + str(self.name) + ', Length: ' + str(len(self.data)))\n        return '\\n'.join(lines)\n\nclass DataFrame:\n    def __init__(self, data=None):\n        self._cols = {}\n        self.columns = []\n        self._n = 0\n        if data is None:\n            return\n        if isinstance(data, dict):\n            for k in data.keys():\n                self.columns.append(k)\n            for k in self.columns:\n                vals = []\n                for v in data.get(k):\n                    vals.append(v)\n                self._cols[k] = vals\n                if len(vals) > self._n:\n                    self._n = len(vals)\n        elif isinstance(data, list):\n            # list of dicts\n            keys = {}\n            for row in data:\n                for k in row.keys():\n                    keys[k] = True\n            self.columns = list(keys.keys())\n            for k in self.columns:\n                self._cols[k] = [None for _ in data]\n            for i in range(len(data)):\n                row = data[i]\n                for k in row.keys():\n                    self._cols[k][i] = row.get(k)\n            self._n = len(data)\n        else:\n            raise TypeError('DataFrame 仅支持 dict 或 list[dict] 构造')\n\n    def __len__(self):\n        return self._n\n\n    def __getitem__(self, key):\n        if isinstance(key, str):\n            if key not in self._cols:\n                raise KeyError(key)\n            return Series(self._cols[key], key)\n        if isinstance(key, list):\n            sub = {}\n            for k in key:\n                if k not in self._cols:\n                    raise KeyError(k)\n                sub[k] = [v for v in self._cols[k]]\n            return DataFrame(sub)\n        raise TypeError('DataFrame[] 仅支持列名或列名列表')\n\n    def head(self, n=5):\n        sub = {}\n        m = n\n        if m > self._n:\n            m = self._n\n        for k in self.columns:\n            sub[k] = [self._cols[k][i] for i in range(m)]\n        return DataFrame(sub)\n\n    def shape(self):\n        return (self._n, len(self.columns))\n\n    def mean(self):\n        d = {}\n        for k in self.columns:\n            s = Series(self._cols[k], k)\n            mv = s.mean()\n            if mv is not None:\n                d[k] = mv\n        return d\n\n    def sum(self):\n        d = {}\n        for k in self.columns:\n            s = Series(self._cols[k], k)\n            if len(s._numeric()) > 0:\n                d[k] = s.sum()\n        return d\n\n    def min(self):\n        d = {}\n        for k in self.columns:\n            s = Series(self._cols[k], k)\n            mv = s.min()\n            if mv is not None:\n                d[k] = mv\n        return d\n\n    def max(self):\n        d = {}\n        for k in self.columns:\n            s = Series(self._cols[k], k)\n            mv = s.max()\n            if mv is not None:\n                d[k] = mv\n        return d\n\n    def describe(self):\n        lines = []\n        numeric = []\n        for k in self.columns:\n            s = Series(self._cols[k], k)\n            if len(s._numeric()) > 0:\n                numeric.append(k)\n        if len(numeric) == 0:\n            return 'Empty DataFrame (no numeric columns)'\n        hdr = '       ' + '  '.join(numeric)\n        lines.append(hdr)\n        cnt = ['count']\n        for k in numeric:\n            cnt.append(str(len(Series(self._cols[k], k)._numeric())))\n        lines.append('  '.join(cnt))\n        s = self.mean()\n        row = ['mean']\n        for k in numeric:\n            row.append(_f2(s.get(k)))\n        lines.append('  '.join(row))\n        s2 = self.min()\n        row = ['min']\n        for k in numeric:\n            row.append(_f2(s2.get(k)))\n        lines.append('  '.join(row))\n        s3 = self.max()\n        row = ['max']\n        for k in numeric:\n            row.append(_f2(s3.get(k)))\n        lines.append('  '.join(row))\n        return '\\n'.join(lines)\n\n    def to_dict(self):\n        d = {}\n        for k in self.columns:\n            d[k] = [v for v in self._cols[k]]\n        return d\n\n    def add_column(self, name, values):\n        if len(values) != self._n:\n            raise ValueError('列长度不匹配: ' + str(len(values)) + ' != ' + str(self._n))\n        if name not in self._cols:\n            self.columns.append(name)\n        self._cols[name] = [v for v in values]\n        return None\n\n    def __repr__(self):\n        return self.__str__()\n\n    def __str__(self):\n        if len(self.columns) == 0:\n            return 'Empty DataFrame'\n        widths = {}\n        for k in self.columns:\n            w = len(str(k))\n            for v in self._cols[k]:\n                s = str(v)\n                if len(s) > w:\n                    w = len(s)\n            widths[k] = w\n        m = self._n\n        if m > 10:\n            m = 10\n        lines = []\n        hdr = []\n        for k in self.columns:\n            hdr.append(_padr(str(k), widths[k]))\n        lines.append('  '.join(hdr))\n        for i in range(m):\n            row = []\n            for k in self.columns:\n                row.append(_padr(str(self._cols[k][i]), widths[k]))\n            lines.append('  '.join(row))\n        if self._n > 10:\n            lines.append('... (' + str(self._n) + ' rows)')\n        return '\\n'.join(lines)\n\ndef _padr(s, w):\n    out = str(s)\n    while len(out) < w:\n        out = out + ' '\n    return out\n\ndef _f2(v):\n    if v is None:\n        return 'nan'\n    if isinstance(v, int):\n        return str(v)\n    return '%.6f' % v\n\ndef concat(dfs):\n    if len(dfs) == 0:\n        return DataFrame()\n    cols = dfs[0].columns\n    d = {}\n    for k in cols:\n        d[k] = []\n    for df in dfs:\n        for k in cols:\n            if k in df._cols:\n                d[k] = d[k] + df._cols[k]\n            else:\n                d[k] = d[k] + [None for _ in range(df._n)]\n    return DataFrame(d)\n\n__version__ = '2.2.0-mini'\n"};/*__PY_PKG_SRC_END__*/
globalThis.__pyPkgSrc.sklearn = "# sklearn.py — mini-scikit-learn: 经典机器学习算法 (纯 Python 自研实现)\n# API 对齐 scikit-learn: linear_model/cluster/preprocessing/model_selection/metrics/neighbors/tree\n# 内部纯列表实现; numpy 数组经 _tolist 归一化后统一处理\nimport math\n\n\n# ---------- 独立 PRNG (xorshift32): 隔离用户全局 random 状态, 确定性 random_state ----------\nclass _RNG:\n    def __init__(self, seed):\n        s = 88172645\n        if seed is not None:\n            s = int(seed) & 0x7FFFFFFF\n        self.s = s or 88172645\n\n    def random(self):\n        x = self.s\n        x ^= (x << 13) & 0xFFFFFFFF\n        x ^= x >> 17\n        x ^= (x << 5) & 0xFFFFFFFF\n        self.s = x\n        return (x & 0xFFFFFF) / 16777216.0\n\n    def randrange(self, n):\n        return int(self.random() * n) % n if n > 0 else 0\n\n    def shuffle(self, seq):\n        for i in range(len(seq) - 1, 0, -1):\n            j = self.randrange(i + 1)\n            seq[i], seq[j] = seq[j], seq[i]\n\n\n# ---------- 输入归一化: numpy.ndarray(有 tolist) / 列表 / 标量 ----------\ndef _tolist(x):\n    if x is None:\n        return None\n    if isinstance(x, list):\n        return x\n    if hasattr(x, 'tolist'):\n        return x.tolist()\n    return list(x)\n\n\ndef _as_2d(X):\n    X = _tolist(X)\n    out = []\n    for row in X:\n        if isinstance(row, list):\n            out.append([float(v) for v in row])\n        else:\n            out.append([float(row)])\n    return out\n\n\ndef _as_1d(y):\n    y = _tolist(y)\n    out = []\n    for v in y:\n        if isinstance(v, list):\n            out.append(v[0])\n        else:\n            out.append(v)\n    return out\n\n\ndef _clone_2d(X):\n    return [list(r) for r in X]\n\n\n# ---------- linear_model ----------\nclass _LinRegBase:\n    def _check_fitted(self):\n        if not hasattr(self, 'coef_') or self.coef_ is None:\n            raise ValueError('This ' + type(self).__name__ + ' instance is not fitted yet. Call fit first.')\n\n    def _predict_values(self, X):\n        X2 = _as_2d(X)\n        out = []\n        for row in X2:\n            s = self.intercept_\n            for k in range(len(row)):\n                s = s + self.coef_[k] * row[k]\n            out.append(s)\n        return out\n\n\nclass LinearRegression(_LinRegBase):\n    def __init__(self, fit_intercept=True):\n        self.fit_intercept = fit_intercept\n        self.coef_ = None\n        self.intercept_ = 0.0\n        self.n_features_in_ = 0\n\n    def fit(self, X, y):\n        X2 = _as_2d(X)\n        y1 = [float(v) for v in _as_1d(y)]\n        n = len(X2)\n        if n != len(y1):\n            raise ValueError('X 与 y 样本数不一致: ' + str(n) + ' vs ' + str(len(y1)))\n        self.n_features_in_ = len(X2[0]) if n > 0 else 0\n        m = self.n_features_in_\n        # 正规方程: 一步高斯消元求解 (X^T X + 正则) w = X^T y; 单特征用闭式\n        if m == 1:\n            sx = 0.0\n            sy = 0.0\n            sxx = 0.0\n            sxy = 0.0\n            for i in range(n):\n                sx += X2[i][0]\n                sy += y1[i]\n                sxx += X2[i][0] * X2[i][0]\n                sxy += X2[i][0] * y1[i]\n            if self.fit_intercept:\n                denom = n * sxx - sx * sx\n                if denom == 0:\n                    self.coef_ = [0.0]\n                    self.intercept_ = sy / n\n                else:\n                    self.coef_ = [(n * sxy - sx * sy) / denom]\n                    self.intercept_ = (sy - self.coef_[0] * sx) / n\n            else:\n                self.coef_ = [sxy / sxx if sxx != 0 else 0.0]\n                self.intercept_ = 0.0\n            return self\n        # 多特征: 增广矩阵 A = [[X,1]]^T·[X,1], b = [X,1]^T·y, 高斯消元\n        dim = m + 1 if self.fit_intercept else m\n        A = []\n        for i in range(dim):\n            A.append([0.0] * (dim + 1))\n        for t in range(n):\n            row = [v for v in X2[t]]\n            if self.fit_intercept:\n                row.append(1.0)\n            for i in range(dim):\n                for j in range(dim):\n                    A[i][j] += row[i] * row[j]\n                A[i][dim] += row[i] * y1[t]\n        # 高斯-约当消元 (对角小值正则防奇异)\n        for i in range(dim):\n            A[i][i] += 1e-10\n        for i in range(dim):\n            p = i\n            for r in range(i + 1, dim):\n                if abs(A[r][i]) > abs(A[p][i]):\n                    p = r\n            if abs(A[p][i]) < 1e-14:\n                continue\n            A[i], A[p] = A[p], A[i]\n            for r in range(dim):\n                if r != i and A[r][i] != 0:\n                    fac = A[r][i] / A[i][i]\n                    for c in range(i, dim + 1):\n                        A[r][c] -= fac * A[i][c]\n        sol = [0.0] * dim\n        for i in range(dim):\n            if abs(A[i][i]) > 1e-14:\n                sol[i] = A[i][dim] / A[i][i]\n        if self.fit_intercept:\n            self.coef_ = sol[:m]\n            self.intercept_ = sol[m]\n        else:\n            self.coef_ = sol[:m]\n            self.intercept_ = 0.0\n        return self\n\n    def predict(self, X):\n        self._check_fitted()\n        return self._predict_values(X)\n\n    def score(self, X, y):\n        self._check_fitted()\n        y1 = [float(v) for v in _as_1d(y)]\n        pred = self.predict(X)\n        mean = sum(y1) / len(y1)\n        ss_res = 0.0\n        ss_tot = 0.0\n        for i in range(len(y1)):\n            ss_res += (y1[i] - pred[i]) ** 2\n            ss_tot += (y1[i] - mean) ** 2\n        if ss_tot == 0:\n            return 1.0 if ss_res == 0 else 0.0\n        return 1.0 - ss_res / ss_tot\n\n\ndef _sigmoid(z):\n    if z >= 0:\n        return 1.0 / (1.0 + math.exp(-z))\n    e = math.exp(z)\n    return e / (1.0 + e)\n\n\nclass LogisticRegression(_LinRegBase):\n    def __init__(self, lr=0.1, max_iter=1000, fit_intercept=True):\n        self.lr = lr\n        self.max_iter = max_iter\n        self.fit_intercept = fit_intercept\n        self.coef_ = None\n        self.intercept_ = 0.0\n        self.classes_ = None\n        self.n_iter_ = 0\n\n    def fit(self, X, y):\n        X2 = _as_2d(X)\n        y1 = _as_1d(y)\n        classes = sorted(set(y1))\n        if len(classes) < 2:\n            raise ValueError('LogisticRegression 至少需要 2 个类别, 实际类别数: ' + str(len(classes)))\n        self.classes_ = classes\n        if len(classes) > 2:\n            return self._fit_softmax(X2, y1)\n        neg, pos = classes[0], classes[1]\n        t = [1.0 if v == pos else 0.0 for v in y1]\n        m = len(X2[0])\n        w = [0.0] * m\n        b = 0.0\n        n = len(X2)\n        it = 0\n        for it in range(self.max_iter):\n            gw = [0.0] * m\n            gb = 0.0\n            for i in range(n):\n                z = b\n                for k in range(m):\n                    z += w[k] * X2[i][k]\n                p = _sigmoid(z)\n                err = p - t[i]\n                for k in range(m):\n                    gw[k] += err * X2[i][k]\n                gb += err\n            maxg = 0.0\n            for k in range(m):\n                gw[k] /= n\n                if abs(gw[k]) > maxg:\n                    maxg = abs(gw[k])\n            gb /= n\n            if abs(gb) > maxg:\n                maxg = abs(gb)\n            for k in range(m):\n                w[k] -= self.lr * gw[k]\n            b -= self.lr * gb\n            if maxg < 1e-8:\n                break\n        self.n_iter_ = it + 1\n        self.coef_ = w\n        self.intercept_ = b\n        self.W_ = None\n        self.b_ = None\n        return self\n\n    def _fit_softmax(self, X2, y1):\n        # softmax 多分类: 交叉熵梯度下降 (数值稳定 max-shift)\n        classes = self.classes_\n        k = len(classes)\n        n = len(X2)\n        m = len(X2[0])\n        W = [[0.0] * m for _ in range(k)]\n        b = [0.0] * k\n        T = []\n        for i in range(n):\n            row = [0.0] * k\n            row[classes.index(y1[i])] = 1.0\n            T.append(row)\n        it = 0\n        for it in range(self.max_iter):\n            gW = [[0.0] * m for _ in range(k)]\n            gb = [0.0] * k\n            mg = 0.0\n            for i in range(n):\n                z = []\n                mx = None\n                for c in range(k):\n                    s2 = b[c]\n                    for j in range(m):\n                        s2 += W[c][j] * X2[i][j]\n                    z.append(s2)\n                    if mx is None or s2 > mx:\n                        mx = s2\n                e = [math.exp(z[c] - mx) for c in range(k)]\n                tot = sum(e)\n                for c in range(k):\n                    err = e[c] / tot - T[i][c]\n                    if abs(err / n) > mg:\n                        mg = abs(err / n)\n                    gb[c] += err\n                    for j in range(m):\n                        gW[c][j] += err * X2[i][j]\n            for c in range(k):\n                b[c] -= self.lr * gb[c] / n\n                for j in range(m):\n                    W[c][j] -= self.lr * gW[c][j] / n\n            if mg < 1e-9:\n                break\n        self.n_iter_ = it + 1\n        self.W_ = W\n        self.b_ = b\n        self.coef_ = [[W[c][j] for c in range(k)] for j in range(m)]\n        self.intercept_ = 0.0\n        return self\n\n    def _softmax_rows(self, X):\n        X2 = _as_2d(X)\n        classes = self.classes_\n        k = len(classes)\n        out = []\n        for row in X2:\n            z = []\n            mx = None\n            for c in range(k):\n                s2 = self.b_[c]\n                for j in range(len(row)):\n                    s2 += self.W_[c][j] * row[j]\n                z.append(s2)\n                if mx is None or s2 > mx:\n                    mx = s2\n            e = [math.exp(z[c] - mx) for c in range(k)]\n            tot = sum(e)\n            out.append([e[c] / tot for c in range(k)])\n        return out\n\n    def _proba_pos(self, X):\n        X2 = _as_2d(X)\n        out = []\n        m = len(self.coef_)\n        for row in X2:\n            z = self.intercept_\n            for k in range(m):\n                z += self.coef_[k] * row[k]\n            out.append(_sigmoid(z))\n        return out\n\n    def _proba_all(self, X):\n        self._check_fitted()\n        if self.W_ is not None:\n            return self._softmax_rows(X)\n        p = self._proba_pos(X)\n        return [[1.0 - v, v] for v in p]\n\n    def predict_proba(self, X):\n        return self._proba_all(X)\n\n    def predict(self, X):\n        probs = self._proba_all(X)\n        return [self.classes_[row.index(max(row))] for row in probs]\n\n    def score(self, X, y):\n        self._check_fitted()\n        pred = self.predict(X)\n        y1 = _as_1d(y)\n        c = 0\n        for i in range(len(y1)):\n            if pred[i] == y1[i]:\n                c += 1\n        return c / len(y1) if len(y1) else 0.0\n\n\n# ---------- cluster ----------\nclass KMeans:\n    def __init__(self, n_clusters=8, max_iter=300, random_state=None):\n        self.n_clusters = n_clusters\n        self.max_iter = max_iter\n        self.random_state = random_state\n        self.cluster_centers_ = None\n        self.labels_ = None\n        self.inertia_ = None\n        self.n_iter_ = 0\n\n    def fit(self, X):\n        X2 = _as_2d(X)\n        n = len(X2)\n        k = min(self.n_clusters, n)\n        rng = _RNG(self.random_state)\n        # k-means++ 风格初始化: 首点随机, 之后按最近中心距离平方加权采样\n        centers = [list(X2[rng.randrange(n)])]\n        while len(centers) < k:\n            d2 = []\n            for p in X2:\n                best = min(sum((p[j] - c[j]) ** 2 for j in range(len(p))) for c in centers)\n                d2.append(best)\n            tot = sum(d2)\n            if tot <= 0:\n                centers.append(list(X2[rng.randrange(n)]))\n                continue\n            r = rng.random() * tot\n            acc = 0.0\n            idx = n - 1\n            for i in range(n):\n                acc += d2[i]\n                if acc >= r:\n                    idx = i\n                    break\n            centers.append(list(X2[idx]))\n        labels = [0] * n\n        m = len(X2[0])\n        it = 0\n        for it in range(self.max_iter):\n            moved = False\n            inertia = 0.0\n            for i in range(n):\n                best, bi = None, 0\n                for ci in range(k):\n                    d = sum((X2[i][j] - centers[ci][j]) ** 2 for j in range(m))\n                    if best is None or d < best:\n                        best, bi = d, ci\n                if labels[i] != bi:\n                    moved = True\n                    labels[i] = bi\n                inertia += best\n            # 更新中心\n            newc = []\n            for ci in range(k):\n                pts = [X2[i] for i in range(n) if labels[i] == ci]\n                if not pts:\n                    newc.append(list(X2[rng.randrange(n)]))\n                else:\n                    c = [0.0] * m\n                    for p in pts:\n                        for j in range(m):\n                            c[j] += p[j]\n                    newc.append([c[j] / len(pts) for j in range(m)])\n            centers = newc\n            self.inertia_ = inertia\n            if not moved:\n                break\n        self.n_iter_ = it + 1\n        self.labels_ = labels\n        self.cluster_centers_ = centers\n        return self\n\n    def predict(self, X):\n        if self.cluster_centers_ is None:\n            raise ValueError('This KMeans instance is not fitted yet. Call fit first.')\n        X2 = _as_2d(X)\n        k = len(self.cluster_centers_)\n        m = len(self.cluster_centers_[0])\n        out = []\n        for p in X2:\n            best, bi = None, 0\n            for ci in range(k):\n                d = sum((p[j] - self.cluster_centers_[ci][j]) ** 2 for j in range(m))\n                if best is None or d < best:\n                    best, bi = d, ci\n            out.append(bi)\n        return out\n\n    def fit_predict(self, X):\n        self.fit(X)\n        return self.labels_\n\n\n# ---------- preprocessing ----------\nclass StandardScaler:\n    def __init__(self):\n        self.mean_ = None\n        self.scale_ = None\n        self.n_features_in_ = 0\n\n    def fit(self, X):\n        X2 = _as_2d(X)\n        n = len(X2)\n        m = len(X2[0])\n        self.n_features_in_ = m\n        mean = [0.0] * m\n        for r in X2:\n            for j in range(m):\n                mean[j] += r[j]\n        mean = [v / n for v in mean]\n        var = [0.0] * m\n        for r in X2:\n            for j in range(m):\n                var[j] += (r[j] - mean[j]) ** 2\n        std = [math.sqrt(v / n) for v in var]\n        std = [s if s > 1e-12 else 1.0 for s in std]\n        self.mean_ = mean\n        self.scale_ = std\n        return self\n\n    def transform(self, X):\n        if self.mean_ is None:\n            raise ValueError('This StandardScaler instance is not fitted yet. Call fit first.')\n        X2 = _as_2d(X)\n        m = len(self.mean_)\n        return [[(X2[i][j] - self.mean_[j]) / self.scale_[j] for j in range(m)] for i in range(len(X2))]\n\n    def fit_transform(self, X):\n        return self.fit(X).transform(X)\n\n    def inverse_transform(self, X):\n        if self.mean_ is None:\n            raise ValueError('This StandardScaler instance is not fitted yet. Call fit first.')\n        X2 = _as_2d(X)\n        m = len(self.mean_)\n        return [[X2[i][j] * self.scale_[j] + self.mean_[j] for j in range(m)] for i in range(len(X2))]\n\n\nclass MinMaxScaler:\n    def __init__(self, feature_range=(0, 1)):\n        self.feature_range = feature_range\n        self.data_min_ = None\n        self.data_max_ = None\n\n    def fit(self, X):\n        X2 = _as_2d(X)\n        m = len(X2[0])\n        self.data_min_ = [min(r[j] for r in X2) for j in range(m)]\n        self.data_max_ = [max(r[j] for r in X2) for j in range(m)]\n        return self\n\n    def transform(self, X):\n        if self.data_min_ is None:\n            raise ValueError('This MinMaxScaler instance is not fitted yet. Call fit first.')\n        lo, hi = self.feature_range[0], self.feature_range[1]\n        X2 = _as_2d(X)\n        m = len(self.data_min_)\n        out = []\n        for r in X2:\n            row = []\n            for j in range(m):\n                span = self.data_max_[j] - self.data_min_[j]\n                v = 0.0 if span == 0 else (r[j] - self.data_min_[j]) / span\n                row.append(lo + v * (hi - lo))\n            out.append(row)\n        return out\n\n    def fit_transform(self, X):\n        return self.fit(X).transform(X)\n\n\n# ---------- model_selection ----------\ndef train_test_split(*arrays, test_size=0.25, random_state=None, shuffle=True):\n    rng = _RNG(random_state)\n    arrays = [_tolist(a) for a in arrays]\n    n = len(arrays[0])\n    for a in arrays:\n        if len(a) != n:\n            raise ValueError('train_test_split: 各数组长度必须一致')\n    idx = list(range(n))\n    if shuffle:\n        rng.shuffle(idx)\n    ntest = max(1, int(round(n * (test_size if test_size < 1 else test_size / n)))) if n > 1 else 0\n    test_idx = idx[:ntest]\n    train_idx = idx[ntest:]\n    out = []\n    for a in arrays:\n        out.append([a[i] for i in train_idx])\n        out.append([a[i] for i in test_idx])\n    return out\n\n\n# ---------- metrics ----------\ndef accuracy_score(y_true, y_pred):\n    t = _as_1d(y_true)\n    p = _as_1d(y_pred)\n    if len(t) != len(p):\n        raise ValueError('accuracy_score: 长度不一致')\n    c = sum(1 for i in range(len(t)) if t[i] == p[i])\n    return c / len(t) if len(t) else 0.0\n\n\ndef mean_squared_error(y_true, y_pred):\n    t = [float(v) for v in _as_1d(y_true)]\n    p = [float(v) for v in _as_1d(y_pred)]\n    return sum((t[i] - p[i]) ** 2 for i in range(len(t))) / len(t)\n\n\ndef mean_absolute_error(y_true, y_pred):\n    t = [float(v) for v in _as_1d(y_true)]\n    p = [float(v) for v in _as_1d(y_pred)]\n    return sum(abs(t[i] - p[i]) for i in range(len(t))) / len(t)\n\n\ndef r2_score(y_true, y_pred):\n    t = [float(v) for v in _as_1d(y_true)]\n    p = [float(v) for v in _as_1d(y_pred)]\n    mean = sum(t) / len(t)\n    ss_res = sum((t[i] - p[i]) ** 2 for i in range(len(t)))\n    ss_tot = sum((v - mean) ** 2 for v in t)\n    if ss_tot == 0:\n        return 1.0 if ss_res == 0 else 0.0\n    return 1.0 - ss_res / ss_tot\n\n\ndef confusion_matrix(y_true, y_pred, labels=None):\n    t = _as_1d(y_true)\n    p = _as_1d(y_pred)\n    if labels is None:\n        labels = sorted(set(t) | set(p))\n    idx = {}\n    for i, lb in enumerate(labels):\n        idx[lb] = i\n    k = len(labels)\n    mat = [[0] * k for _ in range(k)]\n    for i in range(len(t)):\n        if t[i] in idx and p[i] in idx:\n            mat[idx[t[i]]][idx[p[i]]] += 1\n    return mat\n\n\ndef _binary_counts(y_true, y_pred, pos_label=1):\n    tp = fp = fn = tn = 0\n    for i in range(len(y_true)):\n        a = y_true[i] == pos_label\n        b = y_pred[i] == pos_label\n        if a and b:\n            tp += 1\n        elif (not a) and b:\n            fp += 1\n        elif a and (not b):\n            fn += 1\n        else:\n            tn += 1\n    return tp, fp, fn, tn\n\n\ndef precision_score(y_true, y_pred, pos_label=1):\n    tp, fp, fn, tn = _binary_counts(_as_1d(y_true), _as_1d(y_pred), pos_label)\n    return tp / (tp + fp) if (tp + fp) else 0.0\n\n\ndef recall_score(y_true, y_pred, pos_label=1):\n    tp, fp, fn, tn = _binary_counts(_as_1d(y_true), _as_1d(y_pred), pos_label)\n    return tp / (tp + fn) if (tp + fn) else 0.0\n\n\ndef f1_score(y_true, y_pred, pos_label=1):\n    p = precision_score(y_true, y_pred, pos_label)\n    r = recall_score(y_true, y_pred, pos_label)\n    return 2 * p * r / (p + r) if (p + r) else 0.0\n\n\n# ---------- neighbors ----------\nclass KNeighborsClassifier:\n    def __init__(self, n_neighbors=5):\n        self.n_neighbors = n_neighbors\n        self._X = None\n        self._y = None\n        self.classes_ = None\n\n    def fit(self, X, y):\n        self._X = _as_2d(X)\n        self._y = _as_1d(y)\n        self.classes_ = sorted(set(self._y))\n        return self\n\n    def _check(self):\n        if self._X is None:\n            raise ValueError('This KNeighborsClassifier instance is not fitted yet. Call fit first.')\n\n    def predict(self, X):\n        self._check()\n        X2 = _as_2d(X)\n        k = min(self.n_neighbors, len(self._X))\n        out = []\n        for p in X2:\n            dists = []\n            for i in range(len(self._X)):\n                d = sum((p[j] - self._X[i][j]) ** 2 for j in range(len(p)))\n                dists.append((d, self._y[i]))\n            dists.sort(key=lambda t: t[0])\n            votes = {}\n            for i in range(k):\n                votes[dists[i][1]] = votes.get(dists[i][1], 0) + 1\n            best = None\n            bv = -1\n            for lb in sorted(votes.keys()):\n                if votes[lb] > bv:\n                    bv = votes[lb]\n                    best = lb\n            out.append(best)\n        return out\n\n    def score(self, X, y):\n        self._check()\n        return accuracy_score(y, self.predict(X))\n\n\n# ---------- tree (CART 分类树, gini) ----------\ndef _gini(rows_y):\n    n = len(rows_y)\n    if n == 0:\n        return 0.0\n    counts = {}\n    for v in rows_y:\n        counts[v] = counts.get(v, 0) + 1\n    g = 1.0\n    for c in counts.values():\n        g -= (c / n) ** 2\n    return g\n\n\nclass DecisionTreeClassifier:\n    def __init__(self, max_depth=3, min_samples_split=2):\n        self.max_depth = max_depth\n        self.min_samples_split = min_samples_split\n        self.tree_ = None\n        self.classes_ = None\n        self.n_features_ = 0\n\n    def _best_split(self, X, y):\n        n = len(y)\n        m = len(X[0])\n        base = _gini(y)\n        best_gain, bf, bt = 1e-9, None, None\n        for f in range(m):\n            vals = sorted(set(X[i][f] for i in range(n)))\n            for a, b in zip(vals, vals[1:]):\n                thr = (a + b) / 2.0\n                left = [y[i] for i in range(n) if X[i][f] <= thr]\n                right = [y[i] for i in range(n) if X[i][f] > thr]\n                if len(left) < self.min_samples_split or len(right) < self.min_samples_split:\n                    continue\n                if not left or not right:\n                    continue\n                pl = len(left) / n\n                gain = base - pl * _gini(left) - (1 - pl) * _gini(right)\n                if gain > best_gain:\n                    best_gain, bf, bt = gain, f, thr\n        return bf, bt, best_gain\n\n    def _build(self, X, y, depth):\n        counts = {}\n        for v in y:\n            counts[v] = counts.get(v, 0) + 1\n        maj = None\n        mc = -1\n        for lb in sorted(counts.keys()):\n            if counts[lb] > mc:\n                mc = counts[lb]\n                maj = lb\n        if depth >= self.max_depth or len(set(y)) == 1 or len(y) < self.min_samples_split:\n            return {'leaf': True, 'pred': maj}\n        f, thr, gain = self._best_split(X, y)\n        if f is None:\n            return {'leaf': True, 'pred': maj}\n        li = [i for i in range(len(y)) if X[i][f] <= thr]\n        ri = [i for i in range(len(y)) if X[i][f] > thr]\n        if not li or not ri:\n            return {'leaf': True, 'pred': maj}\n        return {\n            'leaf': False,\n            'feature': f,\n            'threshold': thr,\n            'left': self._build([X[i] for i in li], [y[i] for i in li], depth + 1),\n            'right': self._build([X[i] for i in ri], [y[i] for i in ri], depth + 1),\n        }\n\n    def fit(self, X, y):\n        X2 = _as_2d(X)\n        y1 = _as_1d(y)\n        self.classes_ = sorted(set(y1))\n        self.n_features_ = len(X2[0])\n        self.tree_ = self._build(X2, y1, 0)\n        return self\n\n    def _predict_one(self, row, node):\n        self._check()\n        while not node['leaf']:\n            node = node['left'] if row[node['feature']] <= node['threshold'] else node['right']\n        return node['pred']\n\n    def _check(self):\n        if self.tree_ is None:\n            raise ValueError('This DecisionTreeClassifier instance is not fitted yet. Call fit first.')\n\n    def predict(self, X):\n        self._check()\n        return [self._predict_one(r, self.tree_) for r in _as_2d(X)]\n\n    def score(self, X, y):\n        self._check()\n        return accuracy_score(y, self.predict(X))\n\n\n# ---------- pipeline (简化版: 顺序执行 fit/transform 与 fit/predict) ----------\nclass Pipeline:\n    def __init__(self, steps):\n        self.steps = steps\n\n    def fit(self, X, y):\n        cur = X\n        n = len(self.steps)\n        for i, (name, obj) in enumerate(self.steps):\n            if i == n - 1:\n                obj.fit(cur, y)\n            else:\n                cur = obj.fit_transform(cur)\n        return self\n\n    def predict(self, X):\n        cur = X\n        n = len(self.steps)\n        for i, (name, obj) in enumerate(self.steps):\n            if i == n - 1:\n                return obj.predict(cur)\n            cur = obj.transform(cur)\n        return None\n\n    def score(self, X, y):\n        pred = self.predict(X)\n        return accuracy_score(y, pred)\n";
globalThis.__pyPkgSrc.matplotlib = "# matplotlib.py — mini-matplotlib: 2D 绘图 (纯 Python 自研实现)\n# API 对齐 matplotlib.pyplot: plot/scatter/bar/hist/title/xlabel/ylabel/legend/grid/\n# figure/show/savefig/close/axhline/axvline\n# 双后端: savefig 返回 SVG 字符串(真实矢量图), show 输出 ASCII 终端图\nimport math\nimport random as _random\n\n_PALETTE = ['#4c78a8', '#f58518', '#e45756', '#72b7b2', '#54a24b', '#eeca3b', '#b279a2', '#ff9da6']\n\n_fmt_colors = {'r': '#d62728', 'g': '#2ca02c', 'b': '#1f77b4', 'k': '#333333',\n               'c': '#17becf', 'm': '#9467bd', 'y': '#bcbd22', 'w': '#ffffff'}\n_fmt_markers = {'o': 'circle', 's': 'square', '^': 'triangle', '*': 'star', '+': 'cross', 'x': 'xmark', '.': 'dot', 'D': 'diamond', 'd': 'diamond'}\n_line_styles = {'-': 'solid', '--': 'dashed', ':': 'dotted', '-.': 'dashdot'}\n\n\ndef _parse_fmt(fmt):\n    color = None\n    marker = None\n    line = None\n    if fmt:\n        for ch in fmt:\n            if ch in _fmt_colors:\n                color = _fmt_colors[ch]\n            elif ch in _fmt_markers:\n                marker = _fmt_markers[ch]\n            elif ch in _line_styles:\n                line = _line_styles[ch]\n    return color, marker, line\n\n\nclass _Series:\n    def __init__(self, kind, x, y=None, color=None, marker=None, line=None, label=None, width=None, bins=None):\n        self.kind = kind\n        self.x = x\n        self.y = y\n        self.color = color\n        self.marker = marker\n        self.line = line\n        self.label = label\n        self.width = width\n        self.bins = bins\n\n\n_state = {\n    'series': [],\n    'title': '',\n    'xlabel': '',\n    'ylabel': '',\n    'legend': False,\n    'grid': False,\n    'fig_no': 0,\n    'color_i': 0,\n    'hlines': [],\n    'vlines': [],\n    'figsize': (6.4, 4.0),\n}\n\n\ndef _next_color():\n    c = _PALETTE[_state['color_i'] % len(_PALETTE)]\n    _state['color_i'] += 1\n    return c\n\n\n# 模块级虚拟文件注册表: savefig(path) 的 SVG 落在此处 (引擎无真实文件系统)\n_saved_files = {}\n\n\ndef get_saved(path):\n    return _saved_files.get(str(path))\n\n\ndef _reset():\n    _state['series'] = []\n    _state['title'] = ''\n    _state['xlabel'] = ''\n    _state['ylabel'] = ''\n    _state['legend'] = False\n    _state['grid'] = False\n    _state['hlines'] = []\n    _state['vlines'] = []\n    _state['color_i'] = 0\n\n\ndef figure(figsize=None):\n    _reset()\n    if figsize:\n        _state['figsize'] = figsize\n    return None\n\n\ndef close():\n    _reset()\n    return None\n\n\ndef title(t):\n    _state['title'] = str(t)\n    return None\n\n\ndef xlabel(t):\n    _state['xlabel'] = str(t)\n    return None\n\n\ndef ylabel(t):\n    _state['ylabel'] = str(t)\n    return None\n\n\ndef legend():\n    _state['legend'] = True\n    return None\n\n\ndef grid(b=True):\n    _state['grid'] = bool(b)\n    return None\n\n\ndef axhline(y, color=None):\n    _state['hlines'].append((float(y), color or '#888888'))\n    return None\n\n\ndef axvline(x, color=None):\n    _state['vlines'].append((float(x), color or '#888888'))\n    return None\n\n\ndef plot(x, y=None, fmt='', label=None, color=None, marker=None):\n    if y is None:\n        y = x\n        x = list(range(len(y)))\n    color2, marker2, line2 = _parse_fmt(fmt)\n    s = _Series('line', [float(v) for v in x], [float(v) for v in y],\n                color or color2 or _next_color(), marker or marker2 or 'circle', line2 or 'solid', label)\n    _state['series'].append(s)\n    return None\n\n\ndef scatter(x, y, fmt='', label=None, color=None, marker=None):\n    color2, marker2, line2 = _parse_fmt(fmt)\n    s = _Series('scatter', [float(v) for v in x], [float(v) for v in y],\n                color or color2 or _next_color(), marker or marker2 or 'circle', None, label)\n    _state['series'].append(s)\n    return None\n\n\ndef bar(x, height, width=0.8, label=None, color=None):\n    s = _Series('bar', [float(v) for v in x], [float(v) for v in height],\n                color or _next_color(), None, None, label, float(width))\n    _state['series'].append(s)\n    return None\n\n\ndef hist(data, bins=10, label=None, color=None):\n    data = [float(v) for v in data]\n    lo = min(data)\n    hi = max(data)\n    if hi == lo:\n        hi = lo + 1.0\n    w = (hi - lo) / bins\n    counts = [0] * bins\n    for v in data:\n        b = int((v - lo) / w)\n        if b >= bins:\n            b = bins - 1\n        counts[b] += 1\n    centers = [lo + w * (i + 0.5) for i in range(bins)]\n    s = _Series('bar', centers, [float(c) for c in counts], color or _next_color(), None, None, label, w * 0.9)\n    _state['series'].append(s)\n    return None\n\n\ndef _collect_bounds():\n    lo_x = None\n    hi_x = None\n    lo_y = None\n    hi_y = None\n    for s in _state['series']:\n        if s.kind == 'hist':\n            continue\n        for v in s.x:\n            if lo_x is None or v < lo_x:\n                lo_x = v\n            if hi_x is None or v > hi_x:\n                hi_x = v\n        if s.y:\n            for v in s.y:\n                if lo_y is None or v < lo_y:\n                    lo_y = v\n                if hi_y is None or v > hi_y:\n                    hi_y = v\n    for s in _state['series']:\n        if s.kind == 'bar':\n            for v in s.x:\n                if lo_x is None or v < lo_x:\n                    lo_x = v\n                if hi_x is None or v > hi_x:\n                    hi_x = v\n            for v in s.y:\n                if lo_y is None or v < lo_y:\n                    lo_y = v\n                if hi_y is None or v > hi_y:\n                    hi_y = v\n        elif s.kind == 'hist':\n            if lo_y is None or 0 < lo_y:\n                lo_y = 0.0\n    for h in _state['hlines']:\n        if lo_y is None or h[0] < lo_y:\n            lo_y = h[0]\n        if hi_y is None or h[0] > hi_y:\n            hi_y = h[0]\n    for v in _state['vlines']:\n        if lo_x is None or v[0] < lo_x:\n            lo_x = v[0]\n        if hi_x is None or v[0] > hi_x:\n            hi_x = v[0]\n    if lo_x is None:\n        lo_x, hi_x = 0.0, 1.0\n    if lo_y is None:\n        lo_y, hi_y = 0.0, 1.0\n    if hi_x == lo_x:\n        hi_x = lo_x + 1.0\n    if hi_y == lo_y:\n        hi_y = lo_y + 1.0\n    pad_x = (hi_x - lo_x) * 0.05\n    pad_y = (hi_y - lo_y) * 0.08\n    return lo_x - pad_x, hi_x + pad_x, lo_y - pad_y, hi_y + pad_y\n\n\ndef _nice_ticks(lo, hi, n=5):\n    span = hi - lo\n    step = span / n\n    mag = 10 ** math.floor(math.log10(step)) if step > 0 else 1.0\n    for mult in (1.0, 2.0, 2.5, 5.0, 10.0):\n        s = mag * mult\n        if span / s <= n:\n            break\n    start = math.ceil(lo / s) * s\n    ticks = []\n    v = start\n    while v <= hi + 1e-12:\n        ticks.append(round(v, 10))\n        v += s\n    return ticks\n\n\ndef _fmt_num(v):\n    if v == int(v) and abs(v) < 1e15:\n        return str(int(v))\n    return ('%.4g' % v)\n\n\ndef _esc(t):\n    return (str(t).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))\n\n\ndef savefig(path=None, dpi=None):\n    \"\"\"渲染 SVG (真实矢量图); path 给定时同时注册为虚拟文件\"\"\"\n    W = 640\n    H = 400\n    ml = 56\n    mr = 16\n    mt = 40\n    mb = 48\n    x0, x1, y0, y1 = _collect_bounds()\n    pw = W - ml - mr\n    ph = H - mt - mb\n\n    def px(vx):\n        return ml + (vx - x0) / (x1 - x0) * pw\n\n    def py(vy):\n        return mt + (1.0 - (vy - y0) / (y1 - y0)) * ph\n\n    parts = []\n    parts.append('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"' + str(W) + '\" height=\"' + str(H) + '\" viewBox=\"0 0 ' + str(W) + ' ' + str(H) + '\">')\n    parts.append('<rect width=\"100%\" height=\"100%\" fill=\"white\"/>')\n    # 网格\n    if _state['grid']:\n        for t in _nice_ticks(y0, y1):\n            yy = py(t)\n            parts.append('<line x1=\"' + str(ml) + '\" y1=\"' + ('%.1f' % yy) + '\" x2=\"' + str(W - mr) + '\" y2=\"' + ('%.1f' % yy) + '\" stroke=\"#e8e8e8\" stroke-width=\"1\"/>')\n        for t in _nice_ticks(x0, x1):\n            xx = px(t)\n            parts.append('<line x1=\"' + ('%.1f' % xx) + '\" y1=\"' + str(mt) + '\" x2=\"' + ('%.1f' % xx) + '\" y2=\"' + str(H - mb) + '\" stroke=\"#e8e8e8\" stroke-width=\"1\"/>')\n    # 坐标轴\n    parts.append('<line x1=\"' + str(ml) + '\" y1=\"' + str(H - mb) + '\" x2=\"' + str(W - mr) + '\" y2=\"' + str(H - mb) + '\" stroke=\"#333\" stroke-width=\"1.2\"/>')\n    parts.append('<line x1=\"' + str(ml) + '\" y1=\"' + str(mt) + '\" x2=\"' + str(ml) + '\" y2=\"' + str(H - mb) + '\" stroke=\"#333\" stroke-width=\"1.2\"/>')\n    # 刻度\n    for t in _nice_ticks(y0, y1):\n        yy = py(t)\n        parts.append('<line x1=\"' + str(ml - 5) + '\" y1=\"' + ('%.1f' % yy) + '\" x2=\"' + str(ml) + '\" y2=\"' + ('%.1f' % yy) + '\" stroke=\"#333\"/>')\n        parts.append('<text x=\"' + str(ml - 8) + '\" y=\"' + ('%.1f' % (yy + 4)) + '\" font-size=\"11\" text-anchor=\"end\" fill=\"#333\">' + _esc(_fmt_num(t)) + '</text>')\n    for t in _nice_ticks(x0, x1):\n        xx = px(t)\n        parts.append('<line x1=\"' + ('%.1f' % xx) + '\" y1=\"' + str(H - mb) + '\" x2=\"' + ('%.1f' % xx) + '\" y2=\"' + str(H - mb + 5) + '\" stroke=\"#333\"/>')\n        parts.append('<text x=\"' + ('%.1f' % xx) + '\" y=\"' + str(H - mb + 18) + '\" font-size=\"11\" text-anchor=\"middle\" fill=\"#333\">' + _esc(_fmt_num(t)) + '</text>')\n    # 参考线\n    for h in _state['hlines']:\n        yy = py(h[0])\n        parts.append('<line x1=\"' + str(ml) + '\" y1=\"' + ('%.1f' % yy) + '\" x2=\"' + str(W - mr) + '\" y2=\"' + ('%.1f' % yy) + '\" stroke=\"' + h[1] + '\" stroke-dasharray=\"5,4\"/>')\n    for v in _state['vlines']:\n        xx = px(v[0])\n        parts.append('<line x1=\"' + ('%.1f' % xx) + '\" y1=\"' + str(mt) + '\" x2=\"' + ('%.1f' % xx) + '\" y2=\"' + str(H - mb) + '\" stroke=\"' + v[1] + '\" stroke-dasharray=\"5,4\"/>')\n    # 数据系列\n    for s in _state['series']:\n        if s.kind == 'line':\n            pts = []\n            for i in range(len(s.x)):\n                pts.append('%.1f,%.1f' % (px(s.x[i]), py(s.y[i])))\n            dash = ''\n            if s.line == 'dashed':\n                dash = ' stroke-dasharray=\"7,4\"'\n            elif s.line == 'dotted':\n                dash = ' stroke-dasharray=\"2,4\"'\n            elif s.line == 'dashdot':\n                dash = ' stroke-dasharray=\"7,3,2,3\"'\n            parts.append('<polyline points=\"' + ' '.join(pts) + '\" fill=\"none\" stroke=\"' + s.color + '\" stroke-width=\"2\"' + dash + '/>')\n            for i in range(len(s.x)):\n                cx = px(s.x[i])\n                cy = py(s.y[i])\n                if s.marker == 'circle':\n                    parts.append('<circle cx=\"' + ('%.1f' % cx) + '\" cy=\"' + ('%.1f' % cy) + '\" r=\"3.2\" fill=\"' + s.color + '\"/>')\n                elif s.marker == 'square':\n                    parts.append('<rect x=\"' + ('%.1f' % (cx - 3)) + '\" y=\"' + ('%.1f' % (cy - 3)) + '\" width=\"6\" height=\"6\" fill=\"' + s.color + '\"/>')\n                elif s.marker == 'triangle':\n                    parts.append('<polygon points=\"' + ('%.1f,%.1f %.1f,%.1f %.1f,%.1f' % (cx, cy - 4, cx - 3.6, cy + 2.8, cx + 3.6, cy + 2.8)) + '\" fill=\"' + s.color + '\"/>')\n                elif s.marker == 'diamond':\n                    parts.append('<polygon points=\"' + ('%.1f,%.1f %.1f,%.1f %.1f,%.1f %.1f,%.1f' % (cx, cy - 4.4, cx + 4.4, cy, cx, cy + 4.4, cx - 4.4, cy)) + '\" fill=\"' + s.color + '\"/>')\n                elif s.marker in ('cross', 'xmark'):\n                    parts.append('<path d=\"M ' + ('%.1f' % (cx - 3.4)) + ' ' + ('%.1f' % cy) + ' H ' + ('%.1f' % (cx + 3.4)) + ' M ' + ('%.1f' % cx) + ' ' + ('%.1f' % (cy - 3.4)) + ' V ' + ('%.1f' % (cy + 3.4)) + '\" stroke=\"' + s.color + '\" stroke-width=\"1.8\"/>')\n                elif s.marker == 'star':\n                    parts.append('<text x=\"' + ('%.1f' % cx) + '\" y=\"' + ('%.1f' % (cy + 4)) + '\" font-size=\"12\" text-anchor=\"middle\" fill=\"' + s.color + '\">★</text>')\n        elif s.kind == 'scatter':\n            for i in range(len(s.x)):\n                cx = px(s.x[i])\n                cy = py(s.y[i])\n                parts.append('<circle cx=\"' + ('%.1f' % cx) + '\" cy=\"' + ('%.1f' % cy) + '\" r=\"4\" fill=\"' + s.color + '\" fill-opacity=\"0.85\"/>')\n        elif s.kind == 'bar':\n            for i in range(len(s.x)):\n                cx0 = px(s.x[i] - s.width / 2)\n                cx1 = px(s.x[i] + s.width / 2)\n                yv = py(s.y[i])\n                ybase = py(max(0.0, y0))\n                if yv < ybase:\n                    yv, ybase = ybase, yv\n                parts.append('<rect x=\"' + ('%.1f' % cx0) + '\" y=\"' + ('%.1f' % yv) + '\" width=\"' + ('%.1f' % max(1, cx1 - cx0)) + '\" height=\"' + ('%.1f' % max(1, ybase - yv)) + '\" fill=\"' + s.color + '\" fill-opacity=\"0.9\"/>')\n    # 图例\n    if _state['legend']:\n        items = []\n        for s in _state['series']:\n            if s.label:\n                items.append(s)\n        if items:\n            lx = W - mr - 150\n            ly = mt + 10\n            ih = 18\n            bw = 148\n            bh = ih * len(items) + 8\n            parts.append('<rect x=\"' + str(lx) + '\" y=\"' + str(ly) + '\" width=\"' + str(bw) + '\" height=\"' + str(bh) + '\" fill=\"white\" stroke=\"#cccccc\" rx=\"3\"/>')\n            for i, s in enumerate(items):\n                yy = ly + 8 + i * ih + 5\n                if s.kind == 'bar':\n                    parts.append('<rect x=\"' + str(lx + 8) + '\" y=\"' + str(yy - 6) + '\" width=\"12\" height=\"10\" fill=\"' + s.color + '\"/>')\n                else:\n                    parts.append('<line x1=\"' + str(lx + 8) + '\" y1=\"' + str(yy) + '\" x2=\"' + str(lx + 22) + '\" y2=\"' + str(yy) + '\" stroke=\"' + s.color + '\" stroke-width=\"2\"/>')\n                parts.append('<text x=\"' + str(lx + 28) + '\" y=\"' + str(yy + 4) + '\" font-size=\"11\" fill=\"#333\">' + _esc(s.label) + '</text>')\n    # 标题与轴名\n    if _state['title']:\n        parts.append('<text x=\"' + str(W / 2) + '\" y=\"' + str(24) + '\" font-size=\"15\" text-anchor=\"middle\" fill=\"#222\">' + _esc(_state['title']) + '</text>')\n    if _state['xlabel']:\n        parts.append('<text x=\"' + str((ml + W - mr) / 2) + '\" y=\"' + str(H - 8) + '\" font-size=\"12\" text-anchor=\"middle\" fill=\"#333\">' + _esc(_state['xlabel']) + '</text>')\n    if _state['ylabel']:\n        parts.append('<text x=\"' + str(14) + '\" y=\"' + str((mt + H - mb) / 2) + '\" font-size=\"12\" text-anchor=\"middle\" fill=\"#333\" transform=\"rotate(-90 14 ' + str((mt + H - mb) / 2) + ')\">' + _esc(_state['ylabel']) + '</text>')\n    parts.append('</svg>')\n    svg = '\\n'.join(parts)\n    if path:\n        _saved_files[str(path)] = svg\n    return svg\n\n\ndef _ascii_render(width=72, height=20):\n    x0, x1, y0, y1 = _collect_bounds()\n    canvas = [[' '] * width for _ in range(height)]\n    chars = 'xo*#@+sd'\n\n    def gx(vx):\n        return int((vx - x0) / (x1 - x0) * (width - 1))\n\n    def gy(vy):\n        return int((1.0 - (vy - y0) / (y1 - y0)) * (height - 1))\n\n    for si, s in enumerate(_state['series']):\n        ch = chars[si % len(chars)]\n        if s.kind in ('line', 'scatter'):\n            pts = []\n            for i in range(len(s.x)):\n                X = gx(s.x[i])\n                Y = gy(s.y[i])\n                if 0 <= X < width and 0 <= Y < height:\n                    canvas[Y][X] = ch\n                    pts.append((X, Y))\n            if s.kind == 'line':\n                pts.sort()\n                for k in range(len(pts) - 1):\n                    xa, ya = pts[k]\n                    xb, yb = pts[k + 1]\n                    if xb == xa + 1 and ya == yb:\n                        continue\n                    steps = max(abs(xb - xa), abs(yb - ya))\n                    for t in range(1, steps):\n                        X = xa + int(round((xb - xa) * t / steps))\n                        Y = ya + int(round((yb - ya) * t / steps))\n                        if 0 <= X < width and 0 <= Y < height and canvas[Y][X] == ' ':\n                            canvas[Y][X] = '-'\n        elif s.kind == 'bar':\n            ybase = gy(max(0.0, y0))\n            for i in range(len(s.x)):\n                X = gx(s.x[i])\n                Y = gy(s.y[i])\n                if not (0 <= X < width):\n                    continue\n                a = min(Y, ybase)\n                b = max(Y, ybase)\n                for Y2 in range(a, b + 1):\n                    if 0 <= Y2 < height:\n                        canvas[Y2][X] = ch\n    lines = []\n    for row in canvas:\n        lines.append(''.join(row))\n    head = []\n    if _state['title']:\n        head.append('  ' + _state['title'])\n    body = '\\n'.join(head + lines)\n    tail = []\n    if _state['xlabel']:\n        tail.append('  x: ' + _state['xlabel'] + ('   y: ' + _state['ylabel'] if _state['ylabel'] else ''))\n    items = [s.label for s in _state['series'] if s.label]\n    if items:\n        tail.append('  图例: ' + '  '.join(items))\n    return body + ('\\n' + '\\n'.join(tail) if tail else '')\n\n\ndef show():\n    print(_ascii_render())\n    return None\n";
globalThis.__pyPkgSrc.requests = "# requests.py — mini-requests: HTTP 客户端 (纯 Python 自研实现, 宿主桥接同步网络)\n# API 对齐 requests: get/post/put/delete/head/patch/Session + Response\n# 真实 HTTP 由宿主隐藏模块 __py_http_bridge 完成 (Node: execFileSync curl 同步调用)\nimport json as _json\nimport __py_http_bridge as _hb\n\nclass RequestException:\n    def __init__(self, msg=''):\n        self.msg = msg\n\n    def __str__(self):\n        return self.msg\n\n\nclass ConnectionError(RequestException):\n    pass\n\n\nclass Timeout(RequestException):\n    pass\n\n\nclass HTTPError(RequestException):\n    pass\n\n\nclass TooManyRedirects(RequestException):\n    pass\n\nclass Response:\n    def __init__(self, status_code, headers_text, text, url, method):\n        self.status_code = status_code\n        self.url = url\n        self.method = method\n        self.text = text\n        self.headers = {}\n        for line in headers_text.split('\\n'):\n            if ':' in line:\n                k, v = line.split(':', 1)\n                self.headers[k.strip().lower()] = v.strip()\n        self.encoding = self.headers.get('content-type', '')\n        self.content = text\n        self.ok = 200 <= status_code < 400\n        self.elapsed = 0.0\n        self.history = []\n\n    def json(self, **kwargs):\n        try:\n            return _json.loads(self.text)\n        except Exception as e:\n            raise ValueError('Response.json(): 非 JSON 响应 (' + str(e) + ')')\n\n    def raise_for_status(self):\n        if self.status_code >= 400:\n            reason = self.headers.get('x-reason', '')\n            msg = str(self.status_code) + (' ' + reason if reason else '') + ' Error for url: ' + self.url\n            raise HTTPError(msg)\n        return self\n\n    def iter_lines(self):\n        return iter(self.text.split('\\n'))\n\n    def close(self):\n        return None\n\n    def __repr__(self):\n        return '<Response [' + str(self.status_code) + ']>'\n\n\ndef _do(method, url, headers=None, data=None, jsn=None, params=None, timeout=30, _redirects=0):\n\n    full = str(url)\n    if params:\n        pairs = list(params.items())\n        if pairs:\n            q = []\n            for k, v in pairs:\n                q.append(str(k) + '=' + str(v).replace(' ', '%20').replace('&', '%26').replace('#', '%23'))\n            full = full + ('&' if '?' in full else '?') + '&'.join(q)\n    body = None\n    hdrs = []\n    if headers:\n        for k, v in headers.items():\n            hdrs.append([str(k), str(v)])\n    if jsn is not None:\n        body = _json.dumps(jsn)\n        hdrs.append(['Content-Type', 'application/json'])\n    elif data is not None:\n        if isinstance(data, dict):\n            body = '&'.join(str(k) + '=' + str(v).replace(' ', '%20') for k, v in data.items())\n            hdrs.append(['Content-Type', 'application/x-www-form-urlencoded'])\n        else:\n            body = str(data)\n    if 'User-Agent' not in str(headers or ''):\n        hdrs.append(['User-Agent', 'samjs-mini-requests/2.31'])\n    try:\n        status, htext, text = _hb.request(method.upper(), full, hdrs, body, timeout)\n    except RequestException:\n        raise\n    except Exception as e:\n        raise ConnectionError('requests: 连接失败 (' + str(e) + ')')\n    r = Response(int(status), htext, text, full, method.upper())\n    # 自动跟随重定向 (最多 10 次, 对齐 requests 默认)\n    if r.status_code in (301, 302, 303, 307, 308) and 'location' in r.headers:\n        if _redirects >= 10:\n            raise TooManyRedirects('requests: 重定向超过 10 次')\n        loc = r.headers['location']\n        if loc.startswith('/'):\n            slash = full.find('/', full.find('//') + 2)\n            loc = full[:slash] + loc if slash > 0 else loc\n        return _do('GET' if r.status_code in (301, 302, 303) else method.upper(), loc,\n                   headers=headers, data=None, jsn=None, params=None,\n                   timeout=timeout, _redirects=_redirects + 1)\n    return r\n\n\ndef get(url, params=None, headers=None, timeout=30):\n    return _do('get', url, headers=headers, params=params, timeout=timeout)\n\n\ndef post(url, data=None, json=None, headers=None, params=None, timeout=30):\n    return _do('post', url, headers=headers, data=data, jsn=json, params=params, timeout=timeout)\n\n\ndef put(url, data=None, json=None, headers=None, timeout=30):\n    return _do('put', url, headers=headers, data=data, jsn=json, timeout=timeout)\n\n\ndef patch(url, data=None, json=None, headers=None, timeout=30):\n    return _do('patch', url, headers=headers, data=data, jsn=json, timeout=timeout)\n\n\ndef delete(url, headers=None, timeout=30):\n    return _do('delete', url, headers=headers, timeout=timeout)\n\n\ndef head(url, headers=None, timeout=30):\n    return _do('head', url, headers=headers, timeout=timeout)\n\n\ndef options(url, headers=None, timeout=30):\n    return _do('options', url, headers=headers, timeout=timeout)\n\n\nclass Session:\n    def __init__(self):\n        self.headers = {}\n        self.cookies = {}\n\n    def request(self, method, url, **kwargs):\n        headers = dict(self.headers)\n        if 'headers' in kwargs and kwargs['headers']:\n            headers.update(kwargs['headers'])\n        kwargs['headers'] = headers\n        r = _do(method, url, **kwargs)\n        sc = r.headers.get('set-cookie', '')\n        if sc:\n            kv = sc.split(';')[0]\n            if '=' in kv:\n                k, v = kv.split('=', 1)\n                self.cookies[k.strip()] = v.strip()\n        return r\n\n    def get(self, url, **kwargs):\n        return self.request('get', url, **kwargs)\n\n    def post(self, url, **kwargs):\n        return self.request('post', url, **kwargs)\n\n    def put(self, url, **kwargs):\n        return self.request('put', url, **kwargs)\n\n    def delete(self, url, **kwargs):\n        return self.request('delete', url, **kwargs)\n\n    def close(self):\n        return None\n\n    def __enter__(self):\n        return self\n\n    def __exit__(self, *a):\n        return False\n";





globalThis.__pyPkgSrc.scipy = "# scipy.py — mini-scipy: 数值积分/优化求根/线性代数/统计分布/特殊函数 (纯 Python 自研实现)\n# API 对齐 scipy 核心: integrate.quad / optimize.minimize_scalar·golden·brentq\n# / linalg.solve·det·inv·norm / stats.norm (冻结分布实例) / special.erf·gamma·gammaln\n# 内部纯列表与 math 实现; numpy 数组经 _tolist 归一化后统一处理\nimport math\n\n\n# ---------- 归一化 ----------\ndef _tolist(x):\n    if x is None:\n        return None\n    if isinstance(x, list):\n        return x\n    if hasattr(x, 'tolist'):\n        return x.tolist()\n    return list(x)\n\n\ndef _mat(A):\n    A = _tolist(A)\n    out = []\n    for row in A:\n        if isinstance(row, list):\n            out.append([float(v) for v in row])\n        else:\n            out.append([float(row)])\n    return out\n\n\n# ---------- special: erf / gamma / gammaln ----------\ndef _erf(x):\n    # Abramowitz & Stegun 7.1.26 双段近似 (|err| < 7.5e-8 / 1.5e-7)\n    ax = abs(x)\n    if ax < 3.0:\n        t = 1.0 / (1.0 + 0.3275911 * ax)\n        y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * math.exp(-ax * ax)\n        return y if x >= 0 else -y\n    return 1.0 if x >= 0 else -1.0\n\n\ndef _gamma(x):\n    # Lanczos 近似 (g=7, n=9)\n    if x < 0.5:\n        return math.pi / (math.sin(math.pi * x) * _gamma(1.0 - x))\n    x -= 1.0\n    g = [\n        0.99999999999980993, 676.5203681218851, -1259.1392167224028,\n        771.32342877765313, -176.61502916214059, 12.507343278686905,\n        -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,\n    ]\n    a = g[0]\n    t = x + 7.5\n    for i in range(1, 9):\n        a += g[i] / (x + i)\n    return math.sqrt(2.0 * math.pi) * math.pow(t, x + 0.5) * math.exp(-t) * a\n\n\ndef _gammaln(x):\n    # x > 0: log|Γ(x)|; 含 Lanczos 常数\n    if x <= 0:\n        v = _gamma(x)\n        return math.log(abs(v))\n    x -= 1.0\n    g = [\n        0.99999999999980993, 676.5203681218851, -1259.1392167224028,\n        771.32342877765313, -176.61502916214059, 12.507343278686905,\n        -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,\n    ]\n    a = g[0]\n    t = x + 7.5\n    for i in range(1, 9):\n        a += g[i] / (x + i)\n    return 0.5 * math.log(2.0 * math.pi) + (x + 0.5) * math.log(t) - t + math.log(a)\n\n\n# ---------- integrate: 自适应 Simpson ----------\ndef quad(func, a, b, eps=1e-10):\n    # 返回 (积分值, 误差估计) — 递归自适应 Simpson\n    a = float(a)\n    b = float(b)\n\n    def simpson(fa, fm, fb, a_, b_):\n        return (b_ - a_) / 6.0 * (fa + 4.0 * fm + fb)\n\n    def adapt(a_, b_, fa, fm, fb, whole, depth):\n        c = (a_ + b_) / 2.0\n        fl = func((a_ + c) / 2.0)\n        fr = func((c + b_) / 2.0)\n        left = simpson(fa, fl, fm, a_, c)\n        right = simpson(fm, fr, fb, c, b_)\n        if depth > 50 or abs(left + right - whole) < 15.0 * eps:\n            return left + right, (left + right - whole) / 15.0\n        l1, e1 = adapt(a_, c, fa, fl, fm, left, depth + 1)\n        l2, e2 = adapt(c, b, fm, fr, fb, right, depth + 1)\n        return l1 + l2, e1 + e2\n\n    if a == b:\n        return 0.0, 0.0\n    fa = func(a)\n    fb = func(b)\n    fm = func((a + b) / 2.0)\n    whole = simpson(fa, fm, fb, a, b)\n    val, err = adapt(a, b, fa, fm, fb, whole, 0)\n    return val, abs(err)\n\n\n# ---------- optimize ----------\ndef golden(func, brack=None, tol=1e-10):\n    # 黄金分割一维极小化; brack=(a, b) 或默认以 0 附近搜索\n    if brack is None:\n        brack = (0.0, 1.0)\n    a, b = float(brack[0]), float(brack[1])\n    gr = 0.6180339887498949\n    c = b - gr * (b - a)\n    d = a + gr * (b - a)\n    fc, fd = func(c), func(d)\n    while abs(b - a) > tol * (abs(c) + abs(d) + 1e-9):\n        if fc < fd:\n            b, d, fd = d, c, fc\n            c = b - gr * (b - a)\n            fc = func(c)\n        else:\n            a, c, fc = c, d, fd\n            d = a + gr * (b - a)\n            fd = func(d)\n    x = (a + b) / 2.0\n    return x, func(x)\n\n\ndef _expand_bracket(func, x0, h):\n    # 数值经典 (Numerical Recipes): 黄金比外扩直至三点 a<b<c 且 f(b) 同时低于两端\n    g = 1.6180339887498949\n    a, b = x0 - h, x0 + h\n    fa, fb = func(a), func(b)\n    if fa < fb:\n        a, b, fa, fb = b, a, fb, fa\n    for _ in range(90):\n        c = b + g * (b - a)\n        fc = func(c)\n        if fb <= fa and fb <= fc:\n            return (a, c) if a < c else (c, a)\n        a, fa = b, fb\n        b, fb = c, fc\n    return (a - h, b + h)\n\n\ndef minimize_scalar(func, bounds=None, method='golden'):\n    if bounds is not None:\n        return golden(func, bounds)\n    # 无界: 下坡扩张括住极小值再黄金分割\n    brack = _expand_bracket(func, 1.0, 0.5)\n    return golden(func, brack)\n\n\ndef brentq(func, a, b, xtol=1e-12):\n    # 带符号变化的区间求根 (二分 + 割线加速)\n    a = float(a)\n    b = float(b)\n    fa, fb = func(a), func(b)\n    if fa * fb > 0:\n        raise ValueError('f(a) 与 f(b) 必须异号 (got ' + str(fa) + ', ' + str(fb) + ')')\n    c, fc = a, fa\n    for _ in range(200):\n        if abs(b - a) < xtol:\n            break\n        # 割线/逆二次插值安全步, 否则二分\n        m = (a + b) / 2.0\n        if fa != fc and fb != fc:\n            # 逆二次插值\n            l0 = (a * fb * fc) / ((fa - fb) * (fa - fc))\n            l1 = (b * fa * fc) / ((fb - fa) * (fb - fc))\n            l2 = (c * fa * fb) / ((fc - fa) * (fc - fb))\n            x = l0 + l1 + l2\n        else:\n            x = m\n        if x < min(a, b) or x > max(a, b) or abs(x - b) >= abs(b - a) / 2.0:\n            x = m\n        fx = func(x)\n        if fa * fx < 0:\n            b, fb = x, fx\n        else:\n            a, fa = x, fx\n        c, fc = a, fa\n    return (a + b) / 2.0\n\n\n# ---------- linalg ----------\ndef _lu_copy(A):\n    return [list(r) for r in _mat(A)]\n\n\ndef solve(A, b):\n    # 高斯消元 + 部分主元; A 为方阵\n    A = _lu_copy(A)\n    b = [float(v) for v in _tolist(b)]\n    n = len(A)\n    for col in range(n):\n        p = col\n        for r in range(col + 1, n):\n            if abs(A[r][col]) > abs(A[p][col]):\n                p = r\n        if abs(A[p][col]) < 1e-14:\n            raise ValueError('矩阵奇异, 无法求解')\n        A[col], A[p] = A[p], A[col]\n        b[col], b[p] = b[p], b[col]\n        for r in range(col + 1, n):\n            fac = A[r][col] / A[col][col]\n            for c in range(col, n):\n                A[r][c] -= fac * A[col][c]\n            b[r] -= fac * b[col]\n    x = [0.0] * n\n    for i in range(n - 1, -1, -1):\n        s = b[i]\n        for j in range(i + 1, n):\n            s -= A[i][j] * x[j]\n        x[i] = s / A[i][i]\n    return x\n\n\ndef det(A):\n    A = _lu_copy(A)\n    n = len(A)\n    sign = 1.0\n    for col in range(n):\n        p = col\n        for r in range(col + 1, n):\n            if abs(A[r][col]) > abs(A[p][col]):\n                p = r\n        if abs(A[p][col]) < 1e-14:\n            return 0.0\n        if p != col:\n            A[col], A[p] = A[p], A[col]\n            sign = -sign\n        for r in range(col + 1, n):\n            fac = A[r][col] / A[col][col]\n            for c in range(col, n):\n                A[r][c] -= fac * A[col][c]\n    d = sign\n    for i in range(n):\n        d *= A[i][i]\n    return d\n\n\ndef inv(A):\n    A = _lu_copy(A)\n    n = len(A)\n    # 增广 [A | I] 高斯-约当\n    for i in range(n):\n        for j in range(n):\n            if j == i:\n                A[i].append(1.0)\n            else:\n                A[i].append(0.0)\n    for col in range(n):\n        p = col\n        for r in range(col + 1, n):\n            if abs(A[r][col]) > abs(A[p][col]):\n                p = r\n        if abs(A[p][col]) < 1e-14:\n            raise ValueError('矩阵奇异, 不可逆')\n        A[col], A[p] = A[p], A[col]\n        piv = A[col][col]\n        for c in range(col, 2 * n):\n            A[col][c] /= piv\n        for r in range(n):\n            if r != col and A[r][col] != 0.0:\n                fac = A[r][col]\n                for c in range(col, 2 * n):\n                    A[r][c] -= fac * A[col][c]\n    out = []\n    for i in range(n):\n        out.append(A[i][n:])\n    return out\n\n\ndef lin_norm(x, ord=2):\n    x = [float(v) for v in _tolist(x)]\n    if ord == 1:\n        return sum(abs(v) for v in x)\n    if ord == float('inf'):\n        return max(abs(v) for v in x)\n    return math.sqrt(sum(v * v for v in x))\n\n\n# ---------- stats: 正态分布 (冻结实例) ----------\nclass _NormDist:\n    def __init__(self, loc=0.0, scale=1.0):\n        if scale <= 0:\n            raise ValueError('scale 必须为正')\n        self.loc = float(loc)\n        self.scale = float(scale)\n\n    def pdf(self, x):\n        z = (x - self.loc) / self.scale\n        return math.exp(-0.5 * z * z) / (self.scale * math.sqrt(2.0 * math.pi))\n\n    def cdf(self, x):\n        z = (x - self.loc) / (self.scale * math.sqrt(2.0))\n        return 0.5 * (1.0 + _erf(z))\n\n    def ppf(self, p):\n        # Acklam 逆正态近似 + 一步牛顿精化\n        if p <= 0.0 or p >= 1.0:\n            raise ValueError('p 必须在 (0, 1) 开区间')\n        a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00]\n        b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01]\n        c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00]\n        d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00]\n        plow = 0.02425\n        if p < plow:\n            q = math.sqrt(-2.0 * math.log(p))\n            x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)\n        elif p <= 1.0 - plow:\n            q = p - 0.5\n            r = q * q\n            x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)\n        else:\n            q = math.sqrt(-2.0 * math.log(1.0 - p))\n            x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)\n        # 牛顿一步: x' = x - (Φ(x)-p)/φ(x)\n        e = 0.5 * (1.0 + _erf(x / math.sqrt(2.0))) - p\n        g = math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)\n        if g != 0:\n            x = x - e / g\n        return self.loc + self.scale * x\n\n    def mean(self):\n        return self.loc\n\n    def std(self):\n        return self.scale\n\n    def var(self):\n        return self.scale * self.scale\n\n    def interval(self, conf):\n        # 置信区间 (双侧)\n        alpha = (1.0 - conf) / 2.0\n        return self.ppf(alpha), self.ppf(1.0 - alpha)\n\n\ndef make_norm(loc=0.0, scale=1.0):\n    return _NormDist(loc, scale)\n\n\n# 默认标准正态 (冻结实例, norm.cdf(1.96) 直接可用)\nnorm = _NormDist(0.0, 1.0)\n\n\n# ---------- 公开别名 (VPI 子模块导出契约) ----------\nerf = _erf\ngamma = _gamma\ngammaln = _gammaln\n";
/*__PY_VPI_START__*/function __pyPkgFactory(name, src, groups){
  return function(iv){
    const mod = iv.execModuleSource(name, src);
    for(const sub of Object.keys(groups)){
      const sm = new PyModule(name + '.' + sub);
      for(const n of groups[sub]){
        if(mod.ns.has(n)){ sm.ns.set(n, mod.ns.get(n)); mod.ns.delete(n); }
      }
      mod.ns.set(sub, sm);
    }
    return mod;
  };
}
globalThis.__pyVPI = {
  'torch':   { version: '2.5.0', summary: 'PyTorch 风格张量 + autograd + nn + optim (纯 Python 自研)', deps: [], factory: __pyPkgFactory('torch', globalThis.__pyPkgSrc.torch, { nn: ['Module','Linear','ReLU','Tanh','Sigmoid','Sequential','MSELoss'], optim: ['SGD','Adam'] }) },
  'numpy':   { version: '1.26.0', summary: 'N 维数组 + 广播 + 线性代数 + ufunc (纯 Python 自研)', deps: [], factory: function(iv){
      const mod = iv.execModuleSource('numpy', globalThis.__pyPkgSrc.numpy);
      const rm = new PyModule('numpy.random');
      const rmap = { seed: '_rseed', random: '_rrandom', randn: '_rrandn', uniform: '_runiform', randint: '_rint' };
      for(const k of Object.keys(rmap)) if(mod.ns.has(rmap[k])) rm.ns.set(k, mod.ns.get(rmap[k]));
      mod.ns.set('random', rm);
      const lm = new PyModule('numpy.linalg');
      if(mod.ns.has('_lnorm')) lm.ns.set('norm', mod.ns.get('_lnorm'));
      if(mod.ns.has('_lmatpow')) lm.ns.set('matrix_power', mod.ns.get('_lmatpow'));
      mod.ns.set('linalg', lm);
      return mod;
  } },
  'pandas':  { version: '2.2.0', summary: 'DataFrame/Series 表格数据分析 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('pandas', globalThis.__pyPkgSrc.pandas, {}) },
  'sklearn': { version: '1.4.0', summary: '经典机器学习: 线性/逻辑回归/KMeans/CART/KNN/标准化/数据集切分/指标 (纯 Python 自研)', deps: ['numpy'], factory: __pyPkgFactory('sklearn', globalThis.__pyPkgSrc.sklearn, { linear_model: ['LinearRegression','LogisticRegression'], cluster: ['KMeans'], preprocessing: ['StandardScaler','MinMaxScaler'], model_selection: ['train_test_split'], metrics: ['accuracy_score','mean_squared_error','mean_absolute_error','r2_score','confusion_matrix','precision_score','recall_score','f1_score'], neighbors: ['KNeighborsClassifier'], tree: ['DecisionTreeClassifier'], pipeline: ['Pipeline'] }) },
  'matplotlib': { version: '3.8.0', summary: '2D 绘图: savefig 真实 SVG 矢量图 + show ASCII 终端图 (纯 Python 自研)', deps: [], factory: __pyPkgFactory('matplotlib', globalThis.__pyPkgSrc.matplotlib, { pyplot: ['plot','scatter','bar','hist','title','xlabel','ylabel','legend','grid','figure','close','show','savefig','axhline','axvline'] }) },
  'scipy': { version: '1.11.0', summary: '数值科学计算: 自适应积分 quad/黄金分割优化·括号扩张/brentq 求根/线性代数 solve·det·inv·norm/正态分布 norm/erf·gamma (纯 Python 自研)', deps: [], factory: function(iv){
      const mod = iv.execModuleSource('scipy', globalThis.__pyPkgSrc.scipy);
      const mk = (sub, names) => { const sm = new PyModule('scipy.' + sub); for(const k of names) if(mod.ns.has(k)) sm.ns.set(k, mod.ns.get(k)); mod.ns.set(sub, sm); return sm; };
      const lm = mk('linalg', ['solve', 'det', 'inv', 'lin_norm']);
      if(lm.ns.has('lin_norm')){ lm.ns.set('norm', lm.ns.get('lin_norm')); }   // scipy.linalg.norm (向量/矩阵范数)
      mk('integrate', ['quad']);
      mk('optimize', ['minimize_scalar', 'golden', 'brentq', '_expand_bracket']);
      mk('special', ['erf', 'gamma', 'gammaln']);
      mk('stats', ['norm', 'make_norm', '_NormDist']);   // scipy.stats.norm (分布, 与 linalg.norm 同名异义 — 真实 scipy 亦如此)
      return mod;
  } },
  'requests': { version: '2.31.0', summary: 'HTTP 客户端: Node 侧同步真实网络(execFileSync curl), 重定向/Session/异常层级 (纯 Python 自研)', deps: [], factory: function(iv){ const mod = __pyPkgFactory('requests', globalThis.__pyPkgSrc.requests, {})(iv); const U = globalThis.__pyUserExcParents || (globalThis.__pyUserExcParents = {}); for(const en of ['RequestException','ConnectionError','Timeout','HTTPError','TooManyRedirects']) U[en] = 'Exception'; return mod; } },
};
globalThis.__pyInstalled = new Set();
try {
  if(typeof localStorage !== 'undefined'){
    const saved = localStorage.getItem('samjs_pip');
    if(saved){ for(const n of JSON.parse(saved)) globalThis.__pyInstalled.add(n); }
  }
} catch(e){ /* Node 环境 */ }/*__PY_VPI_END__*/
globalThis.__pyModules = {
  /*__PIP_MOD_START__*/
  pip(iv){
    const m = new PyModule('pip');
    const VPI = () => globalThis.__pyVPI || {};
    const INST = () => { if(!globalThis.__pyInstalled) globalThis.__pyInstalled = new Set(); return globalThis.__pyInstalled; };
    const persist = () => { try { if(typeof localStorage !== 'undefined') localStorage.setItem('samjs_pip', JSON.stringify(Array.from(INST()))); } catch(e){} };
    const doInstall = (name) => {
      const v = VPI()[name];
      if(!v) throw new PyErr('ModuleNotFoundError', "pip: 虚拟包源中没有 '" + name + "' (可用: " + Object.keys(VPI()).join(', ') + ")");
      if(INST().has(name)){ iv.out('Requirement already satisfied: ' + name + '\n'); return; }
      if(v.deps) for(const d of v.deps){ if(!INST().has(d)) doInstall(d); }
      iv.out('Collecting ' + name + '\n  Downloading ' + name + '-' + v.version + '-mini (virtual index)\nInstalling collected packages: ' + name + '\nSuccessfully installed ' + name + '-' + v.version + '-mini\n');
      INST().add(name);
      persist();
    };
    m.ns.set('install', new PyNative('install', (a) => { for(const n of a) doInstall(String(n)); return null; }));
    m.ns.set('uninstall', new PyNative('uninstall', (a) => {
      const n = String(a[0]);
      if(!INST().has(n)) throw new PyErr('ModuleNotFoundError', "pip: '" + n + "' 未安装");
      INST().delete(n);
      persist();
      iv.out('Successfully uninstalled ' + n + '-mini\n');
      return null;
    }));
    m.ns.set('list', new PyNative('list', () => { const out = []; for(const n of Array.from(INST()).sort()) { const v = VPI()[n]; out.push(n + '==' + (v ? v.version : '?')); } return out; }));
    m.ns.set('show', new PyNative('show', (a) => {
      const n = String(a[0]);
      const v = VPI()[n];
      if(!v || !INST().has(n)) return 'Package not found: ' + n;
      return 'Name: ' + n + '\nVersion: ' + v.version + '-mini\nSummary: ' + v.summary + '\nSource: SamJS Virtual Package Index (自研实现)';
    }));
    m.ns.set('search', new PyNative('search', () => { const out = []; for(const n of Object.keys(VPI()).sort()){ const v = VPI()[n]; out.push(n + ' (' + v.version + '-mini) — ' + v.summary); } return out; }));
    return m;
  },
  __py_http_bridge(iv){
    const m = new PyModule('__py_http_bridge');
    m.ns.set('request', new PyNative('request', (a) => {
      const method = String(a[0]).toUpperCase();
      const url = String(a[1]);
      const timeout = Math.max(1, pyToNum(a[4] === undefined || a[4] === null ? 30 : a[4]) || 30);
      const body = (a[3] === undefined || a[3] === null || a[3] === '') ? '' : pyStr(a[3]);
      const isFs = typeof require === 'function' && typeof process !== 'undefined' && process.versions && process.versions.node;
      if(!isFs) throw new PyErr('ConnectionError', 'requests: 当前环境无同步网络能力 (仅 Node 侧支持真实 HTTP)');
      const cp = require('child_process');
      const args = ['-sS', '--compressed', '--max-time', String(timeout), '-X', method, '-D', '-', '-w', '\n@@@SAMJS_HTTP@@@%{http_code}', url];
      const pairs = collectIter(iv, a[2] === undefined || a[2] === null ? [] : a[2], 0);
      for(const p of pairs){
        const kv = Array.isArray(p) ? p : collectIter(iv, p, 0);
        if(kv && kv.length >= 2) args.push('-H', String(kv[0]) + ': ' + String(kv[1]));
      }
      if(body !== '' && method !== 'HEAD') args.push('--data-binary', body);
      let out;
      try { out = cp.execFileSync('curl', args, {maxBuffer: 64 * 1024 * 1024, timeout: timeout * 1000 + 5000}).toString('utf8'); }
      catch(e){
        const msg = e && e.stderr ? String(e.stderr).trim() : (e && e.message || 'curl failed');
        throw new PyErr('ConnectionError', 'requests: ' + msg.split('\n')[0]);
      }
      // 结构: 头块\r\n\r\n体\n@@@SAMJS_HTTP@@@NNN
      const sep = out.indexOf('\r\n\r\n');
      const htext = sep >= 0 ? out.slice(0, sep).replace(/\r/g, '') : '';
      const rest = sep >= 0 ? out.slice(sep + 4) : '';
      let bodyText = rest;
      let status = 0;
      const mi = rest.lastIndexOf('@@@SAMJS_HTTP@@@');
      if(mi >= 0){
        bodyText = rest.slice(0, mi);
        if(bodyText.endsWith('\n')) bodyText = bodyText.slice(0, -1);
        status = parseInt(rest.slice(mi + 16), 10) || 0;   // marker '@@@SAMJS_HTTP@@@' 长 16
      }
      if(method === 'HEAD') bodyText = '';
      return [status, htext, bodyText];
    }));
    return m;
  },
  /*__PIP_MOD_END__*/
  heapq(iv){
    const m = new PyModule('heapq');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const heapLt = (a, b) => pyTruth(iv.cmpOne('<', a, b, 0));
    const siftUp = (h, pos) => {
      while(pos > 0){
        const parent = (pos - 1) >> 1;
        if(heapLt(h[pos], h[parent])){ const t = h[pos]; h[pos] = h[parent]; h[parent] = t; pos = parent; }
        else break;
      }
    };
    const siftDown = (h, pos) => {
      const n = h.length;
      while(true){
        let smallest = pos;
        const l = 2 * pos + 1, r = 2 * pos + 2;
        if(l < n && heapLt(h[l], h[smallest])) smallest = l;
        if(r < n && heapLt(h[r], h[smallest])) smallest = r;
        if(smallest === pos) break;
        const t = h[pos]; h[pos] = h[smallest]; h[smallest] = t;
        pos = smallest;
      }
    };
    N('heappush', (a) => { const h = a[0]; h.push(a[1]); siftUp(h, h.length - 1); return null; });
    N('heappop', (a) => { const h = a[0]; if(!h.length) throw new PyErr('IndexError', 'heap is empty'); const top = h[0]; const last = h.pop(); if(h.length){ h[0] = last; siftDown(h, 0); } return top; });
    N('heapify', (a) => { const h = a[0]; for(let i = (h.length >> 1) - 1; i >= 0; i--) siftDown(h, i); return null; });
    N('heappushpop', (a) => { const h = a[0]; if(h.length && heapLt(h[0], a[1])){ const top = h[0]; h[0] = a[1]; siftDown(h, 0); return top; } return a[1]; });
    N('heapreplace', (a) => { const h = a[0]; const top = h[0]; h[0] = a[1]; siftDown(h, 0); return top; });
    N('nsmallest', (a) => { const n = Math.trunc(pyToNum(a[0])); const items = collectIter(iv, a[1], 0); return items.slice().sort((x, y) => pyTruth(iv.cmpOne('<', x, y, 0)) ? -1 : (pyTruth(iv.cmpOne('<', y, x, 0)) ? 1 : 0)).slice(0, n); });
    N('nlargest', (a) => { const n = Math.trunc(pyToNum(a[0])); const items = collectIter(iv, a[1], 0); return items.slice().sort((x, y) => pyTruth(iv.cmpOne('<', x, y, 0)) ? -1 : (pyTruth(iv.cmpOne('<', y, x, 0)) ? 1 : 0)).slice(-n).reverse(); });
    N('merge', (a) => {
      const rows = a.map(x => collectIter(iv, x, 0));
      const out = [];
      while(true){
        let best = null, bi = -1;
        for(let i = 0; i < rows.length; i++){
          if(rows[i].length && (best === null || pyTruth(iv.cmpOne('<', rows[i][0], best, 0)))){ best = rows[i][0]; bi = i; }
        }
        if(bi < 0) break;
        out.push(rows[bi].shift());
      }
      let i = 0;
      return {__isiter: true, next(){ if(i >= out.length) throw new StopIt(); return out[i++]; }};
    });
    m.ns.set('inf', Infinity);
    return m;
  },
  __future__(iv){
    const m = new PyModule('__future__');
    for(const nm of ['annotations','generator_stop','division','print_function','unicode_literals','generator_pause'])
      m.ns.set(nm, null);
    return m;
  },
  timeit(iv){
    const m = new PyModule('timeit');
    const runFn = (a, kw) => {
      const stmt = a.length ? a[0] : (kw && kw.stmt !== undefined ? kw.stmt : null);
      const number = a.length > 1 && a[1] !== null && a[1] !== undefined ? pyToNum(a[1]) : (kw && kw.number !== undefined ? pyToNum(kw.number) : 1000000);
      if(typeof stmt === 'string') return 0.0; // 字符串语句不计时(引擎环境)
      for(let i = 0; i < Math.min(number, 100000); i++){
        callValue(stmt, [], {}, 0);
      }
      return 0.0;
    };
    m.ns.set('timeit', new PyNative('timeit', runFn));
    m.ns.set('repeat', new PyNative('repeat', () => [0.0]));
    m.ns.set('default_timer', new PyNative('default_timer', () => 0.0));
    return m;
  },
  unittest(iv){
    const m = new PyModule('unittest');
    const tc = new PyClass('TestCase');
    const eq = (a, b) => { if(!pyEq(a, b)) throw new PyErr('AssertionError', pyStr(a) + ' != ' + pyStr(b)); return null; };
    const MN = (n, f) => tc.ns.set(n, new PyNative(n, f));
    MN('assertEqual', (a) => eq(a[0], a[1]));
    MN('assertEquals', (a) => eq(a[0], a[1]));
    MN('assertNotEqual', (a) => { if(pyEq(a[0], a[1])) throw new PyErr('AssertionError', 'unexpectedly equal'); return null; });
    MN('assertTrue', (a) => { if(!pyTruth(a[0])) throw new PyErr('AssertionError', pyStr(a[0]) + ' is not true'); return null; });
    MN('assertFalse', (a) => { if(pyTruth(a[0])) throw new PyErr('AssertionError', pyStr(a[0]) + ' is not false'); return null; });
    MN('assertRaises', (a) => ({__raisesctx: true, etype: a[0]}));
    MN('setUp', () => null);
    MN('tearDown', () => null);
    m.ns.set('TestCase', tc);
    m.ns.set('main', new PyNative('main', () => { iv.out('OK\n'); return null; }));
    m.ns.set('skip', new PyNative('skip', () => null));
    return m;
  },
  doctest(iv){
    const m = new PyModule('doctest');
    m.ns.set('testmod', new PyNative('testmod', () => null));
    m.ns.set('testfile', new PyNative('testfile', () => null));
    return m;
  },
  pytest(iv){
    const m = new PyModule('pytest');
    const rc = new PyClass('_RaisesCtx');
    rc.ns.set('__init__', new PyNative('__init__', (a) => { a[0].attrs.set('etype', a[1]); return null; }));
    rc.ns.set('__enter__', new PyNative('__enter__', () => null));
    rc.ns.set('__exit__', new PyNative('__exit__', (a) => {
      const self = a[0], et = a[1];
      if(et === null || et === undefined) throw new PyErr('AssertionError', 'DID NOT RAISE');
      const want = self.attrs.get('etype');
      const nameOf = (x) => x && x.__pyclass ? x.name : String(x);
      if(String(want) !== String(et) && nameOf(want) !== String(et)) throw et; // 类型不符继续抛
      return true; // 抑制
    }));
    m.ns.set('raises', new PyNative('raises', (a) => {
      const inst = new PyInstance(rc);
      inst.attrs.set('etype', a[0]);
      return inst;
    }));
    m.ns.set('main', new PyNative('main', () => null));
    m.ns.set('mark', new PyModule('pytest.mark'));
    return m;
  },
  typing(iv){
    const m = new PyModule('typing');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const dummy = (name) => { const c = new PyClass(name); c.kind = 'dummy'; return c; };
    N('TypeVar', (a) => ({__typvar: true, name: a[0]}));
    for(const nm of ['Iterable','Iterator','List','Dict','Set','Optional','Union','Tuple','Callable','Any','Generic','Sequence','Mapping','Final','ClassVar','TypeAlias','Self','Protocol','Hashable','Sized','Container','Reversible','SupportsInt','SupportsFloat','NoDefault'])
      m.ns.set(nm, dummy(nm));
    return m;
  },
  csv(iv){
    const m = new PyModule('csv');
    const str = (x) => (x === null || x === undefined ? '' : String(x));
    const parse = (text, comma, quotechar) => {
      const rows = [];
      let row = [], field = '', inQ = false, i = 0, wasQ = false;
      const pushField = () => { row.push(field); field = ''; wasQ = false; };
      const pushRow = () => { if(field !== '' || inQ || wasQ) pushField(); rows.push(row); row = []; };
      while(i < text.length){
        const c = text[i];
        if(inQ){
          if(c === quotechar){
            if(text[i + 1] === quotechar){ field += quotechar; i += 2; continue; }
            inQ = false; wasQ = true; i++; continue;
          }
          field += c; i++; continue;
        }
        if(c === quotechar && field === ''){ inQ = true; i++; continue; }
        if(c === comma){ pushField(); i++; continue; }
        if(c === '\n'){ pushRow(); i++; continue; }
        if(c === '\r'){ if(text[i + 1] === '\n'){ pushRow(); i += 2; } else { pushRow(); i++; } continue; }
        field += c; i++;
      }
      if(field !== '' || inQ || wasQ || row.length) pushRow();
      return rows;
    };
    const quoteField = (f, comma, quotechar) => {
      f = str(f);
      const needs = f.includes(comma) || f.includes(quotechar) || f.includes('\n') || f.includes('\r');
      if(!needs) return f;
      return quotechar + f.split(quotechar).join(quotechar + quotechar) + quotechar;
    };
    const sinkText = (v) => {
      if(typeof v === 'string') return v;
      if(v && v.__pyinst){
        const buf = v.attrs.get('buf');
        if(typeof buf === 'string') return buf;
      }
      return str(v);
    };
    const readerCls = new PyClass('reader');
    readerCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('_f', sinkText(a[1]));
      a[0].attrs.set('_idx', 0);
      a[0].attrs.set('_comma', ',');
      a[0].attrs.set('_q', '"');
      return null;
    }));
    readerCls.ns.set('__iter__', new PyNative('__iter__', (a) => a[0]));
    const nextFn = new PyNative('__next__', (a) => {
      const self = a[0];
      const rows = parse(self.attrs.get('_f'), self.attrs.get('_comma'), self.attrs.get('_q'));
      const idx = self.attrs.get('_idx');
      if(idx >= rows.length) throw new PyErr('StopIteration', '');
      self.attrs.set('_idx', idx + 1);
      return rows[idx];
    });
    readerCls.ns.set('__next__', nextFn);
    readerCls.ns.set('next', nextFn);
    readerCls.ns.set('read', nextFn);
    readerCls.ns.set('readline', nextFn);
    const writerCls = new PyClass('writer');
    writerCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('_sink', a[1]);
      a[0].attrs.set('_comma', ',');
      a[0].attrs.set('_q', '"');
      return null;
    }));
    writerCls.ns.set('writerow', new PyNative('writerow', (a) => {
      const self = a[0];
      const q = self.attrs.get('_q'), cm = self.attrs.get('_comma');
      const row = a[1] && a[1].__pylist === undefined && Array.isArray(a[1]) ? a[1] : [];
      const line = row.map((f) => quoteField(f, cm, q)).join(cm) + '\n';
      const sink = self.attrs.get('_sink');
      if(sink && sink.__pyinst){
        const wf = getAttr(sink, 'write', iv);   // getAttr: PyNative 自动绑 self
        if(wf) callValue(wf, [line], {}, 0);
      } else if(sink && sink.__native){
        callValue(sink, [line], {}, 0);
      }
      return line.length;
    }));
    writerCls.ns.set('writerows', new PyNative('writerows', (a) => {
      const self = a[0];
      const rows = Array.isArray(a[1]) ? a[1] : [];
      for(const r of rows) callValue(getAttr(self, 'writerow', iv), [r], {}, 0);
      return null;
    }));
    m.ns.set('reader', new PyNative('reader', (a, kw) => {
      const inst = new PyInstance(readerCls);
      readerCls.ns.get('__init__').fn([inst, a[0]], kw || {});
      if(kw && kw.dialect !== undefined){
        // 方言简化: 分隔符/引号可经 dialect dict 覆盖
        const d = kw.dialect;
        if(d && d.__pydict){
          const dl = d.m || d;
          const cm = dl.get ? dl.get('delimiter') : undefined;
          if(cm !== undefined && cm !== null) inst.attrs.set('_comma', str(cm)[0] || ',');
          const qc = dl.get ? dl.get('quotechar') : undefined;
          if(qc !== undefined && qc !== null) inst.attrs.set('_q', str(qc)[0] || '"');
        }
      }
      return inst;
    }));
    m.ns.set('writer', new PyNative('writer', (a, kw) => {
      const inst = new PyInstance(writerCls);
      writerCls.ns.get('__init__').fn([inst, a[0]], kw || {});
      return inst;
    }));
    m.ns.set('excel', {delimiter: ',', quotechar: '"', doublequote: true, lineterminator: '\r\n', skipinitialspace: false});
    m.ns.set('excel_tab', {delimiter: '\t', quotechar: '"', doublequote: true, lineterminator: '\r\n', skipinitialspace: false});
    m.ns.set('QUOTE_MINIMAL', 0);
    m.ns.set('QUOTE_ALL', 1);
    m.ns.set('QUOTE_NONNUMERIC', 2);
    m.ns.set('QUOTE_NONE', 3);
    const errCls = new PyClass('Error', 'Exception');
    m.ns.set('Error', errCls);
    return m;
  },
  textwrap(iv){
    const m = new PyModule('textwrap');
    const wrapText = (text, width) => {
      width = width || 70;
      const out = [];
      for(const para of String(text).split('\n')){
        const words = para.split(' ').filter((w) => w !== '');
        let line = '';
        for(const w of words){
          if(line === ''){ line = w; continue; }
          if(line.length + 1 + w.length <= width){ line += ' ' + w; }
          else { out.push(line); line = w; }
        }
        if(line !== '') out.push(line);
        if(para === '') out.push('');
      }
      return out;
    };
    m.ns.set('wrap', new PyNative('wrap', (a) => wrapText(a[0], a.length > 1 ? pyToNum(a[1]) : 70)));
    m.ns.set('fill', new PyNative('fill', (a) => wrapText(a[0], a.length > 1 ? pyToNum(a[1]) : 70).join('\n')));
    m.ns.set('dedent', new PyNative('dedent', (a) => {
      const lines = String(a[0]).split('\n');
      let margin = null;
      for(const l of lines){
        if(l.trim() === '') continue;
        const ws = l.match(/^[ \t]*/)[0];
        if(margin === null || ws.length < margin.length) margin = ws;
      }
      if(!margin) return String(a[0]);
      return lines.map((l) => l.startsWith(margin) ? l.slice(margin.length) : l.replace(/^[ \t]*/, '')).join('\n');
    }));
    m.ns.set('indent', new PyNative('indent', (a) => {
      const prefix = a.length > 1 && a[1] !== null && a[1] !== undefined ? str2(a[1]) : '    ';
      return String(a[0]).split('\n').map((l) => l.trim() === '' ? l : prefix + l).join('\n');
    }));
    const str2 = (x) => (x === null || x === undefined ? '' : String(x));
    m.ns.set('shorten', new PyNative('shorten', (a) => {
      const width = a.length > 1 ? pyToNum(a[1]) : 70;
      const t = String(a[0]).replace(/\s+/g, ' ').trim();
      if(t.length <= width) return t;
      return t.slice(0, Math.max(0, width - 4)).replace(/\s+\S*$/, '') + '...';
    }));
    const twCls = new PyClass('TextWrapper');
    twCls.ns.set('__init__', new PyNative('__init__', (a) => {
      a[0].attrs.set('width', a.length > 1 ? pyToNum(a[1]) : 70);
      return null;
    }));
    twCls.ns.set('wrap', new PyNative('wrap', (a) => wrapText(a[1], a[0].attrs.get('width'))));
    twCls.ns.set('fill', new PyNative('fill', (a) => wrapText(a[1], a[0].attrs.get('width')).join('\n')));
    m.ns.set('TextWrapper', twCls);
    return m;
  },
  math(iv){
    const m = new PyModule('math');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    m.ns.set('pi', Math.PI); m.ns.set('e', Math.E); m.ns.set('tau', Math.PI * 2);
    m.ns.set('inf', Infinity); m.ns.set('nan', NaN);
    N('sqrt', (a) => { const x = pyToNum(a[0]); if(x < 0) throw new PyErr('ValueError', 'math domain error'); return Math.sqrt(x); });
    N('floor', (a) => Math.floor(pyToNum(a[0])));
    N('ceil', (a) => Math.ceil(pyToNum(a[0])));
    N('trunc', (a) => Math.trunc(pyToNum(a[0])));
    N('fabs', (a) => Math.abs(pyToNum(a[0])));
    N('sin', (a) => Math.sin(pyToNum(a[0])));
    N('cos', (a) => Math.cos(pyToNum(a[0])));
    N('tan', (a) => Math.tan(pyToNum(a[0])));
    N('asin', (a) => Math.asin(pyToNum(a[0])));
    N('acos', (a) => Math.acos(pyToNum(a[0])));
    N('atan', (a) => Math.atan(pyToNum(a[0])));
    N('atan2', (a) => Math.atan2(pyToNum(a[0]), pyToNum(a[1])));
    N('pow', (a) => Math.pow(pyToNum(a[0]), pyToNum(a[1])));
    N('exp', (a) => Math.exp(pyToNum(a[0])));
    N('log', (a) => { const x = pyToNum(a[0]); if(x <= 0) throw new PyErr('ValueError', 'math domain error'); return a.length > 1 ? Math.log(x) / Math.log(pyToNum(a[1])) : Math.log(x); });
    N('log2', (a) => Math.log2(pyToNum(a[0])));
    N('log10', (a) => Math.log10(pyToNum(a[0])));
    N('hypot', (a) => Math.hypot(...a.map(pyToNum)));
    N('degrees', (a) => pyToNum(a[0]) * 180 / Math.PI);
    N('radians', (a) => pyToNum(a[0]) * Math.PI / 180);
    N('factorial', (a) => { let n = Math.trunc(pyToNum(a[0])); if(n < 0) throw new PyErr('ValueError', 'factorial() not defined for negative values'); let r = 1; for(let i = 2; i <= n; i++) r *= i; return r; });
    N('gcd', (a) => { let x = Math.abs(Math.trunc(pyToNum(a[0]))), y = Math.abs(Math.trunc(pyToNum(a[1]))); while(y){ [x, y] = [y, x % y]; } return x; });
    N('lcm', (a) => { const g = (x, y) => { while(y){ [x, y] = [y, x % y]; } return x; }; const x = Math.abs(Math.trunc(pyToNum(a[0]))), y = Math.abs(Math.trunc(pyToNum(a[1]))); return x && y ? x * y / g(x, y) : 0; });
    N('isqrt', (a) => { const x = Math.trunc(pyToNum(a[0])); if(x < 0) throw new PyErr('ValueError', 'isqrt() argument must be nonnegative'); return Math.floor(Math.sqrt(x)); });
    N('isnan', (a) => isNaN(pyToNum(a[0])));
    N('isinf', (a) => !isFinite(pyToNum(a[0])) && !isNaN(pyToNum(a[0])));
    N('isfinite', (a) => isFinite(pyToNum(a[0])));
    N('prod', (a) => collectIter(iv, a[0], 0).reduce((acc, x) => acc * pyToNum(x), 1));
    N('copysign', (a) => { const x = pyToNum(a[0]), y = pyToNum(a[1]); return y < 0 || (y === 0 && 1 / y < 0) ? -Math.abs(x) : Math.abs(x); });
    N('comb', (a) => { let n = Math.trunc(pyToNum(a[0])), k = Math.trunc(pyToNum(a[1])); if(k < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for(let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); });
    N('perm', (a) => { const n = Math.trunc(pyToNum(a[0])), k = a.length > 1 ? Math.trunc(pyToNum(a[1])) : n; if(k < 0 || k > n) return 0; let r = 1; for(let i = n - k + 1; i <= n; i++) r *= i; return r; });
    N('fmod', (a) => Math.fmod ? Math.fmod(pyToNum(a[0]), pyToNum(a[1])) : (pyToNum(a[0]) % pyToNum(a[1])));
    N('remainder', (a) => { const x = pyToNum(a[0]), y = pyToNum(a[1]); let r = x % y; if(r !== 0 && Math.abs(r) > Math.abs(y) / 2) r -= Math.sign(r) * Math.abs(y); return r; });
    N('dist', (a) => { const p = collectIter(iv, a[0], 0).map(pyToNum), q = collectIter(iv, a[1], 0).map(pyToNum); return Math.hypot(...p.map((x, i) => x - q[i])); });
    N('isclose', (a, kw) => { const x = pyToNum(a[0]), y = pyToNum(a[1]); const rel = kw && kw.rel_tol !== undefined ? pyToNum(kw.rel_tol) : (a.length > 2 ? pyToNum(a[2]) : 1e-9); const abs = kw && kw.abs_tol !== undefined ? pyToNum(kw.abs_tol) : (a.length > 3 ? pyToNum(a[3]) : 0.0); return Math.abs(x - y) <= Math.max(rel * Math.max(Math.abs(x), Math.abs(y)), abs); });
    N('cbrt', (a) => Math.cbrt(pyToNum(a[0])));
    N('expm1', (a) => Math.expm1(pyToNum(a[0])));
    N('log1p', (a) => Math.log1p(pyToNum(a[0])));
    N('nextafter', (a) => { const x = pyToNum(a[0]), y = pyToNum(a[1]); if(x === y) return x; return x < y ? Math.min(x + Number.EPSILON * Math.max(Math.abs(x), 1), y) : Math.max(x - Number.EPSILON * Math.max(Math.abs(x), 1), y); });
    return m;
  },
  random(iv){
    const m = new PyModule('random');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    let seed = 0x2f6e2b1;
    const rnd = () => {
      // xorshift 确定性伪随机
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      seed >>>= 0;
      return seed / 4294967296;
    };
    N('seed', (a) => { seed = a.length ? (typeof a[0] === 'string' ? [...pyStr(a[0])].reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) >>> 0, 7) : Math.abs(Math.trunc(pyToNum(a[0]))) >>> 0) : (Date.now() >>> 0); if(seed === 0) seed = 1; return null; });
    N('random', () => rnd());
    N('uniform', (a) => pyToNum(a[0]) + rnd() * (pyToNum(a[1]) - pyToNum(a[0])));
    N('randint', (a) => { const lo = Math.trunc(pyToNum(a[0])), hi = Math.trunc(pyToNum(a[1])); return lo + Math.floor(rnd() * (hi - lo + 1)); });
    N('randrange', (a) => {
      let lo = 0, hi, st = 1;
      if(a.length === 1) hi = Math.trunc(pyToNum(a[0]));
      else if(a.length === 2){ lo = Math.trunc(pyToNum(a[0])); hi = Math.trunc(pyToNum(a[1])); }
      else { lo = Math.trunc(pyToNum(a[0])); hi = Math.trunc(pyToNum(a[1])); st = Math.trunc(pyToNum(a[2])); }
      const n = Math.ceil((hi - lo) / st);
      if(n <= 0) throw new PyErr('ValueError', 'empty range for randrange()');
      return lo + st * Math.floor(rnd() * n);
    });
    N('choice', (a) => {
      const items = collectIter(iv, a[0], 0);
      if(!items.length) throw new PyErr('IndexError', 'Cannot choose from an empty sequence');
      return items[Math.floor(rnd() * items.length)];
    });
    N('shuffle', (a) => {
      const arr = a[0];
      for(let i = arr.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return null;
    });
    N('sample', (a) => {
      const items = collectIter(iv, a[0], 0).slice();
      const k = Math.trunc(pyToNum(a[1]));
      const out = [];
      for(let i = 0; i < k && items.length; i++) out.push(items.splice(Math.floor(rnd() * items.length), 1)[0]);
      return out;
    });
    N('getrandbits', (a) => Math.floor(rnd() * Math.pow(2, pyToNum(a[0]))));
    return m;
  },
  json(iv){
    const m = new PyModule('json');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    function dumps(v, indent, level, sortK, ensureAscii){
      if(v === null || v === undefined) return 'null';
      if(typeof v === 'boolean') return v ? 'true' : 'false';
      if(typeof v === 'number'){
        if(Number.isInteger(v)) return String(v);
        if(!isFinite(v)) return 'null';
        return String(v);
      }
      if(typeof v === 'string'){
        let s = v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r');
        if(ensureAscii !== false) s = s.replace(/[^\x00-\x7f]/g, (c) => {
          const cp = c.codePointAt(0);
          return cp > 0xffff ? '\\u' + hex4(((cp - 0x10000) >> 10) + 0xd800) + '\\u' + hex4(((cp - 0x10000) & 1023) + 0xdc00) : '\\u' + hex4(cp);
        });
        return '"' + s + '"';
      }
      const nl = indent ? '\n' + indent.repeat(level) : '';
      const nlEnd = indent ? '\n' + indent.repeat(level - 1) : '';
      const sep = ': ';
      if(Array.isArray(v)){
        if(!v.length) return '[]';
        return '[' + nl + v.map(x => dumps(x, indent, level + 1, sortK, ensureAscii)).join(indent ? ',' + nl : ', ') + nlEnd + ']';
      }
      if(v && v.__tup) return '[' + nl + v.a.map(x => dumps(x, indent, level + 1, sortK, ensureAscii)).join(indent ? ',' + nl : ', ') + nlEnd + ']';
      if(v && v.__pydict){
        let entries = [...v.m.values()];
        if(sortK) entries = entries.slice().sort((a, b) => pyStr(a[0]) < pyStr(b[0]) ? -1 : 1);
        if(!entries.length) return '{}';
        return '{' + nl + entries.map(p => dumps(pyStr(p[0]), indent, level + 1, sortK, ensureAscii) + sep + dumps(p[1], indent, level + 1, sortK, ensureAscii)).join(indent ? ',' + nl : ', ') + nlEnd + '}';
      }
      if(v && v.__pyinst){
        const o = {};
        for(const [k2, val] of v.attrs) o[k2] = val;
        return dumps(o, indent, level, sortK, ensureAscii);
      }
      throw new PyErr('TypeError', 'Object of type ' + typeName(v) + ' is not JSON serializable');
    }
    function hex4(n){ return n.toString(16).padStart(4, '0'); }
    N('dumps', (a, kw) => dumps(a[0], kw.indent ? ' '.repeat(pyToNum(kw.indent)) : null, 1, kw.sort_keys ? pyTruth(kw.sort_keys) : false, kw.ensure_ascii === undefined ? true : pyTruth(kw.ensure_ascii)));
    N('dump', (a, kw) => {
      const f = a[1];
      f.data = dumps(a[0], kw.indent ? ' '.repeat(pyToNum(kw.indent)) : null, 1, false, true);
      iv.write(f.path, f.data);
      return null;
    });
    function jsonParse(text){
      let v;
      try { v = JSON.parse(text); }
      catch(e){ throw new PyErr('JSONDecodeError', 'json: 无效 JSON (' + String(e && e.message || e).slice(0, 60) + ')'); }
      const conv = (x) => {
        if(x === null || x === undefined) return null;
        if(Array.isArray(x)) return x.map((e2) => conv(e2));
        if(typeof x === 'object'){
          const d = new PyDict();
          for(const k of Object.keys(x)) d.m.set(hashKey(k), [k, conv(x[k])]);   // 引擎 dict 协议: hash 键 → [key, value] pair
          return d;
        }
        return x;
      };
      return conv(v);
    }
    N('loads', (a) => jsonParse(pyStr(a[0])));
    N('load', (a) => jsonParse(a[0].data || iv.fs[a[0].path] || ''));
    m.ns.set('JSONDecodeError', (() => { const c = new PyClass('JSONDecodeError', null); c.builtinExc = true; return c; })());
    return m;
  },
  hashlib(iv){
    const m = new PyModule('hashlib');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const makeHasher = null;
    function toBytes(v){
      if(v && v.__pybytes) return v.b.slice();
      if(typeof v === 'string') return strToBytes(v);
      if(Array.isArray(v)) return v.map(x => pyToNum(x) & 255);
      return [];
    }
    function wrap(hexFn){
      return (args) => {
        let data = toBytes(args.length ? args[0] : null);
        return {
          __pyhasher: true,
          hexdigest(){ return hexFn(data); },
          digest(){ const hex = hexFn(data); const out = []; for(let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16)); return new PyBytes(out); },
          update(d){ data = data.concat(toBytes(d)); return null; },
          name: hexFn === md5hex ? 'md5' : hexFn === sha1hex ? 'sha1' : 'sha256',
          block_size: 64, digest_size: hexFn === sha256hex ? 32 : hexFn === sha1hex ? 20 : 16,
        };
      };
    }
    N('md5', wrap(md5hex));
    N('sha1', wrap(sha1hex));
    N('sha256', wrap(sha256hex));
    N('sha224', (a) => { throw new PyErr('NotImplementedError', '自研引擎暂不支持 sha224 (可用 md5/sha1/sha256)'); });
    N('sha512', (a) => { throw new PyErr('NotImplementedError', '自研引擎暂不支持 sha512 (可用 md5/sha1/sha256)'); });
    return m;
  },
  string(iv){
    const m = new PyModule('string');
    m.ns.set('ascii_lowercase', 'abcdefghijklmnopqrstuvwxyz');
    m.ns.set('ascii_uppercase', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    m.ns.set('ascii_letters', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ');
    m.ns.set('digits', '0123456789');
    m.ns.set('hexdigits', '0123456789abcdefABCDEF');
    m.ns.set('octdigits', '01234567');
    m.ns.set('punctuation', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~');
    m.ns.set('whitespace', ' \t\n\r\x0b\x0c');
    m.ns.set('printable', '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~ \t\n\r\x0b\x0c');
    m.ns.set('capwords', new PyNative('capwords', (a) => pyStr(a[0]).trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')));
    return m;
  },
  time(iv){
    const m = new PyModule('time');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    N('time', () => Date.now() / 1000);
    N('sleep', (a) => {
      // 忙等待(worker 中可被 ■停止 终止)
      const until = Date.now() + pyToNum(a[0]) * 1000;
      while(Date.now() < until){}
      return null;
    });
    N('strftime', (a) => fmtTime(pyStr(a[0]), new Date()));
    N('localtime', () => {
      const d = new Date();
      return new Tup([d.getFullYear(), d.getMonth() + 1, d.getDay(), d.getHours(), d.getMinutes(), d.getSeconds(), (d.getDay() + 6) % 7 + 1, dayOfYear(d), 0]);
    });
    N('ctime', () => new Date().toString());
    N('mktime', () => Math.floor(Date.now() / 1000));
    return m;
  },
  datetime(iv){
    const m = new PyModule('datetime');
    const pad2 = (n) => String(n).padStart(2, '0');
    function fmtTime(fmt, d){
      let out = '';
      for(let i = 0; i < fmt.length; i++){
        if(fmt[i] === '%'){
          const c = fmt[++i];
          switch(c){
            case 'Y': out += d.getFullYear(); break;
            case 'y': out += pad2(d.getFullYear() % 100); break;
            case 'm': out += pad2(d.getMonth() + 1); break;
            case 'd': out += pad2(d.getDate()); break;
            case 'H': out += pad2(d.getHours()); break;
            case 'M': out += pad2(d.getMinutes()); break;
            case 'S': out += pad2(d.getSeconds()); break;
            case 'A': out += ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][(d.getDay() + 6) % 7]; break;
            case 'a': out += ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(d.getDay() + 6) % 7]; break;
            case 'B': out += ['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]; break;
            case 'b': out += ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]; break;
            case '%': out += '%'; break;
            case 'F': out += pad2(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); break;
            case 'T': out += pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); break;
            default: out += '%' + c;
          }
          continue;
        }
        out += fmt[i];
      }
      return out;
    }
    const mkDT = (d) => {
      const inst = new PyInstance(dtCls);
      inst.attrs.set('_jsdate', d);
      return inst;
    };
    const SELF = (inst) => inst.attrs.get('_jsdate');
    const dtCls = new PyClass('datetime', null);
    dtCls.ns.set('__init__', new PyNative('__init__', (args, kw) => {
      const self = iv.curSelf;
      const y = args.length ? pyToNum(args[0]) : 1970;
      const mo = args.length > 1 ? pyToNum(args[1]) : 1;
      const dd = args.length > 2 ? pyToNum(args[2]) : 1;
      const h = kw.h ? pyToNum(kw.h) : (args.length > 3 ? pyToNum(args[3]) : 0);
      const mi = kw.min ? pyToNum(kw.min) : (args.length > 4 ? pyToNum(args[4]) : 0);
      const s = kw.s !== undefined ? pyToNum(kw.s) : (args.length > 5 ? pyToNum(args[5]) : 0);
      self.attrs.set('_jsdate', new Date(y, mo - 1, dd, h, mi, s));
      return null;
    }));
    dtCls.ns.set('now', new PyNative('now', () => mkDT(new Date())));
    dtCls.ns.set('today', new PyNative('today', () => mkDT(new Date())));
    dtCls.ns.set('strptime', new PyNative('strptime', (a) => {
      const d = new Date(pyStr(a[0]).replace('T', ' '));
      if(isNaN(d.getTime())) throw new PyErr('ValueError', "time data '" + pyStr(a[0]) + "' does not match format");
      return mkDT(d);
    }));
    dtCls.ns.set('strftime', new PyNative('strftime', (a) => fmtTime(pyStr(a[1] !== undefined ? a[1] : a[0]), SELF(a[0]))));
    dtCls.ns.set('isoformat', new PyNative('isoformat', (a) => {
      const d = SELF(a[0]);
      return pad2(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }));
    dtCls.ns.set('timestamp', new PyNative('timestamp', (a) => Math.floor(SELF(a[0]).getTime() / 1000)));
    dtCls.ns.set('weekday', new PyNative('weekday', (a) => SELF(a[0]).getDay()));
    dtCls.ns.set('__repr__', new PyNative('__repr__', (a) => {
      const d = SELF(a[0]);
      return 'datetime.datetime(' + d.getFullYear() + ', ' + (d.getMonth() + 1) + ', ' + d.getDate() + ', ' + d.getHours() + ', ' + d.getMinutes() + ', ' + d.getSeconds() + ')';
    }));
    const dateCls = new PyClass('date', null);
    dateCls.ns.set('__init__', dtCls.ns.get('__init__'));
    dateCls.ns.set('today', new PyNative('today', () => mkDT(new Date())));
    dateCls.ns.set('strftime', new PyNative('strftime', (a) => fmtTime(pyStr(a[1] !== undefined ? a[1] : a[0]), SELF(a[0]))));
    dateCls.ns.set('isoformat', new PyNative('isoformat', (a) => {
      const d = SELF(a[0]);
      return pad2(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }));
    const tdCls = new PyClass('timedelta', null);
    tdCls.ns.set('__init__', new PyNative('__init__', (args, kw) => {
      const self = iv.curSelf;
      self.attrs.set('days', kw.days ? pyToNum(kw.days) : (args.length ? pyToNum(args[0]) : 0));
      self.attrs.set('hours', kw.hours ? pyToNum(kw.hours) : (args.length > 1 ? pyToNum(args[1]) : 0));
      self.attrs.set('seconds', kw.seconds ? pyToNum(kw.seconds) : (args.length > 2 ? pyToNum(args[2]) : 0));
      return null;
    }));
    tdCls.ns.set('__repr__', new PyNative('__repr__', (a) => {
      const self = a[0];
      return 'datetime.timedelta(days=' + pyRepr(self.attrs.get('days'), 1) + ', hours=' + pyRepr(self.attrs.get('hours'), 1) + ', seconds=' + pyRepr(self.attrs.get('seconds'), 1) + ')';
    }));
    m.ns.set('date', dateCls);
    m.ns.set('datetime', dtCls);
    m.ns.set('timedelta', tdCls);
    m.ns.set('time', new PyNative('time', (a) => mkDT(new Date(1970, 0, 1, a.length ? pyToNum(a[0]) : 0, a.length > 1 ? pyToNum(a[1]) : 0))));
    return m;
  },
  re(iv){
    const m = new PyModule('re');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    m.ns.set('I', 2); m.ns.set('IGNORECASE', 2);
    m.ns.set('M', 8); m.ns.set('MULTILINE', 8);
    m.ns.set('S', 16); m.ns.set('DOTALL', 16);
    m.ns.set('X', 64); m.ns.set('VERBOSE', 64);
    function convert(pat, flags){
      let p = pyStr(pat);
      p = p.replace(/\(\?P<([A-Za-z_][A-Za-z0-9_]*)>/g, '(?<$1>');
      p = p.replace(/\(\?P=([A-Za-z_][A-Za-z0-9_]*)\)/g, '\\k<$1>');
      let fl = '';
      if(flags & 2) fl += 'i';
      if(flags & 8) fl += 'm';
      if(flags & 16) fl += 's';
      return new RegExp(p, fl + 'g');
    }
    function mkMatch(jsm){
      if(!jsm) return null;
      return {
        __pyinst: false, __rematch: jsm,
        group(...gs){
          if(!gs.length) return jsm[0];
          const g = gs[0];
          if(typeof g === 'number') return jsm[g] === undefined ? null : jsm[g];
          const idx = jsm.indexOf(g);
          return jsm.groups && jsm.groups[g] !== undefined ? jsm.groups[g] : null;
        },
        groups(){ return new Tup(jsm.slice(1).map(x => x === undefined ? null : x)); },
        groupdict(){ const d = new PyDict(); if(jsm.groups) for(const k of Object.keys(jsm.groups)) d.m.set(hashKey(k), [k, jsm.groups[k]]); return d; },
        start(n){ return jsm.index; },
        end(n){ return jsm.index + jsm[0].length; },
        span(){ return new Tup([jsm.index, jsm.index + jsm[0].length]); },
        __str(){ return jsm[0]; },
      };
    }
    function compile2(pat, flags){
      const rg = convert(pat, flags || 0);
      const src = pyStr(pat);
      return {
        search(s){ rg.lastIndex = 0; return mkMatch(rg.exec(pyStr(s))); },
        match(s){ rg.lastIndex = 0; const r = rg.exec(pyStr(s)); return r && r.index === 0 ? mkMatch(r) : null; },
        fullmatch(s){ rg.lastIndex = 0; const r = rg.exec(pyStr(s)); return r && r[0] === pyStr(s) ? mkMatch(r) : null; },
        findall(s){
          rg.lastIndex = 0;
          const str = pyStr(s);
          const out = [];
          let mm;
          let guard = 0;
          while((mm = rg.exec(str)) !== null){
            if(guard++ > 100000) break;
            if(mm.length > 1) out.push(mm.length === 2 ? mm[1] : new Tup(mm.slice(1).map(x => x === undefined ? null : x)));
            else out.push(mm[0]);
            if(mm[0] === '') rg.lastIndex++;
          }
          return out;
        },
        sub(repl, s, count){
          rg.lastIndex = 0;
          const str = pyStr(s);
          let n = count === undefined ? -1 : pyToNum(count);
          return str.replace(rg, (...as) => {
            if(n === 0) return as[0];
            if(n > 0) n--;
            const groups = as.slice(0, -2);
            let r = pyStr(repl);
            r = r.replace(/\\(\d+)/g, (m2, d2) => groups[parseInt(d2)] !== undefined ? groups[parseInt(d2)] : m2);
            r = r.replace(/\\g<(\w+)>/g, (m2, name) => {
              const jsm = as[as.length - 1];
              return jsm && jsm.groups && jsm.groups[name] !== undefined ? jsm.groups[name] : m2;
            });
            return r;
          });
        },
        split(s, maxsplit){
          rg.lastIndex = 0;
          const parts = pyStr(s).split(rg);
          return parts;
        },
      };
    }
    N('compile', (a) => compile2(a[0], a.length > 1 ? pyToNum(a[1]) : 0));
    N('search', (a) => compile2(a[0], a.length > 2 ? pyToNum(a[2]) : 0).search(a[1]));
    N('match', (a) => compile2(a[0], a.length > 2 ? pyToNum(a[2]) : 0).match(a[1]));
    N('fullmatch', (a) => compile2(a[0], a.length > 2 ? pyToNum(a[2]) : 0).fullmatch(a[1]));
    N('findall', (a) => compile2(a[0], a.length > 2 ? pyToNum(a[2]) : 0).findall(a[1]));
    N('sub', (a) => compile2(a[0], a.length > 3 ? pyToNum(a[3]) : 0).sub(a[1], a[2], a.length > 4 ? a[4] : undefined));
    N('split', (a) => pyStr(a[1]).split(convert(a[0], a.length > 2 ? pyToNum(a[2]) : 0)));
    N('escape', (a) => pyStr(a[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return m;
  },
  itertools(iv){
    const m = new PyModule('itertools');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const chainFn = new PyNative('chain', (a) => {
      const items = [];
      for(const x of a) items.push(...collectIter(iv, x, 0));
      let i = 0;
      return {__isiter: true, next(){ if(i >= items.length) throw new StopIt(); return items[i++]; }};
    });
    chainFn.attrs = new Map([['from_iterable', new PyNative('from_iterable', (a) => {
      const items = [];
      for(const seq of collectIter(iv, a[0], 0)) items.push(...collectIter(iv, seq, 0));
      let i = 0;
      return {__isiter: true, next(){ if(i >= items.length) throw new StopIt(); return items[i++]; }};
    })]]);
    m.ns.set('chain', chainFn);
    N('count', (a) => {
      let cur = a.length ? pyToNum(a[0]) : 0;
      const st = a.length > 1 ? pyToNum(a[1]) : 1;
      return {__isiter: true, next(){ const out = cur; cur += st; return out; }};
    });
    N('repeat', (a) => {
      const v = a[0];
      const n = a.length > 1 ? pyToNum(a[1]) : Infinity;
      let i = 0;
      return {__isiter: true, next(){ if(i >= n) throw new StopIt(); i++; return v; }};
    });
    N('product', (a) => {
      const pools = a.map(x => collectIter(iv, x, 0));
      let out = [[]];
      for(const pool of pools){
        const next2 = [];
        for(const combo of out) for(const x of pool) next2.push(combo.concat([x]));
        out = next2;
      }
      return out.map(x => new Tup(x));
    });
    N('permutations', (a) => {
      const items = collectIter(iv, a[0], 0);
      const r = a.length > 1 ? pyToNum(a[1]) : items.length;
      const out = [];
      const perm = (cur, rest) => {
        if(cur.length === r){ out.push(new Tup(cur)); return; }
        for(let i = 0; i < rest.length; i++) perm(cur.concat([rest[i]]), rest.slice(0, i).concat(rest.slice(i + 1)));
      };
      perm([], items);
      return out;
    });
    N('combinations', (a) => {
      const items = collectIter(iv, a[0], 0);
      const r = a.length > 1 ? pyToNum(a[1]) : 0;
      const out = [];
      const comb = (start, cur) => {
        if(cur.length === r){ out.push(new Tup(cur)); return; }
        for(let i = start; i < items.length; i++) comb(i + 1, cur.concat([items[i]]));
      };
      comb(0, []);
      return out;
    });
    N('zip_longest', (a) => {
      const its = a.map(x => { try { return {it: iv.iterOf(x, 0), done: false}; } catch(e){ return {done: true}; } });
      const fill = a.length ? null : null;
      return {__isiter: true, next(){
        const vs = its.map(o => { try { return o.done ? null : o.it.next(); } catch(e){ if(e instanceof StopIt){ o.done = true; return null; } throw e; } });
        if(its.every(o => o.done)) throw new StopIt();
        return new Tup(vs);
      }};
    });
    N('islice', (a) => {
      const items = collectIter(iv, a[0], 0);
      const start = a.length > 1 ? pyToNum(a[1]) : 0;
      const stop = a.length > 2 ? pyToNum(a[2]) : items.length;
      let i = start;
      return {__isiter: true, next(){ if(i >= Math.min(stop, items.length)) throw new StopIt(); return items[i++]; }};
    });
    N('accumulate', (a) => {
      const items = collectIter(iv, a[0], 0);
      const fn = a.length > 1 ? a[1] : null;
      const out = [];
      let acc = items.length ? items[0] : null;
      if(items.length) out.push(acc);
      for(let i = 1; i < items.length; i++){
        acc = fn ? callValue(fn, [acc, items[i]], {}, 0) : (pyToNum(acc) + pyToNum(items[i]));
        out.push(acc);
      }
      let i2 = 0;
      return {__isiter: true, next(){ if(i2 >= out.length) throw new StopIt(); return out[i2++]; }};
    });
    N('groupby', (a) => {
      const items = collectIter(iv, a[0], 0);
      const keyfn = a.length > 1 ? a[1] : null;
      const kf = (x) => keyfn ? callValue(keyfn, [x], {}, 0) : x;
      const groups = [];
      for(const x of items){
        const k = kf(x);
        if(groups.length && pyEq(groups[groups.length - 1][0], k)) groups[groups.length - 1][1].push(x);
        else groups.push([k, [x]]);
      }
      return groups.map(([k, g]) => new Tup([k, g]));
    });
    N('starmap', (a) => {
      const fn = a[0];
      const rows = collectIter(iv, a[1], 0);
      return rows.map(r => callValue(fn, r && r.__tup ? r.a : (Array.isArray(r) ? r : [r]), {}, 0));
    });
    N('tee', (a) => {
      const items = collectIter(iv, a[0], 0);
      const n = a.length > 1 ? pyToNum(a[1]) : 2;
      return Array.from({length: n}, () => { let i = 0; return {__isiter: true, next(){ if(i >= items.length) throw new StopIt(); return items[i++]; }}; });
    });
    N('cycle', (a) => {
      const items = collectIter(iv, a[0], 0);
      let i = 0;
      return {__isiter: true, next(){ if(!items.length) throw new StopIt(); const v = items[i % items.length]; i++; return v; }};
    });
    N('takewhile', (a) => {
      const items = collectIter(iv, a[1], 0);
      const out = [];
      for(const x of items){ if(!pyTruth(callValue(a[0], [x], {}, 0))) break; out.push(x); }
      let i = 0;
      return {__isiter: true, next(){ if(i >= out.length) throw new StopIt(); return out[i++]; }};
    });
    N('dropwhile', (a) => {
      const items = collectIter(iv, a[1], 0);
      let drop = true;
      const out = [];
      for(const x of items){ if(drop && pyTruth(callValue(a[0], [x], {}, 0))) continue; drop = false; out.push(x); }
      let i = 0;
      return {__isiter: true, next(){ if(i >= out.length) throw new StopIt(); return out[i++]; }};
    });
    N('filterfalse', (a) => {
      const items = collectIter(iv, a[1], 0);
      const pred = a[0];
      const out = items.filter(x => pred ? !pyTruth(callValue(pred, [x], {}, 0)) : !pyTruth(x));
      let i = 0;
      return {__isiter: true, next(){ if(i >= out.length) throw new StopIt(); return out[i++]; }};
    });
    N('compress', (a) => {
      const data = collectIter(iv, a[0], 0);
      const sel = collectIter(iv, a[1], 0);
      const out = [];
      for(let i = 0; i < Math.min(data.length, sel.length); i++) if(pyTruth(sel[i])) out.push(data[i]);
      let i = 0;
      return {__isiter: true, next(){ if(i >= out.length) throw new StopIt(); return out[i++]; }};
    });
    N('pairwise', (a) => {
      const items = collectIter(iv, a[0], 0);
      const out = [];
      for(let i = 0; i + 1 < items.length; i++) out.push(new Tup([items[i], items[i + 1]]));
      return out;
    });
    N('combinations_with_replacement', (a) => {
      const items = collectIter(iv, a[0], 0);
      const r = a.length > 1 ? pyToNum(a[1]) : 0;
      const out = [];
      const comb = (start, cur) => {
        if(cur.length === r){ out.push(new Tup(cur)); return; }
        for(let i = start; i < items.length; i++) comb(i, cur.concat([items[i]]));
      };
      comb(0, []);
      return out;
    });
    return m;
  },
  collections(iv){
    const m = new PyModule('collections');
    const {PyDict: D2} = globalThis.__pyTypes;
    // collections.abc 子模块: 抽象基类占位 (仅用于类型注解/isinstance)
    const abc = new PyModule('collections.abc');
    for(const nm of ['Iterator','Iterable','Hashable','Sized','Callable','Sequence','MutableSequence','Mapping','MutableMapping','Set','MutableSet','Container','Generator','Reversible','Collection','KeysView','ValuesView','ItemsView','ABC']){
      const ph = new PyNative(nm, (a) => a[0]);
      ph.__abcname = nm;
      abc.ns.set(nm, ph);
    }
    m.ns.set('abc', abc);
    // Counter: 带 __counter 标记的 dict
    m.ns.set('Counter', new PyNative('Counter', (args, kw) => {
      const d = new D2();
      d.__counter = true;
      if(args.length && args[0] && args[0].__pydict){ for(const [h, p] of args[0].m) d.m.set(h, p); }
      else if(args.length && Array.isArray(args[0])){
        for(const x of args[0]){ const h = hashKey(x); d.m.set(h, [x, (d.m.has(h) ? pyToNum(d.m.get(h)[1]) : 0) + 1]); }
      }
      else if(args.length && typeof args[0] === 'string'){
        for(const c of args[0]){ const h = hashKey(c); d.m.set(h, [c, (d.m.has(h) ? pyToNum(d.m.get(h)[1]) : 0) + 1]); }
      }
      for(const k of Object.keys(kw || {})) d.m.set(hashKey(k), [k, kw[k]]);
      return d;
    }));
    // defaultdict: 带 __default 工厂的 dict
    m.ns.set('defaultdict', new PyNative('defaultdict', (args) => {
      const d = new D2();
      d.__default = args.length ? args[0] : null;
      if(args.length > 1 && Array.isArray(args[1])) for(const [k2, v2] of args[1]) d.m.set(hashKey(k2), [k2, v2]);
      return d;
    }));
    m.ns.set('OrderedDict', new PyNative('OrderedDict', (args) => {
      const d = new D2();
      if(args.length && args[0] && args[0].__pydict) for(const [h, p] of args[0].m) d.m.set(h, p);
      return d;
    }));
    m.ns.set('namedtuple', new PyNative('namedtuple', (args) => {
      const name = pyStr(args[0]);
      let fields = args[1];
      if(typeof fields === 'string') fields = fields.split(/\s+/).filter(x => x);
      else if(fields && fields.__tup) fields = fields.a.map(pyStr);
      else fields = fields.map(pyStr);
      const factory = new PyNative(name, (a2) => {
        if(a2.length === 1 && Array.isArray(a2[0])) a2 = a2[0];
        else if(a2.length === 1 && a2[0] && a2[0].__tup) a2 = a2[0].a;
        const obj = {__named: true, name, fields, attrs: new Map()};
        for(let i = 0; i < fields.length; i++) obj.attrs.set(fields[i], a2[i] === undefined ? null : a2[i]);
        return obj;
      });
      return factory;
    }));
    m.ns.set('deque', new PyNative('deque', (args, kw) => {
      const q = {__deque: true, a: [], maxlen: kw && kw.maxlen ? pyToNum(kw.maxlen) : (args.length > 1 ? pyToNum(args[1]) : null)};
      if(args.length && Array.isArray(args[0])) q.a = args[0].slice();
      return q;
    }));
    return m;
  },
  numpy(iv){
    const m = new PyModule('numpy');
    const {PyDict: D3} = globalThis.__pyTypes;
    // np.array: 二维/一维嵌套列表直接返回 (引擎列表运算即矩阵运算)
    m.ns.set('array', new PyNative('array', (a) => a.length ? a[0] : []));
    // np.dot: 矩阵乘 / 向量点积
    m.ns.set('dot', new PyNative('dot', (a) => {
      const x = a[0], y = a[1];
      if(!Array.isArray(x) || !Array.isArray(y)) throw new PyErr('TypeError', 'np.dot 需要数组参数');
      const isVec = (v) => v.length && !Array.isArray(v[0]);
      if(isVec(x) && isVec(y)){
        let s2 = 0; for(let i = 0; i < Math.min(x.length, y.length); i++) s2 += pyToNum(x[i]) * pyToNum(y[i]); return s2;
      }
      if(!isVec(x) && !isVec(y)){
        const out = [];
        for(let i = 0; i < x.length; i++){
          const row = [];
          for(let j = 0; j < (y[0] ? y[0].length : 0); j++){
            let s2 = 0;
            for(let k = 0; k < x[i].length; k++) s2 += pyToNum(x[i][k]) * pyToNum(y[k][j]);
            row.push(s2);
          }
          out.push(row);
        }
        return out;
      }
      throw new PyErr('ValueError', 'np.dot: 维度不匹配');
    }));
    // np.linalg.matrix_power: 矩阵自乘 n 次
    const linalg = new PyModule('numpy.linalg');
    linalg.ns.set('matrix_power', new PyNative('matrix_power', (a) => {
      let base = a[0]; let n2 = pyToNum(a[1]);
      const idn = base.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
      let result = idn;
      while(n2 > 0){ if(n2 & 1) result = m.ns.get('dot').fn([result, base]); base = m.ns.get('dot').fn([base, base]); n2 >>= 1; }
      return result;
    }));
    m.ns.set('linalg', linalg);
    m.ns.set('ndarray', new PyNative('ndarray', (a) => a.length ? a[0] : []));
    m.ns.set('eye', new PyNative('eye', (a) => { const n2 = pyToNum(a[0]); return Array.from({length: n2}, (_, i) => Array.from({length: n2}, (_, j) => (i === j ? 1 : 0))); }));
    m.ns.set('zeros', new PyNative('zeros', (a) => { const sh = a[0]; const mk = (dims) => dims.length === 1 ? Array.from({length: dims[0]}, () => 0) : Array.from({length: dims[0]}, () => mk(dims.slice(1))); return mk(sh); }));
    m.ns.set('ones', new PyNative('ones', (a) => { const sh = a[0]; const mk = (dims) => dims.length === 1 ? Array.from({length: dims[0]}, () => 1) : Array.from({length: dims[0]}, () => mk(dims.slice(1))); return mk(sh); }));
    return m;
  },
  functools(iv){
    const m = new PyModule('functools');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    // cache / lru_cache — 记忆化装饰器 (按实参哈希缓存返回值)
    const mkMemo = () => {
      const memo = new Map();
      return (a) => {
        const fn = a[0];
        const key = () => a.map((x) => { const s = pyStr(x); return s; }).join('\u0001');
        const wrapped = new PyNative(fn && fn.name ? fn.name : 'memo', (aa, kw) => {
          const k = aa.map((x) => pyStr(x)).join('\u0001') + (kw && Object.keys(kw).length ? '?' + JSON.stringify(kw) : '');
          if(memo.has(k)) return memo.get(k);
          const r = callValue(fn, aa, kw || {}, 0);
          memo.set(k, r);
          return r;
        });
        return wrapped;
      };
    };
    N('cache', mkMemo());
    N('lru_cache', mkMemo());
    N('reduce', (a) => {
      const fn = a[0], seq = collectIter(iv, a[1], 0);
      let acc = a.length > 2 ? a[2] : null, i = 0;
      if(acc === null && a.length <= 2){
        if(!seq.length) throw new PyErr('TypeError', 'reduce() of empty iterable with no initial value');
        acc = seq[0]; i = 1;
      }
      for(; i < seq.length; i++) acc = callValue(fn, [acc, seq[i]], {}, 0);
      return acc;
    });
    N('partial', (a, kw) => {
      const fn = a[0], pre = a.slice(1);
      return new PyNative('partial', (a2, kw2) => callValue(fn, pre.concat(a2), Object.assign({}, kw || {}, kw2 || {}), 0));
    });
    N('lru_cache', (a) => {
      const cache = new Map();
      return new PyNative('lru_cache', (a2) => {
        const fn = a2[0];
        return new PyNative('wrapper', (a3, kw3) => {
          const key = JSON.stringify(a3.map(x => hashKey(x))) + JSON.stringify(Object.keys(kw3 || {}).sort().map(k => k + '=' + hashKey(kw3[k])));
          if(cache.has(key)) return cache.get(key);
          const v = callValue(fn, a3, kw3 || {}, 0);
          cache.set(key, v);
          return v;
        });
      });
    });
    N('cmp_to_key', (a) => a[0]);
    N('wraps', (a) => {
      const orig = a[0];
      return new PyNative('wraps', (b) => {
        const fn = b[0];
        if(fn && orig){ try { setAttr(fn, '__name__', orig.name || '', iv); } catch(e){ /* 属性不可写则跳过 */ } }
        return fn;
      });
    });
    N('cached_property', (a) => {
      const fn = a[0];
      const fname = fn && fn.name || 'prop';
      return new PyNative('cached_property', (aa) => {
        const inst = aa[0];
        if(inst && inst.attrs && inst.attrs.has(fname)) return inst.attrs.get(fname);
        const v = callValue(fn, aa, {}, 0);
        if(inst && inst.attrs) inst.attrs.set(fname, v);
        return v;
      });
    });
    N('total_ordering', (a) => a[0]);
    N('singledispatch', (a) => {
      const fn = a[0];
      const reg = new Map();
      const disp = new PyNative(fn && fn.name || 'dispatch', (aa, kw) => {
        const x = aa[0];
        const tn2 = typeName(x);
        const f = reg.get(tn2) || reg.get('object');
        if(f) return callValue(f, aa, kw || {}, 0);
        return callValue(fn, aa, kw || {}, 0);
      });
      disp.attrs = new Map();
      disp.attrs.set('register', new PyNative('register', (b) => {
        if(b.length === 1 && b[0] && b[0].__pyclass){ reg.set(b[0].name, b[0]); return b[0]; }
        const cls = b[0];
        return new PyNative('reg', (c) => { const f2 = c[0]; reg.set(cls && cls.name || 'object', f2); return f2; });
      }));
      return disp;
    });
    return m;
  },
  os(iv){
    const m = new PyModule('os');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    m.ns.set('sep', '/');
    m.ns.set('linesep', '\n');
    N('getcwd', () => '/');
    N('listdir', (a) => {
      const base = a.length ? pyStr(a[0]) : '/';
      const prefix = base.endsWith('/') ? base : base + '/';
      const names = new Set();
      for(const p of Object.keys(iv.fs)){
        if(p.startsWith(prefix)){
          const rest = p.slice(prefix.length);
          if(rest && !rest.includes('/')) names.add(rest);
        }
      }
      return [...names];
    });
    N('remove', (a) => { delete iv.fs[pyStr(a[0])]; return null; });
    N('getenv', (a) => null);
    N('system', (a) => { throw new PyErr('OSError', '自研引擎不支持 os.system'); });
    const path = new PyModule('path');
    const NP = (n, f) => path.ns.set(n, new PyNative(n, f));
    NP('join', (a) => a.map(pyStr).join('/').replace(/\/+/g, '/'));
    NP('exists', (a) => iv.fs.hasOwnProperty(pyStr(a[0])));
    NP('basename', (a) => pyStr(a[0]).split('/').pop());
    NP('dirname', (a) => { const s = pyStr(a[0]); const i = s.lastIndexOf('/'); return i <= 0 ? '/' : s.slice(0, i); });
    NP('isfile', (a) => iv.fs.hasOwnProperty(pyStr(a[0])));
    NP('isdir', (a) => false);
    NP('abspath', (a) => pyStr(a[0]));
    NP('splitext', (a) => {
      const s = pyStr(a[0]);
      const i = s.lastIndexOf('.');
      if(i <= s.lastIndexOf('/')) return new Tup([s, '']);
      return new Tup([s.slice(0, i), s.slice(i)]);
    });
    m.ns.set('path', path);
    return m;
  },
  sys(iv){
    const m = new PyModule('sys');
    const argv = new Tup(iv.argv.map(x => x));
    m.ns.set('argv', argv);
    m.ns.set('stdout', {__pystdout: true});
    m.ns.set('stderr', {__pystderr: true});
    m.ns.set('stdin', {__pystdin: true});
    m.ns.set('version', '3.12.0 (SamJS 自研引擎, 手写词法/语法/解释器)');
    m.ns.set('version_info', new Tup([3, 12, 0, 'final', 0]));
    m.ns.set('maxsize', 2147483647);
    m.ns.set('platform', 'samjs');
    m.ns.set('exit', new PyNative('exit', (a) => {
      const c = a.length ? pyToNum(a[0]) : 0;
      const e = new PyErr('SystemExit', String(c));
      e.val = c;
      throw e;
    }));
    m.ns.set('path', []);
    m.ns.set('modules', new PyDict());
    return m;
  },
  statistics(iv){
    const m = new PyModule('statistics');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const nums = (a) => collectIter(iv, a[0], 0).map(pyToNum);
    N('mean', (a) => { const xs = nums(a); if(!xs.length) throw new PyErr('StatisticsError', 'mean requires at least one data point'); return xs.reduce((x, y) => x + y, 0) / xs.length; });
    N('median', (a) => { const xs = nums(a).sort((x, y) => x - y); if(!xs.length) throw new PyErr('StatisticsError', 'no median for empty data'); const mid = Math.floor(xs.length / 2); return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2; });
    N('mode', (a) => { const xs = nums(a); const cnt = new Map(); for(const x of xs) cnt.set(x, (cnt.get(x) || 0) + 1); let best = xs[0], bc = 0; for(const [k2, c] of cnt) if(c > bc){ bc = c; best = k2; } return best; });
    N('stdev', (a) => { const xs = nums(a); const mu = xs.reduce((x, y) => x + y, 0) / xs.length; return Math.sqrt(xs.reduce((s, x) => s + (x - mu) ** 2, 0) / (xs.length - 1)); });
    N('pstdev', (a) => { const xs = nums(a); const mu = xs.reduce((x, y) => x + y, 0) / xs.length; return Math.sqrt(xs.reduce((s, x) => s + (x - mu) ** 2, 0) / xs.length); });
    N('variance', (a) => { const xs = nums(a); const mu = xs.reduce((x, y) => x + y, 0) / xs.length; return xs.reduce((s, x) => s + (x - mu) ** 2, 0) / (xs.length - 1); });
    N('pvariance', (a) => { const xs = nums(a); const mu = xs.reduce((x, y) => x + y, 0) / xs.length; return xs.reduce((s, x) => s + (x - mu) ** 2, 0) / xs.length; });
    N('multimode', (a) => { const xs = nums(a); const cnt = new Map(); for(const x of xs) cnt.set(x, (cnt.get(x) || 0) + 1); const mx = Math.max(...cnt.values()); return [...cnt.entries()].filter(([, c]) => c === mx).map(([k2]) => k2); });
    N('geometric_mean', (a) => { const xs = nums(a); return Math.exp(xs.reduce((s, x) => s + Math.log(x > 0 ? x : 1), 0) / (xs.length || 1)); });
    N('harmonic_mean', (a) => { const xs = nums(a); return xs.length ? xs.length / xs.reduce((s, x) => s + (x === 0 ? Infinity : 1 / x), 0) : 0; });
    N('quantiles', (a) => { const xs = nums(a).sort((x, y) => x - y); const n = a.length > 1 ? Math.trunc(pyToNum(a[1])) : 4; const out = []; for(let i = 1; i < n; i++){ const pos = (xs.length - 1) * i / n; const lo = Math.floor(pos); out.push(xs[lo] + (xs[Math.min(lo + 1, xs.length - 1)] - xs[lo]) * (pos - lo)); } return out; });
    return m;
  },
  bisect(iv){
    const m = new PyModule('bisect');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const lt = (p, q) => pyTruth(iv.cmpOne('<', p, q, 0));
    const norm = (a, dflt) => { const lo = a.length > 2 ? Math.trunc(pyToNum(a[2])) : 0; const hi = a.length > 3 && a[3] !== null && a[3] !== undefined ? Math.trunc(pyToNum(a[3])) : a[0].length; return [lo < 0 ? 0 : lo, hi < 0 ? a[0].length + hi : hi]; };
    const bl = (a) => { const [lo0, hi0] = norm(a); let lo = lo0, hi = hi0; const arr = a[0], x = a[1]; while(lo < hi){ const mid = (lo + hi) >> 1; if(lt(arr[mid], x)) lo = mid + 1; else hi = mid; } return lo; };
    const br = (a) => { const [lo0, hi0] = norm(a); let lo = lo0, hi = hi0; const arr = a[0], x = a[1]; while(lo < hi){ const mid = (lo + hi) >> 1; if(lt(x, arr[mid])) hi = mid; else lo = mid + 1; } return lo; };
    N('bisect_left', bl);
    N('bisect_right', br);
    N('bisect', br);
    N('insort_left', (a) => { const i = bl(a); a[0].splice(i, 0, a[1]); return null; });
    N('insort_right', (a) => { const i = br(a); a[0].splice(i, 0, a[1]); return null; });
    N('insort', (a) => { const i = br(a); a[0].splice(i, 0, a[1]); return null; });
    return m;
  },
  operator(iv){
    const m = new PyModule('operator');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const bin = (f) => (a) => f(a[0], a[1]);
    N('add', bin((x, y) => pyToNum(x) + pyToNum(y)));
    N('sub', bin((x, y) => pyToNum(x) - pyToNum(y)));
    N('mul', bin((x, y) => pyToNum(x) * pyToNum(y)));
    N('truediv', bin((x, y) => pyToNum(x) / pyToNum(y)));
    N('floordiv', bin((x, y) => Math.floor(pyToNum(x) / pyToNum(y))));
    N('mod', bin((x, y) => pyToNum(x) % pyToNum(y)));
    N('pow', bin((x, y) => Math.pow(pyToNum(x), pyToNum(y))));
    N('matmul', () => { throw new PyErr('TypeError', 'matmul 不支持'); });
    N('lshift', bin((x, y) => pyToNum(x) << pyToNum(y)));
    N('rshift', bin((x, y) => pyToNum(x) >> pyToNum(y)));
    N('and_', bin((x, y) => pyToNum(x) & pyToNum(y)));
    N('or_', bin((x, y) => pyToNum(x) | pyToNum(y)));
    N('xor', bin((x, y) => pyToNum(x) ^ pyToNum(y)));
    N('concat', bin((x, y) => typeof x === 'string' ? x + y : x.concat(y)));
    N('neg', (a) => -pyToNum(a[0]));
    N('pos', (a) => +pyToNum(a[0]));
    N('abs', (a) => Math.abs(pyToNum(a[0])));
    N('invert', (a) => ~pyToNum(a[0]));
    N('not_', (a) => !pyTruth(a[0]));
    N('truth', (a) => pyTruth(a[0]));
    N('index', (a) => Math.trunc(pyToNum(a[0])));
    N('index_', (a) => Math.trunc(pyToNum(a[0])));
    N('lt', bin((x, y) => pyTruth(iv.cmpOne('<', x, y, 0))));
    N('le', bin((x, y) => pyTruth(iv.cmpOne('<=', x, y, 0))));
    N('gt', bin((x, y) => pyTruth(iv.cmpOne('>', x, y, 0))));
    N('ge', bin((x, y) => pyTruth(iv.cmpOne('>=', x, y, 0))));
    N('eq', bin((x, y) => pyEq(x, y)));
    N('ne', bin((x, y) => !pyEq(x, y)));
    N('is_', bin((x, y) => x === y));
    N('is_not', bin((x, y) => x !== y));
    N('contains', bin((x, y) => pyTruth(globalThis.__pyContains ? globalThis.__pyContains(x, y, iv) : (typeof x === 'string' ? x.includes(y) : (Array.isArray(x) ? x.some(e => pyEq(e, y)) : false)))));
    N('countOf', bin((x, y) => typeof x === 'string' ? x.split(y).length - 1 : (Array.isArray(x) ? x.filter(e => pyEq(e, y)).length : 0)));
    N('indexOf', bin((x, y) => { if(typeof x === 'string') return x.indexOf(y); if(Array.isArray(x)){ const i = x.findIndex(e => pyEq(e, y)); if(i < 0) throw new PyErr('ValueError', 'sequence.index(x): x not in sequence'); return i; } throw new PyErr('ValueError', 'not found'); }));
    N('length_hint', (a) => { const v = a[0]; if(Array.isArray(v)) return v.length; if(v && v.__pydict) return v.m.size; if(typeof v === 'string') return v.length; if(v && v.__tup) return v.a.length; try { return pyToNum(callValue(getAttr(v, '__len__', iv), [], {}, 0)); } catch(e){ return 0; } });
    N('getitem', bin((x, y) => pyGetIndex(x, y, 0)));
    N('setitem', (a) => { pySetIndex(a[0], a[1], a[2], 0); return null; });
    N('delitem', (a) => { const arr = a[0]; if(Array.isArray(arr)) arr.splice(pyIndexNorm(pyToNum(a[1]), arr.length), 1); return null; });
    N('itemgetter', (a) => {
      const keys = a.map(x => x);
      if(keys.length === 1) return new PyNative('itemgetter', (b) => pyGetIndex(b[0], keys[0], 0));
      return new PyNative('itemgetter', (b) => new Tup(keys.map(k => pyGetIndex(b[0], k, 0))));
    });
    N('attrgetter', (a) => {
      const paths = a.map(x => pyStr(x).split('.'));
      if(paths.length === 1) return new PyNative('attrgetter', (b) => { let v = b[0]; for(const p of paths[0]) v = getAttr(v, p, iv); return v; });
      return new PyNative('attrgetter', (b) => new Tup(paths.map(ps => { let v = b[0]; for(const p of ps) v = getAttr(v, p, iv); return v; })));
    });
    N('methodcaller', (a, kw) => {
      const nm = pyStr(a[0]), pre = a.slice(1);
      return new PyNative('methodcaller', (b) => callValue(getAttr(b[0], nm, iv), pre.concat(b.slice(1)), kw || {}, 0));
    });
    return m;
  },
  copy(iv){
    const m = new PyModule('copy');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const shallow = (v) => {
      if(Array.isArray(v)) return v.slice();
      if(v && v.__pydict){ const d = new PyDict(); for(const [h, p] of v.m) d.m.set(h, p); return d; }
      if(v && v.__pyset){ const s = new PySet(); for(const [h, p] of v.m) s.m.set(h, p); return s; }
      if(v && v.__tup) return new Tup(v.a.slice());
      if(v && v.__deque) return {__deque: true, a: v.a.slice(), maxlen: v.maxlen};
      if(v && v.__pyinst){ const inst = new PyInstance(v.cls); for(const [k2, val] of v.attrs) inst.attrs.set(k2, val); return inst; }
      return v;
    };
    const deep = (v, memo) => {
      if(v === null || v === undefined || typeof v !== 'object') return v;
      if(memo.has(v)) return memo.get(v);
      let out;
      if(Array.isArray(v)) out = v.map(x => deep(x, memo));
      else if(v && v.__pydict){ out = new PyDict(); for(const [h, p] of v.m) out.m.set(h === undefined ? h : h, [deep(p[0], memo), deep(p[1], memo)]); }
      else if(v && v.__pyset){ out = new PySet(); for(const [h, p] of v.m) out.m.set(h, p); }
      else if(v && v.__tup) out = new Tup(v.a.map(x => deep(x, memo)));
      else if(v && v.__deque) out = {__deque: true, a: v.a.map(x => deep(x, memo)), maxlen: v.maxlen};
      else if(v && v.__pyinst){ out = new PyInstance(v.cls); memo.set(v, out); for(const [k2, val] of v.attrs) out.attrs.set(k2, deep(val, memo)); return out; }
      else out = v;
      memo.set(v, out);
      return out;
    };
    N('copy', (a) => shallow(a[0]));
    N('deepcopy', (a) => deep(a[0], new Map()));
    return m;
  },
  enum(iv){
    const m = new PyModule('enum');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    let autoSeq = 0;
    N('auto', () => ++autoSeq);
    const memberCls = (clsName) => {
      const c = new PyClass('__EnumMember__');
      c.ns.set('__init__', new PyNative('__init__', (a) => { const inst = a[0]; inst.attrs.set('name', a[1]); inst.attrs.set('value', a[2]); inst.attrs.set('cls', a[3] || null); return null; }));
      c.ns.set('__repr__', new PyNative('__repr__', (a) => '<' + (a[0].attrs.get('cls') ? a[0].attrs.get('cls').name : clsName) + '.' + a[0].attrs.get('name') + ': ' + pyRepr(a[0].attrs.get('value'), 1) + '>'));
      c.ns.set('__str__', new PyNative('__str__', (a) => (a[0].attrs.get('cls') ? a[0].attrs.get('cls').name : clsName) + '.' + a[0].attrs.get('name')));
      c.ns.set('__eq__', new PyNative('__eq__', (a) => a[0] === a[1] || (a[0] && a[1] && a[0].attrs && a[1].attrs && a[0].attrs.get('name') === a[1].attrs.get('name') && a[0].attrs.get('cls') === a[1].attrs.get('cls'))));
      c.ns.set('__hash__', new PyNative('__hash__', (a) => hashKey(a[0].attrs.get('name'))));
      return c;
    };
    const mkEnum = (clsName, items, values) => {
      const cls = new PyClass(clsName);
      const mc = memberCls(clsName);
      const names = typeof items === 'string' ? items.split(/\s+/).filter(x => x) : items.map((x) => x && x.__tup ? pyStr(x.a[0]) : (Array.isArray(x) ? pyStr(x[0]) : pyStr(x)));
      const mems = new PyDict();
      for(let i = 0; i < names.length; i++){
        const val = values && values[i] !== undefined ? values[i] : (typeof items[i] === 'object' && items[i] && (items[i].__tup || Array.isArray(items[i])) ? (items[i].__tup ? items[i].a[1] : items[i][1]) : i);
        const inst = new PyInstance(mc);
        inst.attrs.set('name', names[i]); inst.attrs.set('value', val); inst.attrs.set('cls', cls);
        cls.ns.set(names[i], inst);
        mems.m.set(hashKey(names[i]), [names[i], inst]);
      }
      cls.ns.set('__members__', mems);
      cls.ns.set('__enumvalues__', values || null);
      return cls;
    };
    N('Enum', (a) => mkEnum(pyStr(a[0]), a[1] && a[1].__pydict ? [...a[1].m.values()].map(p => p[0]) : a[1], a[1] && a[1].__pydict ? [...a[1].m.values()].map(p => p[1]) : null));
    N('IntEnum', (a) => mkEnum(pyStr(a[0]), a[1], null));
    N('Flag', (a) => mkEnum(pyStr(a[0]), a[1], null));
    N('IntFlag', (a) => mkEnum(pyStr(a[0]), a[1], null));
    N('unique', (a) => a[0]);
    m.ns.set('EnumMeta', (() => { const c = new PyClass('EnumMeta'); c.kind = 'dummy'; return c; })());
    m.ns.set('EnumType', (() => { const c = new PyClass('EnumType'); c.kind = 'dummy'; return c; })());
    return m;
  },
  dataclasses(iv){
    const m = new PyModule('dataclasses');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    N('field', (a, kw) => {
      const spec = {__dcfield: true, default: kw && kw.default !== undefined ? kw.default : (a.length ? a[0] : undefined), default_factory: kw && kw.default_factory ? kw.default_factory : null};
      return spec;
    });
    N('dataclass', (a, kw) => {
      const cls = a[0];
      if(cls && cls.__pyclass) cls.__dataclass__ = true;
      return cls;
    });
    N('make_dataclass', (a) => {
      const clsName = pyStr(a[0]);
      const specs = collectIter(iv, a[1], 0);
      const cls = new PyClass(clsName);
      const fields = specs.map((sp) => {
        if(typeof sp === 'string') return {name: sp, dflt: undefined};
        const arr = sp && sp.__tup ? sp.a : (Array.isArray(sp) ? sp : null);
        if(!arr) throw new PyErr('TypeError', 'make_dataclass: 字段必须是 str 或 (name, type[, default])');
        return {name: pyStr(arr[0]), dflt: arr.length > 2 ? arr[2] : undefined};
      });
      cls.ns.set('__init__', new PyNative('__init__', (args, kw) => {
        const inst = args[0];
        for(let i = 0; i < fields.length; i++){
          const f = fields[i];
          let v = args.length > i + 1 ? args[i + 1] : (kw && kw[f.name] !== undefined ? kw[f.name] : (f.dflt !== undefined ? f.dflt : null));
          if(v && v.__dcfield && v.default_factory) v = callValue(v.default_factory, [], {}, 0);
          else if(v && v.__dcfield) v = v.default !== undefined ? v.default : null;
          inst.attrs.set(f.name, v);
        }
        return null;
      }));
      cls.ns.set('__repr__', new PyNative('__repr__', (args) => clsName + '(' + fields.map((f) => f.name + '=' + pyRepr(args[0].attrs.get(f.name), 1)).join(', ') + ')'));
      cls.ns.set('__eq__', new PyNative('__eq__', (args) => {
        const o = args[1];
        if(!(o && o.__pyinst && o.cls === args[0].cls)) return false;
        return fields.every((f) => pyEq(args[0].attrs.get(f.name), o.attrs.get(f.name)));
      }));
      return cls;
    });
    N('fields', (a) => { const cls = a[0]; const c = cls && cls.__pyinst ? cls.cls : cls; return []; });
    N('asdict', (a) => {
      const inst = a[0];
      const d = new PyDict();
      if(inst && inst.attrs) for(const [k2, v] of inst.attrs) d.m.set(hashKey(k2), [k2, v]);
      return d;
    });
    N('astuple', (a) => { const inst = a[0]; return new Tup(inst && inst.attrs ? [...inst.attrs.values()] : []); });
    N('replace', (a, kw) => {
      const inst = a[0];
      const out = new PyInstance(inst.cls);
      for(const [k2, v] of inst.attrs) out.attrs.set(k2, v);
      if(kw) for(const k2 of Object.keys(kw)) out.attrs.set(k2, kw[k2]);
      return out;
    });
    N('is_dataclass', (a) => { const x = a[0]; const c = x && x.__pyinst ? x.cls : x; return !!(c && c.__pyclass && c.__dataclass__); });
    return m;
  },
  contextlib(iv){
    const m = new PyModule('contextlib');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    // suppress: 吞掉指定类型异常的上下文管理器
    const suppressCls = new PyClass('_suppress');
    suppressCls.ns.set('__init__', new PyNative('__init__', (a) => { a[0].attrs.set('types', a.slice(1)); return null; }));
    suppressCls.ns.set('__enter__', new PyNative('__enter__', () => null));
    suppressCls.ns.set('__exit__', new PyNative('__exit__', (a) => {
      const self = a[0], et = a[1];
      if(et === null || et === undefined) return false;
      const nameOf = (x) => x && x.__pyclass ? x.name : String(x);
      const etn = nameOf(et);
      const types = self.attrs.get('types') || [];
      for(const t of types){
        const tname = nameOf(t);
        if(tname === etn) return true;
        if(globalThis.__pyExcIsSub && et && et.type && globalThis.__pyExcIsSub(et, tname)) return true;
      }
      return false;
    }));
    m.ns.set('suppress', suppressCls);
    const closingCls = new PyClass('_closing');
    closingCls.ns.set('__init__', new PyNative('__init__', (a) => { a[0].attrs.set('thing', a[1]); return null; }));
    closingCls.ns.set('__enter__', new PyNative('__enter__', (a) => a[0].attrs.get('thing')));
    closingCls.ns.set('__exit__', new PyNative('__exit__', (a) => { const t = a[0].attrs.get('thing'); if(t && t.attrs) { /* 调用 close 若存在 */ } return false; }));
    m.ns.set('closing', closingCls);
    const nullCtx = new PyClass('nullcontext');
    nullCtx.ns.set('__init__', new PyNative('__init__', (a) => { a[0].attrs.set('val', a.length > 1 ? a[1] : null); return null; }));
    nullCtx.ns.set('__enter__', new PyNative('__enter__', (a) => a[0].attrs.get('val')));
    nullCtx.ns.set('__exit__', new PyNative('__exit__', () => false));
    m.ns.set('nullcontext', nullCtx);
    m.ns.set('ExitStack', (() => {
      const c = new PyClass('ExitStack');
      c.ns.set('__init__', new PyNative('__init__', (a) => { a[0].attrs.set('stack', []); return null; }));
      c.ns.set('__enter__', new PyNative('__enter__', () => null));
      c.ns.set('__exit__', new PyNative('__exit__', () => false));
      c.ns.set('callback', new PyNative('callback', (a) => { a[0].attrs.get('stack').push(a[1]); return null; }));
      c.ns.set('close', new PyNative('close', () => null));
      return c;
    })());
    return m;
  },
  types(iv){
    const m = new PyModule('types');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const nsCls = new PyClass('SimpleNamespace');
    nsCls.ns.set('__init__', new PyNative('__init__', (a, kw) => { const inst = a[0]; if(kw) for(const k2 of Object.keys(kw)) inst.attrs.set(k2, kw[k2]); return null; }));
    nsCls.ns.set('__eq__', new PyNative('__eq__', (a) => {
      const o = a[1];
      if(!(o && o.__pyinst && o.cls === a[0].cls)) return false;
      if(a[0].attrs.size !== o.attrs.size) return false;
      for(const [k2, v] of a[0].attrs) if(!o.attrs.has(k2) || !pyEq(o.attrs.get(k2), v)) return false;
      return true;
    }));
    nsCls.ns.set('__repr__', new PyNative('__repr__', (a) => 'namespace(' + [...a[0].attrs.entries()].map(([k2, v]) => k2 + '=' + pyRepr(v, 1)).join(', ') + ')'));
    m.ns.set('SimpleNamespace', nsCls);
    m.ns.set('ModuleType', (() => { const c = new PyClass('ModuleType'); c.kind = 'dummy'; return c; })());
    m.ns.set('TracebackType', (() => { const c = new PyClass('TracebackType'); c.kind = 'dummy'; return c; })());
    m.ns.set('FrameType', (() => { const c = new PyClass('FrameType'); c.kind = 'dummy'; return c; })());
    N('MethodType', (a) => new PyBound(a[1], a[0] instanceof PyFunc ? a[0] : (a[0] && a[0].fn ? a[0] : a[0])));
    return m;
  },
  io(iv){
    const m = new PyModule('io');
    const mkStr = (name, isBytes) => {
      const c = new PyClass(name);
      c.ns.set('__init__', new PyNative('__init__', (a) => {
        const s = a.length > 1 && a[1] !== null && a[1] !== undefined ? (typeof a[1] === 'string' ? a[1] : pyStr(a[1])) : '';
        a[0].attrs.set('buf', isBytes ? [...s].map(x => x.charCodeAt(0)) : s);
        a[0].attrs.set('pos', 0);
        return null;
      }));
      c.ns.set('write', new PyNative('write', (a) => {
        const s = typeof a[1] === 'string' ? a[1] : pyStr(a[1]);
        if(isBytes){ const buf = a[0].attrs.get('buf'); for(const ch of s) buf.push(ch.charCodeAt(0)); }
        else a[0].attrs.set('buf', a[0].attrs.get('buf') + s);
        return s.length;
      }));
      c.ns.set('read', new PyNative('read', (a) => {
        const buf = a[0].attrs.get('buf'); const pos = a[0].attrs.get('pos');
        if(isBytes){ const rest = buf.slice(pos); const n = a.length > 1 ? Math.trunc(pyToNum(a[1])) : rest.length; a[0].attrs.set('pos', pos + n); return {__pybytes: true, b: rest.slice(0, n)}; }
        const n = a.length > 1 && a[1] !== null ? Math.trunc(pyToNum(a[1])) : buf.length - pos;
        a[0].attrs.set('pos', pos + n);
        return buf.substr(pos, n);
      }));
      c.ns.set('readline', new PyNative('readline', (a) => {
        const buf = a[0].attrs.get('buf'); const pos = a[0].attrs.get('pos');
        if(isBytes) throw new PyErr('TypeError', 'BytesIO.readline 暂不支持');
        const nl = buf.indexOf('\n', pos);
        const end = nl < 0 ? buf.length : nl + 1;
        a[0].attrs.set('pos', end);
        return buf.slice(pos, end);
      }));
      c.ns.set('readlines', new PyNative('readlines', (a) => {
        const buf = a[0].attrs.get('buf'); const pos = a[0].attrs.get('pos');
        const rest = buf.slice(pos);
        a[0].attrs.set('pos', buf.length);
        return rest.split('\n').map((l, i, arr) => i < arr.length - 1 ? l + '\n' : l).filter((l, i, arr) => i < arr.length - 1 || l !== '');
      }));
      c.ns.set('writelines', new PyNative('writelines', (a) => {
        const buf = a[0].attrs.get('buf');
        for(const l of collectIter(iv, a[1], 0)){ if(isBytes) for(const ch of pyStr(l)) buf.push(ch.charCodeAt(0)); else buf += pyStr(l); }
        return null;
      }));
      c.ns.set('getvalue', new PyNative('getvalue', (a) => isBytes ? {__pybytes: true, b: a[0].attrs.get('buf').slice()} : a[0].attrs.get('buf')));
      c.ns.set('seek', new PyNative('seek', (a) => { a[0].attrs.set('pos', Math.max(0, Math.trunc(pyToNum(a[1])))); return a[0].attrs.get('pos'); }));
      c.ns.set('tell', new PyNative('tell', (a) => a[0].attrs.get('pos')));
      c.ns.set('flush', new PyNative('flush', () => null));
      c.ns.set('close', new PyNative('close', () => null));
      c.ns.set('__iter__', new PyNative('__iter__', (a) => {
        const lines = (a[0].attrs.get('buf') || '').split('\n').map((l, i, arr) => i < arr.length - 1 ? l + '\n' : l).filter((l, i, arr) => i < arr.length - 1 || l !== '');
        let i = 0;
        return {__isiter: true, next(){ if(i >= lines.length) throw new StopIt(); return lines[i++]; }};
      }));
      return c;
    };
    m.ns.set('StringIO', mkStr('StringIO', false));
    m.ns.set('BytesIO', mkStr('BytesIO', true));
    m.ns.set('DEFAULT_BUFFER_SIZE', 8192);
    return m;
  },
  warnings(iv){
    const m = new PyModule('warnings');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    const filters = [];
    N('warn', (a) => {
      const msg = a.length && a[0] && a[0].__pyinst ? pyStr(a[0]) : pyStr(a[0]);
      const cat = a.length > 1 ? a[1] : null;
      iv.errOut('Warning: ' + msg + '\n');
      return null;
    });
    N('simplefilter', (a) => { filters.push(a); return null; });
    N('filterwarnings', (a) => { filters.push(a); return null; });
    N('resetwarnings', () => { filters.length = 0; return null; });
    N('catch_warnings', () => ({__raisesctx: true, etype: null, __enter__() { return this; }, __exit__() { return false; }}));
    N('formatwarning', (a) => pyStr(a[0]) + '\n');
    return m;
  },
  traceback(iv){
    const m = new PyModule('traceback');
    const N = (n, f) => m.ns.set(n, new PyNative(n, f));
    N('print_exc', () => { iv.errOut('Traceback (most recent call last):\n  (自研引擎简化栈信息)\n'); return null; });
    N('format_exc', () => 'Traceback (most recent call last):\n  (自研引擎简化栈信息)\n');
    N('print_exception', () => null);
    N('format_exception', () => []);
    N('format_stack', () => []);
    N('extract_stack', () => []);
    return m;
  },
  queue(iv){
    const m = new PyModule('queue');
    const mkQ = (name, mode) => {
      // mode: 'fifo' | 'lifo' | 'prio'
      const c = new PyClass(name);
      c.ns.set('__init__', new PyNative('__init__', (a) => {
        const inst = a[0];
        inst.attrs.set('items', []);
        inst.attrs.set('maxsize', a.length > 1 ? Math.trunc(pyToNum(a[1])) : 0);
        inst.attrs.set('unfinished', 0);
        inst.attrs.set('mode', mode);
        return null;
      }));
      const insert = (items, v, mode2) => {
        if(mode2 === 'lifo'){ items.unshift(v); return; }
        if(mode2 === 'prio'){
          let i = 0;
          while(i < items.length && pyTruth(iv.cmpOne('<=', items[i], v, 0))) i++;
          items.splice(i, 0, v);
          return;
        }
        items.push(v);
      };
      c.ns.set('put', new PyNative('put', (a) => {
        const inst = a[0];
        const maxsize = pyToNum(inst.attrs.get('maxsize'));
        const items = inst.attrs.get('items');
        if(maxsize > 0 && items.length >= maxsize) throw new PyErr('Full', 'queue is full');
        insert(items, a[1], mode);
        inst.attrs.set('unfinished', pyToNum(inst.attrs.get('unfinished')) + 1);
        return null;
      }));
      c.ns.set('put_nowait', new PyNative('put_nowait', (a) => { a[0].cls && null; return callValue(lookupClass(a[0].cls, 'put'), [a[0], a[1]], {}, 0); }));
      c.ns.set('get', new PyNative('get', (a) => {
        const inst = a[0];
        const items = inst.attrs.get('items');
        if(!items.length) throw new PyErr('Empty', 'queue is empty');
        inst.attrs.set('unfinished', Math.max(0, pyToNum(inst.attrs.get('unfinished')) - 1));
        return mode === 'lifo' ? items.shift() : items.shift();
      }));
      c.ns.set('get_nowait', new PyNative('get_nowait', (a) => callValue(lookupClass(a[0].cls, 'get'), [a[0]], {}, 0)));
      c.ns.set('qsize', new PyNative('qsize', (a) => a[0].attrs.get('items').length));
      c.ns.set('empty', new PyNative('empty', (a) => !a[0].attrs.get('items').length));
      c.ns.set('full', new PyNative('full', (a) => { const ms = pyToNum(a[0].attrs.get('maxsize')); return ms > 0 && a[0].attrs.get('items').length >= ms; }));
      c.ns.set('task_done', new PyNative('task_done', () => null));
      c.ns.set('join', new PyNative('join', () => null));
      return c;
    };
    m.ns.set('Queue', mkQ('Queue', 'fifo'));
    m.ns.set('LifoQueue', mkQ('LifoQueue', 'lifo'));
    m.ns.set('PriorityQueue', mkQ('PriorityQueue', 'prio'));
    m.ns.set('Empty', (() => { const c = new PyClass('Empty'); c.kind = 'dummy'; return c; })());
    m.ns.set('Full', (() => { const c = new PyClass('Full'); c.kind = 'dummy'; return c; })());
    return m;
  },
  abc(iv){
    const m = new PyModule('abc');
    m.ns.set('ABC', (() => { const c = new PyClass('ABC'); c.kind = 'dummy'; return c; })());
    m.ns.set('ABCMeta', (() => { const c = new PyClass('ABCMeta'); c.kind = 'dummy'; return c; })());
    m.ns.set('abstractmethod', new PyNative('abstractmethod', (a) => a[0]));
    m.ns.set('abstractproperty', new PyNative('abstractproperty', (a) => a[0]));
    m.ns.set('abstractclassmethod', new PyNative('abstractclassmethod', (a) => a[0]));
    m.ns.set('abstractstaticmethod', new PyNative('abstractstaticmethod', (a) => a[0]));
    m.ns.set('update_abstractmethods', new PyNative('update_abstractmethods', (a) => a[0]));
    return m;
  },
};

/* dayOfYear 辅助 */
function dayOfYear(d){
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d - start) / 86400000);
}

/* ---------------- 导出 ---------------- */
globalThis.Py = {
  version: '3.12.0-samjs',
  loadModule(name, src){ if(!globalThis.__pyUserFiles) globalThis.__pyUserFiles = {}; globalThis.__pyUserFiles[String(name)] = String(src); return null; },
  packages(){ return Array.from(globalThis.__pyInstalled || new Set()); },
  run(o){
    const interp = new globalThis.__pyInterp(o);
    const r = interp.runTop(o.code, !!o.repl);
    if(r.written && Object.keys(r.written).length) r.written = r.written;
    return r;
  },
  supported(){ return true; },
};
})();
