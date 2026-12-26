# MDViewer

[简体中文](README.md) · **English**

MDViewer is an offline Markdown editor for Windows x64. Write with inline formatting, switch to the Markdown source, or read the finished page. All three views use the same text, so switching views leaves your Markdown intact.

![MDViewer showing the file tree, formatting toolbar, and an editable sample note](docs/preview.png)

## Get started

**To run MDViewer**, you need Windows x64 with .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. If you already have a built copy, double-click `MDViewer.exe`. You can copy the executable to another PC with the same prerequisites. Running it requires no Node.js installation, account, or internet connection.

**To build from a GitHub checkout**, install Node.js 24 with npm. The build also uses the Windows .NET Framework C# compiler, `curl.exe`, and `tar.exe`. Run these commands in PowerShell from the repository root.

```powershell
npm.cmd ci
npm.cmd run build
.\MDViewer.exe
```

The first build downloads npm dependencies and the WebView2 SDK. The build script verifies the SDK archive against a pinned SHA-256 digest. Close the running copy of `MDViewer.exe` before rebuilding it.

Press **Ctrl + O** to open a file or **Ctrl + Shift + O** to browse a folder. You can also drag files or folders onto the app window or executable, or pass a path on the command line.

```powershell
.\MDViewer.exe "D:\Notes\Project plan.md"
.\MDViewer.exe "D:\Notes"
```

## Find your way around

MDViewer starts in Simplified Chinese. Press **Ctrl + ,** (comma) to open Settings. Under **界面语言 / Language**, choose **English** and click **Apply**. To switch back, select **简体中文** and click **应用**. The change takes effect in open windows and persists across restarts.

Switching languages leaves your notes, sample documents, and file names unchanged. Windows supplies some dialog buttons in the system language.

| Control | What it does |
| --- | --- |
| **编辑** · Edit | Shows formatting as you write. Move the caret into formatted text to edit the markup. Click a task checkbox to toggle it. |
| **源码** · Source | Shows the Markdown text with line numbers. Use it for complex nesting or custom syntax. |
| **阅读** · Read | Renders the full document, including footnotes and reference links. Double-click a paragraph to return to editing. |
| **文件** · Files | Lists subfolders and text files in the selected folder. Open multiple notes in separate tabs. |
| **大纲** · Outline | Lists document headings. Click a heading to jump to it. |
| **设置** · Settings | Changes the interface language, theme, typeface, text width, line spacing, and auto-save mode. The status bar controls zoom, encoding, and line endings. |

MDViewer starts with a **VS Code**–inspired dark gray workspace and blue status bar. Open **Settings → Theme** to preview **Sublime** (Monokai), Light, Dark, or System. All themes share a compact layout. Switching themes keeps the same interface font sizes, spacing, and document zoom. Click **Apply** to save or press Esc to cancel. The sun and moon button in the sidebar switches between Light and the last dark theme you selected.

On first launch, MDViewer puts editable [sample notes](examples) in `%LOCALAPPDATA%\MDViewer\示例笔记`. To return to them, open the **…** menu and select **About MDViewer → Open examples**.

## Code blocks

