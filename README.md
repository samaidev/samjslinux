# SamJS v3 — 从零手写的三语言引擎 (进行中)

本仓库新增 **完全自研** 的语言引擎 (scripts/samjs3/): 词法分析 → 语法分析 → AST 解释器 + 手写运行时库, **零依赖、零网络请求、完全离线**。

## 当前状态

| 引擎 | 文件 | Node 测试 | 状态 |
| --- | --- | --- | --- |
| Python | py1/2/3.js → py.js (~3800 行) | **35/35 通过** | ✅ 完成: 类/继承/super/异常/推导式/f-string/hashlib(md5·sha1·sha256 手写)/json/re/itertools/collections/文件/闭包/多返回值 |
| Go | go1/2/3.js → go.js (~2100 行) | **25/27 通过** (2 项为预期失败的死锁/panic 用例) | ✅ 完成: struct/方法/指针/defer/panic/recover/goroutine/channel/select/接口/errors/strings/strconv/sort/math/sync |
| C++ | — | — | ⏳ 未开始 (下一次会话实现: 类/继承虚函数/引用/异常/STL) |

## 使用

- `download/index.html` — 单文件页面: 终端输入框 + 示例按钮, 双引擎跑在 Web Worker (■停止/Ctrl+C 可中止死循环)
- 引擎 API: `Py.run({code, stdin, out, err})` / `Go3.run({...})` — 同步(Py)/异步(Go)
- 测试: `node scripts/samjs3/test_py.js` · `node scripts/samjs3/test_go.js`

## 已知限制 (下次会话继续)

- 浏览器端示例按钮运行待联调 (Node 引擎已全部通过; 页面 Worker 链路需一次调试)
- Python: 无生成器 yield/复杂类型系统; Go: 接口为鸭子类型简化、int/float 统一为 JS number (整数除法按双方是否整数值判断)
- v2 页面 (samjs-linux.html, Pyodide/官方编译服务版) 仍保留可用
