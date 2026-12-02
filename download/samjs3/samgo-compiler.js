// ═══════════════════════════════════════════════════════════════
// SamGo Compiler — Go subset → x86-64 Windows PE (.exe)
// 自研编译器，从零实现，不依赖 Go 工具链
// ═══════════════════════════════════════════════════════════════

function SamGoCompiler() {
  this.lines = [];
  this.pos = 0;
  this.output = [];
  this.dataSection = [];
  this.dataOffset = 0;
  this.stringPool = {};
  this.stringCount = 0;
  this.funcTable = {};
  this.varOffsets = {};
  this.stackSize = 0;
}

// ── Tokenizer ──
SamGoCompiler.prototype.tokenize = function(src) {
  var tokens = [];
  var i = 0;
  var line = 1;
  while (i < src.length) {
    var c = src[i];
    // Skip whitespace
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '\n') { line++; i++; continue; }
    if (c === '\r') { i++; continue; }
    // Comments
    if (c === '/' && src[i+1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i+1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i+1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    // String literal
    if (c === '"') {
      var str = '';
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '\\') {
          var n = src[i+1];
          if (n === 'n') str += '\n';
          else if (n === 't') str += '\t';
          else if (n === 'r') str += '\r';
          else if (n === '\\') str += '\\';
          else if (n === '"') str += '"';
          else if (n === '0') str += '\0';
          else str += n;
          i += 2;
        } else {
          str += src[i];
          i++;
        }
      }
      i++;
      tokens.push({ type: 'string', value: str, line: line });
      continue;
    }
    // Raw string
    if (c === '`') {
      var raw = '';
      i++;
      while (i < src.length && src[i] !== '`') {
        if (src[i] === '\n') line++;
        raw += src[i];
        i++;
      }
      i++;
      tokens.push({ type: 'string', value: raw, line: line });
      continue;
    }
    // Number
    if (c >= '0' && c <= '9') {
      var num = '';
      while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.' || src[i] === 'x' || src[i] === 'X')) {
        num += src[i];
        i++;
      }
      tokens.push({ type: 'number', value: num, line: line });
      continue;
    }
    // Identifier / keyword
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
      var id = '';
      while (i < src.length && ((src[i] >= 'a' && src[i] <= 'z') || (src[i] >= 'A' && src[i] <= 'Z') || (src[i] >= '0' && src[i] <= '9') || src[i] === '_')) {
        id += src[i];
        i++;
      }
      var keywords = ['package','import','func','var','const','if','else','for','return','range','break','continue','type','struct','fmt','println','printf','print','len','append','make','true','false','nil','string','int','int64','float64','bool','byte','error','interface','map','chan','go','defer','switch','case','default','fallthrough'];
      if (keywords.indexOf(id) !== -1) {
        tokens.push({ type: 'keyword', value: id, line: line });
      } else {
        tokens.push({ type: 'ident', value: id, line: line });
      }
      continue;
    }
    // Operators
    if (c === '=' && src[i+1] === '=') { tokens.push({type:'op',value:'==',line:line}); i+=2; continue; }
    if (c === '!' && src[i+1] === '=') { tokens.push({type:'op',value:'!=',line:line}); i+=2; continue; }
    if (c === '<' && src[i+1] === '=') { tokens.push({type:'op',value:'<=',line:line}); i+=2; continue; }
    if (c === '>' && src[i+1] === '=') { tokens.push({type:'op',value:'>=',line:line}); i+=2; continue; }
    if (c === '&' && src[i+1] === '&') { tokens.push({type:'op',value:'&&',line:line}); i+=2; continue; }
    if (c === '|' && src[i+1] === '|') { tokens.push({type:'op',value:'||',line:line}); i+=2; continue; }
    if (c === '+' && src[i+1] === '+') { tokens.push({type:'op',value:'++',line:line}); i+=2; continue; }
    if (c === '-' && src[i+1] === '-') { tokens.push({type:'op',value:'--',line:line}); i+=2; continue; }
    if (c === ':' && src[i+1] === '=') { tokens.push({type:'op',value:':=',line:line}); i+=2; continue; }
    if (c === '+' && src[i+1] === '=') { tokens.push({type:'op',value:'+=',line:line}); i+=2; continue; }
    if (c === '-' && src[i+1] === '=') { tokens.push({type:'op',value:'-=',line:line}); i+=2; continue; }
    if (c === '<' && src[i+1] === '-') { tokens.push({type:'op',value:'<-',line:line}); i+=2; continue; }
    if (c === '=' || c === '+' || c === '-' || c === '*' || c === '/' || c === '%' ||
        c === '<' || c === '>' || c === '!' || c === '&' || c === '|' || c === '^' ||
        c === '(' || c === ')' || c === '{' || c === '}' || c === '[' || c === ']' ||
        c === ',' || c === ';' || c === '.' || c === ':' || c === '{' || c === '}') {
      tokens.push({ type: 'op', value: c, line: line });
      i++;
      continue;
    }
    // Unknown char, skip
    i++;
  }
  return tokens;
};

// ── Parser ──
SamGoCompiler.prototype.parse = function(tokens) {
  var p = { tokens: tokens, pos: 0, ast: { funcs: {}, vars: [], imports: [], package: '' } };
  
  p.peek = function() { return this.tokens[this.pos] || null; };
  p.next = function() { return this.tokens[this.pos++] || null; };
  p.expect = function(type, value) {
    var t = this.next();
    if (!t) throw new Error('Expected ' + type + ' but got EOF');
    if (t.type !== type || (value && t.value !== value))
      throw new Error('Expected ' + type + ' "' + value + '" but got ' + t.type + ' "' + t.value + '" at line ' + t.line);
    return t;
  };
  p.accept = function(type, value) {
    var t = this.peek();
    if (t && t.type === type && (!value || t.value === value)) { this.pos++; return t; }
    return null;
  };
  
  // package declaration
  if (p.peek() && p.peek().value === 'package') {
    p.next();
    var pkgName = p.expect('ident').value;
    p.ast.package = pkgName;
  }
  
  // Skip imports
  while (p.peek() && p.peek().value === 'import') {
    p.next();
    if (p.accept('op', '(')) {
      while (!p.accept('op', ')')) {
        var imp = p.next();
        if (imp) p.ast.imports.push(imp.value);
      }
    } else {
      var imp2 = p.next();
      if (imp2) p.ast.imports.push(imp2.value);
    }
  }
  
  // Parse top-level declarations
  while (p.peek()) {
    var t = p.peek();
    if (t.value === 'func') {
      this.parseFunc(p);
    } else if (t.value === 'var' || t.value === 'const') {
      p.next(); // skip var/const
      var vname = p.expect('ident').value;
      // skip type
      if (p.peek() && p.peek().type !== 'op') p.next();
      if (p.accept('op', '=')) {
        var val = this.parseExpr(p);
        p.ast.vars.push({ name: vname, value: val });
      }
      p.accept('op', ';');
    } else {
      p.next(); // skip unknown
    }
  }
  
  return p.ast;
};

SamGoCompiler.prototype.parseFunc = function(p) {
  p.expect('keyword', 'func');
  var name = p.expect('ident').value;
  p.expect('op', '(');
  var params = [];
  while (!p.accept('op', ')')) {
    var pname = p.expect('ident').value;
    // skip type
    while (p.peek() && p.peek().value !== ',' && p.peek().value !== ')') p.next();
    params.push(pname);
    p.accept('op', ',');
  }
  // skip return type
  while (p.peek() && p.peek().value !== '{' && p.peek().value !== ';') p.next();
  p.expect('op', '{');
  var body = [];
  while (!p.accept('op', '}')) {
    body.push(this.parseStmt(p));
  }
  p.ast.funcs[name] = { params: params, body: body };
};

SamGoCompiler.prototype.parseStmt = function(p) {
  var t = p.peek();
  if (!t) return { type: 'empty' };
  
  if (t.value === 'if') return this.parseIf(p);
  if (t.value === 'for') return this.parseFor(p);
  if (t.value === 'return') {
    p.next();
    var val = null;
    if (p.peek() && p.peek().value !== ';' && p.peek().value !== '}') {
      val = this.parseExpr(p);
    }
    p.accept('op', ';');
    return { type: 'return', value: val };
  }
  if (t.value === 'break') { p.next(); p.accept('op', ';'); return { type: 'break' }; }
  if (t.value === 'continue') { p.next(); p.accept('op', ';'); return { type: 'continue' }; }
  if (t.value === 'var' || t.value === ':=') {
    p.next();
    var name = p.expect('ident').value;
    // skip type
    while (p.peek() && p.peek().value !== '=' && p.peek().value !== ':=' && p.peek().value !== ';' && p.peek().type !== 'op') p.next();
    // Accept either = or :=
    if (p.peek() && p.peek().value === ':=') {
      p.next();
    } else {
      p.expect('op', '=');
    }
    var val2 = this.parseExpr(p);
    p.accept('op', ';');
    return { type: 'decl', name: name, value: val2 };
  }
  
  // Expression statement
  var expr = this.parseExpr(p);
  p.accept('op', ';');
  return { type: 'expr', expr: expr };
};

SamGoCompiler.prototype.parseIf = function(p) {
  p.expect('keyword', 'if');
  var cond = this.parseExpr(p);
  // skip init statement if present (if x := ...; cond)
  if (p.accept('op', ';')) {
    cond = this.parseExpr(p);
  }
  p.expect('op', '{');
  var then = [];
  while (!p.accept('op', '}')) then.push(this.parseStmt(p));
  var els = null;
  if (p.peek() && p.peek().value === 'else') {
    p.next();
    if (p.peek().value === 'if') {
      var els = [this.parseIf(p)];
    } else {
      p.expect('op', '{');
      var els = [];
      while (!p.accept('op', '}')) els.push(this.parseStmt(p));
    }
  }
  return { type: 'if', cond: cond, then: then, else: els };
};

SamGoCompiler.prototype.parseFor = function(p) {
  p.expect('keyword', 'for');
  // for ; cond; post {
  // for cond {
  // for i := 0; i < n; i++ {
  var init = null, cond = null, post = null;
  if (!p.accept('op', '{')) {
    if (p.peek() && p.peek().value !== ';') {
      // Could be init or cond
      if (p.peek().value === 'var' || p.peek().value === ':=' || (p.peek().type === 'ident' && p.peek().value !== 'range')) {
        // init statement
        if (p.peek().value === 'var') { p.next(); }
        var vname = p.expect('ident').value;
        // skip type
        while (p.peek() && p.peek().value !== '=' && p.peek().value !== ':=' && p.peek().value !== ';') p.next();
        // Accept either = or :=
        if (p.peek() && p.peek().value === ':=') {
          p.next(); // consume :=
        } else {
          p.expect('op', '=');
        }
        var vval = this.parseExpr(p);
        init = { type: 'decl', name: vname, value: vval };
      } else if (p.peek().value === 'range') {
        // for x := range expr
        p.next();
        var rangeExpr = this.parseExpr(p);
        p.expect('op', '{');
        var body = [];
        while (!p.accept('op', '}')) body.push(this.parseStmt(p));
        return { type: 'forRange', var: vname, range: rangeExpr, body: body };
      } else {
        cond = this.parseExpr(p);
      }
    }
    if (p.accept('op', ';')) {
      if (p.peek() && p.peek().value !== ';') {
        cond = this.parseExpr(p);
      }
      p.accept('op', ';');
      if (p.peek() && p.peek().value !== '{') {
        post = this.parseExpr(p);
      }
    }
  }
  p.expect('op', '{');
  var body2 = [];
  while (!p.accept('op', '}')) body2.push(this.parseStmt(p));
  return { type: 'for', init: init, cond: cond, post: post, body: body2 };
};

