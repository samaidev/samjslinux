
/* ============================================================
 * Python 子集解释器 (假模拟)
 * 支持: 变量/四则/字符串/f-string/if-elif-else/for(range,字符串,列表,字典)/while/
 *       def 函数(递归)/return/break/continue/列表/字典/元组/常用内置函数与方法/math/random
 * 不支持: class/try/lambda/with 等与第三方库 (会明确报错)
 * ============================================================ */
const PY_UNSP = {class:'class 语句', try:'try/except', except:'try/except', finally:'try/except',
  lambda:'lambda', with:'with 语句', global:'global', nonlocal:'nonlocal', del:'del',
  yield:'yield', assert:'assert', async:'async/await', await:'async/await'};
const PY_KW = new Set(Object.keys(PY_UNSP).concat(
  ['if','elif','else','for','while','def','return','break','continue','pass','import','from','as','and','or','not','in','is','True','False','None']));
const PYCUR = {line:1, file:'<string>'};
const PY_MODULES = ['math', 'random'];

function pyTokenize(src){
  const toks = []; const indents = [0];
  let line = 1, i = 0, atLineStart = true, parDepth = 0;
  const push = (k, v) => toks.push({k, v, line});
  while(i < src.length){
    if(atLineStart && parDepth === 0){
      let j = i, col = 0;
      while(j < src.length && (src[j] === ' ' || src[j] === '\t')){ col += src[j] === '\t' ? 4 : 1; j++; }
      if(j < src.length && src[j] !== '\n' && src[j] !== '#'){
        if(col > indents[indents.length-1]){ indents.push(col); push('indent', ''); }
        else while(col < indents[indents.length-1]){
          indents.pop(); push('dedent', '');
          if(col > indents[indents.length-1]) throw {__pyerr:{type:'IndentationError', msg:'缩进不匹配', line}};
        }
        atLineStart = false; i = j; continue;
      } else {
        // 空行/注释行: 跳过内容并消费行尾换行 (不产生缩进 token)
        while(j < src.length && src[j] !== '\n') j++;
        if(j < src.length){
          line++;
          push('nl', '');
          atLineStart = true;
          i = j + 1;
        } else {
          i = j;
        }
        continue;
      }
    }
    const c = src[i];
    if(c === '\n'){ line++; if(parDepth === 0){ push('nl', ''); atLineStart = true; } i++; continue; }
    if(c === ' ' || c === '\t'){ i++; continue; }
    if(c === '#'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '\\' && src[i+1] === '\n'){ i += 2; line++; continue; }
    const numM = /^(0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/.exec(src.slice(i));
    if(numM){ push('num', numM[0]); i += numM[0].length; continue; }
    let fstr = false;
    const nmM = /^([A-Za-z_]\w*)(?=[\s(+\-[*/%<>=!,:)\]}]|$)/.exec(src.slice(i));
    const nmRaw = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if(nmRaw){
      const v = nmRaw[0];
      i += v.length;
      if((v === 'f' || v === 'F' || v === 'rf' || v === 'fr' || v === 'r') && (src[i] === '"' || src[i] === "'")){
        fstr = (v !== 'r'); // r 前缀按普通字符串处理
        if(src[i] === undefined) throw {__pyerr:{type:'SyntaxError', msg:'字符串未闭合', line}};
      } else {
        if(PY_KW.has(v)) push('kw', v); else push('name', v);
        continue;
      }
    } else if(c !== '"' && c !== "'"){
      let op = null;
      for(const o of ['**=','//=','**','//','==','!=','<=','>=','+=','-=','*=','/=','%=','->'])
        if(src.startsWith(o, i)){ op = o; break; }
      if(op){ push('op', op); i += op.length; continue; }
      if('()+[]{},:.'.includes(c)){
        if(c === '(' || c === '[' || c === '{') parDepth++;
        if(c === ')' || c === ']' || c === '}') parDepth = Math.max(0, parDepth-1);
        push('op', c); i++; continue;
      }
      if('=<>%'.includes(c)){ push('op', c); i++; continue; }
      if('+-*/&|@;'.includes(c)){ push('op', c); i++; continue; }
      throw {__pyerr:{type:'SyntaxError', msg:'意外字符 \'' + c + '\'', line}};
    }
    // 字符串 (可能带 f 前缀)
    const q = src[i];
    let buf = '', j = i + 1;
    while(j < src.length && src[j] !== q){
      if(src[j] === '\\'){
        const n = src[j+1];
        buf += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '' : n === undefined ? '\\' : n;
        j += 2; continue;
      }
      if(src[j] === '\n'){ line++; buf += '\n'; j++; continue; }
      buf += src[j++];
    }
    if(j >= src.length) throw {__pyerr:{type:'SyntaxError', msg:'字符串未闭合', line}};
    i = j + 1;
    push(fstr ? 'fstr' : 'str', buf);
  }
  const last = toks[toks.length-1];
  if(toks.length && last.k !== 'nl' && last.k !== 'dedent') push('nl', '');
  while(indents.length > 1){ indents.pop(); push('dedent', ''); }
  return toks;
}

