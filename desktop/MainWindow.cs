using System;
using System.Linq;
using System.IO;
using System.Collections.Generic;
using System.Windows.Forms;
using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

namespace MDViewer {
    internal sealed class Request {
        public int id { get; set; }
        public string method { get; set; }
        public string path { get; set; }
        public string text { get; set; }
        public string name { get; set; }
        public string encoding { get; set; }
        public string eol { get; set; }
        public string stamp { get; set; }
        public string target { get; set; }
        public string folder { get; set; }
        public string[] others { get; set; }
        public bool dirty { get; set; }
        public bool dark { get; set; }
        public bool saveAs { get; set; }
        public bool automatic { get; set; }
    }

    internal sealed partial class MainWindow : Form {
        const string Origin = "https://mdviewer.local/";
        readonly WebView2 web = new WebView2();
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
        readonly Dictionary<string,string> opened = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        readonly Dictionary<string,byte[]> assets = new Dictionary<string,byte[]>();
        readonly string[] startup;
        CoreWebView2 core;
        bool ready, closing, dirty, promptPending;
        public int ExitCode;
        static readonly Dictionary<string,string> Mimes = new Dictionary<string,string> {
            {"index.html","text/html; charset=utf-8"}, {"app.js","text/javascript; charset=utf-8"},
            {"mermaid-worker.js","text/javascript; charset=utf-8"}, {"style.css","text/css; charset=utf-8"}, {"article.css","text/css; charset=utf-8"},
            {"math.css","text/css; charset=utf-8"}, {"icon.svg","image/svg+xml"}
        };
        public MainWindow(string[] args) {
            startup = args;
            Text = "MDViewer";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.CenterScreen;
            Size area = Screen.PrimaryScreen.WorkingArea.Size;
            float scale;
            using (var g = CreateGraphics()) scale = g.DpiX/96f;
            MinimumSize = new Size(Math.Min(area.Width,(int)(720*scale)),Math.Min(area.Height,(int)(490*scale)));
            Size = new Size(Math.Min((int)(area.Width*0.93),(int)(1340*scale)),Math.Min((int)(area.Height*0.94),(int)(920*scale)));
            SetAppearance(true);
            web.Dock = DockStyle.Fill;
            Controls.Add(web);
            Shown += async delegate { await Initialize(); };
            Activated += delegate { if (ready && !closing) Send(new {command="activate"}); };
            FormClosing += OnClose;
#if VERIFY
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(-8000,-8000);
            Size = new Size(1366,910);
#endif
        }

        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

        void SetAppearance(bool dark) {
            BackColor = dark ? Color.FromArgb(30,30,30) : Color.White;
            web.DefaultBackgroundColor = BackColor;
            int enabled = dark ? 1 : 0;
            // The system title bar remains unchanged on unsupported Windows versions.
            const int ImmersiveDarkMode = 20;
            DwmSetWindowAttribute(Handle,ImmersiveDarkMode,ref enabled,sizeof(int));
        }

