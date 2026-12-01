# SamJS v3 — 三语言引擎完全从零手写

Python / Go / C++ 三个解释器引擎全部用原生 JavaScript 从零手写(词法→语法→AST 解释器+运行时库), **零依赖、零网络、完全离线**。

## 引擎测试

| 引擎 | 单元测试 | 真实公开仓压测(TheAlgorithms 29 文件) |
| --- | --- | --- |
| Python (~4000行) | 35/35 ✅ | **12/12 (100%)** ✅ |
| C++ (~3600行) | 27/27 ✅ | 3/6 (50%) — 指针语义待完善 |
| Go (~2600行) | 27/27 ✅ | 0/11 — 真实仓泛型语法解析待修 |

压测详情见 [REALTEST.md](REALTEST.md) 与 samjs3/realtest/。

## 使用

- **[index.html](index.html)** — 单文件页面: 三引擎 + Web Worker + 终端 UI, 三个示例按钮
- 引擎 API: `Py.run({code, stdin, out})` / `Go3.run({...})` / `Cpp.run({...})`
- Node 测试: `node scripts/samjs3/test_py.js · test_go.js · test_cpp.js · real_probe.js`

## 已知限制

Python: 无生成器 yield/复数; Go: 接口为鸭子类型简化; C++: int/double 统一(整数值除法取整), 指针为引用模拟(裸数组/容器指针双重语义待完善), 重载按参数个数匹配
