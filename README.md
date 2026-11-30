# Alpine JS — 浏览器里的 Alpine Linux

从零用 JavaScript 实现的 Alpine Linux 风格操作系统模拟器。**单文件、无依赖、离线运行**——整个"系统"就是 `alpine-js.html` 这一个文件，用浏览器打开即可使用。

## 特性

- **busybox ash 风格 shell**：管道、重定向、`&&`/`||`、命令替换、环境变量、glob、后台任务等
- **虚拟文件系统 (VFS)**：目录/文件/符号链接，通过 localStorage 持久化，支持快照导出/导入
- **动态 /proc /dev /sys**：`cpuinfo`、`meminfo`、`uptime`、`mounts` 等实时生成
- **内置 100+ 命令**：`ls`、`cd`、`cat`、`grep`、`sed`、`vi`、`apk`、`git`、`md5sum`(真实实现)、`neofetch`、`setup-alpine` 等
- **本地 apk 软件仓库**：`apk add nano tree jq curl git htop cowsay sl` 等可安装扩展命令
- **移动端适配**：触摸工具栏、隐藏输入框捕获键盘，手机上也能用

## 快速开始

```bash
# 直接用浏览器打开
xdg-open alpine-js.html
```

登录提示符出现后输入 `root` 回车即可进入系统。

```console
localhost:~# neofetch
localhost:~# apk add cowsay && cowsay "hello alpine js"
localhost:~# help        # 查看全部内置命令
```

## 修改说明 (v1.0.1)

- 头部新增 GitHub 仓库入口按钮
- 源码注释中标注开源仓库地址
- 版本号 1.0.0 → 1.0.1

## 使用注意

- 所有状态保存在浏览器 localStorage 中，"重置"按钮恢复出厂文件系统
- 网络相关命令 (`ping`/`wget`/`nslookup` 等) 为模拟实现，真实跨域请求受浏览器限制
