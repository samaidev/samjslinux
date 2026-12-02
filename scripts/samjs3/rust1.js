/* ============================================================
 * SamJS 自研 Rust 引擎 — 第 1 部分：词法 + 语法
 * 子集: fn/struct/enum/impl/match/闭包/切片/迭代器/Option-Result/宏
 * 注意: match 臂值 / if 表达式值 / &mut 透明引用 / 切片写穿视图
 * ============================================================ */
'use strict';
(function(){
class RLexErr { constructor(msg, line){ this.__rlexerr = true; this.msg = msg; this.line = line || 0; } }
function rerr2(msg, line){ throw new RLexErr(msg, line); }

const RKW = new Set(['as','async','await','break','const','continue','crate','dyn','else','enum','extern','false','fn','for','if','impl','in','let','loop','match','mod','move','mut','pub','ref','return','self','Self','static','struct','super','trait','true','type','unsafe','use','where','while']);

/* 词法: IDENT/KW/INT/FLOAT/STR/CHR/LIFE/EOF + 符号 token(t=原样) */
function rustLex(src){
  const toks = [];
  let i = 0, line = 1;
  const push = (t, v) => toks.push({t, v, line});
  while(i < src.length){
    const c = src[i];
    if(c === '\n'){ line++; i++; continue; }
    if(/[ \t\r]/.test(c)){ i++; continue; }
    if(c === '/' && src[i+1] === '/'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '/' && src[i+1] === '*'){ i += 2; let d = 1; while(i < src.length && d > 0){ if(src[i] === '/' && src[i+1] === '*'){ d++; i += 2; continue; } if(src[i] === '*' && src[i+1] === '/'){ d--; i += 2; continue; } if(src[i] === '\n') line++; i++; } continue; }
    if(c === 'r' && (src[i+1] === '"' || (src[i+1] === '#' && src[i+2] === '"'))){
      // 原始字符串 r"..." r#"..."#
      let hashes = 0; let j = i + 1;
      while(src[j] === '#'){ hashes++; j++; }
      if(src[j] !== '"'){ /* 不是 r-string, 落到标识符 */ } else {
        j++;
        let s = '';
        const closer = '"' + '#'.repeat(hashes);
        while(j < src.length && !src.startsWith(closer, j)){ if(src[j] === '\n') line++; s += src[j]; j++; }
        if(j >= src.length) rerr2('原始字符串未闭合', line);
        j += closer.length;
        push('STR', s);
        i = j;
        continue;
      }
    }
    if(c === '"'){
      i++;
      let s = '';
      while(i < src.length && src[i] !== '"'){
        if(src[i] === '\\'){
          const e = src[i+1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '\\' ? '\\' : e === '"' ? '"' : e === '0' ? '\0' : e === '\'' ? '\'' : e;
          i += 2; continue;
        }
        if(src[i] === '\n') rerr2('字符串未闭合', line);
        s += src[i]; i++;
      }
      if(i >= src.length) rerr2('字符串未闭合', line);
      i++;
      push('STR', s);
      continue;
    }
    if(c === "'"){
      // 生命周期 'a / 字符 'x' — 任意字符 + 转义
      if(src[i+1] === '\\' && src[i+3] === "'"){
        const e = src[i+2];
        push('CHR', e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '0' ? '\0' : e);
        i += 4; continue;
      }
      if(src[i+2] === "'" && src[i+1] !== "'"){
        push('CHR', src[i+1]); i += 3; continue;
      }
      const m8 = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i+1, i+10));
      if(m8 && src[i+1+m8[0].length] === "'"){
        push('LIFE', m8[0]); i += 1 + m8[0].length + 1; continue;
      }
      rerr2('无法识别的字符/生命周期', line);
    }
    if(/[0-9]/.test(c)){
      let s = '', isFloat = false;
      if(c === '0' && /[xXbBoO]/.test(src[i+1] || '')){
        const radixMap = {x: 16, X: 16, b: 2, o: 8, B: 2, O: 8};
        const radix = radixMap[src[i+1]];
        i += 2;
        let hs = '';
        while(i < src.length && /[0-9a-fA-F_]/.test(src[i])){ hs += src[i]; i++; }
        while(/[iu](8|16|32|64|128|size)$/.test(src.slice(i, i + 6) + src.slice(i, i + 8)) && /[iu]/.test(src[i] || '')){ let suf = ''; while(/[a-z0-9]/.test(src[i] || '')){ suf += src[i]; i++; } if(!/^(i|u)(8|16|32|64|128|size)$/.test(suf)) break; }
        push('INT', parseInt(hs.replace(/_/g, ''), radix));
        continue;
      }
      while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      if(s !== '' && src[i] === '.' && /[0-9]/.test(src[i+1] || '')){
        isFloat = true; s += '.';
        i++;
        while(i < src.length && /[0-9_]/.test(src[i])){ s += src[i]; i++; }
      }
      if(/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i+1] || '')){ isFloat = true; s += src[i]; i++; if(/[+-]/.test(src[i])){ s += src[i]; i++; } while(/[0-9]/.test(src[i] || '')){ s += src[i]; i++; } }
      if(/[iu]/.test(src[i] || '')){
        // 数字后缀 u32/i64/usize 等 — 严格匹配
        const m9 = /^(i|u)(8|16|32|64|128|size)/.exec(src.slice(i)) || /^(i|u)(8|16|32|64|128|size)$/.exec(src.slice(i, i + 6));
        if(m9){ i += m9[0].length; }
      }
      push(isFloat ? 'FLOAT' : 'INT', parseFloat(s.replace(/_/g, '')));
      continue;
    }
    if(/[A-Za-z_]/.test(c)){
      let s = '';
      while(i < src.length && /[A-Za-z0-9_]/.test(src[i])){ s += src[i]; i++; }
      push(RKW.has(s) ? s : (s === '_Fragment' ? 'IDENT' : 'IDENT'), s);
      continue;
    }
    /* 符号 — 最长匹配 */
    const OPS = ['<<=','>>=','..=','->','=>','::','==','!=','<=','>=','&&','||','+=','-=','*=','/=','%=','&=','|=','^=','<<','>>','..','.','(',')','[',']','{','}',',',';',':','#','?','!','&','|','+','-','*','/','%','^','=','<','>','$','@','_'];
    let matched = null;
    for(const op of OPS){ if(src.startsWith(op, i)){ matched = op; break; } }
    if(matched){ push(matched, matched); i += matched.length; continue; }
    rerr2('无法识别的字符: ' + JSON.stringify(c), line);
  }
  push('EOF', null);
  return toks;
}