SamGoCompiler.prototype.parseExpr = function(p) {
  return this.parseOrExpr(p);
};

SamGoCompiler.prototype.parseOrExpr = function(p) {
  var left = this.parseAndExpr(p);
  while (p.peek() && p.peek().value === '||') {
    p.next();
    var right = this.parseAndExpr(p);
    left = { type: 'binop', op: '||', left: left, right: right };
  }
  return left;
};

SamGoCompiler.prototype.parseAndExpr = function(p) {
  var left = this.parseCmpExpr(p);
  while (p.peek() && p.peek().value === '&&') {
    p.next();
    var right = this.parseCmpExpr(p);
    left = { type: 'binop', op: '&&', left: left, right: right };
  }
  return left;
};

SamGoCompiler.prototype.parseCmpExpr = function(p) {
  var left = this.parseAddExpr(p);
  while (p.peek() && ['==','!=','<','>','<=','>='].indexOf(p.peek().value) !== -1) {
    var op = p.next().value;
    var right = this.parseAddExpr(p);
    left = { type: 'binop', op: op, left: left, right: right };
  }
  return left;
};

SamGoCompiler.prototype.parseAddExpr = function(p) {
  var left = this.parseMulExpr(p);
  while (p.peek() && (p.peek().value === '+' || p.peek().value === '-')) {
    var op = p.next().value;
    var right = this.parseMulExpr(p);
    left = { type: 'binop', op: op, left: left, right: right };
  }
  return left;
};

SamGoCompiler.prototype.parseMulExpr = function(p) {
  var left = this.parseUnary(p);
  while (p.peek() && (p.peek().value === '*' || p.peek().value === '/' || p.peek().value === '%')) {
    var op = p.next().value;
    var right = this.parseUnary(p);
    left = { type: 'binop', op: op, left: left, right: right };
  }
  return left;
};

SamGoCompiler.prototype.parseUnary = function(p) {
  if (p.peek() && (p.peek().value === '-' || p.peek().value === '!')) {
    var op = p.next().value;
    var operand = this.parseUnary(p);
    return { type: 'unop', op: op, operand: operand };
  }
  return this.parsePrimary(p);
};

SamGoCompiler.prototype.parsePrimary = function(p) {
  var t = p.peek();
  if (!t) throw new Error('Unexpected EOF in expression');
  
  // Number
  if (t.type === 'number') {
    p.next();
    return { type: 'number', value: parseFloat(t.value) };
  }
  // String
  if (t.type === 'string') {
    p.next();
    return { type: 'string', value: t.value };
  }
  // true/false/nil
  if (t.value === 'true') { p.next(); return { type: 'bool', value: true }; }
  if (t.value === 'false') { p.next(); return { type: 'bool', value: false }; }
  if (t.value === 'nil') { p.next(); return { type: 'nil' }; }
  
  // Identifier or function call
  if (t.type === 'ident' || t.type === 'keyword') {
    p.next();
    // Function call
    if (p.peek() && p.peek().value === '(') {
      p.next();
      var args = [];
      while (!p.accept('op', ')')) {
        args.push(this.parseExpr(p));
        p.accept('op', ',');
      }
      return { type: 'call', name: t.value, args: args, line: t.line };
    }
    // Member access: fmt.Println etc
    if (p.peek() && p.peek().value === '.') {
      p.next();
      var member = p.next();
      // Could be call: fmt.Println(...)
      if (p.peek() && p.peek().value === '(') {
        p.next();
        var args2 = [];
        while (!p.accept('op', ')')) {
          args2.push(this.parseExpr(p));
          p.accept('op', ',');
        }
        return { type: 'call', name: t.value + '.' + member.value, args: args2, line: t.line };
      }
      return { type: 'member', obj: t.value, member: member.value };
    }
    // Assignment: x = expr, x := expr, x += expr
    if (p.peek() && (p.peek().value === '=' || p.peek().value === ':=' || p.peek().value === '+=' || p.peek().value === '-=' || p.peek().value === '++' || p.peek().value === '--')) {
      var aop = p.next().value;
      if (aop === '++' || aop === '--') {
        return { type: 'assign', name: t.value, op: aop, value: null };
      }
      var aval = this.parseExpr(p);
      return { type: 'assign', name: t.value, op: aop, value: aval };
    }
    return { type: 'var', name: t.value };
  }
  
  // Parenthesized expression
  if (t.value === '(') {
    p.next();
    var expr = this.parseExpr(p);
    p.expect('op', ')');
    return expr;
  }
  
  throw new Error('Unexpected token: ' + t.type + ' "' + t.value + '" at line ' + t.line);
};

// ── PE/EXE Generator (x86-64 Windows) ──
// Generates a minimal valid Windows PE executable
SamGoCompiler.prototype.generatePE = function(ast) {
  // We generate x86-64 machine code that:
  // 1. Calls GetStdHandle(-11) for stdout
  // 2. Calls WriteFile for each fmt.Println
  // 3. Calls ExitProcess

  // Collect all string constants
  var strings = [];
  var stringMap = {};
  
  function addString(s) {
    if (stringMap[s] !== undefined) return stringMap[s];
    var id = strings.length;
    strings.push(s);
    stringMap[s] = id;
    return id;
  }
  
  // Walk the AST to find all fmt.Println/Printf calls and build code
  var code = []; // Array of {type: 'print', strId: N} or {type: 'printNum', ...}
  var mainFunc = ast.funcs['main'];
  if (!mainFunc) throw new Error('No main function found');
  
  this.collectPrintStatements(mainFunc.body, strings, stringMap, addString, code, ast);
  
  // Build the PE binary
  return this.buildPE(strings, code);
};



