
/* ============================================================
 * Go 子集解释器 (假模拟)
 * 支持: package main / import fmt,math,strings,strconv / func / var,const,:= /
 *       if-else / for(三种形式+range) / switch / fmt.Print* / 切片 / map / 多返回值
 * 不支持: goroutine/chan/指针/struct/interface/自定义类型 (会明确报编译错误)
 * ============================================================ */
function goTok(src){
  const toks = [];
  let line = 1, col = 1, i = 0;
  const colOf = (n) => col;
  function adv(ch, n){
    if(ch === '\n'){ line++; col = 1; } else col += (n || 1);
    i += (n || 1);
  }
  while(i < src.length){
    const c = src[i];
    if(c === '\n'){ adv(c); continue; }
    if(c === ' ' || c === '\t' || c === '\r'){ adv(c); continue; }
    if(c === '/' && src[i+1] === '/'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '/' && src[i+1] === '*'){
      const sl = line, sc = col + 1;
      let j = i + 2;
      while(j < src.length && !(src[j] === '*' && src[j+1] === '/')){ if(src[j] === '\n'){ line++; col = 1; } j++; col = 1; }
      if(j >= src.length) throw {__goerr:{msg:'注释未闭合', line: sl, col: sc}};
      i = j + 2;
      continue;
    }
    const startCol = col, startLine = line;
    let strM = null;
    if(c === '"') strM = /^"((?:[^"\\\n]|\\.)*)"/.exec(src.slice(i));
    else if(c === '`') strM = /^`([^`]*)`/.exec(src.slice(i));
    if(strM){
      const v = strM[2] !== undefined ? strM[2] : strM[1].replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      toks.push({k:'str', v, line: startLine, col: startCol});
      adv(c, strM[0].length);
      continue;
    }
    const numM = c >= '0' && c <= '9' ? /^(\d+\.?\d*(?:[eE][+-]?\d+)?|0[xX][0-9a-fA-F]+)/.exec(src.slice(i)) : null;
    if(numM){ toks.push({k:'num', v:numM[0], line: startLine, col: startCol}); adv(c, numM[0].length); continue; }
    const nmM = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if(nmM){ toks.push({k:'name', v:nmM[0], line: startLine, col: startCol}); adv(c, nmM[0].length); continue; }
    let op = null;
    for(const o of [':=','...','==','!=','<=','>=','&&','||','++','--','+=','-=','*=','/=','<<','>>','<-'])
      if(src.startsWith(o, i)){ op = o; break; }
    if(op){ toks.push({k:'op', v:op, line: startLine, col: startCol}); adv(c, op.length); continue; }
    toks.push({k:'op', v:c, line: startLine, col: startCol});
    adv(c);
  }
  return toks;
}
const GO_PKGS = ['fmt', 'math', 'strings', 'strconv'];
const GO_UNSP = /\b(go\s+\w+\(|chan|<-|go func|defer |select|struct\s*\{|interface|type\s+\w+\s+|func\s*\(|\.\.\.)/;

function goParse(src){
  const toks = goTok(src);
  let p = 0;
  const peek = () => toks[p];
  const at = (k, v) => { const t = toks[p]; return !!t && t.k === k && (v === undefined || t.v === v); };
  const next = () => toks[p++];
  const err = (msg, t) => { throw {__goerr:{msg, line: t ? t.line : (peek() ? peek().line : 1), col: t ? t.col : (peek() ? peek().col : 1)}}; };
  const isTypeKw = (v) => ['int','int64','int32','float64','float32','string','bool','byte','uint','uint64','rune','error','any','complex128'].includes(v) || v.endsWith('.Duration') || v === 'time.Duration';

  function consumeType(){
    const t = peek();
    if(!t) err('类型声明意外结束', t);
    if(at('op', '[')){
      next();
      if(at('op', ']')) next();
      else err('模拟器不支持: 定长数组 [N]T', t);
      if(at('name') || at('op', '*')) consumeType();
      return;
    }
    if(at('name', 'map')){
      next();
      if(!at('op', '[')) err('map 缺少 [', t);
      next(); consumeType();
      if(!at('op', ']')) err('map 缺少 ]', t);
      next(); consumeType();
      return;
    }
    if(at('op', '*')) err('模拟器不支持: 指针类型', t);
    if(at('name')){
      next();
      if(at('op', '.')){ next(); if(at('name')) next(); }
      if(at('op', '[')) err('模拟器不支持: 泛型类型', t);
      return;
    }
    err('无法解析类型 ' + (t.v || ''), t);
  }

  function parseBlock(){
    if(!at('op', '{')) err('缺少 "{"', peek());
    next();
    const body = [];
    while(!at('op', '}')){
      if(p >= toks.length) err('缺少 "}"', peek());
      if(at('op', ';')){ next(); continue; }
      body.push(parseStmt());
    }
    next();
    return body;
  }

  function parseParams(){
    const params = [];
    while(!at('op', ')')){
      if(at('name')){
        const n1 = next();
        if(at('name')){ // name Type
          const tn = next().v;
          if(at('op', ',')){ next(); }
          params.push({name: n1.v});
          // 同类型连续参数 a, b int → 已在上层处理
          continue;
        }
        // 无名参数 Type
        p = p - 1;
        consumeType();
        params.push({name: '_anon' + params.length});
        if(at('op', ',')) next();
        continue;
      }
      consumeType();
      params.push({name: '_anon' + params.length});
      if(at('op', ',')) next();
    }
    next();
    return params;
  }

  function parseSimpleStmt(){
    // var/const/:=/assign/incdec/expr — 返回语句节点 (不含 return/break/continue/if/for)
    const t = peek();
    const ln = t ? t.line : 1;
    if(at('name', 'var')){
      next();
      if(!at('name')) err('var 缺少变量名', t);
      const name = next().v;
      let ty = null;
      if(at('name') || at('op', '[') || (at('name', 'map'))) { if(!at('op', '=') && !at('op', ':')){ ty = peek().v; consumeType(); } }
      let e = null;
      if(at('op', '=')){ next(); e = parseExpr(); }
      return {t:'gvar', name, ty, e, line: ln};
    }
    if(at('name', 'const')){
      next();
      if(!at('name')) err('const 缺少名称', t);
      const name = next().v;
      if(at('name')) consumeType();
      if(!at('op', '=')) err('const 缺少 =', t);
      next();
      return {t:'gconst', name, e: parseExpr(), line: ln};
    }
    // 尝试 name[,name] := expr
    if(at('name')){
      const save = p;
      const names = [next().v];
      while(at('op', ',')){ next(); if(!at('name')) err('无效的赋值列表', t); names.push(next().v); }
      if(at('op', ':=')){
        next();
        if(at('kw', undefined) && at('name', 'range') === false && at('name', 'func')) err('模拟器不支持: 函数字面量', t);
        return {t:'gshort', names, e: parseExpr(), line: ln};
      }
      if(at('op', '=') || at('op', '+=') || at('op', '-=') || at('op', '*=') || at('op', '/=')){
        const op = next().v;
        return {t:'gassign', names, op, e: parseExpr(), line: ln};
      }
      p = save; // 回退, 走表达式路径
    }
    // 自增/自减
    if(at('name') || at('op', '(') === false){
      const save2 = p;
      const e = parseExpr();
      if(at('op', '++') || at('op', '--')){
        const op = next().v;
        return {t:'ginc', e, op, line: ln};
      }
      // 普通赋值 target[index] = / target.field = ?
      if(at('op', '=') || at('op', '+=') || at('op', '-=') || at('op', '*=') || at('op', '/=')){
        const op = next().v;
        return {t:'gassignIdx', target: e, op, e: parseExpr(), line: ln};
      }
      p = save2;
    }
    return {t:'gexpr', e: parseExpr(), line: ln};
  }

  function parseStmt(){
    const t = peek();
    if(!t) err('意外的语句结束', t);
    const ln = t.line;
    if(at('name', 'return')){
      next();
      const vals = [];
      if(!at('op', '}') && !at('op', ';') && !at('op', ')')){
        vals.push(parseExpr());
        while(at('op', ',')){ next(); vals.push(parseExpr()); }
      }
      return {t:'greturn', vals, line: ln};
    }
    if(at('name', 'break')){ next(); return {t:'gbreak', line: ln}; }
    if(at('name', 'continue')){ next(); return {t:'gcontinue', line: ln}; }
    if(at('name', 'fallthrough')) err('模拟器不支持: fallthrough', t);
    if(at('name', 'if')){
      next();
      // init 语句检测
      const save = p;
      let init = null;
      try{
        const st = parseSimpleStmt();
        if(at('op', ';')){ next(); init = st; }
        else p = save;
      }catch(e){ p = save; if(e && e.__goerr) throw e; }
      const cond = parseExpr();
      const body = parseBlock();
      let orelse = null;
      if(at('name', 'else')){
        next();
        if(at('name', 'if')){ orelse = [parseStmt()]; }
        else orelse = parseBlock();
      }
      return {t:'gif', init, cond, body, orelse, line: ln};
    }
    if(at('name', 'for')){
      next();
      if(at('op', '{')) return {t:'gfor', kind:'inf', body: parseBlock(), line: ln};
      const save = p;
      // range 形式
      try{
        const names = [];
        if(at('name')){ names.push(next().v); while(at('op', ',')){ next(); names.push(next().v); } }
        if((at('op', ':=') || at('op', '=')) && peek2() && peek2().v === 'range'){
          next();
          const hasDecl = toks[p-1].v === ':=';
          next(); // range
          const iter = parseExpr();
          const body = parseBlock();
          return {t:'gforrange', names, hasDecl, iter, body, line: ln};
        }
        p = save;
      }catch(e){ p = save; if(e && e.__goerr && !/无效|意外的/.test(e.__goerr.msg)) throw e; }
      // 经典三段 / 条件式
      let init = null, cond = null, post = null;
      if(!at('op', ';')){
        init = parseSimpleStmt();
        if(at('op', ';')){
          next();
          if(!at('op', ';')) cond = parseExpr();
          if(!at('op', ';')) err('for 缺少第二个 ";"', peek());
          next();
          if(!at('op', '{')) post = parseSimpleStmt();
        } else {
          cond = init.t === 'gexpr' ? init.e : null;
          if(cond === null) err('for 条件无效', t);
          init = null;
        }
      } else { next(); if(!at('op', ';')) cond = parseExpr(); if(!at('op', ';')) err('for 缺少第二个 ";"', peek()); next(); if(!at('op', '{')) post = parseSimpleStmt(); }
      const body = parseBlock();
      return {t:'gfor', kind:'classic', init, cond, post, body, line: ln};
    }
    if(at('name', 'switch')){
      next();
      let sv = null;
      if(!at('op', '{')) sv = parseExpr();
      if(!at('op', '{')) err('switch 缺少 {', t);
      next();
      const cases = [];
      let curCase = null;
      while(!at('op', '}')){
        if(p >= toks.length) err('switch 缺少 }', t);
        if(at('name', 'case')){
          if(curCase) cases.push(curCase);
          const ct = next();
          const vals = [parseExpr()];
          while(at('op', ',')){ next(); vals.push(parseExpr()); }
          if(!at('op', ':')) err('case 缺少 ":"', ct);
          next();
          curCase = {vals, body: [], line: ct.line};
          continue;
        }
        if(at('name', 'default')){
          if(curCase) cases.push(curCase);
          const dt = next();
          if(!at('op', ':')) err('default 缺少 ":"', dt);
          next();
          curCase = {vals: null, body: [], line: dt.line};
          continue;
        }
        if(at('op', ';')){ next(); continue; }
        if(!curCase) err('switch 语句出现在 case 之外', t);
        curCase.body.push(parseStmt());
      }
      next();
      if(curCase) cases.push(curCase);
      return {t:'gswitch', sv, cases, line: ln};
    }
    if(at('name', 'var') || at('name', 'const') || (at('name') && !['return','if','for','switch','break','continue','func','go','defer','range','map','chan','struct','interface','type','package','import'].includes(peek().v) && toks[p+1] && toks[p+1].k === 'name' && !at('op','.') === false)){
      // 顶层/块内 var/const
      return parseSimpleStmt();
    }
    if(at('name', 'func')) err('模拟器不支持: 函数字面量/闭包', t);
    if(at('name', 'go') || at('name', 'defer') || at('name', 'chan') || at('name', 'select') || at('name', 'struct') || at('name', 'interface') || at('name', 'type')){
      err('模拟器不支持: ' + t.v + ' (仅支持常用语法子集)', t);
    }
    return parseSimpleStmt();
  }
  function peek2(){ return toks[p+1]; }

  function parseExpr(){ return goOr(); }
  function goOr(){
    let l = goAnd();
    while(at('op', '||')){ next(); l = {t:'gor', l, r: goAnd()}; }
    return l;
  }
  function goAnd(){
    let l = goNot();
    while(at('op', '&&')){ next(); l = {t:'gand', l, r: goNot()}; }
    return l;
  }
  function goNot(){
    if(at('op', '!')){ next(); return {t:'gnot', e: goNot()}; }
    return goCmp();
  }
  function goCmp(){
    const l = goAdd();
    if(at('op','==')||at('op','!=')||at('op','<')||at('op','>')||at('op','<=')||at('op','>=')){
      const op = next().v;
      return {t:'gcmp', op, l, r: goAdd()};
    }
    return l;
  }
  function goAdd(){
    let l = goMul();
    while(at('op', '+') || at('op', '-')){
      const op = next().v;
      l = {t:'gbin', op, l, r: goMul()};
    }
    return l;
  }
  function goMul(){
    let l = goUnary();
    while(at('op', '*') || at('op', '/') || at('op', '%')){
      const op = next().v;
      l = {t:'gbin', op, l, r: goUnary()};
    }
    return l;
  }
  function goUnary(){
    if(at('op', '-') || at('op', '!') || at('op', '+')){
      const op = next().v;
      return {t:'gunary', op, e: goUnary()};
    }
    if(at('op', '&') || at('op', '<-')) err('模拟器不支持: 指针/channel', peek());
    return goPostfix();
  }
  function goPostfix(){
    let e = goAtom();
    for(;;){
      if(at('op', '(')){
        next();
        const args = [];
        while(!at('op', ')')){
          args.push(parseExpr());
          if(at('op', ',')) next();
        }
        next();
        e = {t:'gcall', fn:e, args};
        continue;
      }
      if(at('op', '[')){
        next();
        let idx = parseExpr();
        if(at('op', ':')){
          next();
          let hi = null;
          if(!at('op', ']')) hi = parseExpr();
          if(!at('op', ']')) err('切片只支持 [i:j]', peek());
          next();
          e = {t:'gslice', obj:e, lo:idx, hi};
          continue;
        }
        if(!at('op', ']')) err('缺少 "]"', peek());
        next();
        e = {t:'gindex', obj:e, idx};
        continue;
      }
      if(at('op', '.')){
        next();
        if(!at('name')) err('缺少成员名', peek());
        const name = next().v;
        e = {t:'gsel', obj:e, name};
        continue;
      }
      if(at('op', '++') || at('op', '--')){ const op = next().v; e = {t:'gincPost', e, op}; continue; }
      break;
    }
    return e;
  }
  function goAtom(){
    const t = peek();
    if(!t) err('表达式意外结束', t);
    if(t.k === 'num'){ next(); return {t:'gnum', v:Number(t.v)}; }
    if(t.k === 'str'){ next(); return {t:'gstr', v:t.v}; }
    if(t.k === 'name'){
      if(['func','chan','go','defer','select','struct','interface','type','map'].includes(t.v) && t.v === 'map'){
        // map[K]V{...} 字面量
        next();
        if(!at('op', '[')) err('map 缺少 [', t);
        next(); consumeType();
        if(!at('op', ']')) err('map 缺少 ]', t);
        next(); consumeType();
        return goMapLit();
      }
      if(['if','for','switch','return','func','go','defer','chan','select','struct','interface','type'].includes(t.v))
        err('意外的关键字 ' + t.v, t);
      if(t.v === 'true'){ next(); return {t:'gnum', v:true}; }
      if(t.v === 'false'){ next(); return {t:'gnum', v:false}; }
      if(t.v === 'nil'){ next(); return {t:'gnil'}; }
      next();
      return {t:'gname', name:t.v, line: t.line, col: t.col};
    }
    if(t.k === 'op' && t.v === '('){
      next();
      const e = parseExpr();
      if(at('op', ',')) err('模拟器不支持: 括号内逗号表达式', t);
      if(!at('op', ')')) err('缺少 ")"', t);
      next();
      return e;
    }
    if(t.k === 'op' && t.v === '['){
      // []T{...} 切片字面量
      next();
      if(!at('op', ']')) err('模拟器仅支持 []T{...} 切片字面量', t);
      next();
      consumeType();
      return goSliceLit();
    }
    err('意外的记号 \'' + (t.v || t.k) + '\'', t);
  }
  function goSliceLit(){
    if(!at('op', '{')) err('缺少 "{"', peek());
    next();
    const items = [];
    while(!at('op', '}')){
      items.push(parseExpr());
      if(at('op', ',')) next();
    }
    next();
    return {t:'gsl', items};
  }
  function goMapLit(){
    if(!at('op', '{')) err('缺少 "{"', peek());
    next();
    const pairs = [];
    while(!at('op', '}')){
      const k = parseExpr();
      if(!at('op', ':')) err('map 字面量缺少 ":"', peek());
      next();
      const v = parseExpr();
      pairs.push([k, v]);
      if(at('op', ',')) next();
    }
    next();
    return {t:'gmap', pairs};
  }

  /* 顶层: package / import / func / var / const */
  const funcs = [], globals = [];
  let imported = [];
  if(!at('name', 'package')) err(' expected \'package\', found ' + (peek() ? '\'' + peek().v + '\'' : 'EOF'), peek());
  next();
  if(!at('name')) err('package 缺少名称', peek());
  const pkgName = next().v;
  if(pkgName !== 'main') err('模拟器要求 package main', toks[p-1]);
  while(p < toks.length){
    if(at('op', ';')){ next(); continue; }
    if(at('name', 'import')){
      const it = next();
      if(at('op', '(')){
        next();
        while(!at('op', ')')){
          if(at('str')){ const nm = next().v; if(!GO_PKGS.includes(nm)) err('模拟不支持导入包 "' + nm + '" (仅支持 ' + GO_PKGS.join(' ') + ')', it); imported.push(nm); }
          else if(at('name')){ const nm = next().v; if(!GO_PKGS.includes(nm)) err('模拟不支持导入包 ' + nm, it); imported.push(nm); }
          else err('import 列表无效', it);
        }
        next();
      } else if(at('str')){
        const nm = next().v;
        if(!GO_PKGS.includes(nm)) err('模拟不支持导入包 "' + nm + '" (仅支持 ' + GO_PKGS.join(' ') + ')', it);
        imported.push(nm);
      } else err('import 无效', it);
      continue;
    }
    if(at('name', 'func')){
      const ft = next();
      if(!at('name')) err('func 缺少函数名', ft);
      const name = next().v;
      if(name === 'init') err('模拟器不支持: init() 函数', ft);
      if(!at('op', '(')) err('func 缺少参数列表', ft);
      next();
      const params = parseParams();
      // 返回值 (类型或 (类型列表)) — 记录数量用于多返回值
      let rets = 0;
      if(at('op', '(')){
        next();
        while(!at('op', ')')){ consumeType(); rets++; if(at('name') && !at('op', ')')){ /* 具名返回值 */ } if(at('op', ',')) next(); }
        next();
      } else if(at('name') || at('op', '[')){
        consumeType(); rets = 1;
      }
      const body = parseBlock();
      funcs.push({name, params, rets, body, line: ft.line});
      continue;
    }
    if(at('name', 'var') || at('name', 'const')){
      globals.push(parseStmt());
      continue;
    }
    if(at('name', 'type')) err('模拟器不支持: type 自定义类型', peek());
    err('意外的顶层声明 \'' + (peek() ? peek().v : 'EOF') + '\'', peek());
  }
  /* 编译期未定义符号检查 (模拟 go build 语义) */
  const GO_BUILTINS = new Set(['len','append','make','cap','panic','print','println','true','false','nil',
    'iota','_','min','max','new','delete','copy','recover','complex','real','imag']);
  const topNames = [];
  for(const st of globals){
    if(st.t === 'gvar' || st.t === 'gconst') topNames.push(st.name);
  }
  function goCheckExpr(e, declared){
    if(!e || typeof e !== 'object') return;
    switch(e.t){
      case 'gname':
        if(!declared.has(e.name)) err('undefined: ' + e.name, e);
        return;
      case 'gcall': goCheckExpr(e.fn, declared); (e.args || []).forEach(a => goCheckExpr(a, declared)); return;
      case 'gsel': goCheckExpr(e.obj, declared); return;
      case 'gindex': goCheckExpr(e.obj, declared); goCheckExpr(e.idx, declared); return;
      case 'gslice': goCheckExpr(e.obj, declared); if(e.lo) goCheckExpr(e.lo, declared); if(e.hi) goCheckExpr(e.hi, declared); return;
      case 'gsl': (e.items || []).forEach(x => goCheckExpr(x, declared)); return;
      case 'gmap': (e.pairs || []).forEach(([k, v]) => { goCheckExpr(k, declared); goCheckExpr(v, declared); }); return;
      case 'gor': case 'gand': case 'gbin': case 'gcmp': goCheckExpr(e.l, declared); goCheckExpr(e.r, declared); return;
      case 'gnot': case 'gunary': goCheckExpr(e.e, declared); return;
    }
  }
  function goCheckStmt(st, declared){
    switch(st.t){
      case 'gvar': case 'gconst': goCheckExpr(st.e, declared); declared.add(st.name); return;
      case 'gshort': goCheckExpr(st.e, declared); st.names.forEach(n => declared.add(n)); return;
      case 'gassign': goCheckExpr(st.e, declared); return;
      case 'gassignIdx': goCheckExpr(st.target, declared); goCheckExpr(st.e, declared); return;
      case 'ginc': case 'gincPost': goCheckExpr(st.e, declared); return;
      case 'gexpr': goCheckExpr(st.e, declared); return;
      case 'gif': {
        if(st.init) goCheckStmt(st.init, declared);
        goCheckExpr(st.cond, declared);
        const d2 = new Set(declared);
        goCheckBlock(st.body, d2);
        (st.orelse || []).forEach(s => goCheckStmt(s, d2));
        return;
      }
      case 'gfor': {
        const d2 = new Set(declared);
        if(st.kind === 'classic'){
          if(st.init) goCheckStmt(st.init, d2);
          if(st.cond) goCheckExpr(st.cond, d2);
          if(st.post) goCheckStmt(st.post, d2);
        }
        goCheckBlock(st.body, d2);
        return;
      }
      case 'gforrange': {
        goCheckExpr(st.iter, declared);
        const d2 = new Set(declared);
        (st.names || []).forEach(n => d2.add(n));
        goCheckBlock(st.body, d2);
        return;
      }
      case 'gswitch': {
        if(st.sv) goCheckExpr(st.sv, declared);
        for(const c of st.cases){
          const d2 = new Set(declared);
          (c.vals || []).forEach(v => goCheckExpr(v, d2));
          goCheckBlock(c.body, d2);
        }
        return;
      }
      case 'greturn': (st.vals || []).forEach(v => goCheckExpr(v, declared)); return;
    }
  }
  function goCheckBlock(body, declared){ (body || []).forEach(s => goCheckStmt(s, declared)); }
  for(const fn of funcs){
    const declared = new Set([...GO_BUILTINS, ...funcs.map(f => f.name), ...(imported || []), ...topNames]);
    for(const pm of fn.params) declared.add(pm.name);
    goCheckBlock(fn.body, declared);
  }
  if(!funcs.some(f => f.name === 'main'))
    err('function main is undeclared in the main package', toks[0]);
  return {funcs, globals, imported, pkgName};
}