/* ---------------- 解析器 ---------------- */
/* AST 节点: 见 rust2 解释器。宏在解析期展开为专用节点 */
function rustParse(src){
  const toks = rustLex(src);
  let p = 0;
  const peek = () => toks[p];
  const at = (t) => toks[p].t === t;
  const atv = (t, v) => toks[p].t === t && toks[p].v === v;
  const next = () => toks[p++];
  const expect = (t) => { if(toks[p].t !== t) rerr2('语法错误: 需要 ' + t + ' 但遇到 ' + tokDesc(toks[p]), toks[p].line); return toks[p++]; };
  function tokDesc(t){ return t.t === 'EOF' ? '文件结束' : JSON.stringify(String(t.v === undefined || t.v === null ? t.t : t.v)); }
  const seenVariants = new Map();   // enum 名 → Map(variant → {tuple, named})

  /* ---- 属性: #[...] — 返回字符串数组 ---- */
  function parseAttrs(){
    const attrs = [];
    while(at('#')){
      next();
      if(at('!')) next();  // #![...]
      expect('[');
      let s = '', d = 1;
      while(d > 0 && !at('EOF')){
        const t = next();
        if(t.t === '[') d++;
        else if(t.t === ']') d--;
        if(d > 0) s += (t.t === 'STR' ? JSON.stringify(t.v) : String(t.v !== undefined ? t.v : t.t)) + ' ';
      }
      attrs.push(s.replace(/\s+/g, ''));
    }
    return attrs;
  }

  /* ---- 跳过泛型参数/实参 <...> (括号配平, 含 ->) ---- */
  function skipAngle(){
    expect('<');
    let d = 1;
    while(d > 0 && !at('EOF')){
      const t = next();
      if(t.t === '<') d++;
      else if(t.t === '>') d--;
      else if(t.t === '>>') d -= 2;
    }
  }

  function skipBoundList(){ // T: A + B<..> — 消耗到 , > ( ) { 的边界
    while(!at(',') && !at('>') && !at('(') && !at(')') && !at('{') && !at(';') && !at('EOF') && !at('where')){
      if(at('<')){ skipAngle(); continue; }
      if(at('(')){ let d = 1; next(); while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '(') d++; else if(t.t === ')') d--; } continue; }
      if(at('[')){ let d = 1; next(); while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '[') d++; else if(t.t === ']') d--; } continue; }
      next();
    }
  }

  /* ---- 类型 (消耗, 不进 AST; 仅 let/param/ret 用) ---- */
  function parseType(){
    if(at('&')){ next(); while(at('mut') || at('LIFE')) next(); return parseType(); }
    if(at('fn')){ // 函数指针类型 fn(&T, &T) -> Ordering
      next();
      if(at('(')){ let d = 1; next(); while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '(') d++; else if(t.t === ')') d--; } }
      if(at('->')){ next(); parseType(); }
      return {name: 'fn'};
    }
    if(at('dyn') || at('impl')){ next(); skipBoundList(); return {name: 'dyn'}; }
    let base = null;
    if(at('(')){ // 元组类型
      let d = 1; next();
      while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '(') d++; else if(t.t === ')') d--; }
      return {name: 'tuple'};
    }
    if(at('[')){
      next();
      parseType();
      if(at(';')){ next(); parseExpr(); }
      expect(']');
      return {name: 'array'};
    }
    const t0 = peek();
    if(t0.t === 'IDENT' || RKW.has(t0.t) && ['Self','self'].includes(t0.t)){ base = next().v; }
    else { rerr2('语法错误: 期望类型, 遇到 ' + tokDesc(t0), t0.line); }
    while(at('::') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === 'Self')){ next(); base = next().v; }
    if(at('<')) skipAngle();  // 泛型实参
    while(at('[')){ // array<T; N> 后缀或 &[T; N]
      next();
      if(at(';')){ next(); parseExpr(); }
      expect(']');
    }
    return {name: base};
  }

  /* ---- 模式 ---- */
  function parsePattern(){
    if(at('&') || at('mut') || at('ref')){ while(at('&') || at('mut') || at('ref')) next(); return parsePattern(); }
    if(at('(')){ // 元组模式
      next();
      const ps = [];
      while(!at(')')){ ps.push(parsePattern()); if(at(',')) next(); }
      expect(')');
      return {p: 'tuple', ps};
    }
    if(at('[')){
      next();
      const ps = [];
      while(!at(']')){ ps.push(parsePattern()); if(at(',')) next(); }
      expect(']');
      return {p: 'tuple', ps};
    }
    const t0 = peek();
    if(t0.t === 'INT' || t0.t === 'FLOAT'){
      next();
      if(at('..') || at('..=')){
        const inclTok = at('..=');
        next();
        let incl = inclTok;
        if(!inclTok && at('=')){ next(); incl = true; }
        const to = expect('INT').v;
        return {p: 'range', from: t0.v, to, incl};
      }
      return {p: 'lit', v: t0.v};
    }
    if(t0.t === '-'){ next(); const t1 = expect('INT'); return {p: 'lit', v: -t1.v}; }
    if(t0.t === 'STR'){ next(); return {p: 'lit', v: t0.v}; }
    if(t0.t === 'CHR'){ next(); return {p: 'lit', v: t0.v}; }
    if(t0.t === 'true'){ next(); return {p: 'lit', v: true}; }
    if(t0.t === 'false'){ next(); return {p: 'lit', v: false}; }
    if(at('_')){ next(); return {p: 'wild'}; }
    if(t0.t === 'IDENT' || t0.t === 'Self' || t0.t === 'self' || t0.t === 'crate'){
      let path = next().v;
      while(at('::') && (toks[p+1].t === 'IDENT' || toks[p+1].t === 'Self')){ next(); path += '::' + next().v; }
      const segs = path.split('::');
      const last = segs[segs.length - 1];
      const isCap = /^[A-Z]/.test(last);
      if(at('(')){ // 元组变体 Some(x) / Point(x, y)
        next();
        const sub = [];
        while(!at(')')){ sub.push(parsePattern()); if(at(',')) next(); }
        expect(')');
        return {p: 'enum', path: segs, sub, kind: 'tuple'};
      }
      if(at('{')){ // 结构体/命名变体模式
        next();
        const fields = [];
        let rest = false;
        while(!at('}')){
          if(at('_')){ next(); rest = true; if(at(',')) next(); continue; }
          const fn = next().v;
          let fp = null;
          if(at(':')){ next(); fp = parsePattern(); }
          fields.push({name: fn, pat: fp});
          if(at(',')) next();
        }
        expect('}');
        return isCap && segs.length > 1 || at('') ? {p: 'enumstruct', path: segs, fields, rest} : {p: 'enumstruct', path: segs, fields, rest};
      }
      if(!isCap){
        // 小写标识 → 绑定 (let mut v / for i / match x)
        return {p: 'bind', name: path};
      }
      if(at('..') ){ next(); if(at('=')) next(); return {p: 'bind', name: '_' + path}; }
      return {p: 'enum', path: segs, sub: [], kind: 'unit'};
    }
    rerr2('语法错误: 无法解析模式 ' + tokDesc(t0), t0.line);
  }
  const KNOWN_VARIANTS = new Set(['Some','None','Ok','Err']);
  function isKnownVariant(n){ return KNOWN_VARIANTS.has(n); }

  /* ---- 表达式 ---- */
  const ASSIGN_OPS = ['=','+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='];
  function parseExpr(){
    const l = parseRange();
    if(ASSIGN_OPS.includes(peek().t)){
      const op = next().t;
      const r = parseExpr();
      return {t: 'assignexpr', op, l, r};
    }
    return l;
  }

  function parseRange(){
    // 0..n / 0..=n / a..  (范围优先级低 — 仅在特定上下文用; 此处宽松处理赋值右侧)
    const from = parseOr();
    if(at('..') || at('..=')){
      const inclTok = at('..=');
      next();
      let incl = inclTok;
      if(!inclTok && at('=')){ next(); incl = true; }
      let to = null;
      if(!at(')') && !at(']') && !at(',') && !at(';') && !at('}') && !at('{')) to = parseOr();
      return {t: 'range', from, to, incl};
    }
    return from;
  }

  const BIN_LEVELS = [
    ['||'], ['&&'], ['==','!='], ['<','>','<=','>='],
    ['|'], ['^'], ['&'], ['<<','>>'], ['+','-'], ['*','/','%'],
  ];
  function parseOr(){ return parseBinary(0); }
  function parseBinary(level){
    if(level >= BIN_LEVELS.length) return parseUnary();
    let l = parseBinary(level + 1);
    while(BIN_LEVELS[level].includes(peek().t)){
      const op = next().t;
      const r = parseBinary(level + 1);
      l = {t: 'bin', op, l, r};
    }
    // as 转换
    while(at('as')){ next(); const ty = parseType(); l = {t: 'cast', e: l, ty}; }
    return l;
  }

  function parseUnary(){
    if(at('-')){ next(); return {t: 'un', op: '-', e: parseUnary()}; }
    if(at('!')){ next(); return {t: 'un', op: '!', e: parseUnary()}; }
    if(at('*')){ next(); return {t: 'un', op: '*', e: parseUnary()}; }
    if(at('&')){ next(); if(at('mut')) next(); if(at('mut')) next(); return {t: 'ref', e: parseUnary()}; }
    if(at('move')){ next(); return parseUnary(); }
    return parsePostfix();
  }

  function parsePostfix(){
    let e = parsePrimary();
    while(true){
      if(at('.')){
        next();
        const t = peek();
        if(t.t === 'INT'){ // 元组索引 .0 .1
          next();
          e = {t: 'field', x: e, name: String(t.v)};
          continue;
        }
        const name = next().v;
        if(at('::') && toks[p+1] && toks[p+1].t === '<'){ // turbofish sum::<i32>()
          next();
          skipAngle();
        }
        if(at('<') && toks[p+1] && (toks[p+1].t === 'IDENT' || toks[p+1].t === '>')){ // turbofish collect::<Vec<_>>()
          skipAngle();
        }
        if(!at('(')){ // 字段访问 .field — 无括号
          e = {t: 'field', x: e, name};
          continue;
        }
        next();
        const args = [];
        while(!at(')')){ args.push(parseExpr()); if(at(',')) next(); }
        expect(')');
        e = {t: 'method', x: e, name, args};
        continue;
      }
      if(at('?')){ next(); e = {t: 'try', e}; continue; }
      if(at('(')){ // 调用
        next();
        const args = [];
        while(!at(')')){ args.push(parseExpr()); if(at(',')) next(); }
        expect(')');
        e = {t: 'call', f: e, args};
        continue;
      }
      if(at('[')){ // 索引或切片
        next();
        let from = null, to = null, isSlice = false;
        if(at('..')){ isSlice = true; next(); if(at('=')){ next(); } if(!at(']')) to = parseOr(); }
        else {
          from = parseOr();
          if(at('..') || at('..=')){ isSlice = true; next(); if(at('=')) next(); if(!at(']')) to = parseOr(); }
        }
        expect(']');
        e = isSlice ? {t: 'slice', x: e, from, to} : {t: 'index', x: e, i: from};
        continue;
      }
      if(at('.')){ /* 已在上面处理, 防死循环 */ }
      if(at('as')){ next(); const ty = parseType(); e = {t: 'cast', e, ty}; continue; }
      break;
    }
    return e;
  }

  function parsePrimary(){
    const t = peek();
    if(t.t === 'INT' || t.t === 'FLOAT'){ next(); return {t: 'num', v: t.v}; }
    if(t.t === 'STR'){ next(); return {t: 'str', v: t.v}; }
    if(t.t === 'CHR'){ next(); return {t: 'str', v: t.v}; }
    if(t.t === 'true'){ next(); return {t: 'bool', v: true}; }
    if(t.t === 'false'){ next(); return {t: 'bool', v: false}; }
    if(t.t === '-'){ return parseUnary(); }
    if(t.t === '('){ // 元组或括号
      next();
      if(at(')')){ next(); return {t: 'tuple', items: []}; }
      const items = [parseExpr()];
      let isTuple = false;
      while(at(',')){ isTuple = true; next(); if(at(')')) break; items.push(parseExpr()); }
      expect(')');
      return isTuple ? {t: 'tuple', items} : items[0];
    }
    if(t.t === '['){ // 数组字面量 [a, b] / [x; n]
      next();
      if(at(']')){ next(); return {t: 'arraylit', items: []}; }
      const first = parseExpr();
      if(at(';')){
        next();
        const n = parseExpr();
        expect(']');
        return {t: 'arrayfill', v: first, n};
      }
      const items = [first];
      while(at(',')){ next(); if(at(']')) break; items.push(parseExpr()); }
      expect(']');
      return {t: 'arraylit', items};
    }
    if(t.t === '|'){ return parseClosure(); }
    if(at('if')){ return parseIfExpr(); }
    if(at('match')){ return parseMatch(); }
    if(at('loop')){ next(); const body = parseBlock(); return {t: 'loopexpr', body}; }
    if(at('{')){ return parseBlock(); }
    if(t.t === 'IDENT' || t.t === 'self' || t.t === 'Self' || t.t === 'crate'){
      // 宏 / 路径 / 标识符
      if(t.v === 'r' && toks[p+1] && toks[p+1].t === '#'){ /* 原始串已词法处理 */ }
      let name = next().v;
      while(at('::') && (toks[p+1].t === 'IDENT' || toks[p+1].t === 'Self')){
        next();
        name += '::' + next().v;
        if(at('<')) skipAngle();  // 泛型实参 Type::<T> / Vec<T>
      }
      if(at('<') && toks[p+1] && toks[p+1].t === '>'){ // vec::<_>
        // 潜在 turbofish: 仅在后面跟 ( [ { 时消耗
        const save = p;
        next();
        if(at('(') || at('[') || at('{')){ /* 已消耗 <> */ p = save; skipAngle(); }
        else p = save;
      }
      if(at('!')){ // 宏
        next();
        const style = at('(') ? '(' : at('[') ? '[' : at('{') ? '{' : null;
        if(!style) rerr2('语法错误: 宏缺少调用括号', t.line);
        next();
        const margs = [];
        while(!at(style === '(' ? ')' : style === '[' ? ']' : '}')){
          margs.push(parseExpr());
          if(at(';')){ // vec![x; n] fill
            next();
            margs.push({t: 'str', v: ';'});
            margs.push(parseExpr());
            break;
          }
          if(at(',')) next();
        }
        expect(style === '(' ? ')' : style === '[' ? ']' : '}');
        if(at(';')){ /* 由调用方处理 */ }
        return {t: 'macro', name, args: margs};
      }
      if(at('{') && /^[A-Z]/.test(name)){ // 结构体字面量 Name { ... }
        const save = p;
        next();
        const fields = [];
        let base = null;
        let ok = true;
        try {
          while(!at('}')){
            const idt = next().v;
            if(at(':')){
              next();
              fields.push({name: idt, v: parseExpr()});
            } else {
              // 简写字段: 后面必须是 , 或 } — 否则不是结构体字面量
              if(!at(',') && !at('}')){ ok = false; break; }
              fields.push({name: idt, v: {t: 'ident', name: idt}});
            }
            if(at(',')) next();
            else if(!at('}')){ ok = false; break; }
          }
          if(ok) expect('}');
          else ok = false;
        } catch(e){ ok = false; }
        if(!ok) p = save;
        if(p !== save){
          return {t: 'structlit', name, fields, base};
        }
        if(p !== save && at('') === false){
          return {t: 'structlit', name, fields, base};
        }
      }
      const e = {t: 'ident', name};
      // 常规标识符后跟 ( 调用 — 交回 postfix
      return e;
    }
    if(t.t === 'mut'){ next(); return parseUnary(); }
    rerr2('语法错误: 无法解析表达式 ' + tokDesc(t), t.line);
  }

  function parseClosure(){
    expect('|');
    const params = [];
    while(!at('|')){
      let name = next().v;
      if(at(':')){ next(); parseType(); }
      params.push(name);
      if(at(',')) next();
    }
    expect('|');
    if(at('->')){ next(); parseType(); }
    const body = at('{') ? parseBlock() : parseExpr();
    return {t: 'closure', params, body};
  }

  function parseIfExpr(){
    expect('if');
    // if let
    let letp = null;
    if(at('let')){
      next();
      letp = parsePattern();
      expect('=');
      if(at('=')) next();
    }
    const cond = parseExpr();
    const then = parseBlock();
    let els = null;
    if(at('else')){
      next();
      els = at('if') ? parseIfExpr() : parseBlock();
    }
    return {t: 'if', letp, cond, then, els};
  }

  function parseMatch(){
    expect('match');
    const disc = parseExpr();
    expect('{');
    const arms = [];
    while(!at('}')){
      const pats = [parsePattern()];
      while(at('|')){ next(); pats.push(parsePattern()); }
      let guard = null;
      if(at('if')){ next(); guard = parseExpr(); }
      expect('=>');
      const body = at('{') ? parseBlock() : (at('if') ? parseIfExpr() : (at('break') ? (next(), {t: 'breake', v: (!at(',') && !at('}')) ? parseExpr() : null}) : (at('continue') ? (next(), {t: 'continuee'}) : (at('return') ? (next(), {t: 'rete', v: (!at(',') && !at('}')) ? parseExpr() : null}) : parseExpr()))));
      arms.push({pats, guard, body});
      if(at(',')) next();
    }
    expect('}');
    return {t: 'match', disc, arms};
  }

  function parseBlock(){
    expect('{');
    const stmts = [];
    while(!at('}') && !at('EOF')){
      stmts.push(parseStmt());
    }
    expect('}');
    return {t: 'block', stmts};
  }

  /* ---- 语句 ---- */
  function parseStmt(){
    const t = peek();
    if(at(';')){ next(); return {t: 'empty'}; }
    if(at('let')){
      next();
      const pat = parsePattern();
      let ty = null;
      if(at(':')){ next(); ty = parseType(); }
      let init = null;
      if(at('=')){ next(); init = parseExpr(); if(at('else')){ // let-else: let P = e else { ... };
        next();
        parseBlock();
      } }
      expect(';');
      return {t: 'let', pat, ty, init};
    }
    if(at('while')){
      next();
      let letp = null;
      if(at('let')){ next(); letp = parsePattern(); expect('='); if(at('=')) next(); }
      const cond = parseExpr();
      const body = parseBlock();
      return {t: 'while', letp, cond, body};
    }
    if(at('loop')){ next(); const body = parseBlock(); return {t: 'loop', body}; }
    if(at('for')){
      next();
      const pat = parsePattern();
      expect('in');
      const iter = parseExpr();
      const body = parseBlock();
      return {t: 'for', pat, iter, body};
    }
    if(at('if')){ const e = parseIfExpr(); if(at(';')){ next(); return {t: 'exprst', e}; } return {t: 'exprval', e}; }
    if(at('match')){ const e = parseMatch(); if(at(';')){ next(); return {t: 'exprst', e}; } return {t: 'exprval', e}; }
    if(at('{')){ const e = parseBlock(); if(at(';')){ next(); return {t: 'exprst', e}; } return {t: 'exprval', e}; }
    if(at('break')){ next(); let v = null; if(!at(';') && !at('}')){ v = parseExpr(); } expect(';'); return {t: 'break', v}; }
    if(at('continue')){ next(); expect(';'); return {t: 'continue'}; }
    if(at('return')){ next(); let v = null; if(!at(';') && !at('}')) v = parseExpr(); expect(';'); return {t: 'return', v}; }
    // 表达式语句
    const e = parseExpr();
    if(at(';')){ next(); return {t: 'exprst', e}; }
    return {t: 'exprval', e};
  }

  /* ---- 顶层项 ---- */
  function parseFn(){
    // 已消费 fn; pub/async/const/unsafe extern 已由调用方处理
    if(at('<')) skipAngle();  // 泛型参数
    const name = expect('IDENT').v;
    if(at('<')) skipAngle();
    expect('(');
    const params = [];
    while(!at(')')){
      // &mut self / &self / self / mut self
      if(at('&')){ next(); while(at('mut') || at('LIFE')) next(); if(atv('IDENT','self') || at('self')){ next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; } }
      if(at('mut') && toks[p+1] && toks[p+1].v === 'self'){ next(); next(); params.push({name: 'self', self: true, mut: true}); if(at(',')) next(); continue; }
      if(at('mut')) next();   // mut x: T
      if(at('self')){ next(); if(at(':')){ next(); parseType(); } params.push({name: 'self', self: true}); if(at(',')) next(); continue; }
      let pname = next().v;
      if(at(':')){ next(); parseType(); }
      params.push({name: pname});
      if(at(',')) next();
    }
    expect(')');
    let ret = null;
    if(at('->')){ next(); ret = parseType(); }
    if(at('where')){ next(); while(!at('{') && !at(';') && !at('EOF')){ if(at('<')) skipAngle(); else next(); } }
    const body = at('{') ? parseBlock() : null;
    return {t: 'fn', name, params, body};
  }

  function parseStruct(){
    // 已消费 struct
    if(at('<')) skipAngle();
    const name = expect('IDENT').v;
    if(at('<')) skipAngle();
    if(at('(')){ // 元组结构体 struct P(i32, i32);
      next();
      let n = 0;
      while(!at(')')){ parseType(); n++; if(at(',')) next(); }
      expect(')');
      if(at(';')) next();
      seenVariants.set(name, null); // 标记为类型名, 防模式误判
      return {t: 'struct', name, kind: 'tuple', arity: n};
    }
    expect('{');
    const fields = [];
    while(!at('}')){
      if(at('pub') || at('const')){ next(); }
      const fn = expect('IDENT').v;
      expect(':');
      const ty = parseType();
      fields.push(fn);
      if(at(',')) next();
    }
    expect('}');
    return {t: 'struct', name, kind: 'named', fields};
  }

  function parseEnum(){
    if(at('<')) skipAngle();
    const name = expect('IDENT').v;
    if(at('<')) skipAngle();
    expect('{');
    const variants = new Map();
    while(!at('}')){
      if(at(',') || at(';')){ next(); continue; }
      const vn = expect('IDENT').v;
      if(at('(')){
        next();
        const sub = [];
        while(!at(')')){ sub.push(parseType()); if(at(',')) next(); }
        expect(')');
        variants.set(vn, {kind: 'tuple', arity: sub.length});
      } else if(at('{')){
        next();
        const named = [];
        while(!at('}')){ const fn = expect('IDENT').v; expect(':'); parseType(); named.push(fn); if(at(',')) next(); }
        expect('}');
        variants.set(vn, {kind: 'named', fields: named});
      } else {
        variants.set(vn, {kind: 'unit'});
      }
      if(at(',')) next();
    }
    expect('}');
    seenVariants.set(name, variants);
    for(const vn of variants.keys()) KNOWN_VARIANTS.add(vn);
    return {t: 'enum', name, variants};
  }

  function parseImpl(){
    // impl [Trait for] Type { fns }
    if(at('<')) skipAngle();
    // 首段: 类型或 Trait
    let type = expect('IDENT').v;
    if(at('<')) skipAngle();
    if(at('for')){
      next();
      type = expect('IDENT').v;
      if(at('<')) skipAngle();
    }
    // Type<T> 泛型名取基础
    const base = type.split('::')[0];
    const items = [];
    expect('{');
    while(!at('}') && !at('EOF')){
      const attrs = parseAttrs();
      if(at('fn')){
        next();
        const f = parseFn();
        items.push(f);
      } else if(at('const')){ next(); const cname = expect('IDENT').v; if(at(':')){ next(); parseType(); } expect('='); const cv = parseExpr(); expect(';'); items.push({t: 'const', name: cname, init: cv}); }
      else if(at('type')){ while(!at(';') && !at('EOF')) next(); if(at(';')) next(); }
      else next();
    }
    expect('}');
    return {t: 'impl', type: base, items};
  }

  function parseItem(){
    const attrs = parseAttrs();
    if(at('pub') || at('async') || at('unsafe') || at('extern') || at('const') || at('default')){ 
      const isConst = at('const');
      next();
      if((at('fn') || at('async')) && isConst){ /* const fn */ }
      while(at('pub') || at('async') || at('unsafe') || at('extern') || at('const') || at('default')){ next(); if(at('{')){ // extern "C" { } 块
        let d = 1; next(); while(d > 0 && !at('EOF')){ const t2 = next(); if(t2.t === '{') d++; else if(t2.t === '}') d--; } return null;
      } if(at('"')){ next(); } }
    }
    if(at('fn')){
      next();
      const f = parseFn();
      if(attrs.some((a) => a.includes('test'))){ return null; }  // #[test] 函数跳过
      return f;
    }
    if(at('struct')){ next(); return parseStruct(); }
    if(at('enum')){ next(); return parseEnum(); }
    if(at('impl')){
      next();
      const im = parseImpl();
      if(attrs.some((a) => a.includes('test'))) return null;
      return im;
    }
    if(at('trait')){
      // trait 定义 — 方法签名/默认实现均不参与静态运行; 跳过整个块
      next();
      if(at('<')) skipAngle();
      expect('IDENT');
      if(at('<')) skipAngle();
      if(at(':')){ skipBoundList(); }
      if(at('for')){ next(); skipBoundList(); }
      if(at('=')){ next(); parseType(); if(at('<')) skipAngle(); }
      if(at('where')){ next(); while(!at('{') && !at(';') && !at('EOF')){ if(at('<')) skipAngle(); else next(); } }
      if(at('{')){
        let d = 1; next();
        while(d > 0 && !at('EOF')){ const t2 = next(); if(t2.t === '{') d++; else if(t2.t === '}') d--; }
      } else if(at(';')) next();
      return null;
    }
    if(at('mod')){
      // #[cfg(test)] mod 跳过 (大括号平衡, 不解析体内 use/macro_rules!); 普通 mod 展开其项
      const isTest = attrs.some((a) => a.includes('cfg(test'));
      next();
      expect('IDENT');
      if(at(';')){ next(); return null; }
      if(isTest){
        if(at('{')){
          next();
          let d = 1;
          while(d > 0 && !at('EOF')){ const t = next(); if(t.t === '{') d++; else if(t.t === '}') d--; }
        }
        return null;
      }
      const body = parseBlock();
      return {t: 'mod', body};
    }
    if(at('use')){ while(!at(';') && !at('EOF')) next(); if(at(';')) next(); return null; }
    if(at('type')){ while(!at(';') && !at('EOF')) next(); if(at(';')) next(); return null; }
    if(at('extern')){ next(); if(at('"')) next(); if(at('{')){ let d = 1; next(); while(d > 0 && !at('EOF')){ const t2 = next(); if(t2.t === '{') d++; else if(t2.t === '}') d--; } } if(at(';')) next(); return null; }
    if(at('static')){
      next();
      if(at('mut')) next();
      const name = expect('IDENT').v;
      if(at(':')){ next(); parseType(); }
      expect('=');
      const init = parseExpr();
      expect(';');
      return {t: 'const', name, init};
    }
    if(at('const')){
      // const fn / const NAME: T = v;
      if(toks[p+1] && toks[p+1].v === 'fn'){ next(); next(); return parseFn(); }
      next();
      const name = expect('IDENT').v;
      if(at(':')){ next(); parseType(); }
      expect('=');
      const init = parseExpr();
      expect(';');
      return {t: 'const', name, init};
    }
    if(at(';')){ next(); return null; }
    // 宏调用项 thread_local! 等 — 跳过平衡括号
    if(at('IDENT') && toks[p+1] && toks[p+1].t === '!'){
      next(); next();
      const st = at('(') ? '(' : at('[') ? '[' : at('{') ? '{' : null;
      if(st){ next(); let d = 1; while(d > 0 && !at('EOF')){ const t2 = next(); if(t2.t === st) d++; else if(t2.t === (st === '(' ? ')' : st === '[' ? ']' : '}')) d--; } }
      if(at(';')) next();
      return null;
    }
    rerr2('语法错误: 无法解析顶层项 ' + tokDesc(t), t.line);
  }

  function parseProgram(){
    const items = [];
    while(!at('EOF')){
      try {
        const it = parseItem();
        if(it === null) continue;
        if(it.t === 'mod'){
          // mod 展平: 项升为顶层
          for(const sub of it.body.stmts || []){ /* mod body 是 block — 少见; 略 */ }
          continue;
        }
        items.push(it);
      } catch(e){ if(e && e.__rlexerr) throw e; throw e; }
    }
    return {items, variants: seenVariants};
  }

  return parseProgram();
}

globalThis.__rustLex = rustLex;
globalThis.__rustParse = rustParse;
globalThis.__rustLexErr = RLexErr;
})();