function pyParse(src){
  const toks = pyTokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const at = (k, v) => { const t = toks[p]; return !!t && t.k === k && (v === undefined || t.v === v); };
  const next = () => toks[p++];
  const err = (msg, ln) => { throw {__pyerr:{type:'SyntaxError', msg, line: ln || (peek() ? peek().line : PYCUR.line)}}; };
  const skipNl = () => { while(at('nl')) next(); };

  function parseSuite(ln){
    if(at('nl')){
      next();
      if(at('indent')){
        next();
        const body = [];
        while(!at('dedent') && p < toks.length){
          skipNl();
          if(at('dedent')) break;
          body.push(parseStmt());
        }
        if(at('dedent')) next();
        if(!body.length) err('缩进块为空', ln);
        return body;
      }
      err('缺少缩进块', ln);
    }
    return [parseStmt()];
  }

  function parseBlockHead(kw, ln){
    // ':' 结尾的块
    if(!at('op', ':')) err(kw + ' 语句缺少 ":"', ln);
    next();
    return parseSuite(ln);
  }

  function parseTarget(){
    if(!at('name')) err('无效的赋值目标 (目标必须是变量名)');
    const n = next().v;
    return {t:'tname', name:n};
  }
  const normTarget = (e, ln) => {
    if(e.t === 'name') return {t:'tname', name:e.name};
    if(e.t === 'index') return {t:'tindex', obj:e.obj, idx:e.idx};
    if(e.t === 'tuple') return {t:'ttuple', items:e.items.map(x => normTarget(x, ln))};
    err('无效的赋值目标', ln);
  };

  function parseStmt(){
    const t = peek();
    const ln = t ? t.line : PYCUR.line;
    if(!t) err('意外的语句结束', ln);
    if(t.k === 'kw'){
      if(PY_UNSP[t.v]) err('模拟器不支持: ' + PY_UNSP[t.v] + ' — 仅支持常用语法子集', ln);
      switch(t.v){
        case 'if': {
          next();
          const branches = [{cond: parseExpr(), line: ln, body: parseBlockHead('if', ln)}];
          skipNl();
          let orelse = null;
          while(at('kw', 'elif')){
            const el = next();
            branches.push({cond: parseExpr(), line: el.line, body: parseBlockHead('elif', el.line)});
            skipNl();
          }
          if(at('kw', 'else')){ next(); orelse = parseBlockHead('else', ln); }
          return {t:'if', branches, orelse, line: ln};
        }
        case 'while': {
          next();
          const cond = parseExpr();
          const body = parseBlockHead('while', ln);
          return {t:'while', cond, body, line: ln};
        }
        case 'for': {
          next();
          const targets = [parseTarget()];
          while(at('op', ',')){ next(); targets.push(parseTarget()); }
          if(!at('kw', 'in')) err('for 语句缺少 "in"', ln);
          next();
          const iter = parseExpr();
          const body = parseBlockHead('for', ln);
          return {t:'for', targets, iter, body, line: ln};
        }
        case 'def': {
          next();
          if(!at('name')) err('def 缺少函数名', ln);
          const name = next().v;
          if(!at('op', '(')) err('def 缺少参数列表', ln);
          next();
          const params = [];
          while(!at('op', ')')){
            if(at('op', '*') || at('op', '**')) err('模拟器不支持: *args/**kwargs', ln);
            if(!at('name')) err('无效的参数名', ln);
            const pn = next().v;
            let pd = null;
            if(at('op', '=')){ next(); pd = parseExpr(); }
            params.push({name: pn, def: pd});
            if(at('op', ',')) next();
          }
          next();
          // 非默认参数不能出现在默认参数之后
          const di = params.findIndex(x => x.def);
          if(di >= 0 && params.slice(di).some(x => !x.def)) err('非默认参数不能出现在默认参数之后', ln);
          const body = parseBlockHead('def', ln);
          return {t:'def', name, params, body, line: ln};
        }
        case 'return': {
          next();
          if(at('nl') || p >= toks.length || at('dedent')) return {t:'return', e:null, line: ln};
          const vals = [parseExpr()];
          while(at('op', ',')){ next(); vals.push(parseExpr()); }
          return {t:'return', e: vals.length === 1 ? vals[0] : {t:'tuple', items: vals}, line: ln};
        }
        case 'break': next(); return {t:'break', line: ln};
        case 'continue': next(); return {t:'continue', line: ln};
        case 'pass': next(); return {t:'pass', line: ln};
        case 'import': {
          next();
          if(!at('name')) err('import 缺少模块名', ln);
          const mod = next().v;
          if(at('kw', 'as')) err('模拟器不支持: import as', ln);
          if(!PY_MODULES.includes(mod)) err('模拟仅内置模块: ' + PY_MODULES.join('/') + ' (不支持 ' + mod + ')', ln);
          return {t:'import', mod, line: ln};
        }
        case 'from': {
          next();
          if(!at('name')) err('from 缺少模块名', ln);
          const mod = next().v;
          if(!PY_MODULES.includes(mod)) err('模拟仅内置模块: ' + PY_MODULES.join('/') + ' (不支持 ' + mod + ')', ln);
          if(!at('kw', 'import')) err('from ... 缺少 import', ln);
          next();
          const names = [];
          while(!at('nl') && p < toks.length){
            if(at('name')) names.push(next().v);
            else if(at('op', '*')) err('模拟器不支持: from ... import *', ln);
            else next();
          }
          return {t:'fromimport', mod, names, line: ln};
        }
        default: err('意外的关键字 ' + t.v, ln);
      }
    }
    // 简单语句: 赋值 / 表达式
    const first = parseExpr();
    if(at('op', ',')){
      // 元组解包赋值 a, b = x, y
      next();
      const targets = [first, parseExpr()];
      while(at('op', ',')){ next(); targets.push(parseExpr()); }
      if(!at('op', '=')) err('无效的赋值', ln);
      next();
      let exprs = [parseExpr()];
      while(at('op', ',')){ next(); exprs.push(parseExpr()); }
      if(exprs.length === 1 && exprs[0].t === 'tuple' && exprs[0].items.length === targets.length)
        exprs = exprs[0].items;
      if(targets.length !== exprs.length) err('赋值两边数量不一致', ln);
      return {t:'multi', targets: targets.map(x => normTarget(x, ln)), exprs, line: ln};
    }
    if(at('op', '=')){
      next();
      return {t:'assign', target: normTarget(first, ln), expr: parseExpr(), line: ln};
    }
    const aug = ['+=','-=','*=','/=','%=','//=','**='].find(o => at('op', o));
    if(aug){
      next();
      const e = parseExpr();
      if(first.t !== 'name' && first.t !== 'index') err('增强赋值目标不支持', ln);
      return {t:'aug', op: aug.slice(0, -1), target: first.t === 'name' ? {t:'tname', name:first.name} : {t:'tindex', obj:first.obj, idx:first.idx}, expr: e, line: ln};
    }
    return {t:'expr', e: first, line: ln};
  }

  /* 表达式解析 */
  function parseExpr(){ return parseOr(); }
  function parseOr(){
    let l = parseAnd();
    while(at('kw', 'or')){ const ln = next().line; l = {t:'or', l, r: parseAnd(), line: ln}; }
    return l;
  }
  function parseAnd(){
    let l = parseNot();
    while(at('kw', 'and')){ const ln = next().line; l = {t:'and', l, r: parseNot(), line: ln}; }
    return l;
  }
  function parseNot(){
    if(at('kw', 'not')){ const ln = next().line; return {t:'not', e: parseNot(), line: ln}; }
    return parseCmp();
  }
  function parseCmp(){
    const l = parseAdd();
    let op = null;
    if(at('op', '==') || at('op', '!=') || at('op', '<') || at('op', '>') || at('op', '<=') || at('op', '>=')) op = next().v;
    else if(at('kw', 'in')){ next(); op = 'in'; }
    else if(at('kw', 'not') && toks[p+1] && toks[p+1].k === 'kw' && toks[p+1].v === 'in'){ next(); next(); op = 'not in'; }
    else if(at('kw', 'is')){ next(); op = 'is'; if(at('kw', 'not')){ next(); op = 'is not'; } }
    if(op) return {t:'cmp', op, l, r: parseAdd(), line: peek() ? peek().line : l.line};
    return l;
  }
  function parseAdd(){
    let l = parseMul();
    while(at('op', '+') || at('op', '-')){
      const op = next().v;
      l = {t:'bin', op, l, r: parseMul(), line: peek() ? peek().line : l.line};
    }
    return l;
  }
  function parseMul(){
    let l = parseUnary();
    while(at('op', '*') || at('op', '/') || at('op', '//') || at('op', '%')){
      const op = next().v;
      l = {t:'bin', op, l, r: parseUnary(), line: peek() ? peek().line : l.line};
    }
    return l;
  }
  function parseUnary(){
    if(at('op', '-')){ const ln = next().line; return {t:'neg', e: parseUnary(), line: ln}; }
    if(at('op', '+')){ next(); return parseUnary(); }
    return parsePow();
  }
  function parsePow(){
    const l = parsePostfix();
    if(at('op', '**')){ next(); return {t:'bin', op:'**', l, r: parseUnary(), line: peek() ? peek().line : l.line}; }
    return l;
  }
  function parsePostfix(){
    let e = parseAtom();
    for(;;){
      if(at('op', '(')){
        const ln = next().line;
        const args = [];
        while(!at('op', ')')){
          if(at('op', '*')) err('模拟器不支持: *args 解包', ln);
          // 关键字参数 (print 的 sep/end 等)
          if(at('name') && toks[p+1] && toks[p+1].k === 'op' && toks[p+1].v === '='){
            const kn = next().v; next();
            args.push({kw: kn, e: parseExpr()});
          } else args.push({e: parseExpr()});
          if(at('op', ',')) next();
        }
        next();
        e = {t:'call', fn:e, args, line: ln};
        continue;
      }
      if(at('op', '[')){
        const ln = next().line;
        if(at('op', ':')){
          next();
          let lo = null, hi = null;
          if(!at('op', ']')) hi = parseExpr();
          if(!at('op', ']')) err('切片只支持 [i:j] 形式', ln);
          next();
          e = {t:'slice', obj:e, lo, hi, line: ln};
          continue;
        }
        const idx = parseExpr();
        if(at('op', ':')){
          next();
          let hi = null;
          if(!at('op', ']')) hi = parseExpr();
          if(!at('op', ']')) err('切片只支持 [i:j] 形式', ln);
          next();
          e = {t:'slice', obj:e, lo:idx, hi, line: ln};
          continue;
        }
        if(!at('op', ']')) err('缺少 "]"', ln);
        next();
        e = {t:'index', obj:e, idx, line: ln};
        continue;
      }
      if(at('op', '.')){
        next();
        if(!at('name')) err('缺少属性名', peek() ? peek().line : PYCUR.line);
        const name = next().v;
        e = {t:'attr', obj:e, name, line: peek() ? peek().line : PYCUR.line};
        continue;
      }
      break;
    }
    return e;
  }
  function parseAtom(){
    const t = peek();
    if(!t) err('表达式意外结束');
    const ln = t.line;
    if(t.k === 'num'){ next(); return {t:'num', v:Number(t.v), raw:t.v}; }
    if(t.k === 'str'){ next(); return {t:'str', v:t.v}; }
    if(t.k === 'fstr'){ next(); return {t:'fstr', v:t.v}; }
    if(t.k === 'name'){ next(); return {t:'name', name:t.v}; }
    if(t.k === 'kw'){
      if(t.v === 'True'){ next(); return {t:'const', v:true}; }
      if(t.v === 'False'){ next(); return {t:'const', v:false}; }
      if(t.v === 'None'){ next(); return {t:'const', v:null}; }
      if(PY_UNSP[t.v]) err('模拟器不支持: ' + PY_UNSP[t.v], ln);
      err('意外的关键字 ' + t.v, ln);
    }
    if(t.k === 'op' && t.v === '('){
      next();
      if(at('op', ')')){ next(); return {t:'tuple', items:[]}; }
      const items = [parseExpr()];
      while(at('op', ',')){ next(); items.push(parseExpr()); }
      if(!at('op', ')')) err('缺少 ")"', ln);
      next();
      if(items.length === 1 && !(toks[p-3] && toks[p-3].k === 'op' && toks[p-3].v === ',')) return items[0];
      return {t:'tuple', items};
    }
    if(t.k === 'op' && t.v === '['){
      next();
      const items = [];
      while(!at('op', ']')){
        items.push(parseExpr());
        if(at('op', ',')) next();
      }
      next();
      return {t:'list', items};
    }
    if(t.k === 'op' && t.v === '{'){
      next();
      const pairs = [];
      while(!at('op', '}')){
        const k = parseExpr();
        if(!at('op', ':')) err('字典字面量缺少 ":"', ln);
        next();
        const v = parseExpr();
        pairs.push([k, v]);
        if(at('op', ',')) next();
      }
      next();
      return {t:'dict', pairs};
    }
    err('意外的记号 \'' + (t.v || t.k) + '\'', ln);
  }

  skipNl();
  const stmts = [];
  while(p < toks.length){
    skipNl();
    if(p >= toks.length) break;
    stmts.push(parseStmt());
    skipNl();
  }
  return {stmts};
}