// Build a minimal Windows PE executable
SamGoCompiler.prototype.buildPE = function(strings, code) {
  // ── Build .data section (string constants) ──
  var dataBytes = [];
  var stringOffsets = [];
  for (var i = 0; i < strings.length; i++) {
    stringOffsets.push(dataBytes.length);
    var encoded = new TextEncoder().encode(strings[i]);
    for (var j = 0; j < encoded.length; j++) dataBytes.push(encoded[j]);
  }
  // Number conversion buffer (20 bytes for decimal representation)
  var numBufOffset = dataBytes.length;
  for (var k = 0; k < 32; k++) dataBytes.push(0);

  // ── Build .text section (x86-64 machine code) ──
  // We use a simple approach:
  // - Call kernel32!GetStdHandle(-11) to get stdout handle
  // - For each print statement, call kernel32!WriteFile
  // - Call kernel32!ExitProcess(0)
  //
  // PE structure:
  // [DOS Header] [PE Header] [Section Headers] [.text] [.data] [.rdata (IAT)]
  
  var textBytes = this.generateX86Code(code, strings, stringOffsets, numBufOffset);
  
  // ── Build Import Address Table (.rdata) ──
  // We need: kernel32.dll!GetStdHandle, kernel32!WriteFile, kernel32!ExitProcess
  // IAT layout:
  //   IAT[0] = GetStdHandle  (RVA)
  //   IAT[1] = WriteFile
  //   IAT[2] = ExitProcess
  //   IAT[3] = 0 (terminator)
  //   Hint/Name entries:
  //   [0, "GetStdHandle\0"] (aligned to 2)
  //   [0, "WriteFile\0"]
  //   [0, "ExitProcess\0"]
  //   "kernel32.dll\0"
  
  var funcNames = ['GetStdHandle', 'WriteFile', 'ExitProcess'];
  var rdataBytes = [];
  // IAT (8 bytes per entry, 4 entries = 32 bytes)
  var iatOffset = 0; // within rdata
  for (var n = 0; n < 4; n++) { // 3 funcs + null terminator
    rdataBytes.push(0, 0, 0, 0, 0, 0, 0, 0); // will be filled with RVA at runtime
  }
  // Hint/Name table entries
  var hintNameOffsets = [];
  for (var n2 = 0; n2 < funcNames.length; n2++) {
    hintNameOffsets.push(rdataBytes.length);
    rdataBytes.push(0, 0); // hint = 0
    for (var c = 0; c < funcNames[n2].length; c++) rdataBytes.push(funcNames[n2].charCodeAt(c));
    rdataBytes.push(0); // null terminator
    if (rdataBytes.length % 2 !== 0) rdataBytes.push(0); // align to 2
  }
  // DLL name
  var dllNameOffset = rdataBytes.length;
  var dllName = 'kernel32.dll';
  for (var d = 0; d < dllName.length; d++) rdataBytes.push(dllName.charCodeAt(d));
  rdataBytes.push(0);
  if (rdataBytes.length % 2 !== 0) rdataBytes.push(0);
  
  // ── PE Layout ──
  var SECTION_ALIGNMENT = 0x1000; // 4096
  var FILE_ALIGNMENT = 0x200; // 512
  var IMAGE_BASE = 0x00400000;
  
  // Section RVAs
  var textRVA = SECTION_ALIGNMENT;
  var rdataRVA = textRVA + Math.ceil(textBytes.length / SECTION_ALIGNMENT) * SECTION_ALIGNMENT;
  var dataRVA = rdataRVA + Math.ceil(rdataBytes.length / SECTION_ALIGNMENT) * SECTION_ALIGNMENT;
  
  // File offsets
  // DOS header (64 bytes) + PE sig (4) + COFF header (20) + Optional header (0xF0=240) + 3 section headers (120)
  // = 64 + 4 + 20 + 240 + 120 = 448 = 0x1C0, aligned to 0x200
  var headersSize = 0x40 + 4 + 20 + 0xF0 + 3 * 40; // = 448
  headersSize = Math.ceil(headersSize / FILE_ALIGNMENT) * FILE_ALIGNMENT; // = 0x200
  var textFileOff = headersSize;
  var rdataFileOff = textFileOff + Math.ceil(textBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  var dataFileOff = rdataFileOff + Math.ceil(rdataBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  var totalSize = dataFileOff + Math.ceil(dataBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  
  // Build the PE file
  var pe = new Uint8Array(totalSize);
  var dv = new DataView(pe.buffer);
  
  // ── DOS Header ──
  // MZ signature
  pe[0] = 0x4D; pe[1] = 0x5A; // 'MZ'
  dv.setUint32(60, 0x40, true); // e_lfanew → PE header at offset 0x40
  
  // ── PE Header ──
  var off = 0x40; // PE header right after minimal DOS header
  // PE signature
  dv.setUint32(off, 0x00004550, true); off += 4; // 'PE\0\0'
  // COFF header (20 bytes)
  dv.setUint16(off, 0x8664, true); off += 2; // Machine = AMD64
  dv.setUint16(off, 3, true); off += 2; // NumberOfSections = 3
  dv.setUint32(off, 0, true); off += 4; // TimeDateStamp
  dv.setUint32(off, 0, true); off += 4; // PointerToSymbolTable
  dv.setUint32(off, 0, true); off += 4; // NumberOfSymbols
  dv.setUint16(off, 0xF0, true); off += 2; // SizeOfOptionalHeader
  dv.setUint16(off, 0x0022, true); off += 2; // Characteristics (EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE)
  
  // Optional Header (PE32+, 240 bytes)
  dv.setUint16(off, 0x020B, true); off += 2; // Magic = PE32+
  pe[off] = 14; off += 1; // MajorLinkerVersion
  pe[off] = 0; off += 1; // MinorLinkerVersion
  dv.setUint32(off, textBytes.length, true); off += 4; // SizeOfCode
  dv.setUint32(off, rdataBytes.length, true); off += 4; // SizeOfInitializedData
  dv.setUint32(off, 0, true); off += 4; // SizeOfUninitializedData
  dv.setUint32(off, textRVA, true); off += 4; // AddressOfEntryPoint
  dv.setUint32(off, textRVA, true); off += 4; // BaseOfCode
  dv.setUint32(off, rdataRVA, true); off += 4; // BaseOfData
  
  // Windows-specific fields
  dv.setUint32(off, IMAGE_BASE & 0xFFFFFFFF, true); off += 4; // ImageBase (low)
  dv.setUint32(off, (IMAGE_BASE >> 32) & 0xFFFFFFFF, true); off += 4; // ImageBase (high)
  dv.setUint32(off, SECTION_ALIGNMENT, true); off += 4; // SectionAlignment
  dv.setUint32(off, FILE_ALIGNMENT, true); off += 4; // FileAlignment
  dv.setUint16(off, 6, true); off += 2; // MajorOperatingSystemVersion
  dv.setUint16(off, 0, true); off += 2; // MinorOperatingSystemVersion
  dv.setUint16(off, 0, true); off += 2; // MajorImageVersion
  dv.setUint16(off, 0, true); off += 2; // MinorImageVersion
  dv.setUint16(off, 6, true); off += 2; // MajorSubsystemVersion
  dv.setUint16(off, 0, true); off += 2; // MinorSubsystemVersion
  dv.setUint32(off, 0, true); off += 4; // Win32VersionValue
  dv.setUint32(off, totalSize, true); off += 4; // SizeOfImage
  dv.setUint32(off, headersSize, true); off += 4; // SizeOfHeaders
  dv.setUint32(off, 0, true); off += 4; // CheckSum
  dv.setUint16(off, 3, true); off += 2; // Subsystem = CONSOLE
  dv.setUint16(off, 0, true); off += 2; // DllCharacteristics
  dv.setUint32(off, 0x100000, true); off += 4; // SizeOfStackReserve (1MB)
  dv.setUint32(off, 0x1000, true); off += 4; // SizeOfStackCommit
  dv.setUint32(off, 0x100000, true); off += 4; // SizeOfHeapReserve
  dv.setUint32(off, 0x1000, true); off += 4; // SizeOfHeapCommit
  dv.setUint32(off, 0, true); off += 4; // LoaderFlags
  dv.setUint32(off, 16, true); off += 4; // NumberOfRvaAndSizes
  
  // Data directories (16 entries, 8 bytes each)
  // [0] = Export (0)
  // [1] = Import (RVA of import directory)
  var importDirRVA = rdataRVA; // import descriptors at start of rdata
  // We'll build import descriptors after IAT
  // Actually, let's restructure: put import descriptors first in rdata
  
  // Let's rebuild rdata with proper import directory
  // Import Directory:
  //   OriginalFirstThunk (RVA to ILT) = rdataRVA + iltOffset
  //   TimeDateStamp = 0
  //   ForwarderChain = 0
  //   Name (RVA to DLL name) = rdataRVA + dllNameOffset
  //   FirstThunk (RVA to IAT) = rdataRVA + iatOffset
  //   Null terminator (20 bytes of zeros)
  
  // We need to reorganize. Let's put import dir at start of rdata.
  // Layout:
  //   [Import Descriptor: 20 bytes] [Null: 20 bytes] [ILT: 32 bytes] [IAT: 32 bytes] [Hint/Names] [DLL name]
  
  var impDirOffset = 0; // within rdata
  var iltOffset = 40; // import descriptor (20) + null (20) = 40
  var iatOffset2 = iltOffset + 32; // ILT (4 entries × 8 bytes) = 32
  var hintNameStart = iatOffset2 + 32; // IAT (4 entries × 8 bytes) = 32
  
  // Rebuild rdata
  var rdataBytes = [];
  // Import descriptor (20 bytes) — will fill RVAs later
  for (var x = 0; x < 20; x++) rdataBytes.push(0);
  // Null terminator (20 bytes)
  for (var x2 = 0; x2 < 20; x2++) rdataBytes.push(0);
  // ILT (4 entries × 8 bytes = 32 bytes) — will fill with hint/name RVAs
  for (var x3 = 0; x3 < 32; x3++) rdataBytes.push(0);
  // IAT (4 entries × 8 bytes = 32 bytes)
  for (var x4 = 0; x4 < 32; x4++) rdataBytes.push(0);
  // Hint/Name entries
  var hintNameOffsets2 = [];
  for (var n3 = 0; n3 < funcNames.length; n3++) {
    hintNameOffsets2.push(rdataBytes.length);
    rdataBytes.push(0, 0); // hint
    for (var c2 = 0; c2 < funcNames[n3].length; c2++) rdataBytes.push(funcNames[n3].charCodeAt(c2));
    rdataBytes.push(0);
    if (rdataBytes.length % 2 !== 0) rdataBytes.push(0);
  }
  // DLL name
  var dllNameOffset2 = rdataBytes.length;
  var dllName2 = 'kernel32.dll';
  for (var d2 = 0; d2 < dllName2.length; d2++) rdataBytes.push(dllName2.charCodeAt(d2));
  rdataBytes.push(0);
  if (rdataBytes.length % 2 !== 0) rdataBytes.push(0);
  
  // Now fill in import descriptor
  // OriginalFirstThunk → ILT RVA
  var dv2 = { buf: rdataBytes, setUint32: function(off, val, le) {
    this.buf[off] = val & 0xFF; this.buf[off+1] = (val>>8)&0xFF; this.buf[off+2] = (val>>16)&0xFF; this.buf[off+3] = (val>>24)&0xFF;
  }};
  dv2.setUint32(0, rdataRVA + iltOffset, true); // OriginalFirstThunk
  dv2.setUint32(12, rdataRVA + dllNameOffset2, true); // Name RVA
  dv2.setUint32(16, rdataRVA + iatOffset2, true); // FirstThunk (IAT)
  
  // Fill ILT and IAT with hint/name RVAs
  for (var n4 = 0; n4 < funcNames.length; n4++) {
    var iltEntryOff = iltOffset + n4 * 8;
    var iatEntryOff = iatOffset2 + n4 * 8;
    var hnRVA = rdataRVA + hintNameOffsets2[n4];
    dv2.setUint32(iltEntryOff, hnRVA, true);
    dv2.setUint32(iatEntryOff, hnRVA, true);
  }
  // Null terminators for ILT and IAT (entry [3] already zero)
  
  // Recalculate rdata file offset
  var rdataFileOff = textFileOff + Math.ceil(textBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  var dataFileOff = rdataFileOff + Math.ceil(rdataBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  var totalSize = dataFileOff + Math.ceil(dataBytes.length / FILE_ALIGNMENT) * FILE_ALIGNMENT;
  
  // Rebuild pe array with correct size
  var pe = new Uint8Array(totalSize);
  var dv = new DataView(pe.buffer);
  
  // ── DOS Header ──
  pe[0] = 0x4D; pe[1] = 0x5A;
  dv.setUint32(60, 0x40, true); // e_lfanew
  
  var off = 0x40;
  dv.setUint32(off, 0x00004550, true); off += 4;
  dv.setUint16(off, 0x8664, true); off += 2;
  dv.setUint16(off, 3, true); off += 2;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint16(off, 0xF0, true); off += 2;
  dv.setUint16(off, 0x0022, true); off += 2;
  
  dv.setUint16(off, 0x020B, true); off += 2;
  pe[off] = 14; off += 1;
  pe[off] = 0; off += 1;
  dv.setUint32(off, textBytes.length, true); off += 4;
  dv.setUint32(off, rdataBytes.length + dataBytes.length, true); off += 4;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint32(off, textRVA, true); off += 4;
  dv.setUint32(off, textRVA, true); off += 4;
  dv.setUint32(off, rdataRVA, true); off += 4;
  
  dv.setUint32(off, IMAGE_BASE & 0xFFFFFFFF, true); off += 4;
  dv.setUint32(off, (IMAGE_BASE >> 32) & 0xFFFFFFFF, true); off += 4;
  dv.setUint32(off, SECTION_ALIGNMENT, true); off += 4;
  dv.setUint32(off, FILE_ALIGNMENT, true); off += 4;
  dv.setUint16(off, 6, true); off += 2;
  dv.setUint16(off, 0, true); off += 2;
  dv.setUint16(off, 0, true); off += 2;
  dv.setUint16(off, 0, true); off += 2;
  dv.setUint16(off, 6, true); off += 2;
  dv.setUint16(off, 0, true); off += 2;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint32(off, totalSize, true); off += 4;
  dv.setUint32(off, headersSize, true); off += 4;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint16(off, 3, true); off += 2;
  dv.setUint16(off, 0, true); off += 2;
  dv.setUint32(off, 0x100000, true); off += 4;
  dv.setUint32(off, 0x1000, true); off += 4;
  dv.setUint32(off, 0x100000, true); off += 4;
  dv.setUint32(off, 0x1000, true); off += 4;
  dv.setUint32(off, 0, true); off += 4;
  dv.setUint32(off, 16, true); off += 4;
  
  // Data directories
  for (var dd = 0; dd < 16; dd++) {
    if (dd === 1) { // Import directory
      dv.setUint32(off, rdataRVA, true); off += 4; // RVA
      dv.setUint32(off, 40, true); off += 4; // Size (import descriptor + null)
    } else {
      dv.setUint32(off, 0, true); off += 4;
      dv.setUint32(off, 0, true); off += 4;
    }
  }
  
  // ── Section Headers ──
  // .text
  this.writeSectionHeader(dv, off, '.text', textBytes.length, textRVA, textFileOff, 0x60000020);
  off += 40;
  // .rdata
  this.writeSectionHeader(dv, off, '.rdata', rdataBytes.length, rdataRVA, rdataFileOff, 0x40000040);
  off += 40;
  // .data
  this.writeSectionHeader(dv, off, '.data', dataBytes.length, dataRVA, dataFileOff, 0xC0000040);
  off += 40;
  
  // ── Write section data ──
  // .text
  for (var t2 = 0; t2 < textBytes.length; t2++) pe[textFileOff + t2] = textBytes[t2];
  // .rdata
  for (var r2 = 0; r2 < rdataBytes.length; r2++) pe[rdataFileOff + r2] = rdataBytes[r2];
  // .data
  for (var d3 = 0; d3 < dataBytes.length; d3++) pe[dataFileOff + d3] = dataBytes[d3];
  
  // Update import directory RVA in data directories
  // Already set above
  
  // Patch IAT addresses in code: the code uses call [IAT entry]
  // IAT entries are at IMAGE_BASE + rdataRVA + iatOffset2 + N*8
  var iatRVA0 = rdataRVA + iatOffset2;
  var iatVA0 = IMAGE_BASE + iatRVA0;
  
  // Patch the code's IAT references
  this.patchIATReferences(textBytes, iatVA0, textRVA, IMAGE_BASE);
  // Re-write patched text
  for (var t3 = 0; t3 < textBytes.length; t3++) pe[textFileOff + t3] = textBytes[t3];
  
  return pe;
};

SamGoCompiler.prototype.writeSectionHeader = function(dv, off, name, vsize, vrva, rawoff, chars) {
  for (var i = 0; i < 8; i++) {
    if (i < name.length) dv.setUint8(off + i, name.charCodeAt(i));
    else dv.setUint8(off + i, 0);
  }
  off += 8;
  dv.setUint32(off, vsize, true); off += 4; // VirtualSize
  dv.setUint32(off, vrva, true); off += 4; // VirtualAddress
  dv.setUint32(off, Math.ceil(vsize / 0x200) * 0x200, true); off += 4; // SizeOfRawData
  dv.setUint32(off, rawoff, true); off += 4; // PointerToRawData
  dv.setUint32(off, 0, true); off += 4; // PointerToRelocations
  dv.setUint32(off, 0, true); off += 4; // PointerToLinenumbers
  dv.setUint16(off, 0, true); off += 2; // NumberOfRelocations
  dv.setUint16(off, 0, true); off += 2; // NumberOfLinenumbers
  dv.setUint32(off, chars, true); off += 4; // Characteristics
};

// Generate x86-64 machine code
// ═══════════════════════════════════════════════════════════════
// SamGo Compiler v3.0 — Real Code Generation
// Replaces collectPrintStatements + generateX86Code with:
//   - Variable stack frame (rbp-relative offsets)
//   - Expression evaluation (arithmetic, comparison, logical)
//   - Conditional jumps (jcc for if/else)
//   - Loop jumps (jmp back + jcc break)
//   - Variable assignment and loading
//   - Number-to-string conversion at runtime
// ═══════════════════════════════════════════════════════════════

// Replace collectPrintStatements with recursive code generator
SamGoCompiler.prototype.collectPrintStatements = function(stmts, strings, stringMap, addString, code, ast) {
  // v3: Use new generateStmtsCode instead
  // This function is kept for backward compat but now delegates to the real generator
  var ctx = this._createGenCtx(strings, stringMap, addString, ast);
  this._genStmts(stmts, ctx);
  // Copy generated code items
  for (var i = 0; i < ctx.code.length; i++) code.push(ctx.code[i]);
};

SamGoCompiler.prototype._createGenCtx = function(strings, stringMap, addString, ast) {
  return {
    strings: strings,
    stringMap: stringMap,
    addString: addString,
    ast: ast,
    code: [],          // array of {type:'bytecode', bytes:[...]} or {type:'data', ...}
    varOffsets: {},    // var name → stack offset from rbp
    nextVarOffset: 16, // start at rbp-16, grow downward
    labelCount: 0,
    patchLocations: [], // {pos, target} for forward references
    labels: {},         // label name → code offset
    maxStackSize: 56,   // minimum shadow space
  };
};

SamGoCompiler.prototype._newLabel = function(ctx) {
  return 'L' + (ctx.labelCount++);
};

// Generate code for a list of statements
SamGoCompiler.prototype._genStmts = function(stmts, ctx) {
  for (var i = 0; i < stmts.length; i++) {
    this._genStmt(stmts[i], ctx);
  }
};

SamGoCompiler.prototype._genStmt = function(s, ctx) {
  if (!s || s.type === 'empty') return;
  
  switch (s.type) {
    case 'expr':
      this._genExprStmt(s.expr, ctx);
      break;
    case 'decl':
      // var name = value
      var offset = ctx.nextVarOffset;
      ctx.varOffsets[s.name] = offset;
      ctx.nextVarOffset += 8;
      if (ctx.nextVarOffset > ctx.maxStackSize) ctx.maxStackSize = ctx.nextVarOffset;
      // Evaluate value into rax, store to [rbp-offset]
      if (s.value) {
        this._genExpr(s.value, ctx);
        ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, offset & 0xFF, (offset>>8)&0xFF, (offset>>16)&0xFF, (offset>>24)&0xFF]}); // mov [rbp-offset], rax
      }
      break;
    case 'assign':
      var off = ctx.varOffsets[s.name];
      if (off === undefined) {
        // New variable via :=
        off = ctx.nextVarOffset;
        ctx.varOffsets[s.name] = off;
        ctx.nextVarOffset += 8;
        if (ctx.nextVarOffset > ctx.maxStackSize) ctx.maxStackSize = ctx.nextVarOffset;
      }
      if (s.op === '++') {
        // x++ : load, inc, store
        ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov rax, [rbp-off]
        ctx.code.push({type:'raw', bytes:[0x48, 0xFF, 0xC0]}); // inc rax
        ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov [rbp-off], rax
      } else if (s.op === '--') {
        ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov rax, [rbp-off]
        ctx.code.push({type:'raw', bytes:[0x48, 0xFF, 0xC8]}); // dec rax
        ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov [rbp-off], rax
      } else if (s.op === '+=' || s.op === '-=' || s.op === '*=') {
        // Load current value
        ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov rax, [rbp-off]
        // Evaluate RHS into rcx
        if (s.value) {
          this._genExprToReg(s.value, ctx, 'rcx');
          if (s.op === '+=') {
            ctx.code.push({type:'raw', bytes:[0x48, 0x01, 0xC8]}); // add rax, rcx
          } else if (s.op === '-=') {
            ctx.code.push({type:'raw', bytes:[0x48, 0x29, 0xC8]}); // sub rax, rcx
          } else if (s.op === '*=') {
            ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xAF, 0xC1]}); // imul rax, rcx
          }
        }
        ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov [rbp-off], rax
      } else {
        // Simple assignment x = expr
        if (s.value) {
          this._genExpr(s.value, ctx);
          ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]}); // mov [rbp-off], rax
        }
      }
      break;
    case 'if':
      this._genIf(s, ctx);
      break;
    case 'for':
      this._genFor(s, ctx);
      break;
    case 'forRange':
      this._genForRange(s, ctx);
      break;
    case 'return':
      if (s.value) this._genExpr(s.value, ctx);
      // For main(), return = exit
      break;
    case 'break':
      if (ctx.breakLabel) {
        ctx.code.push({type:'jmp', target: ctx.breakLabel});
      }
      break;
    case 'continue':
      if (ctx.continueLabel) {
        ctx.code.push({type:'jmp', target: ctx.continueLabel});
      }
      break;
  }
};

