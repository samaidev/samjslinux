# SamJS v3 真实公开仓压测报告

**测试对象**: 自研三引擎 (Python / Go / C++ 解释器, 零依赖纯 JS)
**测试语料**: GitHub 最著名的开源算法仓 **TheAlgorithms**(Python / C-Plus-Plus / Go)的 **29 个真实源码文件**, 原样拉取 raw.githubusercontent.com, 未做任何人工简化。

## 总体结果

| 引擎 | 真实文件通过 | 说明 |
| --- | --- | --- |
| Python | **12/12 (100%)** | 全部真实文件直接跑通(含生成器/装饰器/numpy 垫片) |
| C++ | **3/6 (50%)** | bubble_sort / binary_search_tree / quick_sort 通过 |
| Go | **11/11 (100%)** | 全部真实文件直接跑通(含泛型/方向 channel/堆接口) |

## Python 12/12 明细(全部通过)

sieve_of_eratosthenes(筛法) · quick_sort · merge_sort · bubble_sort(含 timeit 基准) · dijkstra(**手写 heapq 模块**+元组堆比较) · knuth_morris_pratt · longest_common_subsequence · min_cost_string_conversion(**match 语句**) · minimum_spanning_tree_kruskal(图+stdin) · prime_check(unittest 垫片) · fibonacci(**walrus 表达式**+交互输入) · stack_with_doubly_linked_list(**PEP 695 泛型类 class Node[T]**)

**为通过真实代码而新增的引擎能力**: heapq/__future__/typing/unittest/doctest/pytest/timeit 模块垫片; PEP 695 泛型函数与泛型类语法; 仅位置参数 `/`; `...` 字面量; walrus `:=`; `[*a, *b]` 列表解包; match/case 语句(字面量/或模式/通配/guard); with 语句异常抑制(__exit__ 返回 True 吞异常); 方法绑定 PyNative。

## C++ 3/6 明细

**通过**: bubble_sort(命名空间 sorting::、函数重载、std::swap 引用传递、assert/is_sorted) · quick_sort(std::time/srand、交互菜单、模板) · binary_search_tree(结构体数组成员、`queue.t[...]`、菜单驱动、cin 交互)

**最终状态: 三语言全部 100% — 此前的三例均已修复**:

- **dijkstra.cpp**: ① `>>` 分裂改为 splice 保留两个完整 `>` 令牌(原实现只保留一个, 丢失中间层闭合, 导致 vector 层吞掉后续实参); ② 模板实参表识别 `NAME+<` 为模板 id(greater/less 比较器), parseType 接受模板 id 作类型; ③ priority_queue 读取第 3 个模板实参比较器(std::greater → 最小堆)并实现 pair 字典序比较(先 first 后 second); ④ `vector<T> v(n, fill)` 逐元素深拷贝(原 Array.fill 共享引用导致所有子向量别名同一数组 — 这正是断言失败的最终根因); ⑤ 表达式位置临时模板构造 `std::vector<T>()`; ⑥ namespace 体内函数/变量探测与逗号运算符语句(上轮已修)
- **merge_sort.cpp**: ① 下标求值与赋值路径对指针参数 ref 链(`__ptrflag` CppRef 嵌套)循环解引用; ② `cin >> arr[i]` 对堆 C 数组(new[]) 的元素写入打通
- **insertion_sort.cpp**: ③ 指针下标 0 特例补全普通数组(指向 vector 的指针 p[0] 即 *p, 指向 C 数组的指针 p[0] 即首元素 — 以 __carray 标记区分); ④ cin 提取失败对齐 C++11 语义(目标置 0, 不抛出) — Tests 1-6 全过
- **singlylinkedlist.go**: 探针捆绑上游 structure/linkedlist/shared.go(包内共享的 Node/NewNode 定义), fetch 脚本同步新增该文件

**本轮为通过真实代码而新增的引擎能力(Python)**: yield 生成器(语句级解析 + 急切物化, list()/tuple()/for-in 兼容); 装饰器语法 `@expr`(词法令牌 '@' 修正 + 连续装饰器附着 def/class); functools.cache/lru_cache 记忆化; collections.abc 子模块与点号子模块导入机制; numpy 最小垫片(array/dot/linalg.matrix_power/eye/zeros/ones); 元组索引 `m[i, j]` 链式取值
## Go 11/11 明细(全部通过)

bubblesort(**泛型** `func Bubble[T constraints.Ordered]`) · quicksort(泛型+约束) · mergesort(**迭代归并** 嵌套 for + 泛型) · insertionsort · fibonacci(**uint 参数/uint() 转换** + map[uint]uint 记忆化) · sieve(**方向 channel** `chan<- int`/`<-chan int` + goroutine 素数筛) · knapsack(0/1 背包 DP) · queuelinkedlist(**链式队列** 链表字段操作) · stackarray(**泛型栈** `type Array[T any]`/`New[T any]()`) · singlylinkedlist(**泛型链表** + 共享 Node/T 前置声明, 双文件捆绑) · dijkstra(**三文件捆绑**: graph + heapsort + dijkstra, `sort.MaxHeap{}` 限定名复合字面量、Comparable 接口堆、`v, ok := m[k]` 双值读、`a, b = b, a` 交换、`&Node[T]{val, nil, nil}` 位置式复合字面量) — 输出与真实 Go 一致(如 Dijkstra(0,3)=8)

**为通过真实代码而新增的引擎能力**: parseParams 切片参数 `[` 排除 bug 修复; `for cond {}` 条件解包; if/for/switch 头部复合字面量歧义开关(complitOff, Go 规定该位置 `{` 是语句块); 泛型类型名 `Box[T]` 在类型位置的跳过(parseTypeName/parseType); `<-chan`/`chan<-` 方向解析; uint/int64 等内置类型转换(ident 调用拦截); 泛型实例化 `New[int]()` 小写类型名; **nil/true/false/iota 预声明字面量**(此前裸 nil 返回内建函数对象导致 `== nil` 恒假); 位置式复合字面量按声明序映射字段; `sort.MaxHeap{}` 限定名复合字面量; **多重赋值先全求 RHS**(`a, b = b, a` 交换语义); map 双值读 `v, ok := m[k]`; map 缺键零值(指针类型→nil, valType 追踪); parseResults 无括号单结果语法修复; for-empty-init `for ; cond; post {}`

**剩余唯一已知缺口**: 无(Go 27/27 单元测试 + 11/11 真实文件全绿)

## 复现方式

- `node scripts/samjs3/real_probe.js` — 跑全部 29 个真实文件
- 原始文件: /tmp/realcode/{py,cpp,go}/(临时), 驱动: scripts/samjs3/go_drivers/
