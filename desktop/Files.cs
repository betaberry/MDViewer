using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Text.RegularExpressions;
using System.Collections.Generic;

namespace MDViewer {
    internal sealed class Note {
        public string path, text, encoding, eol, stamp;
    }

    internal static class Files {
        public const int MaxSize = 16 * 1024 * 1024;
        public static string NoteFilter {
            get {
                return Program.Tr("Markdown 和文本","Markdown and text") +
                    " (*.md;*.markdown;*.mdown;*.mkd;*.mkdn;*.mdx;*.txt)|*.md;*.markdown;*.mdown;*.mkd;*.mkdn;*.mdx;*.txt" +
                    "|Markdown|*.md;*.markdown;*.mdown;*.mkd;*.mkdn;*.mdx|" + Program.Tr("纯文本","Plain text") + "|*.txt";
            }
        }
        public static string SaveFilter {
            get {
                return Program.Tr("Markdown 文档","Markdown document") + " (*.md)|*.md|" +
                    Program.Tr("Markdown 长扩展名","Markdown document") + " (*.markdown)|*.markdown|" +
                    Program.Tr("纯文本","Plain text") + " (*.txt)|*.txt|" +
                    Program.Tr("其他 Markdown 文件","Other Markdown files") + "|*.mdown;*.mkd;*.mkdn;*.mdx";
            }
        }
        public static string ImageFilter {
            get { return Program.Tr("本地图片","Local images") + "|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg;*.avif;*.ico"; }
        }
        static readonly Dictionary<string,string> ImageTypes = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase) {
            {".png","image/png"},{".jpg","image/jpeg"},{".jpeg","image/jpeg"},{".gif","image/gif"},
            {".webp","image/webp"},{".bmp","image/bmp"},{".svg","image/svg+xml"},{".avif","image/avif"},{".ico","image/x-icon"}
        };
        public static string ImageType(string path) {
            string mime;
            return ImageTypes.TryGetValue(Path.GetExtension(path),out mime) ? mime : null;
        }
        public static bool IsNote(string path) {
            return Regex.IsMatch(Path.GetExtension(path) ?? "", @"^\.(md|markdown|mdown|mkd|mkdn|mdx|txt)$",RegexOptions.IgnoreCase);
        }
        public static string Local(string path) {
            if (String.IsNullOrWhiteSpace(path) || path.StartsWith(@"\\") || path.StartsWith("//"))
                throw new IOException(Program.Tr("仅支持本地路径。","Only local paths are supported."));
            string absolute = Path.GetFullPath(path);
            if (absolute.StartsWith(@"\\") || absolute.IndexOf(':',2) >= 0 || absolute.Length < 3 ||
                new DriveInfo(absolute.Substring(0,3)).DriveType == DriveType.Network)
                throw new IOException(Program.Tr("请使用本地磁盘上的文件。","Choose a file on a local drive."));
            return absolute;
        }
        public static string Relative(string document, string image) {
            if (String.IsNullOrEmpty(document)) return new Uri(image).AbsoluteUri;
            var current = new Uri(document);
            var uri = new Uri(image);
            return current.MakeRelativeUri(uri).ToString();
        }
        public static string Resolve(string document,string target) {
            if (String.IsNullOrEmpty(target)) return null;
            if (target.StartsWith("//") || target.StartsWith(@"\\") || target.StartsWith("#")) return null;
            Uri uri;
            if (!Uri.TryCreate(target,UriKind.Absolute,out uri)) {
                if (String.IsNullOrEmpty(document)) return null;
                if (!Uri.TryCreate(new Uri(new Uri(document).AbsoluteUri),target.Replace('\\','/'),out uri)) return null;
            }
            if (!uri.IsFile || uri.IsUnc || !String.IsNullOrEmpty(uri.Host)) return null;
            return Local(uri.LocalPath);
        }
        public static Encoding Codec(string name) {
            switch (name) {
                case "UTF-8": return new UTF8Encoding(false,true);
                case "UTF-8 BOM": return new UTF8Encoding(true,true);
                case "UTF-16 LE": return new UnicodeEncoding(false,true,true);
                case "UTF-16 BE": return new UnicodeEncoding(true,true,true);
                case "UTF-32 LE": return new UTF32Encoding(false,true,true);
                case "UTF-32 BE": return new UTF32Encoding(true,true,true);
                case "GB18030": return Encoding.GetEncoding(54936,EncoderFallback.ExceptionFallback,DecoderFallback.ExceptionFallback);
                default: throw new IOException(Program.Tr("不支持此字符编码。","This text encoding is not supported."));
            }
        }
        public static byte[] Bytes(string path) {
            using (var input = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read | FileShare.Delete)) {
                if (input.Length > MaxSize) throw new IOException(Program.Tr("文件超过 16 MB，请使用较小的文件。","The file exceeds 16 MB. Choose a smaller file."));
                using (var data = new MemoryStream()) { input.CopyTo(data); return data.ToArray(); }
            }
        }
        public static Note Read(string path) {
            path = Local(path);
            if (!IsNote(path)) throw new IOException(Program.Tr("请选择 Markdown 或文本文件。","Choose a Markdown or text file."));
            byte[] data = Bytes(path);
            string name = "UTF-8";
            int skip = 0;
            foreach (var type in new[]{"UTF-32 LE","UTF-32 BE","UTF-8 BOM","UTF-16 LE","UTF-16 BE"}) {
                byte[] mark = Codec(type).GetPreamble();
                if (data.Take(mark.Length).SequenceEqual(mark)) { name = type; skip = mark.Length; break; }
            }
            string text;
            try {
                text = Codec(name).GetString(data,skip,data.Length-skip);
            } catch (DecoderFallbackException) {
                if (skip > 0) throw new IOException(Program.Tr("文件的字节顺序标记与内容不匹配，已停止读取。","The byte order mark does not match the file contents. Reading stopped."));
                try {
                    name = "GB18030";
                    text = Codec(name).GetString(data);
                    if(!Codec(name).GetBytes(text).SequenceEqual(data)) throw new DecoderFallbackException();
                } catch (DecoderFallbackException) {
                    throw new IOException(Program.Tr("无法识别文件编码，请先转换为 UTF-8 后再打开。","Unknown file encoding. Convert the file to UTF-8 before opening it."));
                }
            }
            if (text.IndexOf('\0') >= 0) throw new IOException(Program.Tr("文件可能包含二进制内容，已停止读取。","The file may contain binary data. Reading stopped."));
            int crlf=0,cr=0,lf=0;
            for(int i=0;i<text.Length;i++) {
                if (text[i]=='\r') {
                    if(i+1<text.Length && text[i+1]=='\n'){crlf++; i++;}
                    else cr++;
                } else if (text[i]=='\n') lf++;
            }
            string eol = crlf>=lf && crlf>=cr ? "CRLF" : (lf>=cr ? "LF" : "CR");
            return new Note {path=path,text=text.Replace("\r\n","\n").Replace('\r','\n'),encoding=name,
                eol=eol,stamp=Program.Hash(data)};
        }
        public static byte[] Encode(string text,string encoding,string eol) {
            var codec = Codec(encoding);
            string normal = text.Replace("\r\n","\n").Replace('\r','\n');
            if (eol=="CRLF") normal=normal.Replace("\n","\r\n");
            if (eol=="CR") normal=normal.Replace('\n','\r');
            var bytes = codec.GetBytes(normal);
            var pre = codec.GetPreamble();
            if (bytes.Length+pre.Length > MaxSize) throw new IOException(Program.Tr("保存后的内容超过 16 MB。请拆分文档或改用本地图片。","The saved file would exceed 16 MB. Split the document or use local image files."));
            if (pre.Length==0) return bytes;
            var data = new byte[pre.Length+bytes.Length];
            pre.CopyTo(data,0); bytes.CopyTo(data,pre.Length);
            return data;
        }
        public static string Stamp(string path) {
            return File.Exists(path) ? Program.Hash(Bytes(path)) : "missing";
        }

        // Write and flush a sibling file first. Never truncate the user's original.
        // A version mismatch leaves both the previous file and the edit buffer intact.
        public static bool Write(string path,byte[] content,string expected) {
            string temp = Path.Combine(Path.GetDirectoryName(path),".mdviewer-"+Guid.NewGuid().ToString("N")+".tmp");
            try {
                using (var stream = new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                    stream.Write(content,0,content.Length);
                    stream.Flush(true);
                }
                if (expected!=null && Stamp(path)!=expected) return false;
                if (File.Exists(path)) {
                    if (expected=="missing") return false;
                    if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                        throw new IOException(Program.Tr("为保护链接指向的原文件，请另存到普通文件。","Use Save As to choose a regular file and protect the target of this link."));
                    File.Replace(temp,path,null);
                } else {
                    if (expected!=null && expected!="missing") return false;
                    File.Move(temp,path);
                }
                return true;
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }

        public static object[] ListFolder(string path) {
            var dir = new DirectoryInfo(Local(path));
            if (!dir.Exists) throw new DirectoryNotFoundException(Program.Tr("找不到文件夹。","Folder not found."));
            return dir.EnumerateFileSystemInfos()
                .Where(i=>(i.Attributes & (FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint))==0)
                .Where(i=>i is DirectoryInfo ? i.Name!="node_modules" && i.Name!=".git" : IsNote(i.Name))
                .OrderByDescending(i=>i is DirectoryInfo).ThenBy(i=>i.Name,StringComparer.CurrentCultureIgnoreCase)
                .Select(i=>(object)new {path=i.FullName, name=i.Name, folder=i is DirectoryInfo}).ToArray();
        }
    }
}