/* fix_samgo_elf.js — 用真正的递归 Linux x86-64 代码生成器替换 samgo-compiler.js 的 generateELF
 * 原 v3 的 ELF 路径停在 v2 (扁平 print) 且因 'print_str'/'string' 类型错配从未工作过(实测零输出)。
 * 新实现: 单 PT_LOAD, _start 栈帧 rbp 相对变量槽, 表达式求值到 rax, sys_write 输出,
 * 内嵌 itoa 例程, if/for 用 jcc + 标签, break/continue/++/--/&&/||/比较全支持。 */
'use strict';
const fs = require('fs');
const P = '/home/z/my-project/download/samjs3/samgo-compiler.js';
let s = fs.readFileSync(P, 'utf8');

const START = 'SamGoCompiler.prototype.generateELF = function(ast) {';
const i = s.indexOf(START);
if(i < 0){ console.log('MISS start'); process.exit(1); }
const END = '  return elf;\n};';
const j = s.indexOf(END, i);
if(j < 0){ console.log('MISS end'); process.exit(1); }

const NEW = `SamGoCompiler.prototype.generateELF = function(ast) {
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
    if(newline) writeStr('\\n');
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
};`;

s = s.slice(0, i) + NEW + s.slice(j + END.length);
fs.writeFileSync(P, s);
console.log('generateELF 已替换为递归 x86-64 Linux 代码生成器');