// Generate if/else with real conditional jumps
SamGoCompiler.prototype._genIf = function(s, ctx) {
  var elseLabel = this._newLabel(ctx);
  var endLabel = this._newLabel(ctx);
  
  // Evaluate condition → rax, then test + conditional jump
  this._genExpr(s.cond, ctx);
  // test rax, rax
  ctx.code.push({type:'raw', bytes:[0x48, 0x85, 0xC0]});
  // jz elseLabel
  ctx.code.push({type:'jcc', cc: 0x84, target: elseLabel}); // je (jz)
  
  // then block
  this._genStmts(s.then || [], ctx);
  // jmp endLabel
  ctx.code.push({type:'jmp', target: endLabel});
  
  // else label
  ctx.code.push({type:'label', name: elseLabel});
  if (s.else) {
    this._genStmts(s.else, ctx);
  }
  
  // end label
  ctx.code.push({type:'label', name: endLabel});
};

// Generate for loop with real jump-back
SamGoCompiler.prototype._genFor = function(s, ctx) {
  var condLabel = this._newLabel(ctx);
  var endLabel = this._newLabel(ctx);
  var postLabel = this._newLabel(ctx);
  
  // init
  if (s.init) this._genStmt(s.init, ctx);
  
  // cond label
  ctx.code.push({type:'label', name: condLabel});
  
  // Evaluate condition
  if (s.cond) {
    this._genExpr(s.cond, ctx);
    ctx.code.push({type:'raw', bytes:[0x48, 0x85, 0xC0]}); // test rax, rax
    ctx.code.push({type:'jcc', cc: 0x84, target: endLabel}); // jz endLabel
  }
  
  // body
  var savedBreak = ctx.breakLabel;
  var savedContinue = ctx.continueLabel;
  ctx.breakLabel = endLabel;
  ctx.continueLabel = postLabel;
  this._genStmts(s.body || [], ctx);
  ctx.breakLabel = savedBreak;
  ctx.continueLabel = savedContinue;
  
  // post label (continue jumps here)
  ctx.code.push({type:'label', name: postLabel});
  
  // post expression
  if (s.post) this._genExpr(s.post, ctx);
  
  // jmp condLabel
  ctx.code.push({type:'jmp', target: condLabel});
  
  // end label
  ctx.code.push({type:'label', name: endLabel});
};

// Generate for-range (simplified: iterate 0..n-1)
SamGoCompiler.prototype._genForRange = function(s, ctx) {
  // for x := range expr → for x := 0; x < len(expr); x++
  var rangeVar = s.var;
  var counterOff = ctx.nextVarOffset;
  ctx.varOffsets[rangeVar] = counterOff;
  ctx.nextVarOffset += 8;
  if (ctx.nextVarOffset > ctx.maxStackSize) ctx.maxStackSize = ctx.nextVarOffset;
  
  // Evaluate range expression to get upper bound in rax
  this._genExpr(s.range, ctx);
  var upperBoundOff = ctx.nextVarOffset;
  ctx.nextVarOffset += 8;
  if (ctx.nextVarOffset > ctx.maxStackSize) ctx.maxStackSize = ctx.nextVarOffset;
  ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, upperBoundOff & 0xFF, (upperBoundOff>>8)&0xFF, (upperBoundOff>>16)&0xFF, (upperBoundOff>>24)&0xFF]}); // mov [rbp-ub], rax
  
  // counter = 0
  ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
  ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, counterOff & 0xFF, (counterOff>>8)&0xFF, (counterOff>>16)&0xFF, (counterOff>>24)&0xFF]}); // mov [rbp-counter], rax
  
  var condLabel = this._newLabel(ctx);
  var endLabel = this._newLabel(ctx);
  
  ctx.code.push({type:'label', name: condLabel});
  // load counter
  ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, counterOff & 0xFF, (counterOff>>8)&0xFF, (counterOff>>16)&0xFF, (counterOff>>24)&0xFF]}); // mov rax, [rbp-counter]
  // load upper bound
  ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x8D, upperBoundOff & 0xFF, (upperBoundOff>>8)&0xFF, (upperBoundOff>>16)&0xFF, (upperBoundOff>>24)&0xFF]}); // mov rcx, [rbp-ub]
  // cmp rax, rcx
  ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
  // jge endLabel
  ctx.code.push({type:'jcc', cc: 0x8D, target: endLabel}); // jge
  
  // body
  var savedBreak = ctx.breakLabel;
  var savedContinue = ctx.continueLabel;
  ctx.breakLabel = endLabel;
  ctx.continueLabel = condLabel;
  this._genStmts(s.body || [], ctx);
  ctx.breakLabel = savedBreak;
  ctx.continueLabel = savedContinue;
  
  // counter++
  ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, counterOff & 0xFF, (counterOff>>8)&0xFF, (counterOff>>16)&0xFF, (counterOff>>24)&0xFF]}); // mov rax, [rbp-counter]
  ctx.code.push({type:'raw', bytes:[0x48, 0xFF, 0xC0]}); // inc rax
  ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0x85, counterOff & 0xFF, (counterOff>>8)&0xFF, (counterOff>>16)&0xFF, (counterOff>>24)&0xFF]}); // mov [rbp-counter], rax
  
  // jmp condLabel
  ctx.code.push({type:'jmp', target: condLabel});
  ctx.code.push({type:'label', name: endLabel});
};

// Generate expression statement (print calls, function calls)
SamGoCompiler.prototype._genExprStmt = function(expr, ctx) {
  if (!expr) return;
  
  if (expr.type === 'call') {
    var lowerName = expr.name.toLowerCase();
    if (lowerName === 'fmt.println' || lowerName === 'fmt.printf' || lowerName === 'fmt.print') {
      this._genPrint(expr, ctx);
    } else if (ctx.ast.funcs[expr.name]) {
      // Inline user function
      this._genStmts(ctx.ast.funcs[expr.name].body, ctx);
    }
  } else if (expr.type === 'assign') {
    this._genStmt(expr, ctx);
  }
};