        async Task Initialize() {
            try {
                var opts = new CoreWebView2EnvironmentOptions("--disable-background-networking --disable-component-update --disable-sync");
                var environment = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Storage,"WebView"),opts);
                await web.EnsureCoreWebView2Async(environment);
                core = web.CoreWebView2;
                var settings = core.Settings;
                settings.AreDevToolsEnabled = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreHostObjectsAllowed = false;
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsPinchZoomEnabled = false;
                settings.IsGeneralAutofillEnabled = false;
                settings.IsPasswordAutosaveEnabled = false;
                core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += OnResource;
                core.NavigationStarting += (s,e) => { if (ready || e.Uri != Origin+"index.html") e.Cancel=true; };
                core.NewWindowRequested += (s,e) => e.Handled=true;
                core.DownloadStarting += (s,e) => e.Cancel=true;
                core.PermissionRequested += (s,e) => { e.State=CoreWebView2PermissionState.Deny; };
                core.WebMessageReceived += OnMessage;
                core.ProcessFailed += (s,e) => {
                    if (e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited || e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) {
                        ready=false;
                        if (!closing) {
#if VERIFY
                            Console.Error.WriteLine("Web process exited: "+e.ProcessFailedKind); ExitCode=1;
#else
                            MessageBox.Show(this,"编辑窗口意外退出。请重新打开 MDViewer 检查恢复的草稿。","MDViewer",MessageBoxButtons.OK,MessageBoxIcon.Warning);
#endif
                            closing=true; Close();
                        }
                    }
                };
                core.Navigate(Origin+"index.html");
                web.Focus();
#if VERIFY
                await Verify();
#endif
            } catch (Exception ex) {
                Program.Failure(ex);
                ExitCode=1; closing = true; Close();
            }
        }

        void OnResource(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
            string url=e.Request.Uri;
            string mime="text/plain", headers="Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n";
            byte[] data=null;
            try {
                if (url.StartsWith(Origin,StringComparison.Ordinal) && e.Request.Method=="GET") {
                    string route=url.Substring(Origin.Length);
                    if (Mimes.ContainsKey(route)) {
                        mime=Mimes[route];
                        if (route=="mermaid-worker.js") headers+="Content-Security-Policy: default-src 'none'\r\n";
                        if (!assets.TryGetValue(route,out data)) assets[route]=data=Program.Resource(route);
                    } else if (route.StartsWith("image?") && (e.ResourceContext==CoreWebView2WebResourceContext.Image || e.ResourceContext==CoreWebView2WebResourceContext.Fetch || e.ResourceContext==CoreWebView2WebResourceContext.XmlHttpRequest)) {
                        var parts=route.Substring(6).Split('&');
                        if (parts.Length==2) {
                            string document=Uri.UnescapeDataString(parts[0]);
                            string target=Uri.UnescapeDataString(parts[1]);
                            if (document=="" || opened.ContainsKey(document)) {
                                var image=Files.Resolve(document,target);
                                if (image!=null && Files.ImageType(image)!=null) {
                                    mime=Files.ImageType(image);
                                    headers+="Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox\r\n";
                                    data=Files.Bytes(image);
                                }
                            }
                        }
                    }
                }
            } catch (Exception) { data=null; }
            e.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(data??new byte[0]),data==null?404:200,
                data==null?"Not Found":"OK",headers+"Content-Type: "+mime+"\r\n");
        }

        void Send(object value) {
            if (core!=null && !IsDisposed && !web.IsDisposed) core.PostWebMessageAsJson(json.Serialize(value));
        }
        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if(e.Source!=Origin+"index.html") return;
            Request req;
            string[] files = new string[0];
            try {
                req=json.Deserialize<Request>(e.WebMessageAsJson);
                if (req.method=="drop" && e.AdditionalObjects!=null)
                    files=e.AdditionalObjects.OfType<CoreWebView2File>().Select(f=>f.Path).ToArray();
            } catch(Exception) { return; }
            // Win32 modal dialogs must be shown after leaving the WebView2 callback.
            BeginInvoke(new Action(async delegate {
                try {
                    object value=await Execute(req,files);
                    if(req.id!=0 && !closing) Send(new {id=req.id,value=value});
                } catch(Exception ex) {
                    if (!closing) Send(new {id=req.id,error=ex.Message});
                }
            }));
        }
        void OnClose(object sender, FormClosingEventArgs e) {
            if (closing || !ready) return;
            e.Cancel = true;
            if (promptPending) return;
            promptPending=true;
            Send(new {command="requestClose"});
        }

        static void InstallExamples() {
            var dir=Path.Combine(Program.Storage,"示例笔记");
            bool existing=Directory.Exists(dir);
            Directory.CreateDirectory(dir);
            var names=new[]{"开始使用.md","Markdown 速查.md","快捷键.md","山岚.png","Mermaid 图表.md"};
            // Upgrade older installations without overwriting user-edited examples.
            string marker=Path.Combine(Program.Storage,"examples-v2");
            if (existing && File.Exists(marker)) return;
            for(int i=existing?4:0;i<names.Length;i++){
                string target=Path.Combine(dir,names[i]);
                if (!File.Exists(target)) Files.Write(target,Program.Resource("example"+i),"missing");
            }
            Files.Write(marker,new byte[0],"missing");
        }
        object Paths(IEnumerable<string> paths) {
            var docs=new List<string>();
            string folder=null;
            foreach (var item in paths) {
                if (String.IsNullOrWhiteSpace(item)) continue;
                var path=Files.Local(item);
                if (Directory.Exists(path)) folder=path;
                else if (Files.IsNote(path)) docs.Add(path);
            }
            return new {paths=docs,folder=folder,examples=Path.Combine(Program.Storage,"示例笔记")};
        }
        string SavePicker(Request r,bool html) {
#if VERIFY
            // Test builds can only choose a destination under their isolated data folder.
            return Path.Combine(Program.Storage, html?"export.html":"new-note.md");
#else
            using (var dlg=new SaveFileDialog()) {
                dlg.Title=html?"导出独立 HTML":"保存文档";
                dlg.RestoreDirectory=true;
                dlg.AddExtension=true;
                dlg.OverwritePrompt=true;
                dlg.DefaultExt=html?"html":"md";
                dlg.Filter=html?"HTML 网页 (*.html)|*.html":Files.SaveFilter;
                if (!String.IsNullOrEmpty(r.path)) dlg.InitialDirectory=Path.GetDirectoryName(r.path);
                else if (!String.IsNullOrEmpty(r.folder)&& Directory.Exists(r.folder)) dlg.InitialDirectory=Files.Local(r.folder);
                dlg.FileName=Path.GetFileName(r.name??(html?"文档.html":"未命名.md"));
                if (dlg.ShowDialog(this)!=DialogResult.OK) return null;
                return Files.Local(dlg.FileName);
            }
#endif
        }
        object Save(Request r) {
            string path = String.IsNullOrEmpty(r.path)?null:Files.Local(r.path);
            string expected=r.stamp;
            bool choose=path==null || r.saveAs || !opened.ContainsKey(path);
            if (choose) {
                if (r.automatic) throw new IOException("请先手动选择保存位置。");
                var selected=SavePicker(r,false);
                if (selected==null) return null;
                if (!Files.IsNote(selected)) throw new IOException("请选择 Markdown 或文本扩展名。");
                if (r.others!=null && r.others.Contains(selected,StringComparer.OrdinalIgnoreCase))
                    throw new IOException("该文件已在另一个标签页中打开，请另存为其他文件。");
                if (!String.Equals(selected,path,StringComparison.OrdinalIgnoreCase)) expected=Files.Stamp(selected);
                path=selected;
            }
            if (!Files.IsNote(path) || String.IsNullOrEmpty(expected)) throw new IOException("没有可用的保存目标。");
            byte[] bytes;
            try { bytes=Files.Encode(r.text,r.encoding,r.eol); }
            catch(EncoderFallbackException) { throw new IOException("当前编码无法表示全部文字，请将底部状态栏的编码改为 UTF-8 后重试。"); }
            if (!Files.Write(path,bytes,expected)) return new {status="conflict",stamp=Files.Stamp(path)};
            var stamp=Program.Hash(bytes);
            opened[path]=stamp;
            return new {status="saved",path=path,stamp=stamp};
        }

        async Task<object> Execute(Request r,string[] dropped) {
            switch(r.method) {
                case "init":
                    ready=true;
                    InstallExamples();
                    return Paths(startup);
                case "appearance": SetAppearance(r.dark); return null;
                case "state":
                    dirty=r.dirty; Text=(dirty?"●  ":"")+(r.name??"未命名.md")+"  —  MDViewer"; return null;
                case "cancelClose": promptPending=false; return null;
                case "close": closing=true; Close(); return null;
                case "drop": return Paths(dropped);
                case "chooseFiles":
                    using(var dialog=new OpenFileDialog()) {
                        dialog.Title="打开文档"; dialog.Multiselect=true; dialog.RestoreDirectory=true;
                        dialog.Filter=Files.NoteFilter+"|Markdown|*.md;*.markdown;*.mdown;*.mkd;*.mkdn;*.mdx|纯文本|*.txt";
                        if (!String.IsNullOrEmpty(r.folder) && Directory.Exists(r.folder)) dialog.InitialDirectory=Files.Local(r.folder);
                        return dialog.ShowDialog(this)==DialogResult.OK ? Paths(dialog.FileNames) : null;
                    }
                case "chooseFolder": return FolderPicker.Choose(Handle);
                case "list": return await Task.Run(()=>Files.ListFolder(r.path));
                case "read": {
                    var note=await Task.Run(()=>Files.Read(r.path));
                    opened[note.path]=note.stamp;
                    return note;
                }
                case "stamp": {
                    string path=Files.Local(r.path);
                    if (!opened.ContainsKey(path)) return null;
                    return await Task.Run(()=>Files.Stamp(path));
                }
                case "save": return Save(r);
                case "pickImage":
                    using(var dialog=new OpenFileDialog()) {
                        dialog.Title="插入本地图片"; dialog.Filter=Files.ImageFilter; dialog.RestoreDirectory=true;
                        if (!String.IsNullOrEmpty(r.path)) dialog.InitialDirectory=Path.GetDirectoryName(r.path);
                        if (dialog.ShowDialog(this)!=DialogResult.OK) return null;
                        string file=Files.Local(dialog.FileName);
                        if (Files.ImageType(file)==null) throw new IOException("不支持此图片格式。");
                        return new {name=Path.GetFileNameWithoutExtension(file),url=Files.Relative(r.path,file)};
                    }
                case "pasteImage": {
                    if (String.IsNullOrEmpty(r.path) || !opened.ContainsKey(r.path)) throw new IOException("请先保存文档。");
                    var data=Convert.FromBase64String(r.text);
                    if(data.Length>Files.MaxSize || data.Length<8 || !data.Take(8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10}))
                        throw new IOException("仅支持 16 MB 以内的 PNG 截图。");
                    var dir=Path.Combine(Path.GetDirectoryName(r.path),Path.GetFileNameWithoutExtension(r.path)+".assets");
                    Directory.CreateDirectory(dir);
                    if ((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0) throw new IOException("不能将图片写入链接目录。");
                    var image=Path.Combine(dir,"image-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N").Substring(0,6)+".png");
                    if (!Files.Write(image,data,"missing")) throw new IOException("图片同名，请重试。");
                    return Files.Relative(r.path,image);
                }
                case "follow": {
                    Uri url;
                    if(Uri.TryCreate(r.target,UriKind.Absolute,out url) && (url.Scheme=="https" || url.Scheme=="http" || url.Scheme=="mailto")) {
                        if(MessageBox.Show(this,"要用系统默认应用打开此链接吗？\r\n\r\n"+url.AbsoluteUri,"外部链接",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes)
                            Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true});
                        return null;
                    }
                    var local=Files.Resolve(r.path,r.target);
                    if (local!=null && Files.IsNote(local)) return local;
                    throw new IOException("只支持打开本地 Markdown 文档或网页链接。");
                }
                case "reveal": {
                    var path=Files.Local(r.path);
                    if(opened.ContainsKey(path)) Process.Start("explorer.exe","/select,\""+path+"\"");
                    return null;
                }
                case "paste": {
                    if (Clipboard.ContainsText()) return new {text=Clipboard.GetText()};
                    if (Clipboard.ContainsImage()) {
                        using (var image=Clipboard.GetImage())
                        using (var output=new MemoryStream()) {
                            if(image==null) return null;
                            image.Save(output,System.Drawing.Imaging.ImageFormat.Png);
                            if (output.Length>Files.MaxSize) throw new IOException("剪贴板图片较大，请改用「插入图片」。");
                            return new {image=Convert.ToBase64String(output.ToArray())};
                        }
                    }
                    return null;
                }
                case "clipboard": if (!String.IsNullOrEmpty(r.text)) Clipboard.SetText(r.text); return null;
                case "print": core.ShowPrintUI(); return null;
                case "export": {
                    var path=SavePicker(r,true);
                    if (path==null) return null;
                    if(!String.Equals(Path.GetExtension(path),".html",StringComparison.OrdinalIgnoreCase)) throw new IOException("文件名必须以 .html 结尾。");
                    Files.Write(path,new UTF8Encoding(false).GetBytes(r.text),null);
                    return path;
                }
                case "styles": return Encoding.UTF8.GetString(Program.Resource("article.css"))+Encoding.UTF8.GetString(Program.Resource("math.css"));
                case "licenses": return Encoding.UTF8.GetString(Program.Resource("notices.txt"));
                default: throw new InvalidOperationException("未知操作。");
            }
        }
    }
}