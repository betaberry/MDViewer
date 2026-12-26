# MDViewer

一款用于 Windows 的本地 Markdown 编辑器。双击项目根目录的 **MDViewer.exe** 即可启动，按 **Ctrl + O** 打开自己的笔记。也可以把文件或文件夹拖进窗口，或拖到程序图标上。

![MDViewer 编辑界面](docs/preview.png)

## 开始使用

- **编辑** 就地显示常用排版。将光标移到相应位置即可修改标记，任务框可以直接勾选。
- **源码** 显示带行号的 Markdown 原文，可编写复杂嵌套、HTML 文本或其他扩展语法。按 Ctrl + / 切换。
- **阅读** 显示排版后的整篇文档。双击普通段落可以返回编辑。按 Ctrl + Shift + V 切换。
- **文件** 选择本地文件夹后，侧栏会列出其中的子文件夹、Markdown 和文本文件。标签页互相独立。
- **大纲** 点击标题跳转到相应位置。F11 可隐藏工具栏和侧栏，Esc 退出专注模式。
- **偏好设置** 可以修改外观、正文字体、列宽和行距。底部状态栏支持调整字号、保存编码和换行符。

首次启动时会在 `%LOCALAPPDATA%\MDViewer\示例笔记` 下放置三份可修改的文档和一张插图。它们也在源码目录的 [examples](examples) 文件夹里。按 F1 可查看[快捷键](examples/快捷键.md)，从右上角「更多操作 → 关于 MDViewer」可重新打开示例文件夹。

## 常用操作

| 操作 | 快捷键 |
| --- | --- |
| 新建、打开、打开文件夹 | Ctrl + N、Ctrl + O、Ctrl + Shift + O |
| 保存、另存为 | Ctrl + S、Ctrl + Shift + S |
| 切换、关闭标签 | Ctrl + Tab、Ctrl + W |
| 撤销、重做 | Ctrl + Z、Ctrl + Y |
| 查找、替换 | Ctrl + F、Ctrl + H |
| 加粗、斜体、行内代码 | Ctrl + B、Ctrl + I、Ctrl + E |
| 插入链接 | Ctrl + K |
| 一级至六级标题、恢复正文 | Ctrl + 1 至 6、Ctrl + 0 |
| 切换侧栏、进入专注模式 | Ctrl + Shift + L、F11 |
| 放大、缩小 | Ctrl + 加号、Ctrl + 减号，也可按住 Ctrl 滚动滚轮 |
| 打印或保存为 PDF | Ctrl + P |

### 表格、图片和链接

点击表格按钮选择行列数，在对话框内输入内容。点击已有表格的单元格可修改单元格、行列和对齐方式，也可以从电子表格粘贴制表符分隔的数据。按住 Alt 点击表格或切换源码可编辑原始标记。极大的表格及结构特殊的表格请使用源码视图。

工具栏的图片按钮会插入本地图片引用。对于已保存的笔记，位于同一磁盘上的图片使用相对路径。粘贴 PNG 截图时，程序会把图片写到笔记旁的同名 `.assets` 文件夹，例如 `读书笔记.assets`。撤销引用或放弃修改时图片文件会保留。移动或另存文档时，请保留相对路径或一起复制图片目录。

在编辑视图中按住 Ctrl 单击链接，在阅读视图中直接单击。相对路径的 Markdown 链接在应用内打开。外部网页或邮件链接在确认后才会交给系统默认应用。

### 数据与恢复

- 文件由 Ctrl + S 或保存按钮写入。新文档默认为 UTF-8 和 CRLF。已有文档自动识别 UTF-8、带 BOM 的 UTF-16/32，或在 UTF-8 解码失败时尝试 GB18030。混合换行的文档在保存时统一为主要换行符。可在状态栏改选。
- 保存时先写临时文件，检查磁盘版本后再替换原件。若其他程序改动或删除了文件，可取消、另存或明确选择覆盖。若要保留新旧两份内容，优先选「另存为」。
- 未保存的修改在暂停输入约半秒后写入本机恢复草稿。异常退出后重新启动，会自动打开可恢复的草稿。草稿只用于意外恢复，不会自动覆盖原文件。关闭时选「不保存」会丢弃对应草稿。
- 偏好、最近打开的路径和恢复草稿保存在 `%LOCALAPPDATA%\MDViewer\WebView`，本机加载组件在 `Runtime` 下。程序不会改动默认打开方式、注册表文件关联或防火墙规则。
- 原文和预览分离，切换视图不会把文档重新序列化。阅读和导出时按文本显示原始 HTML，避免执行其中的脚本。网络图片显示离线占位，本地图片正常显示。使用「更多操作 → 导出 HTML」可将本地图片和公式字体一并嵌入网页。分享前请检查内容。
- 支持本地磁盘上的 `.md`、`.markdown`、`.mdown`、`.mkd`、`.mkdn`、`.mdx` 和 `.txt`。MDX 按文本处理。单个文档或本地图片上限为 16 MiB。超过 50 万字符或 6500 行的文件默认使用源码视图，跳过即时排版和大纲计算。
- 公式使用 KaTeX，代码高亮覆盖常见语言。脚注、引用式链接等以阅读视图为准。Mermaid 图表以源码显示。

## 运行与构建

适用于装有 .NET Framework 4.8 和 Microsoft Edge WebView2 运行时的 Windows x64。打开程序不需要 Node.js、Python、账户或在线服务。可以把单个 `MDViewer.exe` 复制到满足上述条件的电脑运行。

修改和构建源码时使用 Node.js 24、npm、Windows 自带的 .NET Framework C# 编译器、curl.exe 和 tar.exe。在项目根目录执行下列命令。第一次安装和构建需要下载 npm 依赖和校验过 SHA-256 的 WebView2 SDK。同一副本正在运行时，请先关闭它再重新编译。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run test:ui
npm.cmd run test:desktop
```

也可以执行 `npm.cmd run check` 依次完成构建、单元测试、界面测试和 Windows 集成测试。界面测试使用本机 Chrome 或 Edge 的独立无头会话，必要时设置 `CHROME_PATH`。桌面验证版使用 `build` 内的隔离目录和模拟的保存目标，不会覆盖正式程序的用户数据。

```powershell
.\MDViewer.exe "D:\笔记\示例.md"
.\MDViewer.exe "D:\笔记"
```

| 路径 | 内容 |
| --- | --- |
| [desktop](desktop) | C# WinForms、WebView2 宿主、系统文件对话框和磁盘读写 |
| [src](src) | CodeMirror 编辑器、实时排版、阅读渲染、界面与恢复草稿 |
| [examples](examples) | 入门笔记、语法示例、快捷键和插图 |
| [tools](tools) | 构建脚本与插图生成脚本 |
| [tests](tests) | Markdown、浏览器交互、Windows 集成测试 |
| [第三方许可](THIRD-PARTY-NOTICES.txt) | 随程序内嵌的开源组件和 WebView2 许可 |

构建结果在根目录的 `MDViewer.exe`。程序内也可通过「关于 MDViewer」查看第三方许可。