// Generate print: evaluate expressions, convert to string, WriteFile
SamGoCompiler.prototype._genPrint = function(callExpr, ctx) {
  var lowerName = callExpr.name.toLowerCase();
  var args = callExpr.args || [];
  
  // Build output parts
  var parts = [];
  for (var i = 0; i < args.length; i++) {
    var arg = args[i];
    if (arg.type === 'string') {
      var str = arg.value;
      if (lowerName === 'fmt.println') str += '\n';
      parts.push({type:'str', value: str});
    } else if (arg.type === 'number') {
      parts.push({type:'num', value: arg.value});
    } else if (arg.type === 'var') {
      parts.push({type:'varref', name: arg.name});
    } else if (arg.type === 'binop') {
      parts.push({type:'expr', value: arg});
    } else {
      parts.push({type:'str', value: '?'});
    }
  }
  if (parts.length === 0 && lowerName === 'fmt.println') {
    parts.push({type:'str', value: '\n'});
  }
  // Insert spaces between args for Println
  if (parts.length > 1 && lowerName === 'fmt.println') {
    var newParts = [];
    for (var k = 0; k < parts.length; k++) {
      if (k > 0) newParts.push({type:'str', value: ' '});
      newParts.push(parts[k]);
    }
    parts = newParts;
  }
  
  // Generate code for each part
  for (var p = 0; p < parts.length; p++) {
    var part = parts[p];
    if (part.type === 'str') {
      // Direct string output — add to data section, emit WriteFile
      ctx.code.push({type:'print_str', value: part.value});
    } else if (part.type === 'num') {
      // Compile-time known number → convert to string, add to data
      ctx.code.push({type:'print_num', value: part.value});
    } else if (part.type === 'varref') {
      // Runtime variable → load, convert to ASCII, write
      ctx.code.push({type:'print_var', name: part.name});
    } else if (part.type === 'expr') {
      // Runtime expression → evaluate, convert to ASCII, write
      ctx.code.push({type:'print_expr', value: part.value});
    }
  }
};

// Generate expression → result in rax
SamGoCompiler.prototype._genExpr = function(expr, ctx) {
  if (!expr) {
    ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
    return;
  }
  
  switch (expr.type) {
    case 'number':
      // mov rax, imm32
      var val = expr.value;
      if (val >= -2147483648 && val <= 2147483647) {
        ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, val & 0xFF, (val>>8)&0xFF, (val>>16)&0xFF, (val>>24)&0xFF]}); // mov rax, imm32
      } else {
        // Use movabs for large numbers
        ctx.code.push({type:'movabs', reg: 0, value: val}); // rax
      }
      break;
    case 'string':
      // String as expression → return pointer (for now, 0)
      ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
      break;
    case 'bool':
      ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, expr.value ? 1 : 0, 0, 0, 0, 0]}); // mov rax, 1 or 0
      break;
    case 'nil':
      ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
      break;
    case 'var':
      var off = ctx.varOffsets[expr.name];
      if (off !== undefined) {
        // mov rax, [rbp-off]
        ctx.code.push({type:'raw', bytes:[0x48, 0x8B, 0x85, off & 0xFF, (off>>8)&0xFF, (off>>16)&0xFF, (off>>24)&0xFF]});
      } else {
        // Unknown variable → 0
        ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]});
      }
      break;
    case 'assign':
      this._genStmt(expr, ctx);
      break;
    case 'binop':
      this._genBinop(expr, ctx);
      break;
    case 'unop':
      this._genUnop(expr, ctx);
      break;
    case 'call':
      // Function call as expression — for now, inline if user func
      if (ctx.ast.funcs[expr.name]) {
        this._genStmts(ctx.ast.funcs[expr.name].body, ctx);
      } else {
        ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
      }
      break;
    default:
      ctx.code.push({type:'raw', bytes:[0x48, 0xC7, 0xC0, 0, 0, 0, 0]}); // mov rax, 0
  }
};

// Generate expression into specific register (rcx or rdx)
SamGoCompiler.prototype._genExprToReg = function(expr, ctx, reg) {
  this._genExpr(expr, ctx); // result in rax
  if (reg === 'rcx') {
    ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0xC1]}); // mov rcx, rax
  } else if (reg === 'rdx') {
    ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0xC2]}); // mov rdx, rax
  }
};

// Generate binary operation → result in rax
SamGoCompiler.prototype._genBinop = function(expr, ctx) {
  // Evaluate left → rax
  this._genExpr(expr.left, ctx);
  // Save to r10
  ctx.code.push({type:'raw', bytes:[0x49, 0x89, 0xC2]}); // mov r10, rax
  // Evaluate right → rax
  this._genExpr(expr.right, ctx);
  // Move to rcx
  ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0xC1]}); // mov rcx, rax
  // rax = r10 (left), rcx = right
  ctx.code.push({type:'raw', bytes:[0x4C, 0x89, 0xD0]}); // mov rax, r10
  
  switch (expr.op) {
    case '+':
      ctx.code.push({type:'raw', bytes:[0x48, 0x01, 0xC8]}); // add rax, rcx
      break;
    case '-':
      ctx.code.push({type:'raw', bytes:[0x48, 0x29, 0xC8]}); // sub rax, rcx
      break;
    case '*':
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xAF, 0xC1]}); // imul rax, rcx
      break;
    case '/':
      // xor rdx, rdx; div rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x31, 0xD2]}); // xor rdx, rdx
      ctx.code.push({type:'raw', bytes:[0x48, 0xF7, 0xF1]}); // div rcx
      break;
    case '%':
      ctx.code.push({type:'raw', bytes:[0x48, 0x31, 0xD2]}); // xor rdx, rdx
      ctx.code.push({type:'raw', bytes:[0x48, 0xF7, 0xF1]}); // div rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x89, 0xD0]}); // mov rax, rdx (remainder)
      break;
    case '==':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x94, 0xC0]}); // sete al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '!=':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x95, 0xC0]}); // setne al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '<':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x9C, 0xC0]}); // setl al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '>':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x9F, 0xC0]}); // setg al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '<=':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x9E, 0xC0]}); // setle al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '>=':
      ctx.code.push({type:'raw', bytes:[0x48, 0x39, 0xC8]}); // cmp rax, rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x9D, 0xC0]}); // setge al
      ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
      break;
    case '&&':
      // Logical AND: rax = rax & rcx (both already 0/1 from comparisons)
      ctx.code.push({type:'raw', bytes:[0x48, 0x21, 0xC8]}); // and rax, rcx
      break;
    case '||':
      // Logical OR: rax = rax | rcx
      ctx.code.push({type:'raw', bytes:[0x48, 0x09, 0xC8]}); // or rax, rcx
      break;
  }
};

// Generate unary operation → result in rax
SamGoCompiler.prototype._genUnop = function(expr, ctx) {
  this._genExpr(expr.operand, ctx);
  if (expr.op === '-') {
    ctx.code.push({type:'raw', bytes:[0x48, 0xF7, 0xD8]}); // neg rax
  } else if (expr.op === '!') {
    // test rax, rax; sete al; movzx
    ctx.code.push({type:'raw', bytes:[0x48, 0x85, 0xC0]}); // test rax, rax
    ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0x94, 0xC0]}); // sete al
    ctx.code.push({type:'raw', bytes:[0x48, 0x0F, 0xB6, 0xC0]}); // movzx rax, al
  }
};

