# Mermaid 图表

在编辑视图中单击图表修改源码，把光标移到代码块外即可更新预览。点击图表右上角的放大按钮，查看大图。

## 流程图

```mermaid
flowchart LR
    A[打开笔记] --> B[编辑内容]
    B --> C{需要修改吗}
    C -->|是| B
    C -->|否| D[保存文档]
```

## 时序图

```mermaid
sequenceDiagram
    participant Author as 作者
    participant App as MDViewer
    participant Disk as 本机磁盘
    Author->>App: 修改文档
    Author->>App: 按下 Ctrl + S
    App->>Disk: 检查原文件版本
    Disk-->>App: 版本一致
    App->>Disk: 写入文件
    App-->>Author: 已保存
```

## 类图

```mermaid
classDiagram
    Notebook "1" *-- "*" Note
    Note "1" o-- "*" Diagram
    class Note {
        +String title
        +String markdown
        +save()
    }
```

## 甘特图

```mermaid
gantt
    title 写作计划
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 准备
    收集资料 :done, prep, 2026-12-01, 3d
    列出大纲 :done, outline, after prep, 2d
    section 写作
    撰写初稿 :active, draft, after outline, 5d
    校对定稿 :proof, after draft, 2d
```

## 思维导图

```mermaid
mindmap
  root((本地笔记))
    写作
      大纲
      任务清单
    排版
      数学公式
      Mermaid 图表
    分享
      HTML
      PDF
```
