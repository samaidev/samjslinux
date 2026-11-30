# SamJS Linux — 浏览器里的 Linux 终端 + 真实编译运行

samaidev/samjslinux 收录两个纯浏览器模拟项目：

| 文件 | 说明 |
| --- | --- |
| **samjs-linux.html** (v2) | ⭐ 主打：模拟 Linux 终端 + **三种语言真实编译运行**（Pyodide / Go 官方服务 / godbolt 真 g++），单文件 |
| alpine-js.html | Alpine Linux 3.20 风格模拟器：busybox ash shell、VFS、/proc、100+ 命令、apk 包管理 |

## SamJS Linux v2 — 真实运行时

浏览器打开即用。**联网时自动使用真实编译器/运行时；离线自动回退到内置模拟解释器**（常用语法子集，明确报错）。

```console
sam@samjs:~$ python3 real_py.py          # 真实 CPython (Pyodide WASM)
猫 说: 喵
捕获异常: division by zero
md5(samjs) = 71611113886d733e7961cb27020e70c3
100以内素数: [2, 3, 5, 7, ..., 89, 97]

sam@samjs:~$ go run real_go.go           # Go 官方编译服务 (play.golang.org)
go     2
is     2
real go compiler

sam@samjs:~$ g++ real_cpp.cpp -o rc && ./rc   # 真实 g++ 13.2 (godbolt.org)
count = 42
lang: c++
map[samjs] = 2026
real g++ 13.2 (STL)
```

### 三种语言的真实能力

- **python3 = Pyodide (CPython WASM)**：完整 CPython——类/异常/装饰器/推导式/生成器、hashlib/json/datetime 等标准库、`import numpy` 等第三方包（自动下载）、`input()` 交互、多行 REPL（行尾 `:` 续行）
- **go = Go 官方编译服务**：完整 Go 语言——goroutine/channel/defer/interface/泛型/全部标准库；编译错误与真 Go 完全一致
- **g++ = godbolt.org 真 g++ 13.2**：完整 C++20——STL 容器/模板/类/lambda/异常；`cin >>` 从 stdin 面板读取；编译错误为 g++ 原文

### 终端功能

- **stdin 面板**：工具栏 `stdin` 按钮 → 程序的 `input()` / `cin >>` / `scanf` 从这里逐行读取
- **■停止 / Ctrl+C**：所有真实运行时跑在 Web Worker 里，死循环可一键终止，不卡界面
- **nano**：CodeMirror 语法高亮编辑器（Python/Go/C++/Markdown），降级为纯文本
- 文件系统存 localStorage；`>`/`>>` 重定向、`&&` 连接、40+ shell 命令、neofetch
- 工具栏一键运行示例；`help` 查看全部命令；`reset` 恢复出厂

### 运行测试

51 项 Node 逻辑测试（三种解释器回退路径 + 文件系统 + 错误处理）全部通过：

```bash
node scripts/test_samjs.js
```

浏览器端到端验证：Pyodide（类/异常/hashlib）、g++（STL+stdin+编译错误）、Go（map/sort/strings.Builder）、■停止、CodeMirror 均实测通过。

## Alpine JS (alpine-js.html)

- busybox ash 风格 shell：管道、重定向、命令替换、glob、后台任务
- 虚拟文件系统：目录/文件/符号链接，localStorage 持久化，快照导出/导入
- 动态 /proc /dev /sys，100+ 内置命令，本地 apk 软件仓库
- 登录提示符后输入 `root` 回车进入

## 使用注意

- 真实运行时首次加载：python3 需下载 Pyodide（约 10MB，10~30 秒），g++/go 走网络 API（秒级）
- 三个服务均为公开免费服务（jsdelivr CDN / play.golang.org / godbolt.org），代码会提交给对应服务执行，请勿粘贴敏感信息
- 清除浏览器数据或点"重置"可恢复出厂文件系统