// ═══════════════════════════════════════════════════════════════
// v3 generateX86Code — Real recursive code generation
// Supports: variables, expressions, if/else, for loops, break/continue
// ═══════════════════════════════════════════════════════════════
SamGoCompiler.prototype.generateX86Code = function(code, strings, stringOffsets, numBufOffset) {
  var self = this;
  var bytes = [];
  var dataItems = []; // additional data (runtime number strings)
  var patchList = []; // {codePos, dataKey} for rip-relative lea
  
  function B(b) { bytes.push(b & 0xFF); }
  function D(d) { bytes.push(d & 0xFF, (d>>8)&0xFF, (d>>16)&0xFF, (d>>24)&0xFF); }
  
  // ── Prologue ──
  // push rbp
  B(0x55);
  // mov rbp, rsp
  B(0x48); B(0x89); B(0xE5);
  // sub rsp, <stackSize> — will patch later
  var stackPatchPos = bytes.length;
  B(0x48); B(0x83); B(0xEC); B(0x38); // sub rsp, 56 (placeholder)
  
  // ── Get stdout handle ──
  B(0x48); B(0xC7); B(0xC1); D(0xFFFFFFF5); // mov rcx, -11
  B(0xFF); B(0x15); D(0x00000000); // call [rip+0] GetStdHandle — placeholder
  B(0x49); B(0x89); B(0xC4); // mov r12, rax (stdout handle)
  
  // ── Generate code from IR ──
  // The 'code' array now contains IR items from _genStmts
  // We need to flatten them into x86 bytes
  
  var labelPositions = {}; // label name → byte offset
  var pendingJumps = [];   // {pos, target, type:'jmp'|'jcc'}
  
  // First pass: collect labels and flatten IR to bytes
  // We need to process IR items in order
  
  // The code array from _genStmts contains mixed items:
  // {type:'raw', bytes:[...]} — direct bytes
  // {type:'print_str', value:"..."} — string output
  // {type:'print_num', value:N} — number output
  // {type:'print_var', name:"x"} — variable output (runtime conversion)
  // {type:'print_expr', value:astNode} — expression output
  // {type:'label', name:"L1"} — label definition
  // {type:'jmp', target:"L1"} — unconditional jump
  // {type:'jcc', cc:0x84, target:"L1"} — conditional jump
  // {type:'movabs', reg:0, value:N} — 64-bit immediate
  
  // But wait — the code array from collectPrintStatements is the OLD format.
  // The NEW format from _genStmts is different.
  // We need to handle BOTH: check if items have 'type' that matches new IR
  
  // Check if we're in v3 mode (items have IR types)
  var isV3 = code.length > 0 && (
    code[0].type === 'raw' || code[0].type === 'print_str' ||
    code[0].type === 'label' || code[0].type === 'jmp' ||
    code[0].type === 'jcc' || code[0].type === 'print_var' ||
    code[0].type === 'print_num' || code[0].type === 'print_expr' ||
    code[0].type === 'movabs'
  );
  
  if (!isV3) {
    // Old mode: linear print statements (backward compat)
    return this._generateX86CodeLegacy(code, strings, stringOffsets, numBufOffset);
  }
  
  // v3 mode: process IR items
  for (var i = 0; i < code.length; i++) {
    var item = code[i];
    
    switch (item.type) {
      case 'raw':
        for (var j = 0; j < item.bytes.length; j++) B(item.bytes[j]);
        break;
      
      case 'movabs':
        // movabs rax/rcx, imm64
        if (item.reg === 0) { // rax
          B(0x48); B(0xB8);
        } else { // rcx
          B(0x48); B(0xB9);
        }
        var v = item.value;
        for (var b = 0; b < 8; b++) B((v >> (b*8)) & 0xFF);
        break;
      
      case 'label':
        labelPositions[item.name] = bytes.length;
        break;
      
      case 'jmp':
        // jmp rel32 (E9 xx xx xx xx)
        pendingJumps.push({pos: bytes.length, target: item.target, type: 'jmp'});
        B(0xE9); D(0x00000000); // placeholder
        break;
      
      case 'jcc':
        // jcc rel32 (0F 8x xx xx xx xx)
        pendingJumps.push({pos: bytes.length, target: item.target, type: 'jcc', cc: item.cc});
        B(0x0F); B(item.cc); D(0x00000000); // placeholder
        break;
      
      case 'print_str':
        // Emit WriteFile for a string literal
        var strBytes = new TextEncoder().encode(item.value);
        var strLen = strBytes.length;
        if (strLen === 0) break;
        
        // Add string to data section
        var dataKey = '_str_' + dataItems.length;
        dataItems.push({key: dataKey, bytes: strBytes});
        
        // mov rcx, r12 (stdout)
        B(0x4C); B(0x89); B(0xE1);
        // lea rdx, [rip+0] — placeholder for string data
        patchList.push({codePos: bytes.length, dataKey: dataKey});
        B(0x48); B(0x8D); B(0x15); D(0x00000000);
        // mov r8, len
        B(0x49); B(0xC7); B(0xC0); D(strLen);
        // lea r9, [rsp+0x30]
        B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30);
        // mov qword [rsp+0x20], 0
        B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000);
        // call WriteFile
        B(0xFF); B(0x15); D(0x00000000);
        break;
      
      case 'print_num':
        // Compile-time known number → convert to string now
        var numStr = String(item.value);
        var numBytes = new TextEncoder().encode(numStr);
        
        var numKey = '_num_' + dataItems.length;
        dataItems.push({key: numKey, bytes: numBytes});
        
        B(0x4C); B(0x89); B(0xE1); // mov rcx, r12
        patchList.push({codePos: bytes.length, dataKey: numKey});
        B(0x48); B(0x8D); B(0x15); D(0x00000000); // lea rdx, [rip+0]
        B(0x49); B(0xC7); B(0xC0); D(numBytes.length); // mov r8, len
        B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30); // lea r9, [rsp+0x30]
        B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000); // mov qword [rsp+0x20], 0
        B(0xFF); B(0x15); D(0x00000000); // call WriteFile
        break;
      
      case 'print_var':
        // Runtime variable → load, convert to ASCII string, write
        // This generates an itoa loop at runtime
        var varOff = this._resolveVarOffset(item.name, code);
        
        // Load variable value into rax
        B(0x48); B(0x8B); B(0x85); D(varOff); // mov rax, [rbp-varOff]
        
        // Convert rax to ASCII string in numBuf, then WriteFile
        // We use a runtime itoa loop:
        //   lea rdi, [rip+numBufEnd]  (point to end of buffer)
        //   mov rcx, 0  (length = 0)
        //   mov r8, 10
        //   test rax, rax
        //   jns .positive
        //   neg rax
        //   mov r9b, 1  (negative flag)
        //   .positive:
        //   .loop:
        //   xor rdx, rdx
        //   div r8
        //   add dl, '0'
        //   dec rdi
        //   mov [rdi], dl
        //   inc rcx
        //   test rax, rax
        //   jnz .loop
        //   (if negative: dec rdi, mov byte [rdi], '-', inc rcx)
        //   ; Now rdi=buffer ptr, rcx=length
        //   mov rax, r12  (stdout)
        //   mov rcx, r12... wait, WriteFile args:
        //   rcx=hFile, rdx=lpBuffer, r8=nBytes, r9=lpWritten, [rsp+0x20]=NULL
        
        // Simplified: use numBuf in data section
        var numBufKey = '_numbuf_' + dataItems.length;
        var numBuf = new Array(20).fill(0);
        dataItems.push({key: numBufKey, bytes: numBuf});
        
        // rax already has the value
        // lea rsi, [rip + numBuf + 19]  (point to end of 20-byte buffer)
        patchList.push({codePos: bytes.length, dataKey: numBufKey, offset: 19});
        B(0x48); B(0x8D); B(0x35); D(0x00000000); // lea rsi, [rip+0] — placeholder
        // mov rcx, 0 (digit count)
        B(0x48); B(0xC7); B(0xC1); D(0);
        // mov r8, 10
        B(0x49); B(0xC7); B(0xC0); D(10);
        // Handle negative
        // test rax, rax
        B(0x48); B(0x85); B(0xC0);
        // jns +8 (skip neg)
        B(0x79); B(0x08);
        // neg rax
        B(0x48); B(0xF7); B(0xD8);
        // mov byte [rsp-1], 1 (negative flag — use a local)
        // Actually, let's use r9b for negative flag
        B(0x41); B(0xB1); B(0x01); // mov r9b, 1
        // jmp +2 (skip the r9b=0)
        B(0xEB); B(0x02);
        // mov r9b, 0 (not negative) — this is the jns target
        B(0x41); B(0xB1); B(0x00);
        
        // itoa loop:
        // We need a loop label
        var loopStart = bytes.length;
        // xor rdx, rdx
        B(0x48); B(0x31); B(0xD2);
        // div r8
        B(0x48); B(0xF7); B(0xF0);
        // add dl, 0x30 ('0')
        B(0x80); B(0xC2); B(0x30);
        // dec rsi
        B(0x48); B(0xFF); B(0xCE);
        // mov [rsi], dl
        B(0x88); B(0x16);
        // inc rcx
        B(0x48); B(0xFF); B(0xC1);
        // test rax, rax
        B(0x48); B(0x85); B(0xC0);
        // jnz loopStart (rel8 backward)
        var loopBack = bytes.length;
        B(0x75); B(loopStart - (loopBack + 2)); // jnz rel8
        
        // Check negative flag
        // test r9b, r9b
        B(0x45); B(0x84); B(0xCC);
        // jz +6 (skip negative sign)
        B(0x74); B(0x06);
        // dec rsi
        B(0x48); B(0xFF); B(0xCE);
        // mov byte [rsi], 0x2D ('-')
        B(0xC6); B(0x06); B(0x2D);
        // inc rcx
        B(0x48); B(0xFF); B(0xC1);
        
        // Now WriteFile: rcx=hFile, rdx=buffer, r8=len, r9=lpWritten
        // mov rcx, r12 (stdout)
        B(0x4C); B(0x89); B(0xE1);
        // mov rdx, rsi (buffer start)
        B(0x48); B(0x89); B(0xF2);
        // mov r8, rcx (length) — wait, rcx was overwritten
        // We need to save length before overwriting rcx
        // Let's use r11 for length
        // Actually, let's redo: save length in r11 before mov rcx
        // Go back and fix: use r11 for length
        
        // Hmm, this is getting complex. Let me restructure:
        // Before WriteFile setup, move length to r11
        // mov r11, rcx (save length)
        B(0x4C); B(0x89); B(0xCB); // mov rbx, rcx (use rbx instead)
        // mov rcx, r12 (stdout)
        B(0x4C); B(0x89); B(0xE1);
        // mov rdx, rsi (buffer)
        B(0x48); B(0x89); B(0xF2);
        // mov r8, rbx (length)
        B(0x4C); B(0x89); B(0xD8);
        // lea r9, [rsp+0x30]
        B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30);
        // mov qword [rsp+0x20], 0
        B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000);
        // call WriteFile
        B(0xFF); B(0x15); D(0x00000000);
        break;
      
      case 'print_expr':
        // Evaluate expression → rax, then same as print_var
        // First, generate expression code
        // We need to inline the expression evaluation here
        // For simplicity, evaluate into rax using a sub-context
        var exprCtx = this._createGenCtx(strings, function(s){}, function(s){return 0}, this.parse(this.tokenize('')).ast);
        exprCtx.varOffsets = this._extractVarOffsets(code);
        this._genExpr(item.value, exprCtx);
        // Copy generated bytes
        for (var ei = 0; ei < exprCtx.code.length; ei++) {
          var eItem = exprCtx.code[ei];
          if (eItem.type === 'raw') {
            for (var eb = 0; eb < eItem.bytes.length; eb++) B(eItem.bytes[eb]);
          } else if (eItem.type === 'movabs') {
            if (eItem.reg === 0) { B(0x48); B(0xB8); }
            else { B(0x48); B(0xB9); }
            var ev = eItem.value;
            for (var b2 = 0; b2 < 8; b2++) B((ev >> (b2*8)) & 0xFF);
          }
        }
        // Now rax has the value — same itoa + WriteFile as print_var
        // (reuse the code above — but we can't easily, so duplicate)
        
        var numBufKey2 = '_numbuf_' + dataItems.length;
        dataItems.push({key: numBufKey2, bytes: new Array(20).fill(0)});
        
        patchList.push({codePos: bytes.length, dataKey: numBufKey2, offset: 19});
        B(0x48); B(0x8D); B(0x35); D(0x00000000);
        B(0x48); B(0xC7); B(0xC1); D(0);
        B(0x49); B(0xC7); B(0xC0); D(10);
        B(0x48); B(0x85); B(0xC0);
        B(0x79); B(0x08);
        B(0x48); B(0xF7); B(0xD8);
        B(0x41); B(0xB1); B(0x01);
        B(0xEB); B(0x02);
        B(0x41); B(0xB1); B(0x00);
        var loopStart2 = bytes.length;
        B(0x48); B(0x31); B(0xD2);
        B(0x48); B(0xF7); B(0xF0);
        B(0x80); B(0xC2); B(0x30);
        B(0x48); B(0xFF); B(0xCE);
        B(0x88); B(0x16);
        B(0x48); B(0xFF); B(0xC1);
        B(0x48); B(0x85); B(0xC0);
        var loopBack2 = bytes.length;
        B(0x75); B(loopStart2 - (loopBack2 + 2));
        B(0x45); B(0x84); B(0xCC);
        B(0x74); B(0x06);
        B(0x48); B(0xFF); B(0xCE);
        B(0xC6); B(0x06); B(0x2D);
        B(0x48); B(0xFF); B(0xC1);
        B(0x4C); B(0x89); B(0xCB);
        B(0x4C); B(0x89); B(0xE1);
        B(0x48); B(0x89); B(0xF2);
        B(0x4C); B(0x89); B(0xD8);
        B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30);
        B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000);
        B(0xFF); B(0x15); D(0x00000000);
        break;
    }
  }
  
  // ── Epilogue ──
  // xor rcx, rcx (exit code 0)
  B(0x48); B(0x31); B(0xC9);
  // call ExitProcess
  B(0xFF); B(0x15); D(0x00000000);
  
  // ── Patch jump targets ──
  for (var pi = 0; pi < pendingJumps.length; pi++) {
    var pj = pendingJumps[pi];
    var targetPos = labelPositions[pj.target];
    if (targetPos === undefined) targetPos = 0; // fallback
    var relOffset;
    if (pj.type === 'jmp') {
      // E9 rel32: RIP = pos + 5
      relOffset = targetPos - (pj.pos + 5);
      bytes[pj.pos+1] = relOffset & 0xFF;
      bytes[pj.pos+2] = (relOffset>>8) & 0xFF;
      bytes[pj.pos+3] = (relOffset>>16) & 0xFF;
      bytes[pj.pos+4] = (relOffset>>24) & 0xFF;
    } else {
      // 0F 8x rel32: RIP = pos + 6
      relOffset = targetPos - (pj.pos + 6);
      bytes[pj.pos+2] = relOffset & 0xFF;
      bytes[pj.pos+3] = (relOffset>>8) & 0xFF;
      bytes[pj.pos+4] = (relOffset>>16) & 0xFF;
      bytes[pj.pos+5] = (relOffset>>24) & 0xFF;
    }
  }
  
  // ── Patch stack size ──
  // Calculate max stack size from IR
  var maxStack = 56; // minimum shadow space
  for (var si = 0; si < code.length; si++) {
    if (code[si].type === 'raw') {
      // Check for mov [rbp-off] patterns to find max offset
      var bts = code[si].bytes;
      if (bts.length >= 7 && bts[0] === 0x48 && bts[1] === 0x89 && bts[2] === 0x85) {
        var off = bts[3] | (bts[4]<<8) | (bts[5]<<16) | (bts[6]<<24);
        if (off > maxStack - 56) maxStack = off + 56 + 8;
      }
      if (bts.length >= 7 && bts[0] === 0x48 && bts[1] === 0x8B && bts[2] === 0x85) {
        var off2 = bts[3] | (bts[4]<<8) | (bts[5]<<16) | (bts[6]<<24);
        if (off2 > maxStack - 56) maxStack = off2 + 56 + 8;
      }
    }
  }
  // Align to 16 bytes
  maxStack = Math.ceil(maxStack / 16) * 16;
  if (maxStack < 56) maxStack = 56;
  if (maxStack > 255) maxStack = 256; // cap for simplicity
  bytes[stackPatchPos + 3] = maxStack; // patch sub rsp, N
  
  // Store data items for later patching
  this._v3DataItems = dataItems;
  this._v3PatchList = patchList;
  
  return bytes;
};

// Helper: resolve variable offset from IR code
SamGoCompiler.prototype._resolveVarOffset = function(name, code) {
  // Scan code for var declarations to find offset
  // This is a fallback — in v3 the offset is in context
  // For now, return a default
  return 16; // default to first var slot
};

