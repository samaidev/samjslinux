# SamJS v3 真实公开仓压测报告

**测试对象**: 自研三引擎 (Python / Go / C++ 解释器, 零依赖纯 JS)
**测试语料**: GitHub 最著名的开源算法仓 **TheAlgorithms**(Python / C-Plus-Plus / Go)的 **29 个真实源码文件**, 原样拉取 raw.githubusercontent.com, 未做任何人工简化。

## 总体结果

| 引擎 | 真实文件通过 | 说明 |
| --- | --- | --- |
| Python | **12/12 (100%)** | 全部真实文件直接跑通 |
| C++ | **3/6 (50%)** | bubble_sort / binary_search_tree / quick_sort 通过 |
| Go | 0/11 | 真实仓使用泛型语法(func Bubble[T constraints.Ordered]), 解析缺口待修 |

## Python 12/12 明细(全部通过)

sieve_of_eratosthenes(筛法) · quick_sort · merge_sort · bubble_sort(含 timeit 基准) · dijkstra(**手写 heapq 模块**+元组堆比较) · knuth_morris_pratt · longest_common_subsequence · min_cost_string_conversion(**match 语句**) · minimum_spanning_tree_kruskal(图+stdin) · prime_check(unittest 垫片) · fibonacci(**walrus 表达式**+交互输入) · stack_with_doubly_linked_list(**PEP 695 泛型类 class Node[T]**)

**为通过真实代码而新增的引擎能力**: heapq/__future__/typing/unittest/doctest/pytest/timeit 模块垫片; PEP 695 泛型函数与泛型类语法; 仅位置参数 `/`; `...` 字面量; walrus `:=`; `[*a, *b]` 列表解包; match/case 语句(字面量/或模式/通配/guard); with 语句异常抑制(__exit__ 返回 True 吞异常); 方法绑定 PyNative。

## C++ 3/6 明细

**通过**: bubble_sort(命名空间 sorting::、函数重载、std::swap 引用传递、assert/is_sorted) · quick_sort(std::time/srand、交互菜单、模板) · binary_search_tree(结构体数组成员、`queue.t[...]`、菜单驱动、cin 交互)

**未通过(已定位根因)**:
- merge_sort / insertion_sort: 指针区间语义 `vector<int> L(arr+l, arr+l+n1)` 与 `(*arr)[i]` 混用 — 已实现 `__ptrarith` 指针算术与指针参数绑定, 剩余一个下标场景抛错(指针与裸数组双重语义冲突), 需继续调试
- dijkstra.cpp: `std::vector<std::vector<std::pair<int,int>>>` 三重模板闭合 `>>>` 在个别表达式上下文仍解析失败

**为通过真实代码而新增的引擎能力**: 函数重载(按实参个数分发) · 命名空间(递归展平 `sorting::bubble_sort` 限定名) · int64_t/uint64_t 等定宽类型 · `std::numeric_limits<T>::max/min` · std::begin/end/assert/is_sorted/size/time/NULL · 花括号字面量 `{10,'c'}`→pair · `>>` 模板闭合令牌分裂 · 指针参数引用语义(__ptrflag) · swap 通过引用交换实参

## Go 0/11 说明

真实 Go 代码使用了 **Go 1.18+ 泛型**(`func Bubble[T constraints.Ordered](arr []T) []T`、`type Singly[T any] struct`、`NewStack[int]()` 实例化)与 **方向 channel**(`<-chan`/`chan<-`)。解析器已补: 泛型函数类型参数跳过、泛型接收者 `(s *Array[T])`、泛型类型声明、泛型实例化 `Name[T](...)`。剩余: 泛型函数跳过逻辑与实参解析的一个交互 bug(待修), 修完后 11 个文件(driver 已备好)即可进入运行时测试阶段。

## 复现方式

- `node scripts/samjs3/real_probe.js` — 跑全部 29 个真实文件
- 原始文件: /tmp/realcode/{py,cpp,go}/(临时), 驱动: scripts/samjs3/go_drivers/