In **编辑** (Edit), a complete fenced code block shows the code and a language label in the lower-right corner. Click the label, then the arrow to browse common languages. Type to filter the list or enter a custom language. Leave the field blank for plain text. Press **Ctrl + /** to view and edit the original fences in Source.

## Diagrams and math

Choose **更多格式** → **Mermaid 图表** from the toolbar dropdown to insert a flowchart, or paste this entire block, including the backticks, into a note. In **编辑**, click the diagram to edit its source. Press Esc or move the caret outside the block to render it again. Use the expand button in the upper-right corner to zoom in.

````markdown
```mermaid
flowchart LR
    A[Write a note] --> B{Ready to share?}
    B -->|Yes| C[Export HTML]
    B -->|No| A
```
````

Mermaid runs locally. Reading view, HTML exports, and printouts use static diagrams. Interactive actions and remote resources are disabled. Each diagram has a 50,000-character limit and a 10-second rendering timeout. If rendering fails, the editor shows the error and preserves the source. See [Mermaid examples](examples/Mermaid%20图表.md) for more diagrams.

![A local Mermaid flowchart displayed in MDViewer’s reading view](docs/mermaid.png)

KaTeX renders inline math such as `$E = mc^2$` and display math between pairs of dollar signs.

```markdown
$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$
```

## Tables, images, and sharing

- **Tables.** Choose a size from the toolbar or click any cell in Edit mode to type in place. Use Tab and Shift + Tab to move between cells. Enter moves down and adds a row at the bottom. Press Esc, click Done, or click outside the table to finish. Changes are kept and can be undone with Ctrl + Z.
  - Use the table toolbar or right-click a cell to insert a row below, insert a column to the right, delete the current row or column, or set column alignment. The header row and last column are protected.
  - Paste tab-separated data from a spreadsheet into a cell. Alt-click a cell to edit the Markdown directly, or switch to Source mode for complex tables.
- **Images.** Click an image in Edit to show its path while keeping the preview visible. Edit the path directly or use the folder button to pick a local image. Press Enter to apply or Esc to cancel. The image button inserts a local file reference. Saved notes use relative paths for images on the same drive. Pasting a PNG screenshot into `Project.md` writes the image to a sibling folder named `Project.assets`. Undoing the reference leaves the image on disk. Keep the relative paths intact when moving or copying the note.
- **Links.** Ctrl-click a link in Edit or click it in Read. Relative links to Markdown files open in MDViewer. Web and email links ask for confirmation before opening an external app.
- **HTML and PDF.** Choose **…** → **导出 HTML** to create a self-contained page with local images, diagrams, and math fonts. Check the embedded content before sharing. Press **Ctrl + P** to print or choose a PDF destination in the print dialog.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New note / Open file / Open folder | Ctrl + N / Ctrl + O / Ctrl + Shift + O |
| Save / Save As | Ctrl + S / Ctrl + Shift + S |
| Next tab / Previous tab / Close tab | Ctrl + Tab / Ctrl + Shift + Tab / Ctrl + W |
| Undo / Redo | Ctrl + Z / Ctrl + Y |
| Find / Replace | Ctrl + F / Ctrl + H |
| Bold / Italic / Inline code | Ctrl + B / Ctrl + I / Ctrl + E |
| Insert link | Ctrl + K |
| Heading levels 1–6 / Paragraph | Ctrl + 1 through Ctrl + 6 / Ctrl + 0 |
| Toggle Source | Ctrl + / |
| Toggle Read | Ctrl + Shift + V |
| Open Settings | Ctrl + , (comma) |
| Toggle sidebar | Ctrl + Shift + L |
| Toggle focus mode / Exit focus mode | F11 / Esc |
| Zoom in or out | Ctrl + Plus or Minus, or Ctrl + mouse wheel |
| Print or save as PDF | Ctrl + P |
| Open the shortcut guide | F1 |

## Saving and recovery

Auto-save is off by default. Open **Settings → Auto-save**, choose a mode, and click **Apply**. You can still save manually with Ctrl + S.

| Mode | When MDViewer writes a modified file |
| --- | --- |
| 移动光标时 · On cursor movement | When you click a different position or move the cursor with the arrow keys. Typing alone does not trigger a save. |
| 停止输入后 · After a pause | Each edit restarts the delay. |
| 定时保存 · At intervals | The first edit starts the timer. Saving continues at intervals even while you type. |
| 切换标签页或窗口时 · On tab or window change | When you switch to another document or leave the MDViewer window. |

Both timers accept whole seconds from 1 to 3600 and default to 3 seconds. Press Ctrl + S once for new documents and recovered drafts before auto-save can update them. The status bar shows **Auto-saved** after a successful write.

MDViewer writes a temporary file and checks the original for external changes before replacing it. If another app changes or deletes the file, or a write fails, MDViewer pauses auto-save and keeps your edits. Press Ctrl + S to resolve the issue or Ctrl + Shift + S to save a separate copy.

After about half a second without typing, MDViewer saves a local recovery draft. After an unexpected exit, it reopens recoverable drafts without overwriting the originals. Choosing **不保存** (Don't Save) when closing a note discards its draft.

Preferences, recent paths, and drafts live in `%LOCALAPPDATA%\MDViewer\WebView`. Native loader files live in `%LOCALAPPDATA%\MDViewer\Runtime`. MDViewer leaves Windows file associations and firewall rules unchanged.

## File support and limits

- Open local `.md`, `.markdown`, `.mdown`, `.mkd`, `.mkdn`, `.mdx`, and `.txt` files. MDX is treated as text. Raw HTML appears as text in previews and exports. Remote images appear as offline placeholders.
- Each document or local image can be up to 16 MiB. Documents over 500,000 characters or 6,500 lines open in Source with inline formatting and outline generation disabled.
- New notes use UTF-8 and CRLF. MDViewer recognizes UTF-8 and BOM-marked UTF-16/32. If a file without a BOM fails UTF-8 decoding, MDViewer tries GB18030. Saving normalizes mixed line endings to the predominant style unless you select another style in the status bar.

## Development

After installing dependencies, run `npm.cmd run check` to build and run all three test suites. To run them individually after a build, use the following commands.

| Command | Coverage |
| --- | --- |
| `npm.cmd test` | Markdown, math, Mermaid examples, and table editing |
| `npm.cmd run test:ui` | Browser interactions in a separate headless Chrome or Edge session. Set `CHROME_PATH` if needed. |
| `npm.cmd run test:desktop` | Windows integration with an isolated data directory and test save destinations under `build` |

The [desktop host](desktop) handles native dialogs and file I/O. The [editor](src) contains the CodeMirror integration, rendering, and recovery logic. See [tools](tools) for the build scripts, [tests](tests) for the test suites, and [third-party notices](THIRD-PARTY-NOTICES.txt) for the bundled licenses.
