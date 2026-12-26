import {EditorView} from '@codemirror/view'
import {bindLabels,getLanguage,setLanguage,tr} from './i18n.js'
import {call, send, get, put} from './bridge.js'
import {recover, snapshot, clearDraft} from './recovery.js'
import {autoSaveModes,createAutoSave,timed,validSeconds} from './autosave.js'
import {icon, hydrate} from './icons.js'
import {themePicker,darkTheme,resolvedTheme,watchSystemTheme} from './themes.js'
import {drawAll,refreshDiagrams} from './diagrams.js'
import {render, outline, escape, countWords, leaf, key, fileId, exportPage} from './markdown.js'
import {startGrid,serializeGrid} from './table.js'
import {beginTable,endTable,focusTable,tableContext} from './grid.js'
import {editImagePath,closeImagePath} from './image-path.js'
import {largeDocument,refreshLive} from './live.js'
import {createEditor, format, undoDepth, redoDepth, searchFor, closeSearchPanel, selected, insert, insertBlock} from './editor.js'
import {$, say, fail, hideMenu, popup, modal, languageDialog, tablePicker, ask, formats, buildTools, Sidebar} from './ui.js'

setLanguage(get('language','zh-CN'))
let updateLabels, nativeLanguage
const tabs=[]
const prefs={side:true,sideWidth:246,theme:'vscode',zoom:100,width:810,font:'sans',line:1.85,...get('settings',{})}
// Keep file-write preferences separate from frequently updated window settings.
function readAutoSave(){
  const {autoSave,autoSaveSeconds}=get('autoSave',{})
  return {
    autoSave:autoSaveModes().some(([mode])=>mode===autoSave)?autoSave:'off',
    autoSaveSeconds:validSeconds(autoSaveSeconds)?autoSaveSeconds:3
  }
}
const savePrefs=readAutoSave()
// Switch legacy green palettes to the new default once, retaining other preferences.
if(!prefs.appearanceVersion){
  if(prefs.theme!=='system') prefs.theme='vscode'
  prefs.appearanceVersion=1
}
if(!darkTheme(prefs.preferredDark)) prefs.preferredDark='vscode'
const narrow=matchMedia('(max-width: 840px)')
const style=document.documentElement.style
const run=id=>perform(id).catch(fail)
let current, examples, sidebar, blank=0, quitting=false, booting=true, pendingOpen=new Map(), lastTitle=''
const doButton=id=>document.querySelector('[data-do="'+id+'"]')
const fonts={
  sans:'"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif',
  serif:'Georgia,"SimSun","Songti SC",serif',
  mono:'var(--mono)'
}
function showTheme(){
  const preview=document.querySelector('#dialog[open] #themes input:checked')
  const theme=resolvedTheme(preview?.value || prefs.theme)
  const dark=darkTheme(theme),root=document.documentElement
  const changed=root.dataset.scheme!==(dark?'dark':'light')
  root.dataset.theme=theme
  root.dataset.scheme=dark?'dark':'light'
  if(changed || nativeLanguage!==getLanguage()){
    nativeLanguage=getLanguage()
    send('appearance',{dark,language:nativeLanguage})
  }
  if(changed) refreshDiagrams($('stage'))
  const toggle=doButton('theme')
  toggle.innerHTML=icon(dark?'Sun':'Moon')
  toggle.title=dark?tr('切换浅色模式','Switch to light mode'):tr('切换深色模式','Switch to dark mode')
  toggle.setAttribute('aria-label',toggle.title)
}
function applyPrefs(){
  if(darkTheme(prefs.theme)) prefs.preferredDark=prefs.theme
  put('settings',prefs)
  showTheme()
  style.setProperty('--size',16*prefs.zoom/100+'px')
  style.setProperty('--side-width',prefs.sideWidth+'px')
  style.setProperty('--width',prefs.width+'px')
  style.setProperty('--writing',fonts[prefs.font]||fonts.sans)
  style.setProperty('--rhythm',prefs.line)
  $('zoom').textContent=prefs.zoom+'%'
  document.body.classList.toggle('hide-side',!prefs.side || narrow.matches)
  for(const tab of tabs) tab.view.requestMeasure()
}
function status(){
  const t=current
  if(!t) return
  const view=t.view, {doc,selection}=view.state, {head,from,to}=selection.main
  const line=doc.lineAt(head)
  const reader=t.mode==='read'
  $('cursor').textContent=reader?tr('阅读模式','Reading mode'):tr('行 ','Ln ')+line.number+tr('，列 ',', Col ')+(head-line.from+1)
  const count=t.words??0
  $('words').textContent=(from!==to && !reader?tr('已选 ','Selected ')+(to-from)+' / ':'')+
    count.toLocaleString(getLanguage())+tr(' 字',count===1?' word':' words')
  $('encoding').textContent=t.encoding
  $('eol').textContent=t.eol
  const automatic=savePrefs.autoSave!=='off'
  const paused=automatic && t.dirty && t.path && (!t.saved || t.autoError || t.changed || t.dismissed)
  const label=t.saving?tr('正在保存…','Saving…'):paused?tr('自动保存暂停','Auto-save paused'):t.dirty?tr('未保存','Unsaved'):t.lastAutoSave?tr('已自动保存','Auto-saved'):t.path?tr('已保存','Saved'):tr('新文档','New document')
  $('saved').innerHTML=icon(t.dirty?'FilePenLine':t.path?'CircleCheck':'FileText',14)+label
  $('saved').classList.toggle('warn',t.dirty)
  $('saved').title=paused?(t.autoError || tr('请按 Ctrl+S 确认保存，之后恢复自动保存。','Press Ctrl+S to confirm the save and resume auto-save.')):
    t.path || (automatic?tr('按 Ctrl+S 选择保存位置后启用自动保存。','Press Ctrl+S to choose a file before auto-save starts.'):tr('保存文档  Ctrl+S','Save document  Ctrl+S'))
  const type=/^\s*(#{1,6})(?:\s|$)/.exec(line.text)
  $('type').textContent=type?tr('标题 ','H')+type[1].length:tr('正文','Normal')
  doButton('undo').disabled=undoDepth(view.state)===0
  doButton('redo').disabled=redoDepth(view.state)===0
  for(const [cmd,re] of [['task',/^\s*[-+*] \[[ xX]\]/],['ordered',/^\s*\d+[.)] /],['quote',/^\s*>/],['bullet',/^\s*[-+*] (?!\[[ xX]\])/]]){
    doButton(cmd).classList.toggle('chosen',re.test(line.text))
  }
  if (!reader) sidebar.highlight(line.number)
  $('changed').hidden=!t.changed
  if(t.changed){
    $('change-text').textContent=t.changed==='missing'?tr('原文件已被移动或删除。','The original file was moved or deleted.'):tr('文件已在其他程序中更改。当前编辑内容已保留。','Another app changed this file. Your edits are still here.')
    doButton('reload').hidden=t.changed==='missing'
  }
  const dirty=tabs.some(x=>x.dirty)
  const title=t.name+':'+dirty
  if(lastTitle!==title){send('state',{name:t.name,dirty}); lastTitle=title}
}
function refreshTabs(){
  if(!current) return
  $('tabs').replaceChildren()
  for(const t of tabs){
    const tab=document.createElement('div')
    tab.className='tab'+(t===current?' active':'')+(t.dirty?' dirty':'')
    tab.setAttribute('role','tab')
    tab.setAttribute('aria-selected',String(t===current))
    tab.title=t.path||t.name
    const closeLabel=tr('关闭标签页','Close tab')
    tab.innerHTML=icon('FileText',16)+'<span class="cut">'+escape(t.name)+'</span><button title="'+closeLabel+'  Ctrl+W" aria-label="'+closeLabel+'">'+icon('X',14)+'</button>'
    tab.onclick=()=>switchTo(t)
    tab.onauxclick=e=>{if(e.button===1) closeTab(t).catch(fail)}
    tab.querySelector('button').onclick=e=>{e.stopPropagation();closeTab(t).catch(fail)}
    tab.oncontextmenu=e=>{
      e.preventDefault()
      switchTo(t)
      // Switching rebuilds the tab strip and may scroll the selected tab into view.
      const activeTab=$('tabs').querySelector('.tab.active')
      popup(activeTab,[['save',tr('保存','Save'),'Save','Ctrl+S'],['saveAs',tr('另存为…','Save as…'),'FilePenLine','Ctrl+Shift+S'],
        ['reveal',tr('在文件夹中显示','Show in folder'),'FolderSearch','',!t.path],['copy-path',tr('复制文件路径','Copy file path'),'ClipboardCopy','',!t.path],null,
        ['close',tr('关闭标签页','Close tab'),'X','Ctrl+W']],run)
    }
    $('tabs').append(tab)
  }
  $('tabs').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'})
  sidebar.update(current,tabs)
  status()
}
function info(t) {
  const text=t.view.state.doc.toString()
  t.words=countWords(text)
  t.headings=largeDocument(t.view.state.doc) ? [] : outline(text)
  if(current===t){
    sidebar.headings(t.headings,goLine)
    status()
  }
}
function scheduleDraft(t) {
  clearTimeout(t.draftTimer)
  if(!t.dirty){clearDraft(t.id).catch(fail);return}
  t.draftTimer=setTimeout(()=>{
    if(t.dirty && tabs.includes(t)) snapshot(t).catch(()=>say(tr('暂时无法保存恢复草稿，请及时按 Ctrl+S 保存。','Cannot save a recovery draft. Press Ctrl+S to save your work.'),true))
  },450)
}
function modified(t) {
  const doc=t.view.state.doc
  const was=t.dirty
  t.dirty=!t.saved || !doc.eq(t.saved) || t.eol!==t.baseEol || t.encoding!==t.baseEncoding
  scheduleDraft(t)
  t.autoSave.edited()
  if (was!==t.dirty) refreshTabs()
  if(current===t) status()
}
function updated(t,update){
  if (update.docChanged){
    if(t===current) closeImagePath()
    modified(t)
    clearTimeout(t.infoTimer)
    t.infoTimer=setTimeout(()=>info(t),220)
  } else if(current===t && update.selectionSet) {
    // Ordinary typing advances the caret in the document change above.
    if(update.startState.selection.main.head!==update.state.selection.main.head && !t.view.compositionStarted)
      t.autoSave.trigger('cursor')
    status()
  }
}
function highlightScroll(t) {
  if(t!==current || t.scrollFrame || sidebar.section!=='outline') return
  t.scrollFrame=requestAnimationFrame(()=>{
    t.scrollFrame=0
    if(t!==current) return
    if (t.mode==='read') {
      const y=t.reader.getBoundingClientRect().top+72
      let line=1
      for(const el of t.reader.querySelectorAll('h1,h2,h3,h4,h5,h6')){
        if (el.getBoundingClientRect().top>y) break
        line=Number(el.dataset.line)
      }
      sidebar.highlight(line)
    } else sidebar.highlight(topLine(t))
  })
}
function topLine(t){
  const view=t.view
  return view.state.doc.lineAt(view.lineBlockAtHeight(Math.max(0,view.scrollDOM.scrollTop+25)).from).number
}
function goLine(n){
  const t=current
  if(!t) return
  if(t.mode==='read'){
    const item=t.reader.querySelector('[data-line="'+n+'"]')
    if(item) item.scrollIntoView({block:'start'})
  } else {
    const line=t.view.state.doc.line(Math.max(1,Math.min(t.view.state.doc.lines,n)))
    t.view.dispatch({selection:{anchor:line.from},effects:EditorView.scrollIntoView(line.from,{y:'start',yMargin:28})})
    t.view.focus()
  }
  sidebar.highlight(n)
  if(narrow.matches) document.body.classList.add('hide-side')
}
function fillReader(t){
  const result=render(t.view.state.doc.toString(),t.path)
  const article=document.createElement('article')
  article.className='article'
  article.innerHTML=result.html
  drawAll(article).catch(fail)
  for(const code of article.querySelectorAll('pre > code')){
    const button=document.createElement('button')
    button.className='copy-code'
    button.innerHTML=icon('ClipboardCopy',15)+tr('复制','Copy')
    button.onclick=()=>call('clipboard',{text:code.textContent}).then(()=>say(tr('已复制代码','Code copied'))).catch(fail)
    code.parentNode.append(button)
  }
  t.reader.replaceChildren(article)
  t.reader.onclick=e=>{
    const link=e.target.closest('a')
    if(link){e.preventDefault(); follow(t,link.getAttribute('href')).catch(fail)}
  }
  t.reader.ondblclick=e=>{
    const row=e.target.closest('[data-line]')
    if(row && !e.target.closest('a') && !window.getSelection().toString()){
      setMode(t,'edit')
      goLine(Number(row.dataset.line))
    }
  }
}
function showMode(t){
  endTable()
  closeImagePath()
  for(const b of $('modes').querySelectorAll('button')){
    b.classList.toggle('active',b.dataset.do===t.mode)
    b.setAttribute('aria-pressed',String(b.dataset.do===t.mode))
  }
  $('formats').hidden=t.mode==='read'
  $('read-tools').hidden=t.mode!=='read'
  t.reader.hidden=t.mode!=='read'
  t.view.dom.style.display=t.mode==='read'?'none':''
  status()
}
function setMode(t,mode){
  if(t.mode===mode) return
  if(mode==='edit' && largeDocument(t.view.state.doc)){
    say(tr('较大的文件使用源码模式，可切换到阅读视图。','Large files open in Source mode. You can switch to Read mode.'))
    mode='source'
  }
  const old=t.mode
  let line
  if(old==='read'){
    const items=Array.from(t.reader.querySelectorAll('[data-line]'))
    const top=t.reader.getBoundingClientRect().top+8
    line=Number(items.find(e=>e.getBoundingClientRect().bottom>=top)?.dataset.line||1)
  } else line=topLine(t)
  if(mode==='read'){
    closeSearchPanel(t.view)
    fillReader(t)
  }
  t.mode=mode
  if(mode!=='read') t.view.changeMode(mode)
  showMode(t)
  if(mode==='read'){
    t.reader.focus({preventScroll:true})
    t.reader.scrollTop=0
    const target=Array.from(t.reader.querySelectorAll('[data-line]')).reverse().find(el=>+el.dataset.line<=line)
    if(target && line>2) target.scrollIntoView({block:'start'})
  } else {
    t.view.requestMeasure()
    t.view.focus()
    if(line>2){
      const pos=t.view.state.doc.line(Math.min(t.view.state.doc.lines,line)).from
      t.view.dispatch({effects:EditorView.scrollIntoView(pos,{y:'start',yMargin:28})})
    } else t.view.scrollDOM.scrollTop=0
    t.reader.replaceChildren()
  }
}
function switchTo(t,focus=false){
  if(current && current!==t && !quitting && !booting) current.autoSave.trigger('switch')
  if(current) current.container.hidden=true
  current=t
  t.container.hidden=false
  t.view.requestMeasure()
  showMode(t)
  sidebar.headings(t.headings || [],goLine)
  refreshTabs()
  if(focus && t.mode!=='read') t.view.focus()
  if(t.mode==='read') highlightScroll(t)
}
function discard(t) {
  if(current===t) endTable()
  t.autoSave.cancel()
  clearTimeout(t.infoTimer)
  clearTimeout(t.draftTimer)
  clearDraft(t.id).catch(fail)
  const idx=tabs.indexOf(t)
  if(idx>=0) tabs.splice(idx,1)
  if(current===t) current=null
  t.view.destroy()
  t.container.remove()
}
function untitledName(number){return tr('未命名 ','Untitled ')+number+'.md'}
function addTab(data={},recovered=false,replace=null){
  const disposable=replace || (!recovered && current && !current.path && !current.dirty && !current.view.state.doc.length && data.path ? current:null)
  let idx=tabs.length
  if(disposable){idx=tabs.indexOf(disposable);discard(disposable)}
  const container=document.createElement('section')
  container.className='doc'
  container.hidden=true
  const reader=document.createElement('div')
  reader.className='reader'
  reader.tabIndex=-1
  reader.hidden=true
  container.append(reader)
  $('stage').append(container)
  const untitled=(!data.name && !data.path)?++blank:null
  const t={
    id:data.id || crypto.randomUUID(),path:data.path || '',untitled,name:data.name || leaf(data.path) || untitledName(untitled),
    stamp:data.stamp || '',initial:data.text || '',encoding:data.encoding || 'UTF-8',eol:data.eol || 'CRLF',
    mode:'edit',dirty:recovered,reader,container
  }
  if(t.initial.length>500000 || t.initial.split('\n',6502).length>6500) t.mode='source'
  t.baseEncoding=t.encoding
  t.baseEol=t.eol
  t.view=createEditor(t,container,{
    update:u=>updated(t,u),scroll:()=>highlightScroll(t),
    follow:href=>follow(t,href).catch(fail),paste:file=>pasteImage(t,file).catch(fail)
  })
  t.initial=null
  t.saved=recovered?null:t.view.state.doc
  t.autoSave=createAutoSave(t,savePrefs,()=>$('dialog').open || quitting || booting,
    ()=>save(t,false,true).catch(fail))
  reader.addEventListener('scroll',()=>highlightScroll(t),{passive:true})
  tabs.splice(idx,0,t)
  info(t)
  switchTo(t,!t.path && !recovered)
  if(t.mode==='source') say(tr('较大的文件已使用源码模式打开。','Opened this large file in Source mode.'))
  return t
}
async function openPath(path){
  const id=key(path)
  const existing=tabs.find(t=>key(t.path)===id)
  if(existing){switchTo(existing);return existing}
  if(pendingOpen.has(id)) return pendingOpen.get(id)
  const task=call('read',{path}).then(data=>{
    const t=addTab(data)
    sidebar.remember(t.path)
    if(narrow.matches) document.body.classList.add('hide-side')
    return t
  }).finally(()=>pendingOpen.delete(id))
  pendingOpen.set(id,task)
  return task
}
async function openSet(data){
  if(!data) return
  if(data.folder) await sidebar.load(data.folder)
  for(const path of (data.paths||[])){
    try { await openPath(path) } catch(e) {fail(e)}
  }
}
async function reload(t){
  if(!t.path) return
  if(t.dirty && await ask(tr('重新加载？','Reload file?'),tr('尚未保存的修改将被磁盘上的内容替换。','Reloading replaces your unsaved edits with the version on disk.'),[['cancel',tr('取消','Cancel'),true],['reload',tr('重新加载','Reload')]])!=='reload') return
  const data=await call('read',{path:t.path})
  const mode=t.mode
  const next=addTab(data,false,t)
  if(mode!=='edit') setMode(next,mode)
}
async function save(t,saveAs=false,automatic=false){
  while(t.saving){
    const ok=await t.saving
    if(!tabs.includes(t)) return false
    if(!t.dirty && !saveAs) return ok
  }
  if(!t.dirty && t.path && !saveAs && !t.changed){ say(tr('文档已保存','Document saved'));return true }
  // Leave the pending timer in place if a Save As dialog is cancelled.
  const operation=async()=>{
    const snapshot=t.view.state.doc
    const r={path:t.path,name:t.name,text:snapshot.toString(),encoding:t.encoding,eol:t.eol,stamp:t.stamp,saveAs,automatic,
      others:tabs.filter(x=>x!==t && x.path).map(x=>x.path),folder:sidebar.root===examples?'':sidebar.root}
    while(true) {
      const result=await call('save',r)
      if(!result) return false
      if(result.status==='conflict'){
        if(!r.saveAs) t.changed=result.stamp
        if(automatic){
          if(t!==current) say(tr('「'+t.name+'」有外部更改，已暂停自动保存。','Auto-save paused because “'+t.name+'” changed on disk.'),true)
          return false
        }
        const choice=await ask(tr('磁盘上的文件已变化','File changed on disk'),result.stamp==='missing'?tr('原文件已被移动或删除。要按原路径重新创建，还是另存一份？','The original file was moved or deleted. Recreate it at the same path or save a copy?'):tr('其他程序修改了「'+t.name+'」。另存为可以保留两个版本。','Another app changed “'+t.name+'”. Choose Save as to keep both versions.'),
          [['cancel',tr('取消','Cancel')],['overwrite',result.stamp==='missing'?tr('重新创建','Recreate'):tr('覆盖原文件','Overwrite')],['copy',tr('另存为','Save as'),true]])
        if(!choice) return false
        r.saveAs=choice==='copy'
        if(!r.saveAs) r.stamp=result.stamp
        continue
      }
      const renamed=t.path!==result.path
      t.path=result.path
      t.name=leaf(t.path)
      t.stamp=result.stamp
      t.saved=snapshot
      t.baseEncoding=r.encoding
      t.baseEol=r.eol
      t.changed=''
      t.dismissed=''
      t.autoError=''
      t.lastAutoSave=automatic
      modified(t)
      if(!t.dirty) await clearDraft(t.id).catch(fail)
      if(!automatic) sidebar.remember(t.path)
      if(renamed){
        refreshLive(t.view)
        if(t.mode==='read') fillReader(t)
        if(sidebar.root && key(t.path).startsWith(key(sidebar.root)+'\\')) sidebar.load(sidebar.root,false).catch(fail)
      }
      refreshTabs()
      return !t.dirty
    }
  }
  try {
    t.saving=operation().catch(error=>{
      if(!automatic) throw error
      t.autoError=error.message || tr('写入失败','Could not write the file.')
      say(tr('「'+t.name+'」自动保存暂停。'+t.autoError+' 请按 Ctrl+S 重试。','Auto-save paused for “'+t.name+'”. '+t.autoError+' Press Ctrl+S to retry.'),true)
      return false
    })
    status()
    return await t.saving
  } finally {t.saving=null;status()}
}
async function permitClose(t) {
  if(t.saving) await t.saving
  if(!t.dirty) return true
  switchTo(t)
  const choice=await ask(tr('保存对「'+t.name+'」的更改？','Save changes to “'+t.name+'”?'),tr('选择不保存会丢弃这份文档尚未保存的更改。','If you don’t save, your changes to this document will be lost.'),[['cancel',tr('取消','Cancel')],['discard',tr('不保存','Don’t save')],['save',tr('保存','Save'),true]])
  if (choice==='save') return save(t)
  return choice==='discard'
}
async function closeTab(t){
  if(!t || quitting || !await permitClose(t)) return
  const idx=tabs.indexOf(t)
  discard(t)
  if(!tabs.length) addTab()
  else if(!current) switchTo(tabs[Math.min(idx,tabs.length-1)])
  else refreshTabs()
}
async function quit(){
  if(quitting) return
  if($('dialog').open){send('cancelClose');return}
  quitting=true
  let exit=false
  try{
    for(const t of [...tabs]) if(!await permitClose(t)) return
    for(const t of tabs){
      t.autoSave.cancel()
      clearTimeout(t.draftTimer)
    }
    await Promise.all(tabs.map(t=>clearDraft(t.id))).catch(fail)
    exit=true
    send('close')
  } finally {
    if(!exit){quitting=false;send('cancelClose')}
  }
}
async function inspect(){
  const t=current
  if(!t?.path || t.saving || quitting || booting) return
  const {path,stamp:before}=t
  const stamp=await call('stamp',{path})
  if(!stamp || !tabs.includes(t) || t.saving || t.path!==path || t.stamp!==before) return
  const paused=t.changed || t.dismissed
  if(stamp===t.stamp) t.dismissed=''
  t.changed=stamp!==t.stamp && stamp!==t.dismissed?stamp:''
  if(paused && !t.changed && !t.dismissed) t.autoSave.edited()
  if(current===t) status()
}