// Helper: extract var offsets from IR code
SamGoCompiler.prototype._extractVarOffsets = function(code) {
  var offsets = {};
  var nextOff = 16;
  for (var i = 0; i < code.length; i++) {
    if (code[i].type === 'raw') {
      var b = code[i].bytes;
      // mov [rbp-off], rax pattern = 48 89 85 xx xx xx xx
      if (b.length >= 7 && b[0] === 0x48 && b[1] === 0x89 && b[2] === 0x85) {
        // Can't determine var name from bytes alone — skip
      }
    }
  }
  return offsets;
};

// Legacy code generator (backward compat for old-style code array)
SamGoCompiler.prototype._generateX86CodeLegacy = function(code, strings, stringOffsets, numBufOffset) {
  var bytes = [];
  function B(b) { bytes.push(b & 0xFF); }
  function D(d) { bytes.push(d & 0xFF, (d>>8)&0xFF, (d>>16)&0xFF, (d>>24)&0xFF); }
  
  // Prologue
  B(0x48); B(0x83); B(0xEC); B(0x38); // sub rsp, 56
  // GetStdHandle
  B(0x48); B(0xC7); B(0xC1); D(0xFFFFFFF5);
  B(0xFF); B(0x15); D(0x00000000);
  B(0x49); B(0x89); B(0xC4); // mov r12, rax
  
  for (var i = 0; i < code.length; i++) {
    var item = code[i];
    if (item.type === 'string') {
      var strBytes = new TextEncoder().encode(item.value);
      var strLen = strBytes.length;
      if (strLen === 0) continue;
      B(0x4C); B(0x89); B(0xE1);
      B(0x48); B(0x8D); B(0x15); D(0x00000000);
      B(0x49); B(0xC7); B(0xC0); D(strLen);
      B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30);
      B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000);
      B(0xFF); B(0x15); D(0x00000000);
      item._strOffset = stringOffsets[item._strIdx || 0];
      item._codeOffset = bytes.length;
    } else if (item.type === 'number') {
      var numStr = String(Math.floor(item.value));
      var numBytes = new TextEncoder().encode(numStr);
      B(0x4C); B(0x89); B(0xE1);
      B(0x48); B(0x8D); B(0x15); D(0x00000000);
      B(0x49); B(0xC7); B(0xC0); D(numBytes.length);
      B(0x4C); B(0x8D); B(0x4C); B(0x24); B(0x30);
      B(0x48); B(0xC7); B(0x44); B(0x24); B(0x20); D(0x00000000);
      B(0xFF); B(0x15); D(0x00000000);
      item._numStr = numStr;
      item._numBytes = numBytes;
    }
  }
  
  // Epilogue
  B(0x48); B(0x31); B(0xC9);
  B(0xFF); B(0x15); D(0x00000000);
  
  return bytes;
};



SamGoCompiler.prototype.patchIATReferences = function(textBytes, iatVA, textRVA, imageBase) {
  // We need to patch all "call [rip+0]" instructions to point to the correct IAT entries
  // The pattern is: FF 15 00000000 (call [rip+0])
  // We need to calculate the RIP-relative offset to the IAT entry
  
  // For simplicity, we'll scan for the pattern and patch
  // IAT entry 0 (GetStdHandle) = iatVA + 0
  // IAT entry 1 (WriteFile) = iatVA + 8
  // IAT entry 2 (ExitProcess) = iatVA + 16
  
  var callCount = 0;
  for (var i = 0; i < textBytes.length - 5; i++) {
    if (textBytes[i] === 0xFF && textBytes[i+1] === 0x15 && textBytes[i+2] === 0 && textBytes[i+3] === 0 && textBytes[i+4] === 0) {
      // This is a call [rip+0] — patch it
      // RIP at this point = textRVA + i + 6 (length of the instruction)
      var ripRVA = textRVA + i + 6;
      var iatEntryRVA = (iatVA + callCount * 8) - imageBase;
      var relOffset = iatEntryRVA - ripRVA;
      textBytes[i+2] = relOffset & 0xFF;
      textBytes[i+3] = (relOffset >> 8) & 0xFF;
      textBytes[i+4] = (relOffset >> 16) & 0xFF;
      textBytes[i+5] = (relOffset >> 24) & 0xFF;
      callCount++;
    }
  }
};

// ── Main compile function ──
SamGoCompiler.prototype.compile = function(source, target) {
  target = target || 'windows'; // 'windows' or 'linux'
  
  // Tokenize
  var tokens = this.tokenize(source);
  
  // Parse
  var ast = this.parse(tokens);
  
  // Generate code
  if (target === 'windows') {
    var pe = this.generatePE(ast);
    return { ok: true, output: pe, format: 'pe', size: pe.length };
  } else if (target === 'linux') {
    var elf = this.generateELF(ast);
    return { ok: true, output: elf, format: 'elf', size: elf.length };
  }
  
  return { ok: false, error: 'Unknown target: ' + target };
};

