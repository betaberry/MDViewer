using System;
using System.Runtime.InteropServices;

namespace MDViewer {
    // Use the standard Windows folder dialog, including its address bar and pinned paths.
    internal static class FolderPicker {
        [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
        class FileOpenDialog { }

        [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileDialog {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes(uint n, IntPtr specs);
            void SetFileTypeIndex(uint index);
            void GetFileTypeIndex(out uint index);
            void Advise(IntPtr events,out uint cookie);
            void Unadvise(uint cookie);
            void SetOptions(uint options);
            void GetOptions(out uint options);
            void SetDefaultFolder(IShellItem folder);
            void SetFolder(IShellItem folder);
            void GetFolder(out IShellItem folder);
            void GetCurrentSelection(out IShellItem item);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
            void GetResult(out IShellItem item);
        }
        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem {
            void BindToHandler(IntPtr bind,ref Guid handler,ref Guid iid,out IntPtr result);
            void GetParent(out IShellItem parent);
            void GetDisplayName(uint mode,[MarshalAs(UnmanagedType.LPWStr)] out string path);
        }
        public static string Choose(IntPtr handle) {
            IFileDialog dlg = (IFileDialog)new FileOpenDialog();
            IShellItem selected = null;
            try {
                uint flags; dlg.GetOptions(out flags);
                dlg.SetOptions(flags | 0x20u | 0x40u | 0x800u | 0x8u);
                dlg.SetTitle(Program.Tr("打开 Markdown 文件夹","Open Markdown Folder"));
                if (dlg.Show(handle)!=0) return null;
                dlg.GetResult(out selected);
                string path; selected.GetDisplayName(0x80058000u,out path);
                return Files.Local(path);
            } finally {
                if (selected!=null) Marshal.FinalReleaseComObject(selected);
                Marshal.FinalReleaseComObject(dlg);
            }
        }
    }
}