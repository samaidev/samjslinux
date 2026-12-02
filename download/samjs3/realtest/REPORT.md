# SamJS v3 真实公开仓压测报告

**测试对象**: 自研三引擎 (Python / Go / C++ 解释器, 零依赖纯 JS)
**测试语料**: GitHub 最著名的开源算法仓 **TheAlgorithms**(Python / C-Plus-Plus / Go) + **gobyexample** 并发系列, 共 **71 个真实源码文件**, 原样拉取 raw.githubusercontent.com, 未做任何人工简化。

## 总体结果

| 引擎 | 单元测试 | 专项测试 | 真实文件 | 说明 |
| --- | --- | --- | --- | --- |
| Python | 35/35 | pip/torch **33/33** | **26/26** | 12 个新标准库模块垫片 + import 系统 + pip 虚拟包管理 + mini-torch(autograd) |
| C++ | 27/27 | — | **12/16** | list/array/RNG/std 异常类/迭代器语义; 4 个已知缺口见文末 |
| Go | 27/27 | stdlib **37/37** | **24/26** | 标准库 13→19 包 + 引擎修复(or 解析/sort 索引语义/%w 错误链) + regexp/bufio/json 等 |

## 本轮新增: Go 标准库扩展

### 包扩容 (13 → 19)
- **新增 6 包**: `regexp`(RE2 常用子集: MustCompile/Compile/MatchString/FindString/FindAllString/FindStringSubmatch/ReplaceAllString($1)/Split/QuoteMeta)、`bufio`(Scanner 逐行/ScanWords + Reader.ReadString)、`io/ioutil`(内存 FS ReadFile/WriteFile/ReadDir, 多返回值语义)、`unicode/utf8`(RuneCountInString/RuneLen/DecodeRuneInString)、`math/bits`(OnesCount/TrailingZeros/Len 全宽度族)、`encoding/json`(Marshal/MarshalIndent/Unmarshal — 结构体字段填充、GMap/切片互转、错误返回)
- **扩容 8 包**: fmt(%w 错误包装 + Fprintln/Fprint 到 stdout/Buffer/Builder)、strings(TrimPrefix/Suffix/Left/Right/Cut/LastIndex/ContainsAny/Map/NewReplacer/Builder 方法族)、strconv(FormatBool/ParseUint/Unquote/CanBackquote)、math(Atan2/双曲族/Signbit/Copysign/Exp2/Dim/Modf/Int 边界常量)、sort(Sort/IsSorted/SliceStable/SearchStrings/Float64s/*AreSorted)、errors(Unwrap + Is 沿 %w 包装链)、time(真 ParseDuration 多段解析/Unix 构造/UnixNano/Add/Sub)、bytes(Equal/Index/Join/Repeat/TrimSpace/ToUpper/NewReader)、os(Setenv/Hostname/Getpid)、unicode(IsSpace/IsPunct/IsControl/IsGraphic)

### 为支撑标准库修复的引擎 bug (3 个根因)
1. **`||` 运算符全场景解析失败**: `parseExpr(){ return parseBinary(1); }` 从 level 1 起步, BIN_LEVELS[0] = ['||'] 永不可达 — `||` 在赋值/条件/调用参数全部语法错误(此前真实仓语料恰好未覆盖该形式); 一行修复
2. **sort.Slice 从未真正排序**: less 闭包按 Go 语义收**索引** (i, j), 旧实现传元素值 → 闭包内 `xs[i].K` 取 undefined; Slice/SliceStable/SliceIsSorted 全部改为索引语义比较器
3. **多返回值数组包装**: `new GTuple([bytes, err])` 构造器只收一个参数, bytes 数组本身被当成返回元组(第二个 err 丢弃) — json.Marshal/ioutil.ReadFile 的 (data, err) 全部错位

### Go 标准库测试 (test_go_stdlib.js, 37/37)
strings 6 + strconv 2 + math 1 + sort 3 + fmt 2 + time 2 + bytes 2 + os 1 + unicode 1 + regexp 4(含 MustCompile panic/recover) + bufio 4 + io/ioutil 2 + utf8 1 + bits 1 + json 5(struct Marshal/Indent/Unmarshal 到 map/填充 struct/非法输入)

## 本轮新增: import 系统 + pip 虚拟包管理 + mini-torch

### import 系统 (四级解析链)
- **解析顺序**: 已安装 pip 包 → 内置模块 → 用户模块(虚拟 FS: `run({fs})` + `Py.loadModule`) → 已加载父模块命名空间中的子模块
- **语义补齐**: `import a.b` 裸导入绑定根包 a / `import a.b as c` 绑定子模块 c(Python 语义, 此前绑定错误); `from x import *` 过滤下划线名; 模块缓存单次执行(`sys.modules` 语义); 内置模块不可被用户文件遮蔽; ImportError 区分"可 pip 安装"(给出 pip install 提示)与内置清单
- **用户模块**: 支持扁平(`utils.py`)与包目录(`pkg/__init__.py` + `pkg/mod.py`)两种布局, 点分导入自动挂载子模块到父包命名空间

### pip 虚拟包管理 (SamJS Virtual Package Index)
- **pip 模块**: `pip.install / uninstall / list / show / search / freeze` — 输出仿真真实 pip(Collecting/Downloading/Installing/Successfully installed)
- **虚拟包源**: numpy 1.26.0-mini / pandas 2.2.0-mini / torch 2.5.0-mini, 全部纯 Python 自研实现(零依赖); 安装状态跨 run 持久(浏览器 localStorage / Node 全局)
- **UI 魔法**: 控制台 `!pip install torch` / `!pip list` 直达(也支持 `%pip`), 等价 `import pip; pip.install(...)`

### mini-torch (纯 Python 自研, ~700 行, 含 autograd)
- **Tensor**: flat data + shape + strides 的 N 维张量; 广播(_map2/_unb 通用双操作数广播与梯度归约); `+ - * / ** @` 运算符全重载; tensor/zeros/ones/randn(Box-Muller)/arange/manual_seed
- **autograd**: 反向计算图(_children/_backward 闭包 + 拓扑排序 + 梯度累加), 支持标量/广播/matmul/relu/exp/log/sqrt/tanh/sigmoid/sum/mean/transpose/reshape 全链求导; `no_grad()` 上下文与 `detach()`; 数值梯度检查(有限差分)相对误差 < 0.05 全通过
- **nn**: Module(参数树)/Linear(W 转置语义)/ReLU/Tanh/Sigmoid/Sequential(*mods)/MSELoss; **optim**: SGD/Adam(带 bias correction)
- **端到端验证**: XOR 训练(2→8→1 MLP, Adam lr=0.05, 800 epoch)损失收敛至 0.000 且 4 样本预测全对; SGD/Adam 二次函数收敛; 全程确定性(manual_seed)

### 为支撑上述能力修复的引擎 bug (3 个根因)
1. **默认参数索引偏移**: `defIdx` 的 reduce 把"排在当前参数之后"的带默认值形参也计入 — `def __init__(self, ..., children=(), bwd=None)` 中 children 绑到 bwd 的默认值 None(此前多默认值函数全部错位)
2. **异常层级匹配失效**: `except Exception` 接不住 `ModuleNotFoundError` — `excIsSub` 闭包引用的 PARENT_OF 在多套引擎引导副本下状态不一致, 改为直接读 `globalThis.__pyExcParents`(带环保护)
3. **`@` 运算符缺失**: `x @ w` 在行中被当作装饰器上下文静默吞掉 — 解析器补 parseMm 层级(紧度介于 * 与一元之间) + binop 分发 `__matmul__`/`__rmatmul__`

## 引擎能力(历轮)

### Python (12 个新标准库模块 + 6 项引擎修复)
- **新模块**: bisect / operator / copy / enum / dataclasses(轻量 make_dataclass) / contextlib(suppress 等) / types(SimpleNamespace) / io(StringIO/BytesIO) / warnings / traceback / queue(Queue/LifoQueue/PriorityQueue) / abc(abstractmethod/ABC)
- **扩充**: itertools.accumulate/groupby/starmap/tee/cycle/takewhile/dropwhile/filterfalse/compress/pairwise/combinations_with_replacement/chain.from_iterable; deque 补全 extendleft/copy/count/index/remove/reverse/maxlen; math.comb/perm/isclose/fmod/dist; heapq.nsmallest/nlargest/merge; functools.wraps/cached_property/singledispatch; typing 与 collections.abc 泛型别名下标(Sequence[int])
- **引擎修复**: f-string `{x = }` 自文档语法(完整表达式 + repr); bool 按 int 子类参与算术(True+1 合法, True+'s' 仍 TypeError); timeit 关键字参数; PyNative 可挂属性(chain.from_iterable); deque 可迭代

### C++ (9 项 STL/语义扩展)
- **std::list**: push_front/pop_front/merge/unique/remove/sort/splice + erase 返回下一迭代器(strand_sort 的 it = lst.erase(it))
- **std::array**: 含嵌套 array<array<int,6>,6> 聚合花括号展开(带 pair 行保护, vector<pair> 行仍为 pair)
- **迭代器语义**: *it 解引用与赋值、it++ 增量(此前对象+1 变字符串)、迭代器相等比较(it != end 恒真导致死循环的根因)
- **模板**: 非类型模板参数(size_t N)、命名空间限定类型(graph::Graph<int> g)
- **其他**: =default 构造、函数默认参数、C 数组 __carray 标记(p[0] 语义区分指针指向 vector 与裸数组)、std::shuffle/mt19937/random_device、std::domain_error 等 9 个异常类(throw/catch/e.what())、memset、UINT32_MAX 常量族

### Go (虚拟时钟调度器 + 并发栈 + 死锁判定修正)
- **虚拟时钟**: vclock + 定时器队列 + watchdog 内联泵 — time.Sleep/After/Tick/NewTimer/NewTicker 零真实等待、确定性推进; 真实 setTimeout 兜底, 双触发幂等
- **真阻塞 Mutex**: Lock 排队 / Unlock 唤醒 / TryLock; RWMutex / Once / NewCond; sync.WaitGroup 新增 Go() 垫片(Go 1.25 语义)
- **sync/atomic**: Add/Load/Store/CompareAndSwap/Swap 全族(基于 ptrGet/ptrSet 的指针语义)
- **math/rand**: 确定性 LCG(Intn/Int63n/Perm/Shuffle/New)
- **语法与语义**: 裸 for range ch {}; select 各 case 通道只求值一次(time.After 双重求值注册到新通道的根因); 成员访问回退到普通对象字段(timer.C/ticker.C); 斜杠包路径注册短名(sync/atomic → atomic)
- **调度泵**: watchdog tick 进展检测 + 15s 停滞收敛 + 死锁判定; 虚拟定时器挂起不算死锁
- **死锁判定修正**: ① select 阻塞注册的 winner resolver 作用域缺陷(闭包引用未定义 res, TypeError 被泵吞掉 — select 阻塞路径此前从未通过); ② main 返回即程序退出(Go 语义, 泄漏 goroutine 不再误判死锁/不再 240s 自旋); ③ Ticker.Stop 同时停真实定时器链; ④ runTop 结束置 __done 终止全部兜底定时器(进程可退出); ⑤ wg.Go 垫片补自动 Done(Go 1.25 语义)

## 已知缺口
- C++: breadth_first_search.cpp(graph::Graph<int> 模板类实例化)、heap_sort.cpp / pancake_sort.cpp(运行时终止, 待定位)、kruskal.cpp(模板实参 N 解析)
- Go: gbe_mutexes(互斥竞争场景死锁判定待细化)、gbe_stateful-goroutines(1000 goroutine 压测 nil 解引用)
- Python: 相对导入(`from . import x`)未支持; select 单测存在跨用例偶发抖动(独立进程单跑恒绿)
- Go 标准库: container/heap(命名切片类型的接口方法分派)、regexp 贪婪边界与 RE2 全特性、json struct tag 未支持、io 仅内存 FS

## 复现方式

- 单元回归: `node download/samjs3/test_py.js` / `test_cpp.js` / `test_go.js`(三引擎 35/27/27)
- 专项测试: `node download/samjs3/test_pip_torch.js`(import 7 + pip 6 + torch 13 + numpy 4 + pandas 3 = 33/33); `node download/samjs3/test_go_stdlib.js`(37/37)
- 真实仓压测: 语料重建 `bash scripts/fetch_realcode.sh`(71 文件清单) → `node download/samjs3/real_probe.js`(29 主文件 + 驱动捆绑)
- 原始语料: /tmp/realcode/{py,cpp,go}/(临时目录), Go 驱动: download/samjs3/go_drivers/
- 页面构建: `node download/samjs3/assemble.js` → index.html
- 包源码: scripts/py_pkg/{torch,numpy,pandas}.py(嵌入 py.js, 改后重跑 scripts/py_patch8_import.js); Go 标准库: scripts/go_patch9*.js 系列
