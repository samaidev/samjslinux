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
    if(t.t === '||'){   // 零参闭包 || expr / || { ... } (词法把 || 合并成单 token)
      next();
      if(at('->')){ next(); parseType(); }
      const body = at('{') ? parseBlock() : parseExpr();
      return {t: 'closure', params: [], body};
    }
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
/* ============================================================
 * SamJS 自研 Rust 引擎 — 第 2 部分：值模型 + 解释器核心
 * ============================================================ */
'use strict';
(function(){
const rustLex = globalThis.__rustLex, rustParse = globalThis.__rustParse;

function RRef(get, set){ this.__rsref = true; this.get = get; this.set = set; }
function RSlice(base, from, len){ this.__rsslice = true; this.base = base; this.from = from; this.len = len; }
function RTuple(items){ this.__rstuple = true; this.items = items; }
function RSObj(name){ this.__rsobj = true; this.name = name; this.f = new Map(); }
function RSEnum(ename, variant, data){ this.__rsenum = true; this.enum = ename; this.variant = variant; this.data = data; }
function RRange(from, to, incl){ this.__rsrange = true; this.from = from; this.to = to; this.incl = incl; }
function RClosure(params, body, env, iv){ this.__rsclosure = true; this.params = params; this.body = body; this.env = env; this.iv = iv; }
function RMap(){ this.__rsmap = true; this.m = new Map(); }
function RIter(arr){ this.__rsiter = true; this.a = arr; this.i = 0; }

class BreakSig { constructor(v){ this.__brk = true; this.v = v; } }
class ContSig { constructor(){ this.__cnt = true; } }
class RetSig { constructor(v){ this.__ret = true; this.v = v; } }
class PanicSig { constructor(msg){ this.__panic = true; this.msg = msg; } }

class REnv {
  constructor(parent){ this.v = new Map(); this.parent = parent; }
  lookup(n){ let e = this; while(e){ if(e.v.has(n)) return e.v.get(n); e = e.parent; } return undefined; }
  declare(n, val){ this.v.set(n, val); return val; }
}

/* 元工具 */
function derefVal(v){ return v && v.__rsref ? v.get() : v; }
function isNum(v){ return typeof v === 'number' && isFinite(v); }
function truthy(v){ return !(v === false || v === null || v === undefined || v === 0 || v === ''); }
function arrLen(v){
  if(Array.isArray(v)) return v.length;
  if(v && v.__rsslice) return v.len;
  return 0;
}
function arrGet(v, i){
  if(Array.isArray(v)) return v[i];
  if(v && v.__rsslice) return v.base[v.from + i];
  return undefined;
}
function arrSet(v, i, x){
  if(Array.isArray(v)) { v[i] = x; return; }
  if(v && v.__rsslice){ v.base[v.from + i] = x; return; }
}
function makeSlice(x, from, to){
  const base = x && x.__rsslice ? x.base : x;
  const flen = x && x.__rsslice ? x.len : Array.isArray(x) ? x.length : 0;
  const f0 = from === null || from === undefined ? 0 : from;
  const t0 = to === null || to === undefined ? flen : to;
  const ff = x && x.__rsslice ? x.from + f0 : f0;
  return new RSlice(base, ff, Math.max(0, t0 - f0));
}
function sliceToVec(v){
  if(Array.isArray(v)) return v.slice();
  if(v && v.__rsslice){ const a = []; for(let i = 0; i < v.len; i++) a.push(v.base[v.from + i]); return a; }
  return [];
}
function fmtDebug(v){
  const s = fmtDebug0(v, new Set());
  return s;
}
function fmtDebug0(v, seen){
  v = derefVal(v);
  if(v === null || v === undefined) return 'None';
  if(typeof v === 'boolean') return v ? 'true' : 'false';
  if(typeof v === 'number') return fmtNum(v);
  if(typeof v === 'string') return JSON.stringify(v);
  if(Array.isArray(v)) return '[' + v.map((x) => fmtDebug0(x, seen)).join(', ') + ']';
  if(v && v.__rsslice){ const a2 = []; for(let i2 = 0; i2 < v.len; i2++) a2.push(v.base[v.from + i2]); return '[' + a2.map((x) => fmtDebug0(x, seen)).join(', ') + ']'; }
  if(v && v.__rstuple) return '(' + v.items.map((x) => fmtDebug0(x, seen)).join(', ') + ')';
  if(v && v.__rsenum){
    if(v.enum === 'Option') return v.variant === 'Some' ? 'Some(' + fmtDebug0(v.data[0], seen) + ')' : 'None';
    if(v.enum === 'Result') return v.variant === 'Ok' ? 'Ok(' + fmtDebug0(v.data[0], seen) + ')' : 'Err(' + fmtDebug0(v.data[0], seen) + ')';
    if(!v.data || !v.data.length) return v.variant;
    if(Array.isArray(v.data)) return v.variant + '(' + v.data.map((x) => fmtDebug0(x, seen)).join(', ') + ')';
  }
  if(v && v.__rsobj){
    const parts = [];
    for(const [k, c] of v.f) parts.push(k + ': ' + fmtDebug0(c, seen));
    return v.name + ' { ' + parts.join(', ') + ' }';
  }
  if(v && v.__rsmap) return '{...}';
  return String(v);
}
function fmtNum(x){
  if(Number.isInteger(x)) return String(x);
  if(!isFinite(x)) return x > 0 ? 'inf' : (isNaN(x) ? 'NaN' : '-inf');
  return parseFloat(x.toPrecision(12)).toString();
}
function rustEq(a, b){
  a = derefVal(a); b = derefVal(b);
  if(a === b) return true;
  if(typeof a === 'number' && typeof b === 'number') return a === b;
  if(typeof a === 'string' && typeof b === 'string') return a === b;
  if(typeof a === 'boolean' && typeof b === 'boolean') return a === b;
  if((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => rustEq(x, b[i]));
  if(a && b && a.__rstuple && b.__rstuple) return a.items.length === b.items.length && a.items.every((x, i) => rustEq(x, b.items[i]));
  if(a && b && a.__rsenum && b.__rsenum) return a.enum === b.enum && a.variant === b.variant && (a.data || []).length === (b.data || []).length && (a.data || []).every((x, i) => rustEq(x, b.data[i]));
  if(a && b && a.__rsobj && b.__rsobj && a.name === b.name){
    for(const [k, c] of a.f){ if(!b.f.has(k) || !rustEq(c, b.f.get(k))) return false; }
    return a.f.size === b.f.size;
  }
  if(a && b && a.__rsmap && b.__rsmap){
    if(a.m.size !== b.m.size) return false;
    for(const [k, v] of a.m){ if(!b.m.has(k) || !rustEq(v, b.m.get(k))) return false; }
    return true;
  }
  return false;
}
function rustCmp(a, b){ // -1/0/1; 仅同类可比较
  a = derefVal(a); b = derefVal(b);
  if(typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if(typeof a === 'boolean' && typeof b === 'boolean') return (a === b) ? 0 : (a ? 1 : -1);
  if(Array.isArray(a) && Array.isArray(b)){
    for(let i = 0; i < Math.min(a.length, b.length); i++){
      const c = rustCmp(a[i], b[i]);
      if(c !== 0) return c;
    }
    return a.length - b.length;
  }
  if(a && b && a.__rstuple && b.__rstuple){
    for(let i = 0; i < Math.min(a.items.length, b.items.length); i++){
      const c = rustCmp(a.items[i], b.items[i]);
      if(c !== 0) return c;
    }
    return 0;
  }
  if(typeof a === 'string' && typeof b === 'string') return a < b ? -1 : 1;
  return 0;
}

/* ---------------- 解释器 ---------------- */
class RustInterp {
  constructor(o){
    o = o || {};
    this.out = o.out || (() => {});
    this.errOut = o.err || this.out;
    this.stdin = String(o.stdin == null ? '' : o.stdin);
    this.ipos = 0;
    this.globals = new REnv(null);
    this.funcs = new Map();          // fn 名 → def
    this.methods = new Map();        // 类型名 → Map(方法名 → def)
    this.variants = new Map();       // enum 名 → Map(variant → info)
    this.knownVariants = new Set(['Some','None','Ok','Err']);
    this.deadline = o.deadline || 0;
    this.depth = 0;
    this.enumAliases = new Map();    // variant 名 → {enum, variant}
    this.enumAliases.set('Some', {enum: 'Option', variant: 'Some'});
    this.enumAliases.set('None', {enum: 'Option', variant: 'None'});
    this.enumAliases.set('Ok', {enum: 'Result', variant: 'Ok'});
    this.enumAliases.set('Err', {enum: 'Result', variant: 'Err'});
    this.enumAliases.set('Less', {enum: 'Ordering', variant: 'Less'});
    this.enumAliases.set('Equal', {enum: 'Ordering', variant: 'Equal'});
    this.enumAliases.set('Greater', {enum: 'Ordering', variant: 'Greater'});
  }
  checkDeadline(){
    if(this.deadline && Date.now() > this.deadline){
      const e2 = new Error('执行超时 (busy loop?)');
      e2.__rsdeadline = true;
      throw e2;
    }
  }
  readLine(){
    if(this.ipos >= this.stdin.length) return null;
    const nl = this.stdin.indexOf('\n', this.ipos);
    if(nl < 0){ const s = this.stdin.slice(this.ipos); this.ipos = this.stdin.length; return s; }
    const s = this.stdin.slice(this.ipos, this.ipos = nl + 1).replace(/\n$/, '');
    return s;
  }

   runTop(src){
    let prog;
    try { prog = rustParse(src); }
    catch(e){
      if(e && e.__rlexerr) return {ok: false, code: 101, error: 'main.rs:' + (e.line || 1) + ': ' + e.msg + '\n'};
      return {ok: false, code: 101, error: '编译错误: ' + (e && e.message || e) + '\n'};
    }
    try {
      // 注册 enum 变体
      for(const [en, vars] of prog.variants || []){
        if(!vars) continue;
        this.variants.set(en, vars);
        for(const vn of vars.keys()){
          this.knownVariants.add(vn);
          this.enumAliases.set(vn, {enum: en, variant: vn});
        }
      }
      for(const it of prog.items){
        if(it.t === 'fn') this.funcs.set(it.name, it);
        else if(it.t === 'struct'){ /* 类型注册无需表 */ }
        else if(it.t === 'enum'){ /* 上方已注册 */ }
        else if(it.t === 'impl'){
          let mm = this.methods.get(it.type);
          if(!mm){ mm = new Map(); this.methods.set(it.type, mm); }
          for(const f of it.items){
            if(f.t === 'fn') mm.set(f.name, f);
          }
        }
        else if(it.t === 'const') this.globals.declare(it.name, this.eval(it.init, this.globals));
      }
      const main = this.funcs.get('main');
      if(main){
        this.callFn(main, []);
      }
      return {ok: true, code: 0};
    } catch(e){
      if(e instanceof RetSig) return {ok: true, code: 0};
      if(e && e.__rsexit !== undefined) return {ok: e.__rsexit === 0, code: e.__rsexit, error: e.__rsexit === 0 ? null : e.message + '\n'};
      if(e && e.__rsdeadline) return {ok: false, code: 124, error: e.message + '\n'};
      if(e instanceof PanicSig){
        this.errOut('thread \'main\' panicked at ' + (e.msg || 'explicit panic') + '\n');
        return {ok: false, code: 101};
      }
      return {ok: false, code: 101, error: '运行错误: ' + (e && e.message || e) + '\n'};
    }
  }

   callFn(def, args, thisVal){
    if(this.depth > 900){ throw new PanicSig('stack overflow (递归过深)'); }
    this.depth++;
    try {
      const env = new REnv(this.globals);
      let ai = 0;
      let selfRef = null;
      for(const pp of def.params || []){
        if(pp.self){ selfRef = thisVal; continue; }
        const raw = ai < args.length ? args[ai] : undefined;
        ai++;
        // &mut 透明: 传入的 Ref 直接绑定; 否则绑值
        env.declare(pp.name, raw);
      }
      if(def.params.some((x) => x.self)){
        // self 绑定为引用 (方法内字段读写穿透)
        if(thisVal && thisVal.__rsref) env.declare('self', thisVal);
        else if(thisVal !== undefined) env.declare('self', thisVal);
        else env.declare('self', null);
      }
      try {
        let last = undefined;
        for(const st of def.body ? def.body.stmts : []){
          const r = this.exec(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(e2){
        if(e2 instanceof RetSig) return e2.v;
        throw e2;
      }
    } finally { this.depth--; }
  }

  /* 执行语句; 返回 {__val} 表示块值 (exprval) */
   exec(st, env){
    this.checkDeadline();
    switch(st.t){
      case 'empty': return undefined;
      case 'let': {
        let v = st.init ? this.eval(st.init, env) : null;
        if(v && v.__rsref) v = v;  // 绑定保留引用 (move 语义忽略)
        this.bindPattern(st.pat, v, env);
        return undefined;
      }
      case 'exprst': this.eval(st.e, env); return undefined;
      case 'exprval': {
        const v = this.eval(st.e, env);
        return {__val: v};
      }
      case 'return': {
        const v = st.v ? this.eval(st.v, env) : (st.v === null ? undefined : undefined);
        throw new RetSig(st.v ? v : undefined);
      }
      case 'break': {
        const v = st.v ? this.eval(st.v, env) : undefined;
        throw new BreakSig(st.v ? v : undefined);
      }
      case 'continue': throw new ContSig();
      case 'while': {
        while(true){
          this.checkDeadline();
          let go;
          if(st.letp){
            const d = this.eval(st.cond, env);
            const b = this.matchPattern(st.letp, derefVal(d));
            if(!b) break;
            for(const [k, v] of b) env.declare(k, v);
            go = true;
          } else go = truthy(derefVal(this.eval(st.cond, env)));
          if(!go) break;
          try { this.execBody(st.body, env); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      case 'loop': {
        while(true){
          this.checkDeadline();
          try { this.execBody(st.body, env); }
          catch(e){
            if(e instanceof BreakSig) return undefined;
            if(e instanceof ContSig) continue;
            throw e;
          }
        }
      }
      case 'for': {
        const it0 = derefVal(this.eval(st.iter, env));
        // 数组/切片 → 元素引用绑定 (for v in arr { *v = x } 写穿)
        if(Array.isArray(it0) || (it0 && it0.__rsslice)){
          const n = arrLen(it0);
          for(let i = 0; i < n; i++){
            this.checkDeadline();
            const elemRef = new RRef(
              () => arrGet(it0, i),
              (nv) => arrSet(it0, i, nv)
            );
            const fe = new REnv(env);
            this.bindPattern(st.pat, elemRef, fe);
            try { this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsrange){
          const end = it0.to === null ? Infinity : (it0.incl ? it0.to + 1 : it0.to);
          for(let i = it0.from; i < end; i++){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, i, fe);
            try { this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsiter){
          while(it0.i < it0.a.length){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, it0.a[it0.i++], fe);
            try { this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(typeof it0 === 'string'){
          for(const ch of it0){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, ch, fe);
            try { this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        if(it0 && it0.__rsmap){
          for(const [k, v] of it0.m){
            this.checkDeadline();
            const fe = new REnv(env);
            this.bindPattern(st.pat, new RTuple([this.unmapKey(k), v]), fe);
            try { this.execBody(st.body, fe); }
            catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
          }
          return undefined;
        }
        return undefined;
      }
      case 'if': {
        if(st.letp){
          const d = derefVal(this.eval(st.cond, env));
          const b = this.matchPattern(st.letp, d);
          if(b){
            const fe = new REnv(env);
            for(const [k, v] of b) fe.declare(k, v);
            const r = this.execBody(st.then, fe);
            if(r && r.__val !== undefined) return r;
            return undefined;
          }
          if(st.els) return this.exec(st.els, env);
          return undefined;
        }
        if(truthy(derefVal(this.eval(st.cond, env)))){
          const r = this.execBody(st.then, env);
          if(r && r.__val !== undefined) return r;
          return undefined;
        }
        if(st.els){
          const r = this.exec(st.els, env);
          if(r && r.__val !== undefined) return r;
          return undefined;
        }
        return undefined;
      }
      case 'block': {
        return this.execBody(st, env);
      }
    }
    return undefined;
  }

   execBody(block, penv){
    const env = new REnv(penv);
    let last = undefined;
    for(const st of block.stmts){
      const r = this.exec(st, env);
      if(r && r.__val !== undefined) last = r.__val;
    }
    return last === undefined ? undefined : {__val: last};
  }

  bindPattern(pat, v, env){
    v = pat && pat.p === 'wild' ? v : v;
    switch(pat && pat.p){
      case 'wild': return;
      case 'bind': {
        if(pat.name.startsWith('_')) return;  // _x 不绑定
        env.declare(pat.name, v);
        return;
      }
      case 'tuple': {
        const items = v && v.__rstuple ? v.items : Array.isArray(v) ? v : [];
        pat.ps.forEach((sp, i) => this.bindPattern(sp, items[i], env));
        return;
      }
      case 'lit': case 'enum': case 'enumstruct': case 'str': return; // 匹配场景绑定发生在 matchPattern
    }
  }

  matchPattern(pat, v){
    // 返回绑定数组 [[name, val]] 或 null
    switch(pat.p){
      case 'wild': return [];
      case 'lit': return rustEq(pat.v, v) ? [] : null;
      case 'str': return typeof v === 'string' && pat.v === v ? [] : null;
      case 'bind': return [[pat.name, v]];
      case 'range': {
        const incl = pat.incl;
        const ok = typeof v === 'number' && v >= pat.from && (incl ? v <= pat.to : v < pat.to);
        return ok ? [] : null;
      }
      case 'or': return null; // 解析期已拆分
      case 'tuple': {
        const items = v && v.__rstuple ? v.items : Array.isArray(v) ? v : null;
        if(!items || items.length !== pat.ps.length) return null;
        const binds = [];
        for(let i = 0; i < pat.ps.length; i++){
          const b = this.matchPattern(pat.ps[i], items[i]);
          if(b === null) return null;
          binds.push(...b);
        }
        return binds;
      }
      case 'enum': {
        const last = pat.path[pat.path.length - 1];
        if(!(v && v.__rsenum)) return null;
        if(v.variant !== last) return null;
        if(pat.kind === 'tuple'){
          const data = Array.isArray(v.data) ? v.data : [];
          if(data.length !== pat.sub.length) return null;
          const binds = [];
          for(let i = 0; i < pat.sub.length; i++){
            const b = this.matchPattern(pat.sub[i], data[i]);
            if(b === null) return null;
            binds.push(...b);
          }
          return binds;
        }
        return [];
      }
      case 'enumstruct': {
        const last = pat.path[pat.path.length - 1];
        if(!(v && v.__rsenum) || v.variant !== last) return null;
        const obj = Array.isArray(v.data) && v.data[0] && v.data[0].__rsobj ? v.data[0] : null;
        if(!obj) return null;
        const binds = [];
        for(const fd of pat.fields){
          const fv = obj.f.get(fd.name);
          if(fd.pat){
            const b = this.matchPattern(fd.pat, fv);
            if(b === null) return null;
            binds.push(...b);
          } else binds.push([fd.name, fv]);
        }
        return binds;
      }
    }
    return null;
  }

  /* ---- 表达式求值 ---- */
   eval(e, env){
    switch(e.t){
      case 'num': return e.v;
      case 'str': return e.v;
      case 'bool': return e.v;
      case 'ident': {
        const v = env.lookup(e.name);
        if(v !== undefined) return v;
        // 变体常量 None
        if(this.enumAliases.has(e.name)){
          const a = this.enumAliases.get(e.name);
          return new RSEnum(a.enum, a.variant, []);
        }
        if(e.name.includes('::')){
          const vi = this.resolveVariant(e.name, []);
          if(vi) return vi;   // Ordering::Greater 等枚举变体值
          return {__rspath: e.name};   // Type::fn 路径 — 由 evalCall 解析
        }
        throw new PanicSig('未定义的标识符: ' + e.name);
      }
      case 'un': {
        if(e.op === '-'){ const v = derefVal(this.eval(e.e, env)); return -v; }
        if(e.op === '!'){ const v = derefVal(this.eval(e.e, env)); return !truthy(v); }
        if(e.op === '*'){
          // 解引用: 读
          const target = this.evalDerefTarget(e.e, env);
          if(target && target.__rsref) return target.get();
          return derefVal(this.eval(e.e, env));
        }
        if(e.op === '&') return this.eval(e.e, env);  // 引用透明
        return undefined;
      }
      case 'bin': return this.evalBin(e, env);
      case 'assignexpr': {
        const rv0 = derefVal(this.eval(e.r, env));
        if(e.op === '='){ this.assignTo(e.l, rv0, env); return null; }
        const cur = derefVal(this.eval(e.l, env));
        const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
        this.assignTo(e.l, nv0, env);
        return null;
      }
      case 'cast': return derefVal(this.eval(e.e, env));  // 数值转换宽容
      case 'tuple': {
        const items = [];
        for(const it of e.items) items.push(this.eval(it, env));
        return new RTuple(items);
      }
      case 'arraylit': {
        const a = [];
        for(const it of e.items) a.push(this.eval(it, env));
        return a;
      }
      case 'arrayfill': {
        const v = this.eval(e.v, env);
        const n = this.eval(e.n, env);
        return new Array(Math.max(0, Math.trunc(n))).fill(v);
      }
      case 'range': {
        const from = e.from ? derefVal(this.eval(e.from, env)) : 0;
        const to = e.to ? derefVal(this.eval(e.to, env)) : null;
        return new RRange(from, to, !!e.incl);
      }
      case 'index': {
        const x = derefVal(this.eval(e.x, env));
        if(x && x.__rsmap){
          const k0 = derefVal(this.eval(e.i, env));
          const kk = this.mapKey(k0);
          return x.m.has(kk) ? x.m.get(kk) : null;
        }
        const i = Math.trunc(derefVal(this.eval(e.i, env)));
        if(Array.isArray(x) || (x && x.__rsslice)){
          if(i < 0 || i >= arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + arrLen(x) + ' but the index is ' + i);
          return arrGet(x, i);
        }
        if(typeof x === 'string') return x[i];
        return undefined;
      }
      case 'slice': {
        const x = derefVal(this.eval(e.x, env));
        const from = e.from ? Math.trunc(derefVal(this.eval(e.from, env))) : null;
        const to = e.to ? Math.trunc(derefVal(this.eval(e.to, env))) : null;
        if(Array.isArray(x) || (x && x.__rsslice)) return makeSlice(x, from, to);
        if(typeof x === 'string'){
          const f0 = from === null ? 0 : from, t0 = to === null ? x.length : to;
          return x.slice(f0, t0);
        }
        throw new PanicSig('类型不可切片');
      }
      case 'field': {
        const x = derefVal(this.eval(e.x, env));
        if(x && x.__rsobj) return x.f.get(e.name);
        if(x && x.__rstuple) return x.items[Number(e.name)];
        if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj) return x.data[0].f.get(e.name);
        return undefined;
      }
      case 'method': return this.evalMethod(e, env);
      case 'call': return this.evalCall(e, env);
      case 'if': {
        const r = this.exec(e, env);   // if 复用语句执行 (块值)
        return r && r.__val !== undefined ? r.__val : null;
      }
      case 'match': {
        const d = derefVal(this.eval(e.disc, env));
        for(const arm of e.arms){
          for(const pat of arm.pats){
            const b = this.matchPattern(pat, d);
            if(b === null) continue;
            if(arm.guard && !truthy(derefVal(this.eval(arm.guard, this.bindEnv(b, env))))) continue;
            const fe = this.bindEnv(b, env);
            if(arm.body.t === 'block'){
              const r = this.execBody(arm.body, fe);
              return r && r.__val !== undefined ? r.__val : null;
            }
            return this.eval(arm.body, fe);
          }
        }
        throw new PanicSig('没有任何分支匹配成功');
      }
      case 'closure': return new RClosure(e.params, e.body, env, this);
      case 'loopexpr': {
        while(true){
          this.checkDeadline();
          try { this.execBody(e.body, env); }
          catch(ex){
            if(ex instanceof BreakSig) return ex.v !== undefined ? ex.v : null;
            if(ex instanceof ContSig) continue;
            throw ex;
          }
        }
      }
      case 'block': {
        const r = this.execBody(e, env);
        return r && r.__val !== undefined ? r.__val : null;
      }
      case 'try': {
        // expr? — Option/Result 传播
        const v = derefVal(this.eval(e.e, env));
        if(v && v.__rsenum){
          if(v.enum === 'Option') return v.variant === 'Some' ? v.data[0] : throwEarlyReturn(null, this);
          if(v.enum === 'Result'){
            if(v.variant === 'Ok') return v.data[0];
            throw new RetSig(v);
          }
        }
        return v;
      }
      case 'ref': {
        // &x / &mut x — 左值引用: ident/索引/字段可写穿, 其他透明
        const lv = e.e;
        if(lv.t === 'ident'){
          let e9 = env;
          while(e9){
            if(e9.v.has(lv.name)){
              const cell = e9;
              const nm = lv.name;
              return new RRef(() => cell.v.get(nm), (nv) => cell.v.set(nm, nv));
            }
            e9 = e9.parent;
          }
          return derefVal(this.eval(lv, env));
        }
        if(lv.t === 'index'){
          const arr = derefVal(this.eval(lv.x, env));
          const i = Math.trunc(derefVal(this.eval(lv.i, env)));
          return new RRef(() => arrGet(arr, i), (nv) => arrSet(arr, i, nv));
        }
        if(lv.t === 'field'){
          const o = derefVal(this.eval(lv.x, env));
          if(o && o.__rsobj) return new RRef(() => o.f.get(lv.name), (nv) => o.f.set(lv.name, nv));
          return derefVal(this.eval(lv, env));
        }
        return this.eval(lv, env);
      }
      case 'macro': return this.evalMacro(e, env);
      case 'breake': { const v = e.v ? this.eval(e.v, env) : undefined; throw new BreakSig(e.v ? v : undefined); }
      case 'continuee': throw new ContSig();
      case 'rete': { const v = e.v ? this.eval(e.v, env) : undefined; throw new RetSig(e.v ? v : undefined); }
      case 'structlit': {
        const obj = new RSObj(e.name.split('::').pop());
        for(const fd of e.fields) obj.f.set(fd.name, this.eval(fd.v, env));
        return obj;
      }
    }
    return undefined;
    function throwEarlyReturn(v, iv){ throw new RetSig(v); }
  }

  bindEnv(binds, parent){
    if(!binds || !binds.length) return new REnv(parent);
    const fe = new REnv(parent);
    for(const [k, v] of binds) fe.declare(k, v);
    return fe;
  }

   evalDerefTarget(e, env){
    // *v = x 的左值目标
    if(e.t === 'ident') return env.lookup(e.name);
    if(e.t === 'field'){
      const x = derefVal(this.eval(e.x, env));
      return x && x.__rsobj ? {__fieldcell: x, name: e.name} : null;
    }
    return this.eval(e, env);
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
        }
      }
    }
    const op = e.op;
    if(op === '&&'){
      if(!truthy(derefVal(this.eval(e.l, env)))) return false;
      return truthy(derefVal(this.eval(e.r, env)));
    }
    if(op === '||'){
      if(truthy(derefVal(this.eval(e.l, env)))) return true;
      return truthy(derefVal(this.eval(e.r, env)));
    }
    // 复合赋值
    if(['+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='].includes(op)){
      const rv = this.applyBin(op.slice(0, -1), derefVal(this.eval(e.r, env)));
      this.assignTo(e.l, rv, env);
      return undefined;
    }
    const l = derefVal(this.eval(e.l, env));
    const r = derefVal(this.eval(e.r, env));
    return this.applyBin(op, r, l);
  }

  applyBin(op, r, l){
    switch(op){
      case '+':
        if(typeof l === 'string' || typeof r === 'string'){
          if(typeof l === 'string' && (typeof r === 'string')) return l + r;
          if(typeof l === 'string') return l + fmtNum(r);
          return fmtNum(l) + r;
        }
        if(Array.isArray(l) && Array.isArray(r)) return l.concat(r);
        return l + r;
      case '-': return l - r;
      case '*': return l * r;
      case '/':
        if(Number.isInteger(l) && Number.isInteger(r)){
          if(r === 0) throw new PanicSig('attempt to divide by zero');
          return Math.trunc(l / r);
        }
        return l / r;
      case '%':
        if(r === 0) throw new PanicSig('attempt to calculate the remainder with a divisor of zero');
        return l % r;
      case '==': return rustEq(l, r);
      case '!=': return !rustEq(l, r);
      case '<': case '<=': case '>': case '>=': {
        const c = rustCmp(l, r);
        return op === '<' ? c < 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : c >= 0;
      }
      case '&': return typeof l === 'boolean' ? (l && r) : (l & r);
      case '|': return typeof l === 'boolean' ? (l || r) : (l | r);
      case '^': return typeof l === 'boolean' ? (l !== r) : (l ^ r);
      case '<<': return l << r;
      case '>>': return l >> r;
    }
    throw new PanicSig('未知运算符 ' + op);
  }

   assignTo(lhs, val, env){
    if(lhs.t === 'ident'){
      let e9 = env;
      while(e9){
        if(e9.v.has(lhs.name)){
          const cur = e9.v.get(lhs.name);
          if(cur && cur.__rsref){ cur.set(val); } else { e9.v.set(lhs.name, val); }
          return;
        }
        e9 = e9.parent;
      }
      env.declare(lhs.name, val);
      return;
    }
    if(lhs.t === 'un' && lhs.op === '*'){
      const target = this.evalDerefTarget(lhs.e, env);
      if(target && target.__rsref){ target.set(val); return; }
      if(target && target.__fieldcell){ target.__fieldcell.f.set(target.name, val); return; }
      const raw = derefVal(target);
      if(raw && raw.__rsref){ raw.set(val); return; }
      return;
    }
    if(lhs.t === 'index'){
      const x = derefVal(this.eval(lhs.x, env));
      const i = Math.trunc(derefVal(this.eval(lhs.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){ arrSet(x, i, val); return; }
      if(x && x.__rsmap){ x.m.set(i, val); return; }
      return;
    }
    if(lhs.t === 'field'){
      const x = derefVal(this.eval(lhs.x, env));
      if(x && x.__rsobj){ x.f.set(lhs.name, val); return; }
      if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj){ x.data[0].f.set(lhs.name, val); return; }
      return;
    }
    throw new PanicSig('不支持的赋值目标');
  }

   evalMethod(e, env){
    const args = [];
    for(const a of e.args) args.push(this.eval(a, env));
    let x = this.eval(e.x, env);   // 注意: 不 deref — 方法接收者保持 ref 语义
    if(x && x.__rspath){
      // Op::Add.apply(...) — 路径是变体/常量值
      const vi = this.resolveVariant(x.__rspath, args);
      if(vi) x = vi;
    }
    return this.invokeMethod(x, e.name, args, e);
  }

  receiverType(v){
    v = derefVal(v);
    if(v === null || v === undefined) return 'none';
    if(Array.isArray(v) || v.__rsslice) return 'slice';
    if(typeof v === 'string') return 'string';
    if(typeof v === 'number') return 'number';
    if(typeof v === 'boolean') return 'bool';
    if(v.__rsobj) return v.name;
    if(v.__rsenum) return v.enum;
    if(v.__rsmap) return 'map';
    if(v.__rstuple) return 'tuple';
    if(v.__rsrange) return 'range';
    if(v.__rsclosure) return 'closure';
    if(v.__rsiter) return 'iter';
    return 'unknown';
  }

   invokeMethod(x, name, args, e){
    let xr = x;
    if(xr && xr.__rspath){
      const vi = this.resolveVariant(xr.__rspath, args);
      if(vi) xr = vi;
    }
    if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
    const recv = derefVal(xr);
    const rtype = this.receiverType(recv);
    // 1. 用户 impl 方法 (struct/enum)
    if(rtype !== 'slice' && rtype !== 'string' && rtype !== 'number' && rtype !== 'map'){
      const mm = this.methods.get(rtype);
      if(mm && mm.has(name)){
        const def = mm.get(name);
        const hasSelf = (def.params || []).some((pp) => pp.self);
        return this.callFn(def, hasSelf ? args : args, x && x.__rsref ? x : new RRef(() => recv, () => {}));
      }
    }
    // 2. 内建 (第 3 部分挂载)
    const b = this.builtinMethod(recv, rtype, name, args);
    if(b !== undefined || this.builtinHas(rtype, name)) return b;
    // 3. Default::default / clone 等通用
    if(name === 'clone') return recv;
    if(name === 'to_string') return this.strOf(recv);
    if(name === 'unwrap'){
      if(recv && recv.__rsenum){
        if(recv.enum === 'Option') return recv.variant === 'Some' ? recv.data[0] : (() => { throw new PanicSig('called `Option::unwrap()` on a `None` value'); })();
        if(recv.enum === 'Result') return recv.variant === 'Ok' ? recv.data[0] : (() => { throw new PanicSig('called `Result::unwrap()` on an `Err` value: ' + this.strOf(recv.data[0])); })();
      }
      return recv;
    }
    throw new PanicSig('类型 ' + rtype + ' 没有方法 ' + name);
  }

  strOf(v){
    v = derefVal(v);
    if(typeof v === 'string') return v;
    if(typeof v === 'number') return fmtNum(v);
    if(typeof v === 'boolean') return v ? 'true' : 'false';
    if(v === null || v === undefined) return 'None';
    if(Array.isArray(v)) return '[' + v.map((x) => this.strOf(x)).join(', ') + ']';
    if(v && v.__rsenum) return fmtDebug(v);
    if(v && v.__rsobj) return fmtDebug(v);
    return String(v);
  }

   evalCall(e, env){
    let f;
    if(e.f.t === 'ident' && !e.f.name.includes('::')){
      const lv = env.lookup(e.f.name);
      const fd = lv !== undefined ? lv : this.funcs.get(e.f.name);
      f = fd !== undefined ? fd : {t: 'fnpath', name: e.f.name};
    } else {
      f = this.eval(e.f, env);
    }
    if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};
    const args = [];
    for(const a of e.args) args.push(this.eval(a, env));
    if(f && f.__rsclosure){
      return this.callClosure(f, args);
    }
    if(f && f.t === 'fn') return this.callFn(f, args);
    // 路径调用 Type::new() / variant 构造
    if(e.f.t === 'ident' || (f && f.t === 'fnpath')){
      const name = f.t === 'fnpath' ? f.name : e.f.name;
      // 枚举变体构造 Some(x) / Shape::Circle(r)
      const variantInfo = this.resolveVariant(name, args);
      if(variantInfo) return variantInfo;
      // 关联函数 Type::new
      const segs = name.split('::');
      if(segs.length >= 2){
        const tn = segs[0], fn = segs[segs.length - 1];
        const mm = this.methods.get(tn);
        if(mm && mm.has(fn)) return this.callFn(mm.get(fn), args);
        return this.assocNew(tn, fn, args);
      }
    }
    if(typeof f === 'function') return f(args);
    throw new PanicSig('调用了不可调用的值');
  }

  resolveVariant(name, args){
    if(name.includes('::')){
      const segs = name.split('::');
      const last = segs[segs.length - 1];
      const en = this.enumAliases.get(last);
      if(en) return this.makeVariant(en, args);
      return null;
    }
    const en = this.enumAliases.get(name);
    if(en) return this.makeVariant(en, args);
    return null;
  }
  makeVariant(en, args){
    const vars = this.variants.get(en.enum);
    const info = vars && vars.get(en.variant);
    if(!info){
      // 内建 Option/Result
      const data = args.length ? [args[0]] : [];
      return new RSEnum(en.enum, en.variant, data);
    }
    if(info.kind === 'tuple') return new RSEnum(en.enum, en.variant, args.slice(0, info.arity));
    if(info.kind === 'named'){
      const obj = new RSObj(en.variant);
      const fields = args.length === 1 && args[0] && args[0].__rsobj ? args[0] : null;
      for(const fn of info.fields) obj.f.set(fn, fields ? fields.f.get(fn) : undefined);
      return new RSEnum(en.enum, en.variant, [obj]);
    }
    return new RSEnum(en.enum, en.variant, []);
  }

   callClosure(c, args){
    const env = new REnv(c.env);
    c.params.forEach((pn, i) => env.declare(pn, i < args.length ? args[i] : undefined));
    if(c.body.t === 'block'){
      try {
        let last = undefined;
        for(const st of c.body.stmts){
          const r = this.exec(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(e){ if(e instanceof RetSig) return e.v; throw e; }
    }
    return this.eval(c.body, env);
  }

   evalMacro(e, env){
    const name = e.name.split('::').pop();
    const args = e.args;
    if(name === 'println' || name === 'print'){
      let s = '';
      if(args.length && args[0] && args[0].t === 'str'){
        const fmtv = args[0].v;
        const vals = [];
        for(let i = 1; i < args.length; i++) vals.push(this.eval(args[i], env));
        s = this.formatStr(fmtv, vals);
      } else {
        const vals = [];
        for(const a of args) vals.push(this.eval(a, env));
        s = vals.map((v) => this.strOf(v)).join(', ');
      }
      this.out(s + (name === 'println' ? '\n' : ''));
      return null;
    }
    if(name === 'format' || name === 'writeln' || name === 'write'){
      if(args.length && args[0] && args[0].t === 'str'){
        const vals = [];
        for(let i = 1; i < args.length; i++) vals.push(this.eval(args[i], env));
        return this.formatStr(args[0].v, vals) + (name === 'writeln' ? '\n' : '');
      }
      if(name === 'format' && args.length){
        const vals = [];
        for(const a of args) vals.push(this.eval(a, env));
        return vals.map((v) => this.strOf(v)).join(', ');
      }
      return null;
    }
    if(name === 'vec'){
      if(args.length === 3 && args[0] && args[1] && args[1].t === 'str' && args[1].v === ';'){
        const v = derefVal(this.eval(args[0], env));
        const n = Math.trunc(derefVal(this.eval(args[2], env)));
        return new Array(Math.max(0, n)).fill(v);
      }
      const a = [];
      for(const it of args) a.push(this.eval(it, env));
      return a;
    }
    if(name === 'assert'){
      const v = derefVal(this.eval(args[0], env));
      if(!truthy(v)) throw new PanicSig('assertion failed');
      return null;
    }
    if(name === 'assert_eq' || name === 'assert_ne'){
      const l = derefVal(this.eval(args[0], env));
      const r = derefVal(this.eval(args[1], env));
      const eq = rustEq(l, r);
      if(name === 'assert_eq' && !eq) throw new PanicSig('assertion failed: left == right, left: ' + fmtDebug(l) + ', right: ' + fmtDebug(r));
      if(name === 'assert_ne' && eq) throw new PanicSig('assertion failed: left != right');
      return null;
    }
    if(name === 'panic'){
      const parts = [];
      for(const a of args) parts.push(this.eval(a, env));
      const msg = parts.length && typeof parts[0] === 'string' ? this.formatStr(parts[0], parts.slice(1)) : 'explicit panic';
      throw new PanicSig(msg);
    }
    if(name === 'todo' || name === 'unimplemented'){ throw new PanicSig('not yet implemented'); }
    return null;
  }

  formatStr(fmt, vals){
    let out = '', vi = 0, i = 0;
    while(i < fmt.length){
      const c = fmt[i];
      if(c === '{' && fmt[i+1] === '{'){ out += '{'; i += 2; continue; }
      if(c === '}' && fmt[i+1] === '}'){ out += '}'; i += 2; continue; }
      if(c === '{'){
        const j = fmt.indexOf('}', i);
        if(j < 0){ out += c; i++; continue; }
        const spec = fmt.slice(i + 1, j);
        const v = vals[vi++];
        // {0} {name} {:#?} {} — 仅取值部分
        let dbg = spec.includes('?');
        out += dbg ? fmtDebug(v) : this.strOf(v);
        i = j + 1;
        continue;
      }
      out += c; i++;
    }
    return out;
  }
}

globalThis.__rustValues = {RRef, RSlice, RTuple, RSObj, RSEnum, RRange, RClosure, RMap, RIter, BreakSig, ContSig, RetSig, PanicSig, REnv};
globalThis.__rustInterp = RustInterp;
globalThis.__rustUtil = {derefVal, isNum, truthy, arrLen, arrGet, arrSet, makeSlice, sliceToVec, fmtDebug, fmtNum, rustEq, rustCmp};
})();
/* ============================================================
 * SamJS 自研 Rust 引擎 — 第 3 部分：内建方法库 + 宏外设 + 入口
 * slice/String/number/RMap/HashSet/range/迭代器适配器/Option/Result
 * ============================================================ */
'use strict';
(function(){
const {RRef, RSlice, RTuple, RSObj, RSEnum, RRange, RClosure, RMap, RIter, BreakSig, ContSig, RetSig, PanicSig, REnv} = globalThis.__rustValues;
const RustInterp = globalThis.__rustInterp;
const U = globalThis.__rustUtil;
const arrLen = U.arrLen, arrGet = U.arrGet, arrSet = U.arrSet, makeSlice = U.makeSlice, sliceToVec = U.sliceToVec, derefVal = U.derefVal, truthy = U.truthy;

/* 每类型的内建方法名集合 — 供 dispatch 判定 */
const BUILTIN = new Map();
const B = (t, names) => { const s = new Set(names); BUILTIN.set(t, s); };
B('slice', ['len','is_empty','swap','to_vec','clone','contains','iter','iter_mut','into_iter','sort','sort_unstable','sort_by','sort_by_key','reverse','get','first','last','insert','remove','push','pop','clear','extend','truncate','dedup','split_at','binary_search','max','min','sum','fill','swap_remove','retain','as_slice','join','concat','repeat','windows','chunks','starts_with','ends_with','append','split_off','position','any','all','map','count','collect','enumerate','fold','for_each','find','filter','nth','index_of','resize']);
B('string', ['len','is_empty','chars','bytes','trim','trim_start','trim_end','split_whitespace','split','splitn','contains','starts_with','ends_with','replace','replacen','to_string','to_uppercase','to_lowercase','push_str','push','clear','as_str','clone','parse','repeat','insert','remove','nth','eq','eq_ignore_ascii_case','find','rfind','capitalize','strip_prefix','strip_suffix','to_owned','as_bytes','into_bytes','swap','split_at','split_once','rsplit_once','rsplit','lines','max','min','pow','abs','floor','ceil','round','sqrt','signum','rem_euclid','checked_add','count_ones','count_zeros','from_utf8','iter','rev','collect','map','filter','sum','product','enumerate','take','skip','zip','any','all','position','for_each','fold','step_by','sort','dedup_by','join']);
B('number', ['pow','abs','min','max','sqrt','floor','ceil','round','signum','rem_euclid','trunc','fract','to_string','clone','isqrt','checked_pow','wrapping_add','rotate_left','rotate_right','count_ones','leading_zeros','abs_diff','div_euclid']);
B('map', ['insert','get','contains_key','remove','len','is_empty','keys','values','iter','entry','clear','clone','get_key_value','retain']);
B('set', ['insert','contains','remove','len','is_empty','iter','clear','clone','union','to_vec']);
B('range', ['iter','rev','start','end','contains','is_empty','sum','step_by','collect','map','filter','enumerate','min','max','count','last','nth','take','fold','any','all','position','for_each','product','clone']);
B('iter', ['map','filter','filter_map','collect','sum','product','min','max','rev','enumerate','take','skip','zip','any','all','find','position','for_each','count','fold','last','nth','cloned','copied','step_by','chain','next','flat_map','flatten','peekable','sorted','join']);
B('bool', ['then','then_some','clone','to_string']);
B('tuple', ['clone','len']);

RustInterp.prototype.builtinHas = function(rtype, name){
  const s = BUILTIN.get(rtype);
  return !!(s && s.has(name));
};

/* 同步闭包运行 — retOf 直接返回值 */
RustInterp.prototype.retOf = function(f, args){ return U.derefVal(this.runSyncClosure(f, args).__rsret); };
RustInterp.prototype.runSyncClosure = function(f, args){
  if(f && f.__rsclosure){
    const env = new REnv(f.env);
    f.params.forEach((pn, i) => env.declare(pn, i < args.length ? args[i] : undefined));
    if(f.body.t === 'block'){
      try {
        let last = undefined;
        for(const st of f.body.stmts){
          const r = this.execSync(st, env);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return {__rsret: last};
      } catch(e){ if(e instanceof RetSig) return {__rsret: e.v}; throw e; }
    }
    return {__rsret: this.evalSync(f.body, env)};
  }
  if(typeof f === 'function') return {__rsret: f(args)};
  return {__rsret: undefined};
};

RustInterp.prototype.builtinMethod = function(v, rtype, name, args){
  const iv = this;
  const A = (i) => U.derefVal(args[i]);
  const iterOf = (arr) => new RIter(U.sliceToVec(arr));
  /* slice / Vec (数组与切片同型) */
  if(rtype === 'slice'){
    switch(name){
      case 'len': return arrLen(v);
      case 'is_empty': return arrLen(v) === 0;
      case 'swap': { const i = A(0), j = A(1); const t = U.arrGet(v, i); U.arrSet(v, i, U.arrGet(v, j)); U.arrSet(v, j, t); return null; }
      case 'to_vec': case 'clone': case 'to_owned': return U.sliceToVec(v);
      case 'contains': return U.sliceToVec(v).some((x) => U.rustEq(x, A(0)));
      case 'iter': case 'into_iter': return iterOf(v);
      case 'iter_mut': {
        const n2 = arrLen(v);
        const refs = [];
        for(let i = 0; i < n2; i++) refs.push(new RRef(() => U.arrGet(v, i), (nv) => U.arrSet(v, i, nv)));
        return new RIter(refs);
      }
      case 'sort': case 'sort_unstable': {
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a);
        arr.sort((x, y) => U.rustCmp(x, y));
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i]);
        return null;
      }
      case 'sort_by': {
        const cmp = args[0];
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a);
        arr.sort((x, y) => {
          const r = iv.retOf(cmp, [x, y]);
          return typeof r === 'number' ? r : (r ? 1 : -1);
        });
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i]);
        return null;
      }
      case 'sort_by_key': {
        const kf = args[0];
        const a = v; const n = arrLen(a);
        const arr = U.sliceToVec(a).map((x) => [iv.retOf(kf, [x]), x]);
        arr.sort((p, q) => U.rustCmp(p[0], q[0]));
        for(let i = 0; i < n; i++) U.arrSet(a, i, arr[i][1]);
        return null;
      }
      case 'reverse': {
        const n = arrLen(v);
        for(let i = 0, j = n - 1; i < j; i++, j--){ const t = U.arrGet(v, i); U.arrSet(v, i, U.arrGet(v, j)); U.arrSet(v, j, t); }
        return null;
      }
      case 'get': { const i = A(0); return i >= 0 && i < arrLen(v) ? iv.opt(U.arrGet(v, i)) : iv.optNone(); }
      case 'first': return arrLen(v) ? iv.opt(U.arrGet(v, 0)) : iv.optNone();
      case 'last': return arrLen(v) ? iv.opt(U.arrGet(v, arrLen(v) - 1)) : iv.optNone();
      case 'insert': { const a = v; if(!Array.isArray(a)) return null; const i = A(0); a.splice(i, 0, A(1)); return null; }
      case 'remove': { const a = v; if(!Array.isArray(a)) return null; return a.splice(A(0), 1)[0]; }
      case 'push': { const a = v; if(!Array.isArray(a)) return null; a.push(A(0)); return null; }
      case 'pop': { const a = v; if(!Array.isArray(a)) return null; return a.length ? iv.opt(a.pop()) : iv.optNone(); }
      case 'swap_remove': { const a = v; if(!Array.isArray(a)) return null; const i = A(0); const r = a[i]; a[i] = a[a.length - 1]; a.pop(); return r; }
      case 'clear': { const a = v; if(Array.isArray(a)) a.length = 0; return null; }
      case 'truncate': { const a = v; if(Array.isArray(a)) a.length = Math.max(0, A(0)); return null; }
      case 'extend': { const a = v; if(!Array.isArray(a)) return null; const src = A(0); const arr = src && src.__rsiter ? src.a : U.sliceToVec(src); a.push(...arr); return null; }
      case 'append': { const a = v; const b = A(0); if(!Array.isArray(a) || !Array.isArray(b)) return null; a.push(...b); b.length = 0; return null; }
      case 'split_off': { const a = v; if(!Array.isArray(a)) return null; const at = U.derefVal(A(0)) || 0; const tail = a.splice(at); return tail; }
      case 'dedup': { const a = v; if(Array.isArray(a)){ const w = []; for(const x of a){ if(!w.length || !U.rustEq(w[w.length-1], x)) w.push(x); } a.length = 0; a.push(...w); } return null; }
      case 'split_at': { const m = A(0); const all = U.sliceToVec(v); return new RTuple([all.slice(0, m), U.makeSlice(v, m, arrLen(v))]); }
      case 'binary_search': {
        const target = A(0);
        let lo = 0, hi = arrLen(v) - 1;
        while(lo <= hi){
          const mid = (lo + hi) >> 1;
          const c = U.rustCmp(U.arrGet(v, mid), target);
          if(c === 0) return {__ok: mid};
          if(c < 0) lo = mid + 1; else hi = mid - 1;
        }
        return {__err: lo};
      }
      case 'max': case 'min': {
        const a = U.sliceToVec(v);
        if(!a.length) return iv.optNone();
        let best = a[0];
        for(const x of a){ const c = U.rustCmp(x, best); if(name === 'max' ? c > 0 : c < 0) best = x; }
        return iv.opt(best);
      }
      case 'sum': { const a = U.sliceToVec(v); return a.reduce((s, x) => s + U.derefVal(x), 0); }
      case 'product': { const a = U.sliceToVec(v); return a.reduce((s, x) => s * U.derefVal(x), 1); }
      case 'fill': { const n = arrLen(v); for(let i = 0; i < n; i++) U.arrSet(v, i, A(0)); return null; }
      case 'retain': { const a = v; if(Array.isArray(a)){ const keep = a.filter((x) => U.truthy(iv.retOf(args[0], [x]))); a.length = 0; a.push(...keep); } return null; }
      case 'as_slice': return v;
      case 'join': { const sep = A(0); return U.sliceToVec(v).map((x) => iv.strOf(x)).join(sep); }
      case 'repeat': { const a = U.sliceToVec(v); const out = []; for(let k = 0; k < A(0); k++) out.push(...a); return out; }
      case 'windows': case 'chunks': {
        const n = Math.max(1, A(0));
        const a = U.sliceToVec(v);
        const out = [];
        const step = name === 'chunks' ? n : 1;
        for(let i = 0; i + n <= a.length; i += step) out.push(a.slice(i, i + n));
        return new RIter(out);
      }
      case 'starts_with': { const pre = A(0); const a = U.sliceToVec(v); const p = pre && pre.__rsiter ? pre.a : U.sliceToVec(pre); return a.slice(0, p.length).every((x, i) => U.rustEq(x, p[i])); }
      case 'ends_with': { const pre = A(0); const a = U.sliceToVec(v); const p = pre && pre.__rsiter ? pre.a : U.sliceToVec(pre); return a.slice(-p.length).every((x, i) => U.rustEq(x, p[i])); }
    }
    return undefined;
  }
  /* 字符串 (&str / String 同型) */
  if(rtype === 'string'){
    const s = String(v);
    switch(name){
      case 'len': return s.length;
      case 'is_empty': return s.length === 0;
      case 'chars': return new RIter([...s]);
      case 'bytes': return new RIter([...s].map((c) => c.charCodeAt(0)));
      case 'trim': return s.trim();
      case 'trim_start': return s.replace(/^\s+/, '');
      case 'trim_end': return s.replace(/\s+$/, '');
      case 'split_whitespace': return new RIter(s.split(/\s+/).filter((x) => x.length));
      case 'split': {
        const sep = A(0);
        return new RIter(s.split(sep));
      }
      case 'split_once': {
        const sep = A(0);
        const i = s.indexOf(sep);
        if(i < 0) return iv.optNone();
        return iv.opt(new RTuple([s.slice(0, i), s.slice(i + sep.length)]));
      }
      case 'rsplit_once': {
        const sep = A(0);
        const i = s.lastIndexOf(sep);
        if(i < 0) return iv.optNone();
        return iv.opt(new RTuple([s.slice(0, i), s.slice(i + sep.length)]));
      }
      case 'rsplit': {
        const sep = A(0);
        return new RIter(s.split(sep).reverse());
      }
      case 'lines': {
        const ls = s.split('\n').filter((x, i, a) => i === a.length - 1 && x === '' ? false : true);
        return new RIter(ls);
      }
      case 'splitn': { const n = A(0); const sep = A(1); const parts = s.split(sep); if(parts.length > n){ const tail = parts.slice(n - 1).join(sep); return new RIter(parts.slice(0, n - 1).concat([tail])); } return new RIter(parts); }
      case 'contains': return s.includes(A(0));
      case 'starts_with': return s.startsWith(A(0));
      case 'ends_with': return s.endsWith(A(0));
      case 'replace': return s.split(A(0)).join(A(1));
      case 'replacen': { const from = A(0), to = A(1); const idx = s.indexOf(from); if(idx < 0) return s; return s.slice(0, idx) + to + s.slice(idx + from.length); }
      case 'to_string': case 'to_owned': case 'clone': case 'as_str': return s;
      case 'to_uppercase': return s.toUpperCase();
      case 'to_lowercase': return s.toLowerCase();
      case 'push_str': case 'push': return null;
      case 'clear': return '';
      case 'parse': {
        const t = typeof A(0) === 'string' ? A(0) : 'i32';
        const n2 = Number(s);
        if(isNaN(n2)) return iv.errEnum('ParseFloatError');
        return iv.okEnum(t.includes('f') ? n2 : Math.trunc(n2));
      }
      case 'repeat': return s.repeat(Math.max(0, A(0)));
      case 'nth': { const i = A(0); return i < s.length ? iv.opt(s[i]) : iv.optNone(); }
      case 'cmp': { const c = U.rustCmp(s, String(A(0))); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'eq': return s === A(0);
      case 'eq_ignore_ascii_case': return s.toLowerCase() === String(A(0)).toLowerCase();
      case 'find': { const i = s.indexOf(A(0)); return i < 0 ? iv.optNone() : iv.opt(i); }
      case 'rfind': { const i = s.lastIndexOf(A(0)); return i < 0 ? iv.optNone() : iv.opt(i); }
      case 'strip_prefix': return s.startsWith(A(0)) ? iv.opt(s.slice(A(0).length)) : iv.optNone();
      case 'strip_suffix': return s.endsWith(A(0)) ? iv.opt(s.slice(0, s.length - A(0).length)) : iv.optNone();
      case 'split_at': { const m = A(0); return new RTuple([s.slice(0, m), s.slice(m)]); }
      case 'as_bytes': case 'into_bytes': return new RIter([...s].map((c) => c.charCodeAt(0)));
    }
    return undefined;
  }
  /* 数字 */
  if(rtype === 'number'){
    const n = v;
    switch(name){
      case 'cmp': { const c = U.rustCmp(n, A(0)); return new RSEnum('Ordering', c < 0 ? 'Less' : c > 0 ? 'Greater' : 'Equal', []); }
      case 'clamp': { const lo = A(0), hi = A(1); return Math.min(Math.max(n, lo), hi); }
      case 'is_multiple_of': return A(0) !== 0 && n % A(0) === 0;
      case 'pow': { const e = A(0); const r = Math.pow(n, e); return Number.isInteger(n) && Number.isInteger(e) && Math.abs(r) < 1e15 ? Math.round(r) : r; }
      case 'abs': return Math.abs(n);
      case 'abs_diff': return Math.abs(n - A(0));
      case 'min': return Math.min(n, A(0));
      case 'max': return Math.max(n, A(0));
      case 'sqrt': return Math.sqrt(n);
      case 'floor': return Math.floor(n);
      case 'ceil': return Math.ceil(n);
      case 'round': return Math.round(n);
      case 'trunc': return Math.trunc(n);
      case 'fract': return n % 1;
      case 'signum': return n > 0 ? 1 : n < 0 ? -1 : 0;
      case 'rem_euclid': { const m = A(0); return ((n % m) + m) % m; }
      case 'div_euclid': return Math.floor(n / A(0));
      case 'isqrt': return Math.floor(Math.sqrt(n));
      case 'checked_add': return iv.okEnum(n + A(0));
      case 'checked_pow': return iv.okEnum(Math.pow(n, A(0)));
      case 'wrapping_add': return n + A(0);
      case 'rotate_left': return (n << A(0)) | (n >>> (32 - A(0)));
      case 'rotate_right': return (n >>> A(0)) | (n << (32 - A(0)));
      case 'count_ones': return (n >>> 0).toString(2).split('').filter((c) => c === '1').length;
      case 'leading_zeros': { const b = (n >>> 0).toString(2); return 32 - b.length; }
      case 'to_string': return U.fmtNum(n);
      case 'clone': return n;
    }
    return undefined;
  }
  /* RMap */
  if(rtype === 'map'){
    const m = v;
    switch(name){
      case 'insert': { const k = iv.mapKey(A(0)); const old = m.m.get(k); m.m.set(k, A(1)); return old === undefined ? iv.optNone() : iv.opt(old); }
      case 'get': { const k = iv.mapKey(A(0)); return m.m.has(k) ? iv.opt(m.m.get(k)) : iv.optNone(); }
      case 'contains_key': return m.m.has(iv.mapKey(A(0)));
      case 'remove': { const k = iv.mapKey(A(0)); const old = m.m.get(k); m.m.delete(k); return old === undefined ? iv.optNone() : iv.opt(old); }
      case 'len': return m.m.size;
      case 'is_empty': return m.m.size === 0;
      case 'keys': return new RIter([...m.m.keys()].map((k) => iv.unmapKey(k)));
      case 'values': return new RIter([...m.m.values()]);
      case 'iter': return new RIter([...m.m.entries()].map(([k, val]) => new RTuple([iv.unmapKey(k), val])));
      case 'clear': m.m.clear(); return null;
      case 'clone': { const n2 = new RMap(); for(const [k, val] of m.m) n2.m.set(k, val); return n2; }
      case 'retain': { for(const [k, val] of [...m.m]){ if(!U.truthy(iv.retOf(args[0], [iv.unmapKey(k), val]))) m.m.delete(k); } return null; }
    }
    return undefined;
  }
  /* RSet */
  if(rtype === 'set'){
    const st = v;
    switch(name){
      case 'insert': { const k = iv.mapKey(A(0)); const had = st.s.has(k); st.s.add(k); return had; }
      case 'contains': return st.s.has(iv.mapKey(A(0)));
      case 'remove': return st.s.delete(iv.mapKey(A(0)));
      case 'len': return st.s.size;
      case 'is_empty': return st.s.size === 0;
      case 'iter': return new RIter([...st.s].map((k) => iv.unmapKey(k)));
      case 'clear': st.s.clear(); return null;
      case 'clone': return {__rsset: true, s: new Set(st.s)};
      case 'to_vec': return [...st.s].map((k) => iv.unmapKey(k));
    }
    return undefined;
  }
  /* Range */
  if(rtype === 'range'){
    const r = v;
    const nums = () => { const a = []; const end = r.to === null ? 0 : (r.incl ? r.to + 1 : r.to); for(let i = r.from; i < end; i++) a.push(i); return a; };
    switch(name){
      case 'iter': case 'into_iter': return new RIter(nums());
      case 'rev': return new RIter(nums().reverse());
      case 'contains': { const x = A(0); return x >= r.from && (r.incl ? x <= r.to : x < r.to); }
      case 'is_empty': return r.to !== null && r.from >= r.to;
      case 'start': return r.from;
      case 'end': return r.to;
      case 'sum': return nums().reduce((a, b) => a + b, 0);
      case 'product': return nums().reduce((a, b) => a * b, 1);
      case 'count': return nums().length;
      case 'min': case 'max': { const a = nums(); if(!a.length) return iv.optNone(); return iv.opt(name === 'min' ? a[0] : a[a.length - 1]); }
      case 'last': { const a = nums(); return a.length ? iv.opt(a[a.length - 1]) : iv.optNone(); }
      case 'nth': { const a = nums(); return a[A(0)] !== undefined ? iv.opt(a[A(0)]) : iv.optNone(); }
      case 'collect': return nums();
      case 'clone': return new RRange(r.from, r.to, r.incl);
    }
    return iv.iterAdapter(v, name, args, nums());
  }
  /* RIter */
  if(rtype === 'iter'){
    if(name === 'next'){ return v.i < v.a.length ? iv.opt(v.a[v.i++]) : iv.optNone(); }
    return iv.iterAdapter(v, name, args, v.a);
  }
  /* bool */
  if(rtype === 'bool'){
    if(name === 'then' || name === 'then_some'){ return v ? iv.opt(A(0)) : iv.optNone(); }
    if(name === 'to_string') return v ? 'true' : 'false';
    if(name === 'clone') return v;
    return undefined;
  }
  /* tuple */
  if(rtype === 'tuple'){
    if(name === 'clone') return v;
    if(name === 'len') return v.items.length;
    return undefined;
  }
  /* Option/Result */
  if(v && v.__rsenum){
    if(v.enum === 'Option'){
      const some = v.variant === 'Some' ? U.derefVal(v.data[0]) : null;
      switch(name){
        case 'unwrap': case 'expect': if(v.variant === 'Some') return some; throw new PanicSig(name === 'expect' ? String(A(0)) : 'called `Option::unwrap()` on a `None` value');
        case 'unwrap_or': return v.variant === 'Some' ? some : A(0);
        case 'unwrap_or_default': return v.variant === 'Some' ? some : 0;
        case 'unwrap_or_else': return v.variant === 'Some' ? some : iv.retOf(args[0], []);
        case 'is_some': return v.variant === 'Some';
        case 'is_none': return v.variant === 'None';
        case 'map': return v.variant === 'Some' ? iv.opt(iv.retOf(args[0], [some])) : v;
        case 'and_then': return v.variant === 'Some' ? iv.retOf(args[0], [some]) : v;
        case 'or': return v.variant === 'Some' ? v : A(0);
        case 'ok_or': return v.variant === 'Some' ? iv.okEnum(some) : iv.errEnum(A(0));
        case 'or_else': return v.variant === 'Some' ? v : iv.retOf(args[0], []);
        case 'xor': return (v.variant === 'Some') !== (U.derefVal(A(0)) && U.derefVal(A(0)).variant === 'Some') ? v : iv.optNone();
        case 'iter': return v.variant === 'Some' ? new RIter([some]) : new RIter([]);
        case 'as_ref': case 'clone': case 'copied': case 'cloned': return v;
        case 'filter': return v.variant === 'Some' && U.truthy(iv.retOf(args[0], [some])) ? v : iv.optNone();
      }
    }
    if(v.enum === 'Result'){
      const ok = v.variant === 'Ok' ? U.derefVal(v.data[0]) : null;
      const errv = v.variant === 'Err' ? U.derefVal(v.data[0]) : null;
      switch(name){
        case 'unwrap': case 'expect': if(v.variant === 'Ok') return ok; throw new PanicSig('called `Result::unwrap()` on an `Err` value: ' + iv.strOf(errv));
        case 'unwrap_or': return v.variant === 'Ok' ? ok : A(0);
        case 'unwrap_or_else': return v.variant === 'Ok' ? ok : iv.retOf(args[0], [errv]);
        case 'unwrap_or_default': return v.variant === 'Ok' ? ok : 0;
        case 'is_ok': return v.variant === 'Ok';
        case 'is_err': return v.variant === 'Err';
        case 'map': return v.variant === 'Ok' ? iv.okEnum(iv.retOf(args[0], [ok])) : v;
        case 'map_err': return v.variant === 'Err' ? iv.errEnum(iv.retOf(args[0], [errv])) : v;
        case 'and_then': return v.variant === 'Ok' ? iv.retOf(args[0], [ok]) : v;
        case 'or_else': return v.variant === 'Ok' ? v : iv.retOf(args[0], [errv]);
        case 'ok': return v.variant === 'Ok' ? iv.opt(ok) : iv.optNone();
        case 'err': return v.variant === 'Err' ? iv.opt(errv) : iv.optNone();
        case 'clone': return v;
      }
    }
  }
  if(rtype !== 'none'){
    if(name === 'clone') return v;
    if(name === 'to_string') return iv.strOf(v);
  }
  return undefined;
};

/* 迭代器适配器 (range/iter 共用; eager 物化) */
RustInterp.prototype.iterAdapter = function(src, name, args, baseArr){
  const iv = this;
  const arr = baseArr.slice();
  const A = (i) => U.derefVal(args[i]);
  switch(name){
    case 'map': return new RIter(arr.map((x) => iv.retOf(args[0], [x])));
    case 'filter': return new RIter(arr.filter((x) => U.truthy(iv.retOf(args[0], [x]))));
    case 'filter_map': {
      const out = [];
      for(const x of arr){ const r = iv.retOf(args[0], [x]); if(r && r.__rsenum && r.variant === 'Some') out.push(U.derefVal(r.data[0])); }
      return new RIter(out);
    }
    case 'cloned': case 'copied': return new RIter(arr);
    case 'rev': return new RIter(arr.slice().reverse());
    case 'sorted': return new RIter(arr.slice().sort((x, y) => U.rustCmp(x, y)));
    case 'enumerate': return new RIter(arr.map((x, i) => new RTuple([i, x])));
    case 'take': return new RIter(arr.slice(0, Math.max(0, A(0))));
    case 'skip': return new RIter(arr.slice(Math.max(0, A(0))));
    case 'step_by': { const st = Math.max(1, A(0)); return new RIter(arr.filter((_, i) => i % st === 0)); }
    case 'zip': { const other = A(0); const oa = other && other.__rsiter ? other.a : U.sliceToVec(other); const out = []; for(let i = 0; i < Math.min(arr.length, oa.length); i++) out.push(new RTuple([arr[i], oa[i]])); return new RIter(out); }
    case 'chain': { const other = A(0); const oa = other && other.__rsiter ? other.a : U.sliceToVec(other); return new RIter(arr.concat(oa)); }
    case 'flat_map': case 'flatten': { const out = []; for(const x of arr){ const r = name === 'flatten' ? U.derefVal(x) : iv.retOf(args[0], [x]); const ra = r && r.__rsiter ? r.a : U.sliceToVec(r); out.push(...ra); } return new RIter(out); }
    case 'peekable': return new RIter(arr);
    case 'collect': {
      if(arr.length && arr.every((x) => typeof U.derefVal(x) === 'string' && U.derefVal(x).length === 1)) return arr.join('');
      return arr;
    }
    case 'sum': return arr.reduce((s, x) => s + U.derefVal(x), 0);
    case 'product': return arr.reduce((s, x) => s * U.derefVal(x), 1);
    case 'min': { if(!arr.length) return iv.optNone(); let b = arr[0]; for(const x of arr) if(U.rustCmp(x, b) < 0) b = x; return iv.opt(b); }
    case 'max': { if(!arr.length) return iv.optNone(); let b = arr[0]; for(const x of arr) if(U.rustCmp(x, b) > 0) b = x; return iv.opt(b); }
    case 'count': return arr.length;
    case 'last': return arr.length ? iv.opt(arr[arr.length - 1]) : iv.optNone();
    case 'nth': { const i = A(0); return i < arr.length ? iv.opt(arr[i]) : iv.optNone(); }
    case 'any': return arr.some((x) => U.truthy(iv.retOf(args[0], [x])));
    case 'all': return arr.every((x) => U.truthy(iv.retOf(args[0], [x])));
    case 'find': { const hit = arr.find((x) => U.truthy(iv.retOf(args[0], [x]))); return hit === undefined ? iv.optNone() : iv.opt(hit); }
    case 'position': { const i = arr.findIndex((x) => U.truthy(iv.retOf(args[0], [x]))); return i < 0 ? iv.optNone() : iv.opt(i); }
    case 'for_each': { for(const x of arr) iv.retOf(args[0], [x]); return null; }
    case 'fold': { let acc = A(0); for(const x of arr) acc = iv.retOf(args[1], [acc, x]); return acc; }
    case 'join': return arr.map((x) => iv.strOf(x)).join(A(0));
  }
  throw new PanicSig('迭代器没有方法 ' + name);
};

/* ================= 同步执行镜像 (内建回调需要) ================= */
RustInterp.prototype.execSync = function(st, env){
  switch(st.t){
    case 'empty': return undefined;
    case 'let': { const v = st.init ? this.evalSync(st.init, env) : null; this.bindPattern(st.pat, v, env); return undefined; }
    case 'exprst': this.evalSync(st.e, env); return undefined;
    case 'exprval': return {__val: this.evalSync(st.e, env)};
    case 'return': throw new RetSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'break': throw new BreakSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'continue': throw new ContSig();
    case 'breake': throw new BreakSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'continuee': throw new ContSig();
    case 'rete': throw new RetSig(st.v ? this.evalSync(st.v, env) : undefined);
    case 'while': {
      while(true){
        this.checkDeadline();
        let go;
        if(st.letp){
          const d = U.derefVal(this.evalSync(st.cond, env));
          const b = this.matchPattern(st.letp, d);
          if(!b) break;
          for(const [k, v] of b) env.declare(k, v);
          go = true;
        } else go = U.truthy(U.derefVal(this.evalSync(st.cond, env)));
        if(!go) break;
        try { this.execBodySync(st.body, env); }
        catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
      }
      return undefined;
    }
    case 'loop': {
      while(true){
        this.checkDeadline();
        try { this.execBodySync(st.body, env); }
        catch(e){ if(e instanceof BreakSig) return undefined; if(e instanceof ContSig) continue; throw e; }
      }
    }
    case 'for': {
      const it0 = U.derefVal(this.evalSync(st.iter, env));
      if(Array.isArray(it0) || (it0 && it0.__rsslice)){
        const n = U.arrLen(it0);
        for(let i = 0; i < n; i++){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, new RRef(() => U.arrGet(it0, i), (nv) => U.arrSet(it0, i, nv)), fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(it0 && it0.__rsrange){
        const end = it0.to === null ? Infinity : (it0.incl ? it0.to + 1 : it0.to);
        for(let i = it0.from; i < end; i++){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, i, fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(it0 && it0.__rsiter){
        while(it0.i < it0.a.length){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, it0.a[it0.i++], fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(typeof it0 === 'string'){
        for(const ch of it0){
          this.checkDeadline();
          const fe = new REnv(env);
          this.bindPattern(st.pat, ch, fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      if(it0 && it0.__rsmap){
        for(const [k, v] of it0.m){
          const fe = new REnv(env);
          this.bindPattern(st.pat, new RTuple([this.unmapKey(k), v]), fe);
          try { this.execBodySync(st.body, fe); }
          catch(e){ if(e instanceof BreakSig) break; if(e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      return undefined;
    }
    case 'if': {
      if(st.letp){
        const d = U.derefVal(this.evalSync(st.cond, env));
        const b = this.matchPattern(st.letp, d);
        if(b){
          const fe = new REnv(env);
          for(const [k, v] of b) fe.declare(k, v);
          return this.execBodySync(st.then, fe);
        }
        return st.els ? this.execSync(st.els, env) : undefined;
      }
      if(U.truthy(U.derefVal(this.evalSync(st.cond, env)))) return this.execBodySync(st.then, env);
      return st.els ? this.execSync(st.els, env) : undefined;
    }
    case 'block': return this.execBodySync(st, env);
  }
  return undefined;
};
RustInterp.prototype.execBodySync = function(block, penv){
  const env = new REnv(penv);
  let last = undefined;
  for(const st of block.stmts){
    const r = this.execSync(st, env);
    if(r && r.__val !== undefined) last = r.__val;
  }
  return last === undefined ? undefined : {__val: last};
};
RustInterp.prototype.evalSync = function(e, env){
  switch(e.t){
    case 'num': case 'str': case 'bool': return e.v;
    case 'ident': {
      const v = env.lookup(e.name);
      if(v !== undefined) return v;
      if(this.enumAliases.has(e.name)){ const a = this.enumAliases.get(e.name); return new RSEnum(a.enum, a.variant, []); }
      if(/^[iu](8|16|32|64|128|size)::MAX$/.test(e.name)) return Number.MAX_SAFE_INTEGER;
      if(/^[iu](8|16|32|64|128|size)::MIN$/.test(e.name)) return -Number.MAX_SAFE_INTEGER;
      if(e.name.includes('::')){
        const vi = this.resolveVariant(e.name, []);
        if(vi) return vi;
        return {__rspath: e.name};
      }
      throw new PanicSig('未定义的标识符: ' + e.name);
    }
    case 'un': {
      if(e.op === '-') return -U.derefVal(this.evalSync(e.e, env));
      if(e.op === '!') return !U.truthy(U.derefVal(this.evalSync(e.e, env)));
      if(e.op === '*'){ const t = this.evalSync(e.e, env); if(t && t.__rsref) return t.get(); return U.derefVal(t); }
      if(e.op === '&') return this.evalSync(e.e, env);
      return undefined;
    }
    case 'ref': {
      const lv = e.e;
      if(lv.t === 'ident'){
        let e9 = env;
        while(e9){
          if(e9.v.has(lv.name)){
            const cell = e9;
            const nm = lv.name;
            return new RRef(() => cell.v.get(nm), (nv) => cell.v.set(nm, nv));
          }
          e9 = e9.parent;
        }
        return U.derefVal(this.evalSync(lv, env));
      }
      if(lv.t === 'index'){
        const arr = U.derefVal(this.evalSync(lv.x, env));
        const i = Math.trunc(U.derefVal(this.evalSync(lv.i, env)));
        return new RRef(() => U.arrGet(arr, i), (nv) => U.arrSet(arr, i, nv));
      }
      if(lv.t === 'field'){
        const o = U.derefVal(this.evalSync(lv.x, env));
        if(o && o.__rsobj) return new RRef(() => o.f.get(lv.name), (nv) => o.f.set(lv.name, nv));
        return U.derefVal(this.evalSync(lv, env));
      }
      return this.evalSync(lv, env);
    }
    case 'assignexpr': {
      const rv0 = U.derefVal(this.evalSync(e.r, env));
      if(e.op === '='){ this.assignSync(e.l, rv0, env); return null; }
      const cur = U.derefVal(this.evalSync(e.l, env));
      const nv0 = this.applyBin(e.op.slice(0, -1), rv0, cur);
      this.assignSync(e.l, nv0, env);
      return null;
    }
    case 'bin': {
      const op = e.op;
      if(op === '&&') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? U.truthy(U.derefVal(this.evalSync(e.r, env))) : false;
      if(op === '||') return U.truthy(U.derefVal(this.evalSync(e.l, env))) ? true : U.truthy(U.derefVal(this.evalSync(e.r, env)));
      if(['+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>='].includes(op)){
        const rv = this.applyBin(op.slice(0, -1), U.derefVal(this.evalSync(e.r, env)));
        this.assignSync(e.l, rv, env);
        return null;
      }
      const l = U.derefVal(this.evalSync(e.l, env));
      const r = U.derefVal(this.evalSync(e.r, env));
      return this.applyBin(op, r, l);
    }
    case 'cast': return U.derefVal(this.evalSync(e.e, env));
    case 'tuple': return new RTuple(e.items.map((x) => this.evalSync(x, env)));
    case 'arraylit': return e.items.map((x) => this.evalSync(x, env));
    case 'arrayfill': { const v = U.derefVal(this.evalSync(e.v, env)); return new Array(Math.max(0, Math.trunc(U.derefVal(this.evalSync(e.n, env))))).fill(v); }
    case 'range': return new RRange(e.from ? U.derefVal(this.evalSync(e.from, env)) : 0, e.to ? U.derefVal(this.evalSync(e.to, env)) : null, !!e.incl);
    case 'index': {
      const x = U.derefVal(this.evalSync(e.x, env));
      if(x && x.__rsmap){
        const k0 = U.derefVal(this.evalSync(e.i, env));
        const kk = this.mapKey(k0);
        return x.m.has(kk) ? x.m.get(kk) : null;
      }
      const i = Math.trunc(U.derefVal(this.evalSync(e.i, env)));
      if(Array.isArray(x) || (x && x.__rsslice)){
        if(i < 0 || i >= U.arrLen(x)) throw new PanicSig('index out of bounds: the len is ' + U.arrLen(x) + ' but the index is ' + i);
        return U.arrGet(x, i);
      }
      if(typeof x === 'string') return x[i];
      return undefined;
    }
    case 'slice': {
      const x = U.derefVal(this.evalSync(e.x, env));
      const from = e.from ? Math.trunc(U.derefVal(this.evalSync(e.from, env))) : null;
      const to = e.to ? Math.trunc(U.derefVal(this.evalSync(e.to, env))) : null;
      if(Array.isArray(x) || (x && x.__rsslice)) return U.makeSlice(x, from, to);
      if(typeof x === 'string') return x.slice(from === null ? 0 : from, to === null ? x.length : to);
      throw new PanicSig('类型不可切片');
    }
    case 'field': {
      const x = U.derefVal(this.evalSync(e.x, env));
      if(x && x.__rsobj) return x.f.get(e.name);
      if(x && x.__rstuple) return x.items[Number(e.name)];
      if(x && x.__rsenum && Array.isArray(x.data) && x.data[0] && x.data[0].__rsobj) return x.data[0].f.get(e.name);
      return undefined;
    }
    case 'method': {
      let x = this.evalSync(e.x, env);
      if(x && x.__rspath){
        const vi = this.resolveVariant(x.__rspath, []);
        if(vi) x = vi;
      }
      const args = e.args.map((a) => this.evalSync(a, env));
      return this.invokeMethodSync(x, e.name, args);
    }
    case 'call': {
      let f = this.evalSync(e.f, env);
      if(f && f.__rspath) f = {t: 'fnpath', name: f.__rspath};
      const args = e.args.map((a) => this.evalSync(a, env));
      if(f && f.__rsclosure) return this.runSyncClosure(f, args).__rsret;
      if(f && f.t === 'fn'){
        const env2 = new REnv(this.globals);
        for(const pp of f.params || []){
          if(pp.self) continue;
          env2.declare(pp.name, undefined);
        }
        (f.params || []).forEach((pp, i) => { if(!pp.self) env2.declare(pp.name, i < args.length ? args[i] : undefined); });
        try {
          let last = undefined;
          for(const st of f.body ? f.body.stmts : []){
            const r = this.execSync(st, env2);
            if(r && r.__val !== undefined) last = r.__val;
          }
          return last;
        } catch(ex){ if(ex instanceof RetSig) return ex.v; throw ex; }
      }
      if(e.f.t === 'ident' || (f && f.t === 'fnpath')){
        const name = f && f.t === 'fnpath' ? f.name : e.f.name;
        const vi = this.resolveVariant(name, args);
        if(vi) return vi;
        const segs = name.split('::');
        if(segs.length >= 2) return this.assocCall(segs[0], segs[segs.length - 1], args);
      }
      if(typeof f === 'function') return f(args);
      throw new PanicSig('调用了不可调用的值');
    }
    case 'if': {
      const r = this.execSync(e, env);
      return r && r.__val !== undefined ? r.__val : null;
    }
    case 'match': {
      const d = U.derefVal(this.evalSync(e.disc, env));
      for(const arm of e.arms){
        for(const pat of arm.pats){
          const b = this.matchPattern(pat, d);
          if(b === null) continue;
          const fe = this.bindEnv(b, env);
          if(arm.body.t === 'block'){
            const r = this.execBodySync(arm.body, fe);
            return r && r.__val !== undefined ? r.__val : null;
          }
          return this.evalSync(arm.body, fe);
        }
      }
      throw new PanicSig('没有任何分支匹配成功');
    }
    case 'closure': return new RClosure(e.params, e.body, env, this);
    case 'loopexpr': {
      while(true){
        this.checkDeadline();
        try { this.execBodySync(e.body, env); }
        catch(ex){ if(ex instanceof BreakSig) return ex.v !== undefined ? ex.v : null; if(ex instanceof ContSig) continue; throw ex; }
      }
    }
    case 'block': {
      const r = this.execBodySync(e, env);
      return r && r.__val !== undefined ? r.__val : null;
    }
    case 'try': {
      const v = U.derefVal(this.evalSync(e.e, env));
      if(v && v.__rsenum){
        if(v.enum === 'Option'){
          if(v.variant === 'None') throw new RetSig(null);
          return v.data[0];
        }
        if(v.enum === 'Result'){
          if(v.variant === 'Err') throw new RetSig(v);
          return v.data[0];
        }
      }
      return v;
    }
    case 'macro': return this.evalMacroSync(e, env);
    case 'structlit': {
      const obj = new RSObj(e.name.split('::').pop());
      for(const fd of e.fields) obj.f.set(fd.name, this.evalSync(fd.v, env));
      return obj;
    }
  }
  return undefined;
};
RustInterp.prototype.invokeMethodSync = function(x, name, args){
  let xr = x;
  if(xr && xr.__rspath){
    const vi = this.resolveVariant(xr.__rspath, args);
    if(vi) xr = vi;
  }
  if(xr && xr.__rsentry && name === 'or_insert') return xr.or_insert(args[0]);
  const recv = U.derefVal(xr);
  const rtype = this.receiverType(recv);
  if(rtype !== 'slice' && rtype !== 'string' && rtype !== 'number' && rtype !== 'map'){
    const mm = this.methods.get(rtype);
    if(mm && mm.has(name)){
      const def = mm.get(name);
      const env2 = new REnv(this.globals);
      for(const pp of def.params || []){
        if(pp.self){ if(x && x.__rsref) env2.declare('self', x); else env2.declare('self', recv); continue; }
        env2.declare(pp.name, undefined);
      }
      let ai = 0;
      for(const pp of def.params || []){
        if(pp.self) continue;
        env2.declare(pp.name, ai < args.length ? args[ai] : undefined);
        ai++;
      }
      try {
        let last = undefined;
        for(const st of def.body ? def.body.stmts : []){
          const r = this.execSync(st, env2);
          if(r && r.__val !== undefined) last = r.__val;
        }
        return last;
      } catch(ex){ if(ex instanceof RetSig) return ex.v; throw ex; }
    }
  }
  const b = this.builtinMethod(recv, rtype, name, args);
  if(b !== undefined || this.builtinHas(rtype, name)) return b;
  if(name === 'clone') return recv;
  if(name === 'to_string') return this.strOf(recv);
  if(name === 'unwrap'){
    if(recv && recv.__rsenum){
      if(recv.enum === 'Option') return recv.variant === 'Some' ? recv.data[0] : (() => { throw new PanicSig('called `Option::unwrap()` on a `None` value'); })();
      if(recv.enum === 'Result') return recv.variant === 'Ok' ? recv.data[0] : (() => { throw new PanicSig('called `Result::unwrap()` on an `Err` value: ' + this.strOf(recv.data[0])); })();
    }
    return recv;
  }
  throw new PanicSig('类型 ' + rtype + ' 没有方法 ' + name);
};
RustInterp.prototype.assignSync = function(lhs, val, env){
  if(lhs.t === 'ident'){
    let e9 = env;
    while(e9){
      if(e9.v.has(lhs.name)){
        const cur = e9.v.get(lhs.name);
        if(cur && cur.__rsref){ cur.set(val); } else { e9.v.set(lhs.name, val); }
        return;
      }
      e9 = e9.parent;
    }
    env.declare(lhs.name, val);
    return;
  }
  if(lhs.t === 'un' && lhs.op === '*'){
    const t = this.evalSync(lhs.e, env);
    if(t && t.__rsref){ t.set(val); return; }
    const raw = U.derefVal(t);
    if(raw && raw.__rsref){ raw.set(val); return; }
    if(raw && raw.__rsobj && lhs.e.t === 'field'){ raw.f.set(lhs.e.name, val); return; }
    return;
  }
  if(lhs.t === 'index'){
    const x = U.derefVal(this.evalSync(lhs.x, env));
    const i = Math.trunc(U.derefVal(this.evalSync(lhs.i, env)));
    if(Array.isArray(x) || (x && x.__rsslice)){ U.arrSet(x, i, val); return; }
    if(x && x.__rsmap){ x.m.set(this.mapKey(i), val); return; }
    return;
  }
  if(lhs.t === 'field'){
    const x = U.derefVal(this.evalSync(lhs.x, env));
    if(x && x.__rsobj){ x.f.set(lhs.name, val); return; }
    return;
  }
};
RustInterp.prototype.evalMacroSync = function(e, env){
  const name = e.name.split('::').pop();
  const args = e.args;
  if(name === 'println' || name === 'print'){
    let s = '';
    if(args.length && args[0] && args[0].t === 'str'){
      const vals = [];
      for(let i = 1; i < args.length; i++) vals.push(U.derefVal(this.evalSync(args[i], env)));
      s = this.formatStr(args[0].v, vals);
    } else {
      const vals = args.map((a) => U.derefVal(this.evalSync(a, env)));
      s = vals.map((v) => this.strOf(v)).join(', ');
    }
    this.out(s + (name === 'println' ? '\n' : ''));
    return null;
  }
  if(name === 'format' || name === 'writeln' || name === 'write'){
    if(args.length && args[0] && args[0].t === 'str'){
      const vals = [];
      for(let i = 1; i < args.length; i++) vals.push(U.derefVal(this.evalSync(args[i], env)));
      return this.formatStr(args[0].v, vals) + (name === 'writeln' ? '\n' : '');
    }
    if(name === 'format'){
      const vals = args.map((a) => U.derefVal(this.evalSync(a, env)));
      return vals.map((v) => this.strOf(v)).join(', ');
    }
    return null;
  }
  if(name === 'vec'){
    if(args.length === 3 && args[1] && args[1].t === 'str' && args[1].v === ';'){
      const v = U.derefVal(this.evalSync(args[0], env));
      const n = Math.trunc(U.derefVal(this.evalSync(args[2], env)));
      return new Array(Math.max(0, n)).fill(v);
    }
    return args.map((a) => this.evalSync(a, env));
  }
  if(name === 'assert'){
    if(!U.truthy(U.derefVal(this.evalSync(args[0], env)))) throw new PanicSig('assertion failed');
    return null;
  }
  if(name === 'assert_eq' || name === 'assert_ne'){
    const l = U.derefVal(this.evalSync(args[0], env));
    const r = U.derefVal(this.evalSync(args[1], env));
    const eq = U.rustEq(l, r);
    if(name === 'assert_eq' && !eq) throw new PanicSig('assertion failed: left: ' + U.fmtDebug(l) + ' right: ' + U.fmtDebug(r));
    if(name === 'assert_ne' && eq) throw new PanicSig('assertion failed: left != right');
    return null;
  }
  if(name === 'panic'){
    const parts = args.map((a) => U.derefVal(this.evalSync(a, env)));
    const msg = parts.length && typeof parts[0] === 'string' ? this.formatStr(parts[0], parts.slice(1)) : 'explicit panic';
    throw new PanicSig(msg);
  }
  return null;
};

/* 关联函数: Type::new / String::from / Vec::from */
RustInterp.prototype.assocCall = function(tn, fn, args){
  const mm = this.methods.get(tn);
  if(mm && mm.has(fn)) return this.invokeMethodSync(new RSObj(tn), fn, args);
  return this.assocNew(tn, fn, args);
};
/* ---------- std::fs / std::process / std::env 虚拟实现 ---------- */
const RS_NATIVE_MODS = {
  fs: {
    write(args, iv){ const p = U.derefVal(args[0]); const d = U.derefVal(args[1]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      const content = Array.isArray(d) ? d : String(d);
      store.set(p, content);
      return iv.okEnum(null);
    },
    read_to_string(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ' — 可经 Rust.run({files:{...}}) 预置)');
      const v = store.get(p);
      return iv.okEnum(Array.isArray(v) ? v.map((c) => String.fromCharCode(c)).join('') : String(v));
    },
    read(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ')');
      const v = store.get(p);
      return iv.okEnum(Array.isArray(v) ? v.slice() : [...String(v)].map((c) => c.charCodeAt(0)));
    },
    exists(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      return store.has(p);
    },
    remove_file(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2 (文件不存在: ' + p + ')');
      store.delete(p);
      return iv.okEnum(null);
    },
    create_dir_all(){ return RustInterp.prototype.okEnum.call(null, null); },
    write_all(args, iv){ return RS_NATIVE_MODS.fs.write(args, iv); },
    canonicalize(args, iv){ const p = U.derefVal(args[0]);
      const store = iv.__rfs || (iv.__rfs = new Map());
      if(!store.has(p)) return iv.errEnum('os error 2');
      return iv.okEnum(p);
    },
  },
  process: {
    exit(args, iv){ const code = U.derefVal(args[0]) || 0;
      const e = new Error('__process_exit:' + code);
      e.__rsexit = code;
      throw e;
    },
    abort(){ const e = new Error('__process_exit:101'); e.__rsexit = 101; throw e; },
  },
  env: {
    args(args, iv){ const a = (iv && iv.__rsargs) || ['prog']; return a.slice(); },
    var(args){ const k = U.derefVal(args[0]); const v = (globalThis.__rsenv || {})[String(k)]; return v === undefined ? RustInterp.prototype.errEnum.call(null, 'not found') : RustInterp.prototype.okEnum.call(null, v); },
    set_var(args){ const k = String(U.derefVal(args[0])); const v = String(U.derefVal(args[1])); (globalThis.__rsenv || (globalThis.__rsenv = {}))[k] = v; return null; },
  },
  io: {
    Error(args, iv){ return RustInterp.prototype.okEnum.call(null, String(U.derefVal(args[0]) || 'io error')); },
  },
};
RustInterp.prototype.assocNew = function(tn, fn, args){
  const rmod = RS_NATIVE_MODS[tn];
  if(rmod){
    const f = rmod[fn];
    if(f){ return f(args, this); }
    throw new PanicSig('未知的关联函数 ' + tn + '::' + fn);
  }
  if(fn === 'new' || fn === 'with_capacity'){
    if(tn === 'HashMap') return new RMap();
    if(tn === 'HashSet') return {__rsset: true, s: new Set()};
    if(tn === 'Vec') return [];
    if(tn === 'String') return '';
  }
  if(tn === 'String' && fn === 'from') return U.derefVal(args[0]);
  if(tn === 'Vec' && fn === 'from') return U.sliceToVec(U.derefVal(args[0]));
  throw new PanicSig('未知的关联函数 ' + tn + '::' + fn);
};
/* entry API: RMap.entry(k).or_insert(v) → Ref(可 +=) */
RustInterp.prototype.mapKey = function(k){
  k = U.derefVal(k);
  if(typeof k === 'number') return '@num:' + k;
  if(k === null || k === undefined) return 'null';
  if(typeof k === 'object') return JSON.stringify(k.__rstuple ? k.items : k);
  return String(k);
};
RustInterp.prototype.unmapKey = function(k){
  if(typeof k === 'string' && k.startsWith('@num:')) return Number(k.slice(5));
  if(k === 'null') return null;
  return k;
};

/* entry 挂载 */
const origBuiltin = RustInterp.prototype.builtinMethod;
RustInterp.prototype.builtinMethod = function(v, rtype, name, args){
  if(rtype === 'map' && name === 'entry'){
    const iv = this;
    const k0 = U.derefVal(args[0]);
    const k = iv.mapKey(k0);
    return {
      __rsentry: true,
      or_insert(dv){
        if(!v.m.has(k)) v.m.set(k, U.derefVal(dv));
        return new RRef(() => v.m.get(k), (nv) => v.m.set(k, nv));
      },
    };
  }
  return origBuiltin.call(this, v, rtype, name, args);
};

/* Option/Result 构造助手 */
RustInterp.prototype.opt = (v) => new RSEnum('Option', 'Some', [v]);
RustInterp.prototype.optNone = () => new RSEnum('Option', 'None', []);
RustInterp.prototype.okEnum = (v) => new RSEnum('Result', 'Ok', [v]);
RustInterp.prototype.errEnum = (v) => new RSEnum('Result', 'Err', [v]);

/* ---------- 导出 ---------- */
globalThis.Rust = {
  version: '1-samjs',
  async run(o){
    const interp = new RustInterp(o);
    if(o && o.files){
      const store = interp.__rfs || (interp.__rfs = new Map());
      for(const k of Object.keys(o.files)) store.set(k, o.files[k]);
    }
    if(o && o.args) interp.__rsargs = ['prog'].concat(o.args);
    return await interp.runTop(o.code);
  },
  supported(){ return true; },
};
})();
