/* opt_cpp_rust.js — cpp.js/rust.js 全同步化 (无真实阻塞点: 零 Promise/线程/定时器)
 * chunk2(解释器核心) 内: 去 async 声明 + 去 await 前缀; 附带 cell 单查/数值快路径 */
'use strict';
const fs = require('fs');
function transform(path, chunkStartLine, chunkEndLine, extra){
  let lines = fs.readFileSync(path, 'utf8').split('\n');
  let nAsync = 0, nAwait = 0;
  for(let i = chunkStartLine - 1; i < chunkEndLine; i++){
    const orig = lines[i];
    let l = orig;
    // 去 async 声明 (方法/函数/箭头), 保留 async 箭头中的异常? chunk 内无 Promise → 全去
    const before = l;
    l = l.replace(/(^|[^\w])async(\s+(function\s*)?(\*?\s*)?[A-Za-z_$])/g, '$1$2');
    if(l !== before) nAsync++;
    const before2 = l;
    l = l.replace(/(^|[^\w])await\s+/g, '$1');
    if(l !== before2) nAwait++;
    lines[i] = l;
  }
  fs.writeFileSync(path, lines.join('\n'));
  console.log(path.split('/').pop(), 'chunk', chunkStartLine + '-' + chunkEndLine, ': de-async', nAsync, '行, 去 await', nAwait, '处');
}
// cpp.js: chunk2 = 1103..2868 (class CppInterp + runTop)
transform('/home/z/my-project/download/samjs3/cpp.js', 1104, 2868);
// rust.js: chunk2 = 853..1885 (class RustInterp + runTop)
transform('/home/z/my-project/download/samjs3/rust.js', 854, 1885);
