using System;
using System.Text;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace MDViewer {
  internal static class SelfTest {
    public static void Expect(bool value,string message) {
      if (!value) throw new Exception("FAILED: "+message);
      Console.WriteLine("OK  "+message);
    }
    public static void TestFiles(){
      var folder=Path.Combine(Program.Storage,"文档 与 空格");
      Directory.CreateDirectory(folder);
      string path=Path.Combine(folder,"记录 #1.md");
      var baseText="# 中文标题\n\n**strong**  \n测试换行与 café。🐈\n";
      foreach(var encoding in new[]{"UTF-8","UTF-8 BOM","UTF-16 LE","UTF-16 BE","UTF-32 LE","UTF-32 BE","GB18030"}) {
        var text=encoding=="GB18030"? "# 简体中文\n\n编辑后另存为\n" : baseText;
        foreach(var end in new[]{"LF","CRLF","CR"}){
          byte[] bytes=Files.Encode(text,encoding,end);
          File.WriteAllBytes(path,bytes);
          var doc=Files.Read(path);
          Expect(doc.encoding==encoding && doc.text==text && doc.eol==end && bytes.SequenceEqual(Files.Encode(doc.text,doc.encoding,doc.eol)),"Roundtrip "+encoding+" "+end);
        }
      }
      var initial=Files.Read(path);
      var change=Files.Encode("external","UTF-8","LF");
      File.WriteAllBytes(path,change);
      Expect(!Files.Write(path,Files.Encode("ignored","UTF-8","LF"),initial.stamp) && File.ReadAllBytes(path).SequenceEqual(change),"Conflict leaves disk version intact");
      Expect(Files.Write(path,Files.Encode(baseText,"UTF-8","LF"),Files.Stamp(path)) && Files.Read(path).text==baseText,"Atomic save and reopen");
      Expect(Directory.GetFiles(folder,"*.tmp").Length==0,"No temp files left");
      string image=Path.Combine(folder,"图片 #2.png");
      var relative=Files.Relative(path,image);
      Expect(Files.Resolve(path,relative)==image,"Chinese image path with spaces and #");
      Expect(Files.Resolve(path,"https://example.invalid/test.png")==null && Files.Resolve(path,"//host/share")==null && Files.Resolve(path,@"\\host\share")==null,"Remote resources rejected");
      var bad=Path.Combine(folder,"binary.md");
      File.WriteAllBytes(bad,new byte[]{0,1,2,3,4});
      bool blocked=false;
      try{Files.Read(bad);}catch(IOException){blocked=true;}
      Expect(blocked,"Binary input rejected");
      Expect(!Files.IsNote("evil.exe") && Files.IsNote("x.Markdown") && Files.IsNote("x.MD"),"Extension allowlist");
    }
  }

  internal sealed partial class MainWindow {
    async Task WaitFor(string expression,string label,int tries=65){
      for(int i=0;i<tries;i++){
        if(await core.ExecuteScriptAsync("Boolean("+expression+")")=="true"){SelfTest.Expect(true,label);return;}
        await Task.Delay(120);
      }
      string msg=await core.ExecuteScriptAsync("JSON.stringify({body:document.body?.innerText?.slice(0,600),error:window.testError,url:location.href})");
      throw new Exception("Timed out: "+label+" "+msg);
    }
    async Task Verify() {
      await WaitFor("document.body?.dataset.ready==='true' && window.testApp","Desktop WebView2 launched",140);
      await core.ExecuteScriptAsync("window.addEventListener('error', e=>{window.testError=String(e.message)});window.addEventListener('unhandledrejection', e=>{window.testError=String(e.reason)})");
      await WaitFor("testApp.tab.name==='开始使用.md' && document.querySelectorAll('.md-check').length===3","Embedded guide with tasks");
      await WaitFor("document.querySelector('.md-picture img')?.naturalWidth>1000","Embedded guide image read from disk");
      await WaitFor("document.documentElement.dataset.theme==='vscode' && getComputedStyle(document.body).backgroundColor==='rgb(30, 30, 30)' && getComputedStyle(document.getElementById('status')).backgroundColor==='rgb(0, 122, 204)'","VS Code palette is active on first launch");
      await Task.Delay(300);
      using(var file=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"desktop.png")))
         await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
      await core.ExecuteScriptAsync("testApp.run('settings');document.querySelector('#themes input[value=sublime]').click()");
      await WaitFor("document.documentElement.dataset.theme==='sublime' && document.documentElement.dataset.scheme==='dark'","Sublime preview in WebView2");
      await core.ExecuteScriptAsync("document.querySelector('#dialog [value=cancel]').click()");
      await WaitFor("document.documentElement.dataset.theme==='vscode' && !testApp.tab.dirty","Cancel restores the original theme and document");
      const string setLanguage = "(value=>{testApp.run('settings');document.querySelector('#dialog select[name=language]').value=value;"+
        "document.querySelector('#dialog button[value=apply]').click()})";
      await core.ExecuteScriptAsync(setLanguage+"('en')");
      await WaitFor("document.documentElement.lang==='en' && document.querySelector('[data-do=settings]').textContent==='Settings' && document.querySelector('.md-picture').title==='Click to edit the image path'","English controls and existing editor widgets");
      SelfTest.Expect(Program.English && Files.NoteFilter.StartsWith("Markdown and text"),"English native file filter");
      await core.ExecuteScriptAsync(setLanguage+"('zh-CN')");
      await WaitFor("document.documentElement.lang==='zh-CN' && document.querySelector('[data-do=settings]').textContent==='设置' && !testApp.tab.dirty","Switch back without editing the guide");
      SelfTest.Expect(!Program.English && Files.NoteFilter.StartsWith("Markdown 和文本"),"Chinese native file filter");
      await core.ExecuteScriptAsync("window.guideImage=document.querySelector('.md-picture img');guideImage.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,cancelable:true}))");
      await WaitFor("guideImage===document.querySelector('.md-picture.is-selected img') && guideImage.naturalWidth>1000 && !testApp.tab.dirty && testApp.tab.view.state.sliceDoc(testApp.tab.view.state.selection.main.from,testApp.tab.view.state.selection.main.to)==='![山岚](山岚.png)'","Clicking selects the image reference without reloading it or editing the note");
      await WaitFor("document.getElementById('image-path')?.value==='山岚.png' && guideImage.isConnected","Image preview and current path are visible together");
      string sampleDir=Path.Combine(Program.Storage,"示例笔记");
      File.Copy(Path.Combine(sampleDir,"山岚.png"),Path.Combine(sampleDir,"山岚 副本.png"));
      await core.ExecuteScriptAsync("document.getElementById('image-path').value='山岚 副本.png';document.querySelector('#image-path-editor [type=submit]').click()");
      await WaitFor("testApp.tab.dirty && testApp.tab.view.state.doc.toString().includes('![山岚](山岚%20副本.png)') && document.querySelector('.md-picture img')?.naturalWidth>1000","Edited path loads a local file with a space in its name");
      await core.ExecuteScriptAsync("testApp.run('undo')");
      await WaitFor("!testApp.tab.dirty && testApp.tab.view.state.doc.toString().includes('![山岚](山岚.png)')","Undo restores the original image path");
      await core.ExecuteScriptAsync("document.querySelector('[title$=\\\"Mermaid 图表.md\\\"]').click()");
      await WaitFor("testApp.tab.name==='Mermaid 图表.md' && document.querySelector('.doc:not([hidden]) .md-diagram img')?.naturalWidth>0","Mermaid preview works in editor");
      await core.ExecuteScriptAsync("testApp.run('read')");
      await WaitFor("document.querySelectorAll('.reader .diagram[data-state=ready] img').length===5","All five diagram types rendered on Windows");
      await Task.Delay(180);
      using(var file=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"desktop-mermaid.png")))
         await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
      await core.ExecuteScriptAsync("testApp.run('close')");
      await WaitFor("testApp.tab.name==='开始使用.md'","Diagram preview left original tab intact");
      await core.ExecuteScriptAsync("testApp.run('read')");
      await WaitFor("document.querySelector('.reader img')?.naturalWidth>1000","Reading view and percent-encoded image");
      await core.ExecuteScriptAsync("testApp.run('edit');testApp.tab.view.dispatch({changes:{from:testApp.tab.view.state.doc.length,insert:'\\n\\n$E = mc^2$\\n\\n~~~mermaid\\nflowchart LR\\n  A[笔记] --> B[保存]\\n~~~\\n'}});testApp.run('export').then(()=>window.exportDone=true)");
      await WaitFor("window.exportDone","Offline HTML export completed");
      var exported=File.ReadAllText(Path.Combine(Program.Storage,"export.html"));
      SelfTest.Expect(exported.Contains("data:image/png;base64,") && exported.Contains("data:font/woff2;base64,") && exported.Contains("class=\"katex\"") && !exported.Contains("src=\"/image?"),"Offline HTML embeds local image, formula and fonts");
      SelfTest.Expect(exported.Contains("data:image/svg+xml;base64,") && !exported.Contains("mermaid-worker.js"),"Mermaid chart exported as static SVG");
      await core.ExecuteScriptAsync("testApp.run('read')");
      await WaitFor("document.querySelector('.reader .diagram img')?.naturalWidth>0","Worker rendered a diagram inside WebView2");
      await core.ExecuteScriptAsync("testApp.run('source')");
      await WaitFor("document.querySelector('.cm-editor.source') && testApp.tab.view.state.doc.toString().startsWith('# ')","Source mode preserves original");
      await core.ExecuteScriptAsync("testApp.run('edit');let v=testApp.tab.view;v.dispatch({changes:{from:v.state.doc.length,insert:'中文桌面验证\\n'}})");
      await WaitFor("testApp.tab.dirty && document.querySelector('.tab.dirty')","Dirty tracking");
      await core.ExecuteScriptAsync("testApp.run('save')");
      await WaitFor("!testApp.tab.dirty && !testApp.tab.saving","Native save via WebView2 message");
      var saved=Files.Read(Path.Combine(Program.Storage,"示例笔记","开始使用.md"));
      SelfTest.Expect(saved.text.Contains("中文桌面验证"),"Disk write verified");
      File.WriteAllText(saved.path,"# 外部改动");
      await core.ExecuteScriptAsync("testApp.inspect()");
      await WaitFor("!document.getElementById('changed').hidden","External edit detected on focus");
      const string shellBlock = "```shell\nconda clean -i\n```";
      await core.ExecuteScriptAsync("testApp.run('new');testApp.tab.view.dispatch({changes:{from:0,insert:'"+shellBlock.Replace("\n","\\n")+"'}})");
      await WaitFor("document.querySelector('.doc:not([hidden]) .md-language')?.textContent==='shell' && !testApp.tab.view.contentDOM.innerText.includes('```')","Shell code hides both fences in WebView2");
      await core.ExecuteScriptAsync("testApp.tab.view.dom.querySelector('.md-language').click();document.getElementById('language-toggle').click()");
      await WaitFor("document.querySelectorAll('#language-list:not([hidden]) [role=option]').length>=25 && document.querySelector('#language-list [data-lang=yaml]').offsetHeight>0","Language choices appear in the desktop app");
      await core.ExecuteScriptAsync("document.querySelector('#language-list [data-lang=yaml]').click()");
      await WaitFor("document.getElementById('language-input').value==='yaml' && document.getElementById('language-list').hidden","Selected YAML fills the language input");
      await core.ExecuteScriptAsync("document.querySelector('#dialog [value=cancel]').click()");
      await WaitFor("testApp.tab.dirty","New document dirty");
      await core.ExecuteScriptAsync("testApp.run('save')");
      await WaitFor("!testApp.tab.dirty && testApp.tab.name==='new-note.md'","Save a new document");
      var created=Files.Read(Path.Combine(Program.Storage,"new-note.md"));
      SelfTest.Expect(created.text==shellBlock && created.encoding=="UTF-8","Saved UTF-8 file retains both shell fences");
      await core.ExecuteScriptAsync("testApp.call('pasteImage',{path:testApp.tab.path,text:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=='}).then(url=>window.imageLink=url)");
      await WaitFor("window.imageLink && imageLink.startsWith('new-note.assets/')","Pasted screenshot receives a relative path");
      SelfTest.Expect(Directory.GetFiles(Path.Combine(Program.Storage,"new-note.assets"),"*.png").Length==1,"Pasted bytes written to adjacent assets folder");
      const string setAutoSave = "(mode=>{testApp.run('settings');const input=document.querySelector('#dialog select[name=autoSave]');"+
        "input.value=mode;input.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#dialog button[value=apply]').click()})";
      await core.ExecuteScriptAsync(setAutoSave+"('cursor')");
      await core.ExecuteScriptAsync("testApp.tab.view.focus();testApp.tab.view.dispatch({changes:{from:0,insert:'自动保存\\n\\n'},selection:{anchor:4},userEvent:'input.type'})");
      await WaitFor("testApp.tab.dirty && !testApp.tab.saving","Typing leaves cursor-triggered save pending");
      await core.ExecuteScriptAsync("testApp.tab.view.dispatch({selection:{anchor:3},userEvent:'select'})");
      await WaitFor("!testApp.tab.dirty && !testApp.tab.saving","Moving the cursor saves the edited file");
      SelfTest.Expect(Files.Read(created.path).text=="自动保存\n\n"+shellBlock,"Cursor autosave verified on disk");
      File.WriteAllText(created.path,"# 磁盘版本");
      await core.ExecuteScriptAsync("testApp.tab.view.dispatch({changes:{from:0,insert:'本地修改'},selection:{anchor:4},userEvent:'input.type'});testApp.tab.view.dispatch({selection:{anchor:3},userEvent:'select'})");
      await WaitFor("testApp.tab.dirty && !testApp.tab.saving && !document.getElementById('changed').hidden && !document.querySelector('dialog[open]') && testApp.tab.view.state.doc.toString().startsWith('本地修改')","Autosave keeps local edits on conflict without a dialog");
      SelfTest.Expect(Files.Read(created.path).text=="# 磁盘版本","Autosave preserves external changes");
      await core.ExecuteScriptAsync(setAutoSave+"('off')");
      await core.ExecuteScriptAsync("testApp.run('reload');document.querySelector('#dialog button[value=reload]').click()");
      await WaitFor("!testApp.tab.dirty && testApp.tab.view.state.doc.toString()==='# 磁盘版本'","Reload resolves the autosave conflict");
      await core.ExecuteScriptAsync("testApp.tab.view.dispatch({selection:{anchor:0},changes:{from:testApp.tab.view.state.doc.length,insert:'\\n\\n| 操作 | 快捷键 |\\n| --- | --- |\\n| 打开 | Ctrl+O |\\n'}})");
      await WaitFor("document.querySelector('.doc:not([hidden]) .md-table td')","Markdown table rendered in the editor");
      await core.ExecuteScriptAsync("document.querySelector('.doc:not([hidden]) .md-table td').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,cancelable:true}))");
      await WaitFor("document.getElementById('grid-input')?.value==='打开' && !document.querySelector('dialog[open]')","Table cell opens inline without a dialog");
      await core.ExecuteScriptAsync("(()=>{const cell=document.getElementById('grid-input');cell.value='打开文档';cell.dispatchEvent(new Event('input',{bubbles:true}))})()");
      await core.ExecuteScriptAsync("document.querySelector('#grid-actions [data-grid=add-row]').click()");
      await WaitFor("document.querySelectorAll('.doc:not([hidden]) .md-table tbody tr').length===2 && !document.querySelector('dialog[open]')","Table toolbar inserts a row in place");
      await core.ExecuteScriptAsync("testApp.run('save')");
      await WaitFor("!testApp.tab.dirty && !testApp.tab.saving","Inline table changes saved");
      var editedTable=Files.Read(created.path).text;
      SelfTest.Expect(editedTable.Contains("| 打开文档 | Ctrl+O |") && editedTable.Split('\n').Count(line=>line.StartsWith("|"))==4,"Edited cell and inserted row verified on disk");
      await core.ExecuteScriptAsync("testApp.tab.view.dispatch({changes:{from:0,insert:'未保存'}})");
      await WaitFor("testApp.tab.dirty","Unsaved edits marked");
      await Task.Delay(130);
      Close();
      await WaitFor("document.querySelector('dialog[open]')","Native close triggers unsaved warning");
      await core.ExecuteScriptAsync("document.querySelector('dialog button[value=cancel]').click()");
      await WaitFor("!document.querySelector('dialog[open]') && testApp.tab.dirty && !window.testError","Cancel close retains changes");
      Console.WriteLine("Desktop integration checks passed.");
      closing=true;
      Close();
    }
  }
}
