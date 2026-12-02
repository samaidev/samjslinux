
/* ============================================================
 * C++ 子集解释器 (假模拟)
 * 支持: #include(iostream/string/vector/cmath/cstdlib/cstdio)/using namespace std/
 *       int main/自定义函数/cout<< /cin>>/变量/四则/if-else/for/while/函数/递归/
 *       string/vector<string|int|double> 常用方法/to_string/stoi/stod/sqrt/pow/max/min
 * 不支持: class/struct/模板/指针/引用/继承 (会明确报编译错误)
 * ============================================================ */
function cppPre(src){
  // 预处理: 处理 #include, 移除其它指令行; 返回 {text, includes, errors}
  const includes = [], errors = [];
  const lines = src.split('\n').map((ln, i) => {
    const t = ln.trim();
    if(t.startsWith('#')){
      const m = /^\#\s*include\s*[<"]([^>"]+)[>"]/.exec(t);
      if(m) includes.push(m[1]);
      else errors.push({line: i + 1, msg: '预处理指令不支持: ' + t.split(' ')[0]});
      return '';
    }
    return ln;
  });
  return {text: lines.join('\n'), includes, errors};
}
const CPP_HEADERS = ['iostream','string','vector','cmath','cstdlib','cstdio','cstring','sstream','algorithm','iomanip','utility'];
function cppTok(src){
  const toks = [];
  let line = 1, col = 1, i = 0;
  while(i < src.length){
    const c = src[i];
    if(c === '\n'){ line++; col = 1; i++; continue; }
    if(c === ' ' || c === '\t' || c === '\r'){ col++; i++; continue; }
    if(c === '/' && src[i+1] === '/'){ while(i < src.length && src[i] !== '\n') i++; continue; }
    if(c === '/' && src[i+1] === '*'){
      const sl = line, sc = col;
      let j = i + 2;
      while(j < src.length && !(src[j] === '*' && src[j+1] === '/')){ if(src[j] === '\n'){ line++; col = 1; } else col++; j++; }
      if(j >= src.length) throw {__cpperr:{msg:'注释未闭合', line: sl, col: sc}};
      i = j + 2;
      continue;
    }
    const startLine = line, startCol = col;
    let strM = null;
    if(c === '"') strM = /^"((?:[^"\\\n]|\\.)*)"/.exec(src.slice(i));
    else if(c === "'") strM = /^'((?:[^'\\\n]|\\.)*)'/.exec(src.slice(i));
    if(strM){
      const raw = strM[2] !== undefined ? strM[2] : strM[1];
      const v = raw.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\0/g, '\0').replace(/\\"/g, '"').replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      toks.push({k: strM[2] !== undefined ? 'char' : 'str', v, line: startLine, col: startCol});
      col += strM[0].length; i += strM[0].length;
      continue;
    }
    const numM = (c >= '0' && c <= '9') ? /^(\d+\.?\d*(?:[eE][+-]?\d+)?[fFuUlL]*|0[xX][0-9a-fA-F]+[uUlL]*)/.exec(src.slice(i)) : null;
    if(numM){ toks.push({k:'num', v:numM[0], line: startLine, col: startCol}); col += numM[0].length; i += numM[0].length; continue; }
    const nmM = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if(nmM){ toks.push({k:'name', v:nmM[0], line: startLine, col: startCol}); col += nmM[0].length; i += nmM[0].length; continue; }
    let op = null;
    for(const o of ['<<','>>','==','!=','<=','>=','&&','||','++','--','+=','-=','*=','/=','::','->'])
      if(src.startsWith(o, i)){ op = o; break; }
    if(op){ toks.push({k:'op', v:op, line: startLine, col: startCol}); col += op.length; i += op.length; continue; }
    toks.push({k:'op', v:c, line: startLine, col: startCol});
    col++; i++;
  }
  return toks;
}
function cppParse(src){
  const pre = cppPre(src);
  if(pre.errors.length) throw {__cpperr:{msg: pre.errors[0].msg, line: pre.errors[0].line, col: 1, func: '<preprocess>'}};
  const bad = pre.includes.find(h => !CPP_HEADERS.includes(h));
  if(bad) throw {__cpperr:{msg:'模拟不支持头文件 <' + bad + '> (仅支持 ' + CPP_HEADERS.slice(0, 5).join('/') + ' 等)', line: 1, col: 1, func: '<include>'}};
  const toks = cppTok(pre.text);
  let p = 0;
  const peek = () => toks[p];
  const at = (k, v) => { const t = toks[p]; return !!t && t.k === k && (v === undefined || t.v === v); };
  const next = () => toks[p++];
  const err = (msg, t, fn) => { throw {__cpperr:{msg, line: t ? (t.line || 1) : (peek() ? peek().line : 1), col: t ? (t.col || 1) : 1, func: fn || CPPFN.name || '<global>'}}; };

  const CPP_TYPES = ['int','double','float','char','bool','void','string','long','short','auto','unsigned','signed','size_t','vector'];
  function parseType(){
    const t = peek();
    if(!t) err('类型声明意外结束', t);
    if(at('name', 'unsigned') || at('name', 'signed') || at('name', 'long') || at('name', 'short')) next();
    if(at('name', 'vector')){
      next();
      if(!at('op', '<')) err('vector 缺少模板参数 <T>', t);
      next();
      parseType();
      if(!at('op', '>')) err('vector 模板缺少 ">"', t);
      next();
      return 'vector';
    }
    if(!at('name') || !CPP_TYPES.includes(t.v)) err('模拟器不支持类型: ' + (t.v || ''), t, '<type>');
    next();
    return t.v === 'vector' ? 'vector' : t.v;
  }
  function isTypeAhead(){
    const t = peek();
    return t && t.k === 'name' && CPP_TYPES.includes(t.v);
  }

  const CPPFN = {name: '<global>'};
  function parseBlock(fnName){
    if(!at('op', '{')) err('缺少 "{"', peek(), fnName);
    next();
    const body = [];
    while(!at('op', '}')){
      if(p >= toks.length) err('缺少 "}"', peek(), fnName);
      if(at('op', ';')){ next(); continue; }
      body.push(parseStmt());
    }
    next();
    return body;
  }
  function parseStmt(){
    const t = peek();
    if(!t) err('意外的语句结束', t);
    const ln = t.line;
    if(at('name', 'return')){
      next();
      let e = null;
      if(!at('op', ';')) e = parseExpr();
      if(!at('op', ';')) err('return 缺少 ";"', peek());
      next();
      return {t:'cret', e, line: ln};
    }
    if(at('name', 'if')){
      next();
      if(!at('op', '(')) err('if 缺少 "("', t);
      next();
      const cond = parseExpr();
      if(!at('op', ')')) err('if 缺少 ")"', t);
      next();
      const body = at('op', '{') ? parseBlock() : [parseStmt()];
      let orelse = null;
      if(at('name', 'else')){
        next();
        if(at('name', 'if')) orelse = [parseStmt()];
        else if(at('op', '{')) orelse = parseBlock();
        else orelse = [parseStmt()];
      }
      return {t:'cif', cond, body, orelse, line: ln};
    }
    if(at('name', 'while')){
      next();
      if(!at('op', '(')) err('while 缺少 "("', t);
      next();
      const cond = parseExpr();
      if(!at('op', ')')) err('while 缺少 ")"', t);
      next();
      const body = at('op', '{') ? parseBlock() : [parseStmt()];
      return {t:'cwhile', cond, body, line: ln};
    }
    if(at('name', 'for')){
      next();
      if(!at('op', '(')) err('for 缺少 "("', t);
      next();
      // range-for 检测: type name : expr
      const save = p;
      try{
        if(isTypeAhead()){
          parseType();
          if(at('name')){
            const vn = next().v;
            if(at('op', ':')){
              next();
              const iter = parseExpr();
              if(!at('op', ')')) err('for 缺少 ")"', t);
              next();
              const body = at('op', '{') ? parseBlock() : [parseStmt()];
              return {t:'crange', vname: vn, iter, body, line: ln};
            }
            p = save;
          } else p = save;
        }
      }catch(x){ p = save; if(x && x.__cpperr && !/不支持|无法/.test(x.__cpperr.msg)) throw x; }
      let init = null;
      if(!at('op', ';')){
        init = isTypeAhead() ? parseDecl(true) : parseSimple();
      }
      if(!at('op', ';')) err('for 缺少 ";"', peek());
      next();
      let cond = null;
      if(!at('op', ';')) cond = parseExpr();
      if(!at('op', ';')) err('for 缺少第二个 ";"', peek());
      next();
      let post = null;
      if(!at('op', ')')) post = parseSimple();
      if(!at('op', ')')) err('for 缺少 ")"', peek());
      next();
      const body = at('op', '{') ? parseBlock() : [parseStmt()];
      return {t:'cfor', init, cond, post, body, line: ln};
    }
    if(at('name', 'cout') || at('name', 'cerr')){
      const st = parseSimple();
      if(!at('op', ';')) err('语句缺少 ";"', peek());
      next();
      return st;
    }
    if(at('name', 'cin')){
      const st = parseSimple();
      if(!at('op', ';')) err('语句缺少 ";"', peek());
      next();
      return st;
    }
    if(isTypeAhead()){
      const st = parseDecl(false);
      if(!at('op', ';')) err('声明缺少 ";"', peek());
      next();
      return st;
    }
    if(at('name', 'struct') || at('name', 'class') || at('name', 'template') || at('name', 'using') && toks[p+1] && toks[p+1].v === 'struct')
      err('模拟器不支持: ' + t.v + ' (仅支持常用语法子集)', t);
    if(at('name', 'using')){
      next();
      // using namespace std; / using std::cout;
      while(!at('op', ';') && p < toks.length) next();
      if(at('op', ';')) next();
      return {t:'cexpr', e:{t:'cnum', v:0}, line: ln};
    }
    if(at('name', 'new') || at('name', 'delete'))
      err('模拟器不支持: 指针/动态内存', t);
    const st = parseSimple();
    if(!at('op', ';')) err('语句缺少 ";"', peek());
    next();
    return st;
  }
  // 声明语句/子句: TYPE a = x, b; (inFor: 允许无分号)
  function parseDecl(inFor){
    const t = peek();
    const ln = t ? t.line : 1;
    const ty = parseType();
    const decls = [];
    for(;;){
      if(!at('name')) err('声明缺少变量名', t);
      const name = next().v;
      let e = null;
      if(at('op', '=')){
        next();
        if(at('op', '{')){
          next();
          const items = [];
          while(!at('op', '}')){
            items.push(parseExpr());
            if(at('op', ',')) next();
          }
          next();
          e = {t:'clist', items};
        } else e = parseExpr();
      } else if(at('op', '(') && ty === 'vector'){
        next();
        const n = parseExpr();
        if(!at('op', ')')) err('vector(n) 缺少 ")"', t);
        next();
        e = {t:'cvecn', n};
      }
      decls.push({name, e});
      if(at('op', ',')){ next(); continue; }
      break;
    }
    return {t:'cdecl', ty, decls, line: ln};
  }
  function parseSimple(){
    const t = peek();
    const ln = t ? t.line : 1;
    if(isTypeAhead()) return parseDecl(false);
    if(at('name', 'cout') || at('name', 'cerr')){
      next();
      const args = [];
      while(at('op', '<<')){
        next();
        args.push(parseExpr());
      }
      return {t:'cout', stream: t.v, args, line: ln};
    }
    if(at('name', 'cin')){
      next();
      const targets = [];
      while(at('op', '>>')){
        next();
        targets.push(parseUnary());
      }
      return {t:'cin', targets, line: ln};
    }
    if(at('name') && (toks[p+1] && (toks[p+1].v === '=' || ['+=','-=','*=','/='].includes(toks[p+1].v)))){
      const name = next().v;
      const op = next().v;
      if(at('op', '{')){
        next();
        const items = [];
        while(!at('op', '}')){
          items.push(parseExpr());
          if(at('op', ',')) next();
        }
        next();
        return {t:'cassign', name, op, e:{t:'clist', items}, line: ln};
      }
      return {t:'cassign', name, op, e: parseExpr(), line: ln};
    }
    if(at('name') && (toks[p+1] && (toks[p+1].v === '[' || toks[p+1].v === '.'))){
      const save = p;
      const e0 = cppPostfix();
      if(at('op', '=') || at('op', '+=') || at('op', '-=') || at('op', '*=') || at('op', '/=')){
        const op = next().v;
        return {t:'cassignIdx', target: e0, op, e: parseExpr(), line: ln};
      }
      p = save;
    }
    if(at('op', '++') || at('op', '--')){
      const op = next().v;
      const e = parseUnary();
      return {t:'cinc', pre:true, e, op, line: ln};
    }
    const save2 = p;
    const e = parseExpr();
    if(at('op', '++') || at('op', '--')){
      const op = next().v;
      return {t:'cinc', pre:false, e, op, line: ln};
    }
    if(at('op', '=') || at('op', '+=') || at('op', '-=') || at('op', '*=') || at('op', '/=')){
      // e 是表达式形式的目标
      const op = next().v;
      return {t:'cassignIdx', target: e, op, e: parseExpr(), line: ln};
    }
    p = save2;
    return {t:'cexpr', e: parseExpr(), line: ln};
  }

  function parseExpr(){ return cppOr(); }
  function cppOr(){
    let l = cppAnd();
    while(at('op', '||')){ next(); l = {t:'cor', l, r: cppAnd()}; }
    return l;
  }
  function cppAnd(){
    let l = cppNot();
    while(at('op', '&&')){ next(); l = {t:'cand', l, r: cppNot()}; }
    return l;
  }
  function cppNot(){
    if(at('op', '!')){ next(); return {t:'cnot', e: cppNot()}; }
    return cppCmp();
  }
  function cppCmp(){
    const l = cppAdd();
    if(at('op','==')||at('op','!=')||at('op','<')||at('op','>')||at('op','<=')||at('op','>=')){
      const op = next().v;
      return {t:'ccmp', op, l, r: cppAdd()};
    }
    return l;
  }
  function cppAdd(){
    let l = cppMul();
    while(at('op', '+') || at('op', '-')){
      const op = next().v;
      l = {t:'cbin', op, l, r: cppMul()};
    }
    return l;
  }
  function cppMul(){
    let l = cppUnary();
    while(at('op', '*') || at('op', '/') || at('op', '%')){
      const op = next().v;
      l = {t:'cbin', op, l, r: cppUnary()};
    }
    return l;
  }
  function cppUnary(){
    if(at('op', '-') || at('op', '+') || at('op', '!') || at('op', '++') || at('op', '--')){
      const op = next().v;
      return {t:'cunary', op, e: cppUnary()};
    }
    return cppPostfix();
  }
  function cppPostfix(){
    let e = cppAtom();
    for(;;){
      if(at('op', '(')){
        next();
        const args = [];
        while(!at('op', ')')){
          args.push(parseExpr());
          if(at('op', ',')) next();
        }
        next();
        e = {t:'ccall', fn:e, args};
        continue;
      }
      if(at('op', '[')){
        next();
        const idx = parseExpr();
        if(!at('op', ']')) err('缺少 "]"', peek());
        next();
        e = {t:'cindex', obj:e, idx};
        continue;
      }
      if(at('op', '.') || at('op', '->')){
        next();
        if(!at('name')) err('缺少成员名', peek());
        const name = next().v;
        e = {t:'cmeth', obj:e, name};
        continue;
      }
      if(at('op', '++') || at('op', '--')){
        const op = next().v;
        e = {t:'cpostinc', e, op};
        continue;
      }
      break;
    }
    return e;
  }
  function cppAtom(){
    const t = peek();
    if(!t) err('表达式意外结束', t);
    if(t.k === 'num'){
      next();
      let v = Number(t.v.replace(/[fFuUlL]+$/, ''));
      return {t:'cnum', v, line: t.line, col: t.col};
    }
    if(t.k === 'str'){ next(); return {t:'cstr', v:t.v}; }
    if(t.k === 'char'){ next(); return {t:'cnum', v:t.v.charCodeAt(0)}; }
    if(t.k === 'name'){
      if(t.v === 'endl'){ next(); return {t:'cstr', v:'\n'}; }
      if(t.v === 'true'){ next(); return {t:'cnum', v:true}; }
      if(t.v === 'false'){ next(); return {t:'cnum', v:false}; }
      if(t.v === 'std'){ // std::xxx
        next();
        if(!at('op', '::')) err('std 后缺少 "::"', t);
        next();
        if(!at('name')) err('缺少 std 成员名', t);
        const nm = next().v;
        if(nm === 'endl') return {t:'cstr', v:'\n'};
        if(nm === 'string' || nm === 'vector') return {t:'cstr', v:'<type>'};
        return {t:'gname-cpp', name:'std_' + nm, line: t.line, col: t.col};
      }
      if(['int','double','float','char','bool','void','string','long','short','auto','vector'].includes(t.v) && t.v !== 'string')
        err('类型 ' + t.v + ' 不能出现在表达式中', t);
      next();
      return {t:'cname', name:t.v, line: t.line, col: t.col};
    }
    if(t.k === 'op' && t.v === '('){
      next();
      if(isTypeAhead()) err('模拟器不支持: 强制类型转换', t);
      const e = parseExpr();
      if(!at('op', ')')) err('缺少 ")"', t);
      next();
      return e;
    }
    err('意外的记号 \'' + (t.v || t.k) + '\'', t);
  }

  /* 顶层 */
  const funcs = [];
  let usingStd = false;
  while(p < toks.length){
    if(at('op', ';')){ next(); continue; }
    if(at('name', 'using')){
      next();
      while(!at('op', ';') && p < toks.length) next();
      next();
      usingStd = true;
      continue;
    }
    if(at('name', 'struct') || at('name', 'class') || at('name', 'template') || at('name', 'namespace') || at('name', 'typedef') || at('name', 'enum'))
      err('模拟器不支持: ' + peek().v + ' (仅支持常用语法子集)', peek(), '<global>');
    if(!isTypeAhead()) err('无法解析顶层声明 (需要函数定义)', peek(), '<global>');
    CPPFN.name = '<global>';
    const ty = parseType();
    if(!at('name')) err('函数定义缺少名称', peek(), '<global>');
    const name = next().v;
    if(!at('op', '(')) err('缺少参数列表 "("', peek(), name);
    CPPFN.name = name;
    next();
    const params = [];
    while(!at('op', ')')){
      const pty = parseType();
      if(!at('name')) err('参数缺少名称', peek(), name);
      const pn = next().v;
      params.push({name: pn, ty: pty});
      if(at('op', ',')) next();
    }
    next();
    if(at('op', ';')){ next(); continue; } // 声明
    const body = parseBlock(name);
    funcs.push({name, ty, params, body, line: toks[p-1] ? toks[p-1].line : 1});
    CPPFN.name = '<global>';
  }
  /* 编译期未声明符号检查 (模拟 g++ 语义) */
  const CPP_BUILTINS = new Set(['cout','cin','cerr','endl','std','string','vector','true','false',
    'to_string','stoi','stod','sqrt','pow','abs','fabs','floor','ceil','sin','cos','tan','log','exp',
    'max','min','rand','srand','strlen','getline','size_t','nullptr','NULL','npos','move','swap']);
  function cppCheckExpr(e, declared){
    if(!e || typeof e !== 'object') return;
    switch(e.t){
      case 'cname':
        if(!declared.has(e.name)) err("'" + e.name + "' was not declared in this scope", e, CPPFN.name);
        return;
      case 'gname-cpp': return;
      case 'ccall': cppCheckExpr(e.fn, declared); (e.args || []).forEach(a => cppCheckExpr(a, declared)); return;
      case 'cindex': cppCheckExpr(e.obj, declared); cppCheckExpr(e.idx, declared); return;
      case 'cmeth': cppCheckExpr(e.obj, declared); return;
      case 'cunary': cppCheckExpr(e.e, declared); return;
      case 'cor': case 'cand': case 'cbin': case 'ccmp': cppCheckExpr(e.l, declared); cppCheckExpr(e.r, declared); return;
      case 'cnot': cppCheckExpr(e.e, declared); return;
      case 'clist': (e.items || []).forEach(x => cppCheckExpr(x, declared)); return;
      case 'cvecn': cppCheckExpr(e.n, declared); return;
    }
  }
  function cppCheckStmt(st, declared){
    switch(st.t){
      case 'cdecl': (st.decls || []).forEach(d => { if(d.e) cppCheckExpr(d.e, declared); declared.add(d.name); }); return;
      case 'cassign': cppCheckExpr(st.e, declared); if(!declared.has(st.name)) err("'" + st.name + "' was not declared in this scope", st, CPPFN.name); return;
      case 'cassignIdx': cppCheckExpr(st.target, declared); cppCheckExpr(st.e, declared); return;
      case 'cinc': cppCheckExpr(st.e, declared); return;
      case 'cout': (st.args || []).forEach(a => cppCheckExpr(a, declared)); return;
      case 'cin': (st.targets || []).forEach(t2 => { if(t2.t === 'cname' && !declared.has(t2.name)) err("'" + t2.name + "' was not declared in this scope", t2, CPPFN.name); }); return;
      case 'cif': {
        cppCheckExpr(st.cond, declared);
        const d2 = new Set(declared);
        cppCheckBlock(st.body, d2);
        if(st.orelse) cppCheckBlock(st.orelse, d2);
        return;
      }
      case 'cwhile': {
        cppCheckExpr(st.cond, declared);
        const d2 = new Set(declared);
        cppCheckBlock(st.body, d2);
        return;
      }
      case 'cfor': {
        const d2 = new Set(declared);
        if(st.init) cppCheckStmt(st.init, d2);
        if(st.cond) cppCheckExpr(st.cond, d2);
        if(st.post) cppCheckStmt(st.post, d2);
        cppCheckBlock(st.body, d2);
        return;
      }
      case 'crange': {
        cppCheckExpr(st.iter, declared);
        const d2 = new Set(declared);
        d2.add(st.vname);
        cppCheckBlock(st.body, d2);
        return;
      }
      case 'cret': if(st.e) cppCheckExpr(st.e, declared); return;
      case 'cexpr': cppCheckExpr(st.e, declared); return;
    }
  }
  function cppCheckBlock(body, declared){ (body || []).forEach(s => cppCheckStmt(s, declared)); }
  for(const f of funcs){
    CPPFN.name = f.name;
    const declared = new Set([...CPP_BUILTINS, ...funcs.map(x => x.name)]);
    for(const pm of f.params) declared.add(pm.name);
    cppCheckBlock(f.body, declared);
  }
  CPPFN.name = '<global>';

  if(!funcs.some(f => f.name === 'main'))
    throw {__cpperr:{msg:'未找到 int main() 入口函数', line: 1, col: 1, func: '<global>'}};
  return {funcs, usingStd, includes: pre.includes};
}