// Generate Linux ELF (x86-64)
SamGoCompiler.prototype.generateELF = function(ast) {
  // ── 真实递归 x86-64 Linux 代码生成 (v3) ──
  // 布局: [ELF64 hdr 0x40][1×PT_LOAD phdr 0x38][.text][.data(字符串+itoa scratch)]
  // 约定: 表达式 → rax; 变量 → [rbp-off] 8 字节槽; 输出 → sys_write(1, str, len)
  var T = [];
  function B(b){ T.push(b & 0xFF); }
  function W(w){ B(w); B(w >> 8); }
  function D(d){ W(d & 0xFFFF); W((d >> 16) & 0xFFFF); }
  function Q(q){ D(q & 0xFFFFFFFF); D(Math.floor(q / 0x100000000)); }
  function emit(){ for(var k = 0; k < arguments.length; k++){ var v = arguments[k]; B(v); } }

  var DATA = [];
  var strRefs = [];     // {dataOff, leaPos} | {itoaScratch, leaPos}
  var labelSeq = 0;
  var labels = {};
  var jumps = [];       // {pos, target} rel32 (jmp/jcc/call 通用)
  function newLabel(){ return 'L' + (labelSeq++); }
  function markLabel(name){ labels[name] = T.length; }
  function jmp(target){ emit(0xE9); var p = T.length; D(0); jumps.push({pos: p, target: target}); }
  function jcc(cc, target){ emit(0x0F, cc); var p = T.length; D(0); jumps.push({pos: p, target: target}); }

  var varOffsets = {};
  var nextVarOff = 8;
  var STMT_TYPES = {decl: 1, 'if': 1, 'for': 1, return: 1, break: 1, continue: 1, expr: 1, empty: 1};
  function slot(name){
    if(varOffsets[name] === undefined){ varOffsets[name] = nextVarOff; nextVarOff += 8; }
    return varOffsets[name];
  }
  var maxCallStack = 8;

  function addStr(str){
    var off = DATA.length;
    var bytes = new TextEncoder().encode(str);
    for(var i2 = 0; i2 < bytes.length; i2++) DATA.push(bytes[i2]);
    return {off: off, len: bytes.length};
  }
  function writeStr(str){
    var ref = addStr(str);
    emit(0x48, 0x8D, 0x35); var p = T.length; D(0);   // lea rsi, [rip+disp32]
    strRefs.push({dataOff: ref.off, leaPos: p});
    emit(0x48, 0xC7, 0xC2); D(ref.len);               // mov rdx, len
    emit(0x48, 0xC7, 0xC0); D(1);                     // mov rax, 1 (sys_write)
    emit(0x48, 0xC7, 0xC7); D(1);                     // mov rdi, 1 (stdout)
    emit(0x0F, 0x05);                                 // syscall
  }
  function writeRaxInt(){
    emit(0x48, 0x89, 0xC7);                           // mov rdi, rax
    emit(0xE8); var p = T.length; D(0);               // call itoa
    jumps.push({pos: p, target: 'itoa'});
    emit(0x48, 0xC7, 0xC0); D(1);                     // mov rax, 1
    emit(0x48, 0xC7, 0xC7); D(1);                     // mov rdi, 1
    emit(0x0F, 0x05);                                 // syscall
  }

  var SET = {'==': 0x94, '!=': 0x95, '<': 0x9C, '<=': 0x9E, '>': 0x9F, '>=': 0x9D};  // setcc (0F 9X C0)

  function genExpr(e){
    if(e.type === 'number'){
      if(!Number.isInteger(e.value)) throw new Error('ELF 目标当前仅支持整数 (got ' + e.value + ')');
      emit(0x48, 0xB8); Q(e.value);                   // mov rax, imm64
      return;
    }
    if(e.type === 'bool'){ emit(0x48, 0x31, 0xC0); if(e.value) emit(0xFF, 0xC0); return; }
    if(e.type === 'var'){
      var off = varOffsets[e.name];
      if(off === undefined) throw new Error('undefined: ' + e.name);
      emit(0x48, 0x8B, 0x85); D(-off);                // mov rax, [rbp-off]
      return;
    }
    if(e.type === 'unop'){
      genExpr(e.operand);
      if(e.op === '-'){ emit(0x48, 0xF7, 0xD8); return; }
      if(e.op === '!'){ emit(0x48, 0x85, 0xC0, 0x0F, 0x94, 0xC0, 0x48, 0x0F, 0xB6, 0xC0); return; }
      throw new Error('不支持的单元运算符: ' + e.op);
    }
    if(e.type === 'binop'){
      if(e.op === '&&' || e.op === '||'){
        var lF = newLabel(), lT = newLabel(), lEnd = newLabel();
        genExpr(e.left);
        emit(0x48, 0x85, 0xC0);                       // test rax, rax
        if(e.op === '&&'){ jcc(0x84, lF); } else { jcc(0x85, lT); }
        genExpr(e.right);
        emit(0x48, 0x85, 0xC0);
        if(e.op === '&&'){ jcc(0x84, lF); } else { jcc(0x85, lT); }
        if(e.op === '&&'){
          emit(0x48, 0xC7, 0xC0); D(1); jmp(lEnd);    // true: 1
          markLabel(lF); emit(0x48, 0x31, 0xC0);      // false: 0
        } else {
          emit(0x48, 0x31, 0xC0); jmp(lEnd);          // false: 0
          markLabel(lT); emit(0x48, 0xC7, 0xC0); D(1); // true: 1
        }
        markLabel(lEnd);
        return;
      }
      genExpr(e.left);
      emit(0x50); maxCallStack = Math.max(maxCallStack, 16);   // push rax
      genExpr(e.right);
      emit(0x48, 0x89, 0xC1);                         // mov rcx, rax (rhs)
      emit(0x58);                                     // pop rax (lhs)
      if(e.op === '+'){ emit(0x48, 0x01, 0xC8); return; }
      if(e.op === '-'){ emit(0x48, 0x29, 0xC8); return; }
      if(e.op === '*'){ emit(0x48, 0x0F, 0xAF, 0xC1); return; }
      if(e.op === '/' || e.op === '%'){
        emit(0x48, 0x99);                             // cqo
        emit(0x48, 0xF7, 0xF9);                       // idiv rcx
        if(e.op === '%') emit(0x48, 0x89, 0xD0);      // mov rax, rdx
        return;
      }
      if(SET[e.op]){
        emit(0x48, 0x39, 0xC8);                       // cmp rax, rcx
        emit(0x0F, SET[e.op], 0xC0);                  // setX al
        emit(0x48, 0x0F, 0xB6, 0xC0);                 // movzx rax, al
        return;
      }
      throw new Error('不支持的二元运算符: ' + e.op);
    }
    throw new Error('ELF 代码生成不支持该表达式: ' + e.type + (e.name ? ' (' + e.name + ')' : ''));
  }

  // 打印族: Go 语义 (Println 空格分隔+换行; Print 无分隔)
  function genPrint(args, newline, spaces){
    for(var i2 = 0; i2 < args.length; i2++){
      if(i2 > 0 && spaces) writeStr(' ');
      var a = args[i2];
      if(a.type === 'string'){ writeStr(a.value); }
      else { genExpr(a); writeRaxInt(); }
    }
    if(newline) writeStr('\n');
  }
  function isPrintCall(e){
    return e && e.type === 'call' &&
      (e.name === 'fmt.Println' || e.name === 'fmt.Print' || e.name === 'fmt.Printf' ||
       e.name === 'println' || e.name === 'print');
  }

  var curLoop = null;  // {end, post}
  function genStmt(st){
    if(!st || st.type === 'empty') return;
    if(st.type === 'decl' || (st.type === 'expr' && st.expr && st.expr.type === 'assign')){
      var name, op, value;
      if(st.type === 'decl'){ name = st.name; op = st.value === null ? 'zero' : '='; value = st.value; }
      else { name = st.expr.name; op = st.expr.op; value = st.expr.value; }
      var off = slot(name);
      if(op === 'zero'){ emit(0x48, 0xC7, 0x85); D(-off); D(0); return; }
      if(op === ':=' || op === '='){ genExpr(value); }
      else if(op === '++' || op === '--'){
        emit(0x48, 0x8B, 0x85); D(-off);              // mov rax, [rbp-off]
        emit(0x48, 0x83, op === '++' ? 0xC0 : 0xE8, 0x01); // add/sub rax, 1
      } else {
        emit(0x48, 0x8B, 0x85); D(-off);              // mov rax, cur
        emit(0x50); genExpr(value);                   // push rax; rhs → rax
        emit(0x48, 0x89, 0xC1); emit(0x58);           // mov rcx,rax; pop rax
        if(op === '+=') emit(0x48, 0x01, 0xC8);
        else if(op === '-=') emit(0x48, 0x29, 0xC8);
        else if(op === '*=') emit(0x48, 0x0F, 0xAF, 0xC1);
        else if(op === '/='){ emit(0x48, 0x99); emit(0x48, 0xF7, 0xF9); }
        else if(op === '%='){ emit(0x48, 0x99); emit(0x48, 0xF7, 0xF9); emit(0x48, 0x89, 0xD0); }
        else throw new Error('不支持的复合赋值: ' + op);
      }
      emit(0x48, 0x89, 0x85); D(-off);                // mov [rbp-off], rax
      return;
    }
    if(st.type === 'expr'){
      var ex = st.expr;
      if(isPrintCall(ex)){
        var nl = ex.name === 'fmt.Println' || ex.name === 'println';
        var sp = nl || ex.name === 'print';
        genPrint(ex.args, nl, sp);
        return;
      }
      if(ex && ex.type === 'call') throw new Error('ELF 目标不支持函数调用: ' + ex.name + ' (仅打印族)');
      genExpr(ex);
      return;
    }
    if(st.type === 'if'){
      var lElse = newLabel(), lEnd = newLabel();
      genExpr(st.cond);
      emit(0x48, 0x85, 0xC0);                         // test rax, rax
      jcc(0x84, lElse);                               // jz → else
      for(var i3 = 0; i3 < st.then.length; i3++) genStmt(st.then[i3]);
      jmp(lEnd);
      markLabel(lElse);
      if(st.else) for(var i4 = 0; i4 < st.else.length; i4++) genStmt(st.else[i4]);
      markLabel(lEnd);
      return;
    }
    if(st.type === 'for'){
      var lCond = newLabel(), lEnd2 = newLabel(), lPost = newLabel();
      var saved = curLoop; curLoop = {end: lEnd2, post: lPost};
      if(st.init) genStmt(st.init);
      markLabel(lCond);
      if(st.cond){ genExpr(st.cond); emit(0x48, 0x85, 0xC0); jcc(0x84, lEnd2); }
      for(var i5 = 0; i5 < st.body.length; i5++) genStmt(st.body[i5]);
      markLabel(lPost);
      if(st.post) genStmt(STMT_TYPES[st.post.type] ? st.post : {type: 'expr', expr: st.post});  // post 可能是裸 assign 表达式
      jmp(lCond);
      markLabel(lEnd2);
      curLoop = saved;
      return;
    }
    if(st.type === 'return'){ jmp('mainEnd'); return; }
    if(st.type === 'break'){ if(!curLoop) throw new Error('break 不在循环内'); jmp(curLoop.end); return; }
    if(st.type === 'continue'){ if(!curLoop) throw new Error('continue 不在循环内'); jmp(curLoop.post); return; }
    throw new Error('ELF 代码生成不支持该语句: ' + st.type);
  }

  var mainFunc = ast.funcs['main'];
  if(!mainFunc) throw new Error('No main function found');

  // ── _start ──
  emit(0x55);                                         // push rbp
  emit(0x48, 0x89, 0xE5);                             // mov rbp, rsp
  var framePatch = T.length;
  emit(0x48, 0x81, 0xEC); D(0);                       // sub rsp, imm32 (后补)
  for(var i6 = 0; i6 < mainFunc.body.length; i6++) genStmt(mainFunc.body[i6]);
  markLabel('mainEnd');
  emit(0x48, 0xC7, 0xC0); D(60);                      // mov rax, 60 (sys_exit)
  emit(0x48, 0x31, 0xFF);                             // xor rdi, rdi
  emit(0x0F, 0x05);                                   // syscall

  // ── itoa: rdi=int → rsi=串首, rdx=长度 (数据段尾部 32B scratch) ──
  markLabel('itoa');
  emit(0x4C, 0x8D, 0x0D); var itoaLea = T.length; D(0); // lea r9, [rip+disp32]
  strRefs.push({itoaScratch: true, leaPos: itoaLea});
  emit(0x4D, 0x31, 0xD2);                             // xor r10, r10 (位数)
  emit(0x49, 0x89, 0xFB);                             // mov r11, rdi (原值/符号)
  emit(0x48, 0x85, 0xFF);                             // test rdi, rdi
  var lPos = newLabel(); jcc(0x89, lPos);             // jns → Lpos
  emit(0x48, 0xF7, 0xDF);                             // neg rdi
  markLabel(lPos);
  emit(0x48, 0x89, 0xF8);                             // mov rax, rdi
  var lDiv = newLabel(); markLabel(lDiv);
  emit(0x48, 0x31, 0xD2);                             // xor rdx, rdx
  emit(0x48, 0xC7, 0xC1); D(10);                      // mov rcx, 10
  emit(0x48, 0xF7, 0xF1);                             // div rcx
  emit(0x80, 0xC2, 0x30);                             // add dl, '0'
  emit(0x49, 0xFF, 0xC9);                             // dec r9
  emit(0x41, 0x88, 0x11);                             // mov [r9], dl
  emit(0x49, 0xFF, 0xC2);                             // inc r10
  emit(0x48, 0x85, 0xC0);                             // test rax, rax
  jcc(0x85, lDiv);                                    // jnz → Ldiv
  emit(0x4D, 0x85, 0xDB);                             // test r11, r11
  var lDone = newLabel(); jcc(0x89, lDone);           // jns → Ldone
  emit(0x49, 0xFF, 0xC9);                             // dec r9
  emit(0x41, 0xC6, 0x01, 0x2D);                       // mov byte [r9], '-'
  emit(0x49, 0xFF, 0xC2);                             // inc r10
  markLabel(lDone);
  emit(0x4C, 0x89, 0xCE);                             // mov rsi, r9
  emit(0x4C, 0x89, 0xD2);                             // mov rdx, r10 (REX W+R: reg=r10, rm=rdx)
  emit(0xC3);                                         // ret

  // ── 栈帧尺寸补丁: 变量槽 + 表达式栈, 16 对齐 ──
  var need = nextVarOff + maxCallStack;
  if(need % 16 !== 0) need += 16 - (need % 16);
  T[framePatch + 3] = need & 0xFF; T[framePatch + 4] = (need >> 8) & 0xFF;
  T[framePatch + 5] = (need >> 16) & 0xFF; T[framePatch + 6] = (need >> 24) & 0xFF;

  // ── 数据段: 16 对齐 + itoa scratch 32B ──
  while(DATA.length % 16 !== 0) DATA.push(0);
  var scratchOff = DATA.length;
  for(var z = 0; z < 32; z++) DATA.push(0);

  // ── 组 ELF: 单 PT_LOAD RWX ──
  var textOff = 64 + 56;                              // 0x78
  var dataOff = textOff + ((T.length + 15) & ~15);
  var total = dataOff + DATA.length;
  var H = [];
  function HB(b){ H.push(b & 0xFF); }
  function HW(w){ HB(w); HB(w >> 8); }
  function HD(d){ HB(d); HB(d >> 8); HB(d >> 16); HB(d >> 24); }
  function HQ(q){ HD(q & 0xFFFFFFFF); HD(Math.floor(q / 0x100000000)); }
  HB(0x7F); HB(0x45); HB(0x4C); HB(0x46); HB(2); HB(1); HB(1); HB(0);
  for(var z2 = 0; z2 < 8; z2++) HB(0);
  HW(2);                                             // e_type = ET_EXEC (半字)
  HW(0x3E);                                          // e_machine = x86-64 (半字)
  HD(1);                                             // e_version (字)
  HQ(0x400000 + textOff);                            // e_entry (8)
  HQ(64);                                            // e_phoff (8)
  HQ(0);                                             // e_shoff (8)
  HD(0);                                             // e_flags (4)
  HW(64); HW(56); HW(1);                             // e_ehsize, e_phentsize, e_phnum
  HW(64); HW(0); HW(0);                              // e_shentsize, e_shnum, e_shstrndx
  HD(1); HD(7);                                      // PT_LOAD, RWX
  HQ(0); HQ(0x400000);                               // p_offset, p_vaddr
  HQ(0x400000);                                      // p_paddr
  HQ(total); HQ(total); HQ(0x1000);                  // filesz/memsz/align
  var elf = H;
  while(elf.length < textOff) elf.push(0);
  for(var t2 = 0; t2 < T.length; t2++) elf.push(T[t2]);
  while(elf.length < dataOff) elf.push(0);
  for(var d2 = 0; d2 < DATA.length; d2++) elf.push(DATA[d2]);

  // ── 补丁: rip 相对 lea ──
  for(var r2 = 0; r2 < strRefs.length; r2++){
    var ref = strRefs[r2];
    var ripOff = ref.leaPos + textOff + 4;
    var targetOff = ref.itoaScratch ? (dataOff + scratchOff + 31) : (dataOff + ref.dataOff);
    var disp = (0x400000 + targetOff) - (0x400000 + ripOff);
    elf[ref.leaPos + textOff + 0] = disp & 0xFF;
    elf[ref.leaPos + textOff + 1] = (disp >> 8) & 0xFF;
    elf[ref.leaPos + textOff + 2] = (disp >> 16) & 0xFF;
    elf[ref.leaPos + textOff + 3] = (disp >> 24) & 0xFF;
  }
  // ── 补丁: 跳转/调用 rel32 ──
  for(var jp = 0; jp < jumps.length; jp++){
    var jj = jumps[jp];
    var tOff = labels[jj.target];
    if(tOff === undefined) throw new Error('内部: 未定义标签 ' + jj.target);
    var rel = tOff - (jj.pos + 4);
    elf[jj.pos + textOff + 0] = rel & 0xFF;
    elf[jj.pos + textOff + 1] = (rel >> 8) & 0xFF;
    elf[jj.pos + textOff + 2] = (rel >> 16) & 0xFF;
    elf[jj.pos + textOff + 3] = (rel >> 24) & 0xFF;
  }
  return elf;
};

// Export for Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SamGoCompiler: SamGoCompiler };
}