async function follow(t,href){
  if(!href) return
  const hash=href.indexOf('#')
  let anchor=''
  if(hash>=0) {
    try {anchor=decodeURIComponent(href.slice(hash+1))} catch{ anchor=href.slice(hash+1) }
  }
  let target=t
  if(hash!==0) {
    const path=await call('follow',{path:t.path,target:href})
    if(!path) return
    target=await openPath(path)
  }
  if(!anchor) return
  const el=Array.from(target.reader.querySelectorAll('[id]')).find(n=>n.id===anchor)
  if(el){el.scrollIntoView({block:'start'});return}
  const found=target.headings.find(h=>h.id===anchor || h.text===anchor)
  if(found) goLine(found.line)
}
function dataURL(blob) {
  return new Promise((resolve,reject)=>{
    const fr=new FileReader()
    fr.onload=()=>resolve(fr.result)
    fr.onerror=()=>reject(fr.error)
    fr.readAsDataURL(blob)
  })
}
const cleanLabel=s=>s.replace(/[[\]\\\n]/g,' ')
const cleanUrl=s=>s.replaceAll(' ','%20').replaceAll('(','%28').replaceAll(')','%29').replace(/[\n\r]/g,'')
async function pasteImage(t,file){
  if(!t.path){
    const choice=await ask(tr('保存笔记后插入截图','Save this note before inserting a screenshot'),tr('截图会存入笔记旁边的同名 .assets 文件夹，文档中只保留相对路径。','The screenshot will go in a matching .assets folder beside the note. The document will use a relative path.'),[['cancel',tr('取消','Cancel')],['save',tr('先保存','Save first'),true]])
    if(!choice || !await save(t)) return
  }
  if(file.size>16*1024*1024) throw new Error(tr('截图超过 16 MB。','The screenshot exceeds 16 MB.'))
  const encoded=await dataURL(file)
  const url=await call('pasteImage',{path:t.path,text:encoded.split(',')[1]})
  if(tabs.includes(t)) insert(t.view,tr('![截图](','![Screenshot](')+cleanUrl(url)+')')
}
async function codeLanguage({view,at,language}){
  const t=current, doc=view.state.doc
  if(!t || t.view!==view) return
  const input=await languageDialog(language)
  if(!tabs.includes(t) || view.state.doc!==doc) return
  view.focus()
  if(!input || input.language.trim()===language) return
  const to=at+language.length
  const value=input.language.trim() || (doc.sliceString(to,doc.lineAt(to).to).trim()?'text':'')
  if(/[\s\x60~]/.test(value)) return say(tr('请输入一个语言名称，例如 python。','Enter a language name such as python.'),true)
  view.dispatch({changes:{from:at,to,insert:value},userEvent:'input.language'})
}
async function linkDialog(t){
  const value=selected(t.view)
  const input=await modal(tr('插入链接','Insert link'),
    '<label>'+tr('文字','Text')+'<input type="text" name="label" value="'+escape(value)+'" placeholder="'+tr('链接标题','Link text')+'"></label>'+
    '<label>'+tr('地址','Address')+'<input type="text" name="href" placeholder="'+tr('https:// 或相对路径','https:// or relative path')+'"></label>',
    [['cancel',tr('取消','Cancel')],['ok',tr('插入','Insert'),true]],value?'[name=href]':'[name=label]')
  if(input?.href) insert(t.view,'['+cleanLabel(input.label||input.href)+']('+cleanUrl(input.href.trim())+')')
}
async function printOrExport(t,print){
  const node=print?$('printing'):document.createElement('article')
  node.innerHTML=render(t.view.state.doc.toString(),t.path).html
  await drawAll(node,true)
  if(print){
    await Promise.all(Array.from(node.images||node.querySelectorAll('img'),img=>img.decode().catch(()=>null)))
    await document.fonts.ready
    await call('print')
    return
  }
  let missing=0
  for(const img of node.querySelectorAll('img')) {
    if(!img.src.startsWith('data:')){
      try {
        const response=await fetch(img.src)
        if(!response.ok) throw Error()
        img.src=await dataURL(await response.blob())
      } catch {
        missing++
        img.replaceWith(document.createTextNode('['+(img.alt||tr('未找到本地图片','Local image not found'))+']'))
      }
    }
  }
  const css=await call('styles')
  const name=t.name.replace(/\.[^.]+$/,'')
  const text=exportPage(name,node.innerHTML,css)
  if(text.length>36*1024*1024) throw new Error(tr('嵌入图片后文件较大，请减少图片后再次导出。','The embedded images make the file too large. Remove some images and try again.'))
  const path=await call('export',{name:name+'.html',path:t.path,text})
  node.replaceChildren()
  if(path) say(tr('已导出 ','Exported ')+leaf(path)+(missing?tr('，有 '+missing+' 张本地图片无法读取。','. Unreadable local images: '+missing):''))
}
function updateAutoSave(next,applyPending){
  Object.assign(savePrefs,next)
  for(const t of tabs){
    t.autoSave.cancel()
    // Other windows adopt the setting on their next edit or navigation.
    if(applyPending) t.autoSave.edited()
  }
  status()
}
function changeLanguage(value){
  if(value===getLanguage()) return
  endTable()
  setLanguage(value)
  hideMenu()
  closeImagePath()
  $('toast').hidden=true
  updateLabels()
  buildTools()
  showTheme()
  for(const t of tabs){
    if(!t.path && t.untitled) t.name=untitledName(t.untitled)
    t.view.changeLanguage()
    if(t.mode==='read'){
      const top=t.reader.scrollTop
      fillReader(t)
      t.reader.scrollTop=top
    }
  }
  sidebar.changeLanguage()
  if(current) sidebar.headings(current.headings || [],goLine)
  refreshTabs()
}
async function settings(){
  const initial={...savePrefs,language:getLanguage()}
  const option=(key,label,options,selected=prefs[key])=>'<label>'+label+'<select name="'+key+'">'+options.map(([id,title])=>'<option value="'+id+'"'+(selected===id?' selected':'')+'>'+title+'</option>').join('')+'</select></label>'
  const choice=modal(tr('偏好设置','Settings'),
    '<div class="preferences">'+
    option('language',tr('界面语言 / Language','Language / 界面语言'),[['zh-CN','简体中文'],['en','English']],initial.language)+
    themePicker(prefs.theme)+
    option('font',tr('正文字体','Text font'),[['sans',tr('无衬线 · 微软雅黑','Sans serif · Microsoft YaHei')],['serif',tr('衬线 · 宋体','Serif · SimSun')],['mono',tr('等宽 · Consolas','Monospace · Consolas')]])+
    option('width',tr('正文宽度','Text width'),[[680,tr('紧凑','Compact')],[810,tr('标准','Standard')],[990,tr('宽松','Spacious')],[5000,tr('适应窗口','Fit window')]])+
    option('line',tr('行距','Line spacing'),[[1.6,tr('紧凑','Compact')],[1.85,tr('标准','Standard')],[2.1,tr('宽松','Spacious')]])+
    '<section class="save-settings">'+option('autoSave',tr('自动保存','Auto-save'),autoSaveModes(),initial.autoSave)+
    '<label id="save-time"><span></span><span class="seconds"><input name="autoSaveSeconds" type="number" min="1" max="3600" step="1" required value="'+initial.autoSaveSeconds+'">'+tr('秒','sec')+'</span></label>'+
    '<p id="save-hint" aria-live="polite"></p></section></div>',
    [['cancel',tr('取消','Cancel')],['apply',tr('应用','Apply'),true]])
  $('themes').onchange=showTheme
  const {autoSave,autoSaveSeconds,language}=$('dialog').querySelector('form').elements
  language.onchange=()=>{
    const en=language.value==='en'
    $('dialog').querySelector('[value=apply]').textContent=en?'Apply':'应用'
    $('dialog').querySelector('[value=cancel]').textContent=en?'Cancel':'取消'
  }
  function updateSaveOptions(){
    const mode=autoSave.value
    $('save-time').hidden=autoSaveSeconds.disabled=!timed(mode)
    $('save-time').firstChild.textContent=mode==='delay'?tr('等待时间','Delay'):tr('保存间隔','Save interval')
    $('save-hint').textContent=autoSaveModes().find(([id])=>id===mode)[2]+
      (mode==='off'?'':tr(' 新文档和恢复的草稿需先按 Ctrl+S 保存一次。',' Press Ctrl+S once for new notes and recovered drafts.'))
  }
  autoSave.onchange=updateSaveOptions
  updateSaveOptions()
  const result=await choice
  if(!result) return showTheme()
  Object.assign(prefs,{theme:result.theme,font:result.font,width:+result.width,line:+result.line})
  if(result.language!==initial.language){
    put('language',result.language)
    changeLanguage(result.language)
  }
  applyPrefs()
  const seconds=validSeconds(+result.autoSaveSeconds)?+result.autoSaveSeconds:initial.autoSaveSeconds
  if(result.autoSave!==initial.autoSave || seconds!==initial.autoSaveSeconds){
    updateAutoSave({autoSave:result.autoSave,autoSaveSeconds:seconds},true)
    put('autoSave',savePrefs)
  }
}
async function about(){
  const choice=await modal('MDViewer 1.5.0',
    tr('<p>适用于 Windows 的本地 Markdown 编辑器。</p><p>点击文字即可编辑。按 Ctrl + / 查看源码，按 Ctrl + Shift + V 切换到阅读视图。</p>','<p>A local Markdown editor for Windows.</p><p>Click text to edit it. Press Ctrl + / to view the source or Ctrl + Shift + V to switch to reading mode.</p>'),
    [['licenses',tr('第三方许可','Third-party licenses')],['guide',tr('打开示例笔记','Open examples')],['cancel',tr('关闭','Close'),true]])
  if(choice?.action==='licenses') await modal(tr('第三方许可','Third-party licenses'),'<pre>'+escape(await call('licenses'))+'</pre>',[['cancel',tr('关闭','Close'),true]])
  if(choice?.action==='guide'){
    await sidebar.load(examples)
    await openPath(fileId(examples,'开始使用.md'))
  }
}
function more(anchor){
  popup(anchor,[
    ['new',tr('新建文档','New document'),'FilePlus2','Ctrl+N'],['open',tr('打开文档…','Open file…'),'FolderOpen','Ctrl+O'],['folder',tr('打开文件夹…','Open folder…'),'FolderPlus','Ctrl+Shift+O'],
    null,['save',tr('保存','Save'),'Save','Ctrl+S'],['saveAs',tr('另存为…','Save as…'),'FilePenLine','Ctrl+Shift+S'],
    ['export',tr('导出 HTML…','Export HTML…'),'FileOutput'],['print',tr('打印 / 导出 PDF…','Print / Save as PDF…'),'Printer','Ctrl+P'],
    ['reveal',tr('在文件夹中显示','Show in folder'),'FolderSearch','',!current.path],
    null,['search',tr('查找与替换','Find and replace'),'Search','Ctrl+F'],['focus',tr('专注模式','Focus mode'),'Maximize','F11'],['settings',tr('偏好设置','Settings'),'Settings2','Ctrl+,'],
    null,['help',tr('快捷键','Keyboard shortcuts'),'Keyboard','F1'],['about',tr('关于 MDViewer','About MDViewer'),'Info']
  ],run)
}
function formatMenu(anchor){
  const hidden=formats().filter(x=>Array.isArray(x) && x[0]!=='format-menu' && !doButton(x[0]).offsetWidth)
  popup(anchor,[...hidden.map(x=>x.slice(0,4)),...(hidden.length?[null]:[]),
    ['mermaid',tr('Mermaid 图表','Mermaid diagram'),'Workflow'],['inline',tr('行内代码','Inline code'),'Code','Ctrl+E'],['math',tr('行内公式','Inline math'),'Radical'],['equation',tr('公式块','Math block'),'Radical'],['rule',tr('分隔线','Horizontal rule'),'SeparatorHorizontal']
  ],id=>perform(id,anchor))
}
function setZoom(delta){
  prefs.zoom=delta?Math.min(200,Math.max(70,prefs.zoom+delta)):100
  applyPrefs()
}
async function perform(id,anchor=doButton(id)){
  const t=current,v=t?.view
  if(booting || !t || quitting || $('dialog').open) return
  switch(id){
    case 'new': addTab();break
    case 'open': await openSet(await call('chooseFiles',{folder:sidebar.root===examples?'':sidebar.root}));break
    case 'folder': {
      const path=await call('chooseFolder')
      if(!path) break
      await sidebar.load(path)
      document.body.classList.remove('hide-side')
      if(!narrow.matches) {prefs.side=true;put('settings',prefs)}
      break
    }
    case 'save': case 'saveAs': await save(t,id==='saveAs');break
    case 'close': await closeTab(t);break
    case 'reload': await reload(t);break
    case 'hide-change': t.dismissed=t.changed;t.changed='';status();break
    case 'edit':case 'source':case 'read': setMode(t,id);break
    case 'search': case 'replace':
      if(t.mode==='read') setMode(t,'edit')
      searchFor(v,id==='replace')
      break
    case 'side':
      document.body.classList.toggle('hide-side')
      if(!narrow.matches) {prefs.side=!document.body.classList.contains('hide-side');put('settings',prefs)}
      break
    case 'files':case 'outline': sidebar.show(id);break
    case 'tree': sidebar.toggle();break
    case 'reload-tree': await sidebar.load(sidebar.root);break
    case 'focus': document.body.classList.toggle('focus');v.requestMeasure();break
    case 'theme': prefs.theme=darkTheme(resolvedTheme(prefs.theme))?'light':prefs.preferredDark;applyPrefs();break
    case 'settings': await settings();break
    case 'about': await about();break
    case 'help': await openPath(fileId(examples,'快捷键.md'));break
    case 'export':case 'print': await printOrExport(t,id==='print');break
    case 'reveal': if(t.path) await call('reveal',{path:t.path}); break
    case 'copy-path': if(t.path){await call('clipboard',{text:t.path});say(tr('已复制路径','Path copied'))}break
    case 'smaller':case 'larger':case 'reset':setZoom(id==='reset'?0:id==='larger'?10:-10);break
    case 'more':more(anchor);break
    case 'encoding':case 'eol': {
      const options=id==='eol'?['CRLF','LF','CR']:['UTF-8','UTF-8 BOM','UTF-16 LE','UTF-16 BE','GB18030']
      popup(anchor,options.map(o=>[o,o,t[id]===o?'Check':'']),option=>{
        t[id]=option;modified(t)
        if(t.dirty) say(tr('下次保存将使用 ','Next save will use ')+option)
      })
      break
    }
    case 'heading':popup(anchor,Array.from({length:7},(_,i)=>['h'+i,i?tr('标题 ','Heading ')+i:tr('正文','Normal'),i?':H'+i:'AlignJustify','Ctrl+'+i]),run);break
    case 'format-menu':formatMenu(anchor);break
    case 'mermaid': {
      const source=selected(v) || tr('flowchart LR\n    A[开始] --> B[编写笔记] --> C[完成]','flowchart LR\n    A[Start] --> B[Write a note] --> C[Done]')
      const fence=String.fromCharCode(96).repeat(Math.max(3,...Array.from(source.matchAll(/^\s*(\x60+)/gm),m=>m[1].length+1)))
      const block=fence+'mermaid\n'+source+'\n'+fence
      insertBlock(v,block,block.length+1)
      break
    }
    case 'table':tablePicker(anchor,(rows,cols)=>newTable(t,rows,cols).catch(fail));break
    case 'link':if(t.mode!=='read') await linkDialog(t);break
    case 'image': {
      const data=await call('pickImage',{path:t.path})
      if(data) insert(v,'!['+cleanLabel(data.name)+']('+cleanUrl(data.url)+')')
      break
    }
    default: if (t.mode!=='read') format(v,id)
  }
}

