# SamJS v3 — 三语言引擎完全从零手写

**目标达成**: Python / Go / C++ 三个语言的解释器引擎全部用原生 JavaScript 从零手写 —— 词法分析器 → 语法分析器 → AST 解释器 + 手写运行时库, **零依赖、零网络请求、零 CDN、完全离线**。

## 测试结果

| 引擎 | 源码 | 测试 | 覆盖能力 |
| --- | --- | --- | --- |
| Python | py1/2/3.js → py.js (~3800行) | **35/35 ✅** | 类/继承/super/魔法方法、异常、推导式、f-string、切片步进、闭包、手写 hashlib(md5/sha1/sha256)、json/re/itertools/collections/datetime/statistics、文件 IO、input() |
| Go | go1/2/3.js → go.js (~2500行) | **27/27 ✅** | struct/方法(值+指针接收者)/指针、defer(LIFO)/panic/recover、**goroutine + 无缓冲/缓冲 channel + select + sync.WaitGroup**、接口/type switch、errors/strings/strconv/sort/math/time、变参/闭包/多返回值、死锁检测 |
| C++ | cpp1/2/3.js → cpp.js (~3100行) | **27/27 ✅** | 类/继承/**虚函数多态**/构造析构(栈展开)/**异常 throw-catch**/引用传参/运算符重载/模板函数+模板类/**vector/map/set/pair/stack/queue**/algorithm(sort/max/accumulate)/iostream/iomanip/lambda/auto/new-delete/静态成员 |

## 使用

- **[index.html](index.html)** — 单文件页面 (364KB): 终端输入框 + 三个示例按钮, 引擎跑在 Web Worker (■停止 / Ctrl+C 可中止)
- 引擎 API: `Py.run({code, stdin, out, err})` / `Go3.run({...})` / `Cpp.run({...})` — 同步(Py/C++)/异步(Go)
- Node 测试: `node scripts/samjs3/test_py.js` · `test_go.js` · `test_cpp.js`

## 已知限制

- Python: 无生成器 yield / 复数; Go: 接口为鸭子类型简化, int/float 统一为 JS number (双方均为整数值时除法取整); C++: int/double 统一 (整数值除法取整), 重载按参数个数匹配
- v2 页面 (samjs-linux.html, Pyodide/官方编译服务版) 仍保留可用
