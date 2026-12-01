# SamJS v3 真实公开仓压测报告

**测试对象**: 自研三引擎 (Python / Go / C++ 解释器, 零依赖纯 JS)
**测试语料**: GitHub 最著名的开源算法仓 **TheAlgorithms**(Python / C-Plus-Plus / Go) + **gobyexample** 并发系列, 共 **71 个真实源码文件**, 原样拉取 raw.githubusercontent.com, 未做任何人工简化。

## 总体结果

| 引擎 | 单元测试 | 真实文件 | 说明 |
| --- | --- | --- | --- |
| Python | 35/35 | **26/26** | 12 个新标准库模块垫片 + f-string 调试语法 / bool 算术 / timeit kwargs 修复 |
| C++ | 27/27 | **12/16** | list/array/RNG/std 异常类/迭代器语义; 4 个已知缺口见文末 |
| Go | 27/27 | **24/26** | 虚拟时钟调度器 + select 阻塞注册 resolver 根因修复 + main 返回即退出语义 + 真阻塞 Mutex + sync/atomic + math/rand + 裸 for range + wg.Go; gobyexample 并发语料 12/14 绿 |

## 本轮新增引擎能力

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
- select 单测存在跨用例偶发抖动(独立进程单跑恒绿)

## 复现方式

- 单元回归: `node download/samjs3/test_py.js` / `test_cpp.js` / `test_go.js`(三引擎 35/27/27)
- 真实仓压测: 语料重建 `bash scripts/fetch_realcode.sh`(71 文件清单) → `node download/samjs3/real_probe.js`(29 主文件 + 驱动捆绑)
- 原始语料: /tmp/realcode/{py,cpp,go}/(临时目录), Go 驱动: download/samjs3/go_drivers/
- 页面构建: `node download/samjs3/assemble.js` → index.html(本仓库根, 与 workspace 副本一致)