function handleKeys(e){
  if(e.isComposing || e.altKey || !current || document.querySelector('dialog[open]') || e.target.closest?.('#image-path-editor')) return
  const key=e.key.toLowerCase()
  if(key==='escape'){
    if(!$('menu').hidden){e.preventDefault();e.stopPropagation();hideMenu();return}
    if(!$('grid-actions').hidden){e.preventDefault();e.stopPropagation();endTable(true);return}
    if(current.view.dom.querySelector('.cm-search')) {closeSearchPanel(current.view);current.view.focus();return}
    if(e.target.closest('.cm-content') && current.view.dom.querySelector('.md-diagram-editing')) {
      current.view.contentDOM.blur()
      return
    }
    if(document.body.classList.contains('focus')) run('focus')
    return
  }
  let id=''
  if(key==='f11') id='focus'
  if(key==='f1') id='help'
  if(current.mode==='read' && (e.ctrlKey || e.metaKey) && key==='a'){
    e.preventDefault()
    window.getSelection().selectAllChildren(current.reader.firstChild)
    return
  }
  if(e.ctrlKey || e.metaKey){
    if(key==='tab'){
      e.preventDefault()
      switchTo(tabs[(tabs.indexOf(current)+(e.shiftKey?-1:1)+tabs.length)%tabs.length],true)
      return
    }
    const normal={o:'open',n:'new',s:'save',p:'print',w:'close',f:'search',h:'replace',e:'inline',b:'bold',i:'italic',k:'link',
      ',':'settings','/':current.mode==='source'?'edit':'source','-':'smaller','=':'larger','+':'larger'}
    const shifted={s:'saveAs',o:'folder',v:current.mode==='read'?'edit':'read',l:'side','+':'larger'}
    const shortcut=key==='，' || e.code==='Comma'?',':key
    id=(e.shiftKey?shifted:normal)[shortcut]
    if(!e.shiftKey && /^[0-6]$/.test(key)) id='h'+key
    if(e.target.id==='grid-input'){
      if(['inline','bold','italic','link'].includes(id) || /^h\d$/.test(id)) return
    } else if(e.target.matches('input,select,textarea') && !['save','search','replace','open','settings'].includes(id)) return
  }
  if(id){ e.preventDefault();e.stopPropagation(); hideMenu();run(id) }
}
async function newTable(t,rows,cols){
  const body=serializeGrid(startGrid(rows,cols))
  insertBlock(t.view,body,body.length+1)
  const from=t.view.state.selection.main.head-body.length-1
  // The inserted block may be outside the old CodeMirror viewport.
  for(let i=0;i<3 && current===t && t.mode==='edit';i++){
    if(focusTable(t,from)) break
    await new Promise(requestAnimationFrame)
  }
}
function contextMenu(e) {
  const t=current
  if(!t || !e.target.closest('.cm-content,.reader')) return
  e.preventDefault()
  const view=t.view, reader=t.mode==='read'
  if(!reader && tableContext(t,e)) return
  const text=reader?window.getSelection().toString():selected(view)
  const sel=view.state.selection.main
  const copy=['copy',tr('复制','Copy'),'ClipboardCopy','Ctrl+C',!text]
  const items=reader?[copy,['select-all',tr('全选','Select all'),'AlignJustify','Ctrl+A'],null,['edit',tr('返回编辑','Back to editing'),'PenLine'],['print',tr('打印 / 导出 PDF…','Print / Save as PDF…'),'Printer','Ctrl+P']]:
    [['undo',tr('撤销','Undo'),'Undo2','Ctrl+Z',!undoDepth(view.state)],['redo',tr('重做','Redo'),'Redo2','Ctrl+Y',!redoDepth(view.state)],null,
    ['cut',tr('剪切','Cut'),'Scissors','Ctrl+X',!text],copy,['paste',tr('粘贴','Paste'),'ClipboardPaste','Ctrl+V'],['select-all',tr('全选','Select all'),'AlignJustify','Ctrl+A'],null,
    ['link',tr('插入链接','Insert link'),'Link','Ctrl+K'],['image',tr('插入图片','Insert image'),'Image'],['search',tr('查找与替换','Find and replace'),'Search','Ctrl+F']]
  popup({top:e.clientY,left:e.clientX,bottom:e.clientY},items,async id=>{
    if(t!==current) return
    if(id==='copy' || id==='cut'){
      await call('clipboard',{text})
      if(id==='cut' && tabs.includes(t) && sel.eq(view.state.selection.main) && selected(view)===text) insert(view,'')
    } else if(id==='paste'){
      const payload=await call('paste')
      if(!tabs.includes(t)) return
      if(payload?.image){
        const buffer=Uint8Array.from(atob(payload.image),ch=>ch.charCodeAt(0))
        await pasteImage(t,new Blob([buffer],{type:'image/png'}))
      } else if(payload?.text) insert(view,payload.text.replace(/\r\n?/g,'\n'))
      else say(tr('剪贴板中没有可粘贴的文字或图片。','The clipboard contains no text or images to paste.'))
    } else if(id==='select-all'){
      if(reader) window.getSelection().selectAllChildren(t.reader.firstChild)
      else {view.dispatch({selection:{anchor:0,head:view.state.doc.length}});view.focus()}
    } else run(id)
  })
}
function events(){
  $('stage').addEventListener('contextmenu',contextMenu)
  $('stage').addEventListener('edit-image-path',e=>editImagePath(current,e.detail,cleanUrl,run))
  $('stage').addEventListener('edit-code-language',e=>codeLanguage(e.detail).catch(fail))
  $('stage').addEventListener('edit-table',e=>{
    const {view,cell}=e.detail
    if(current?.view===view && beginTable(current,cell)) e.preventDefault()
  })
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.md-table,#grid-actions,#menu')) endTable()
  },true)
  $('tabs').onwheel=e=>{if(!e.ctrlKey){$('tabs').scrollLeft+=e.deltaY;e.preventDefault()}}
  document.addEventListener('mousedown',e=>{
    if(e.target.closest('#toolbar button,#menu button')) e.preventDefault()
    if(narrow.matches && !e.target.closest('#side,#show-side')) document.body.classList.add('hide-side')
  })
  document.addEventListener('click',e=>{
    const b=e.target.closest('button[data-do]')
    if(b && !b.disabled) run(b.dataset.do)
  })
  document.addEventListener('keydown',handleKeys,true)
  document.addEventListener('wheel',e=>{
    if(e.ctrlKey && !document.querySelector('dialog[open]')){e.preventDefault();setZoom(e.deltaY<0?10:-10)}
  },{passive:false})
  const grip=$('resize')
  grip.onpointerdown=e=>{
    grip.setPointerCapture(e.pointerId)
    document.body.classList.add('sizing')
    grip.onpointermove=e=>{
      prefs.sideWidth=Math.round(Math.min(420,innerWidth*.4,Math.max(196,e.clientX)))
      style.setProperty('--side-width',prefs.sideWidth+'px')
    }
  }
  grip.onlostpointercapture=()=>{document.body.classList.remove('sizing');grip.onpointermove=null;put('settings',prefs)}
  document.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect='copy'
    $('drop').hidden=false
  },true)
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
  document.addEventListener('drop',e=>{
    $('drop').hidden=true
    if(!e.dataTransfer.types.includes('Files')) return
    e.preventDefault();e.stopPropagation()
    call('drop',{},Array.from(e.dataTransfer.files)).then(data=>{
      if(!data.folder && !data.paths.length) say(tr('请拖入 Markdown 文件或文件夹。','Drop a Markdown file or folder here.'))
      return openSet(data)
    }).catch(fail)
  },true)
  window.addEventListener('storage',e=>{
    if(e.key==='mdv.autoSave') updateAutoSave(readAutoSave(),false)
    if(e.key==='mdv.language'){
      const sync=()=>changeLanguage(get('language','zh-CN'))
      const dialog=document.querySelector('dialog[open]')
      if(dialog) dialog.addEventListener('close',sync,{once:true})
      else sync()
    }
  })
  window.addEventListener('blur',()=>{
    if(!booting && !quitting && !current?.saving && !$('dialog').open) current?.autoSave.trigger('switch')
  })
  window.addEventListener('native',e=>{
    if(e.detail==='requestClose') quit().catch(fail)
    if(e.detail==='activate') inspect().catch(fail)
  })
  watchSystemTheme(showTheme)
  narrow.addEventListener('change',applyPrefs)
}
async function start(){
  hydrate()
  updateLabels=bindLabels()
  updateLabels()
  buildTools()
  applyPrefs()
  sidebar=new Sidebar(openPath,run)
  events()
  const data=await call('init')
  examples=data.examples
  const folder=data.folder || get('folder',examples)
  try{await sidebar.load(folder)}catch{await sidebar.load(examples).catch(fail)}
  const lost=await recover().catch(()=>{say(tr('恢复草稿不可用，请手动保存文档。','Draft recovery is unavailable. Save your documents manually.'),true);return []})
  let restored=0
  for(const draft of lost){
    let disk=null
    if(draft.path) disk=await call('read',{path:draft.path}).catch(()=>null)
    if(disk && disk.text===draft.text && disk.eol===draft.eol && disk.encoding===draft.encoding){
      await clearDraft(draft.id);continue
    }
    if(!disk || tabs.some(t=>key(t.path)===key(draft.path))){
      draft.path=''
      draft.stamp=''
      draft.name=tr('恢复 - ','Recovered - ')+draft.name
    }
    const t=addTab(draft,true)
    if(disk && disk.stamp!==t.stamp) t.changed=disk.stamp
    restored++
  }
  if(restored) say(tr('已恢复 '+restored+' 份未保存的草稿。','Recovered '+restored+(restored===1?' unsaved draft.':' unsaved drafts.')))
  await openSet({paths:data.paths})
  if(!current){
    const path=sidebar.recent[0]
    if(path && !data.folder) await openPath(path).catch(()=>null)
    if(!current && !data.folder && sidebar.root===examples) await openPath(fileId(examples,'开始使用.md')).catch(()=>null)
    if(!current) addTab()
  }
  booting=false
  document.body.dataset.ready='true'
  if(__VERIFY__) window.testApp={get tab(){return current},tabs,openPath,run,save,closeTab,inspect,call,sidebar,addTab,switchTo}
}
start().catch(e=>{fail(e);console.error(e)})
