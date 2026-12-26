using System;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("MDViewer")]
[assembly: AssemblyProduct("MDViewer")]
[assembly: AssemblyDescription("本地 Markdown 编辑器")]
[assembly: AssemblyVersion("1.4.0.0")]

namespace MDViewer {
    internal static class Program {
        public static string Storage;
        // Each desktop window runs in a separate process. File operations may run on worker threads.
        public static volatile bool English;
        public static string Tr(string zh, string en) {
            return English ? en : zh;
        }

        public static byte[] Resource(string name) {
            using (var encoded = typeof(Program).Assembly.GetManifestResourceStream(name)) {
                if (encoded == null) throw new FileNotFoundException(Tr("缺少内置资源 ","Missing built-in resource ") + name);
                using (var zip = new GZipStream(encoded, CompressionMode.Decompress))
                using (var output = new MemoryStream()) {
                    zip.CopyTo(output);
                    return output.ToArray();
                }
            }
        }

        public static string Hash(byte[] data) {
            using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
        }

        // The loader is the only native binary. Verify its contents on each start.
        static string DeployLoader() {
            var bytes = Resource("WebView2Loader.dll");
            var hash = Hash(bytes);
            string dir = Path.Combine(Storage, "Runtime", hash.Substring(0,16));
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, "WebView2Loader.dll");
            if (!File.Exists(path) || Hash(File.ReadAllBytes(path)) != hash) {
                string temp = path + "." + Guid.NewGuid().ToString("N");
                try {
                    File.WriteAllBytes(temp, bytes);
                    try {
                        if (File.Exists(path)) File.Replace(temp, path, null);
                        else File.Move(temp, path);
                    } catch (IOException) {
                        if (!File.Exists(path) || Hash(File.ReadAllBytes(path)) != hash) throw;
                    }
                } finally { if (File.Exists(temp)) File.Delete(temp); }
            }
            return dir;
        }

        static Assembly Resolve(object sender, ResolveEventArgs args) {
            var simple = new AssemblyName(args.Name).Name;
            if (simple != "Microsoft.Web.WebView2.Core" && simple != "Microsoft.Web.WebView2.WinForms") return null;
            return Assembly.Load(Resource(simple + ".dll"));
        }

        [STAThread]
        static int Main(string[] args) {
            AppDomain.CurrentDomain.AssemblyResolve += Resolve;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try {
#if VERIFY
                Storage = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "verify-" + Guid.NewGuid().ToString("N"));
#else
                Storage = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MDViewer");
#endif
                Directory.CreateDirectory(Storage);
                return Run(DeployLoader(), args);
            } catch (Exception ex) {
                Failure(ex);
                return 1;
            }
        }
        [MethodImpl(MethodImplOptions.NoInlining)]
        static int Run(string loader, string[] args) {
            CoreWebView2Environment.SetLoaderDllFolderPath(loader);
#if VERIFY
            SelfTest.TestFiles();
#endif
            using (MainWindow window = new MainWindow(args)) {
                Application.Run(window);
                return window.ExitCode;
            }
        }
        public static void Failure(Exception ex) {
#if VERIFY
            Console.Error.WriteLine(ex.ToString());
#else
            MessageBox.Show(Tr("启动失败。请确认已安装 Microsoft Edge WebView2 运行时。\r\n\r\n","MDViewer could not start. Make sure the Microsoft Edge WebView2 Runtime is installed.\r\n\r\n") + ex.Message, "MDViewer", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
        }
    }
}