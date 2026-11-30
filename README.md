# SamJS Linux — 浏览器里的模拟 Linux 终端

samaidev/samjslinux 收录两个纯浏览器模拟项目，均为**单文件、无依赖、离线运行**：

| 文件 | 说明 |
| --- | --- |
| **samjs-linux.html** | ⭐ 主打项目：模拟 Linux 终端，**内置 python3 / go run / g++ "假模拟"解释器**，可直接"运行"三种语言的常用语法子集 |
| alpine-js.html | Alpine Linux 3.20 风格模拟器：busybox ash shell、VFS、/proc、100+ 命令、apk 包管理（不含语言解释器） |

## SamJS Linux (samjs-linux.html)

浏览器打开即用，无需服务器。点工具栏按钮可直接运行示例。

```console
sam@samjs:~$ python3 hello.py
Hello, SamJS!
[1] Hello, Alpine!
...
sam@samjs:~$ go run hello.go
Hello from Go (simulated)!
1+2+...+10 = 55
sam@samjs:~$ g++ hello.cpp -o hello && ./hello
Hello from C++ (simulated)!
sum = 55
```

### 语言模拟范围（假模拟 = 内置 JS 解释器执行常用语法子集）

- **python3**：变量/四则、f-string、if-elif-else、for/while、def 函数（递归）、列表/字典/元组、
  `print(len/sum/sorted/max/min/int/float/str/range...)`、字符串与列表/字典常用方法、`math`/`random` 模块、
  `input()` 交互、REPL（`python3` 直接进入）；`class`/`try`/`lambda` 等不支持 → 明确报错
- **go**：package main、`import fmt/math/strings/strconv`、func（含多返回值）、`:=`/var/const、
  for 三种形式 + range、if-else、switch、切片与 map 字面量、`fmt.Println/Printf/Sprintf`；
  **编译期检查未定义变量**，报错格式与真 Go 一致（`./x.go:5:2: undefined: y`）；goroutine/指针/struct 不支持
- **g++**：`#include`(iostream/string/vector/cmath...)、using namespace std、函数/递归、`cout <<`/`cin >>`、
  if/for/while/range-for、`vector`/`string` 常用方法、`to_string/stoi/sqrt/max...`；
  **编译期检查未声明变量**，报错格式仿 g++（`x.cpp:5:3: error: 'y' was not declared in this scope`）；
  编译产物可 `./hello` 运行；class/指针/模板不支持

### 其它命令

`ls cd pwd cat echo mkdir rm cp mv grep wc nano(模拟编辑器) neofetch uname date history help clear reset` 等；
支持 `>`/`>>` 重定向与 `&&` 连接；文件系统存 localStorage，"重置"恢复出厂示例。

### 运行测试

48 项 Node 逻辑测试（三种解释器 + 文件系统 + 错误路径）全部通过：

```bash
node scripts/test_samjs.js
```

## Alpine JS (alpine-js.html)

- busybox ash 风格 shell：管道、重定向、`&&`/`||`、命令替换、glob、后台任务
- 虚拟文件系统：目录/文件/符号链接，localStorage 持久化，快照导出/导入
- 动态 /proc /dev /sys，100+ 内置命令，本地 apk 软件仓库
- 登录提示符后输入 `root` 回车进入；`help` 查看命令

## 使用注意

- 两个页面均为纯前端模拟，网络命令（ping/wget 等）为模拟实现
- 状态保存在浏览器 localStorage，清除浏览器数据或点"重置"可恢复出厂
