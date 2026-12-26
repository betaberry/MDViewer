import {icon} from './icons.js'
import {escape, key, leaf} from './markdown.js'
import {get,put,call} from './bridge.js'
import {tr} from './i18n.js'
import {gridSize} from './table.js'
export const $ = id => document.getElementById(id)
const menu=$('menu')
const dialog=$('dialog')
let timer
export function say(message,error=false) {
  const box=$('toast')
  box.textContent=message
  box.classList.toggle('problem',error)
  box.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>box.hidden=true,error?6500:2300)
}
export function fail(e) {say(e.message || String(e),true)}
export function hideMenu(){menu.hidden=true;menu.replaceChildren()}
function position(anchor){
  menu.hidden=false
  const rect=anchor.getBoundingClientRect?anchor.getBoundingClientRect():anchor
  const top=rect.bottom+5+menu.offsetHeight<=innerHeight-7 ? rect.bottom+5 : rect.top-5-menu.offsetHeight
  menu.style.top=Math.max(8,top)+'px'
  menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-9,rect.left))+'px'
}
export function popup(anchor,items,action){
  hideMenu()
  for(const item of items){
    if(!item){menu.append(document.createElement('hr'));continue}
    const [id,label,sym,shortcut,disabled]=item
    const button=document.createElement('button')
    button.type='button'
    button.dataset.action=id
    button.setAttribute('role','menuitem')
    button.disabled=!!disabled
    button.innerHTML=(sym?.startsWith(':')?'<span class="h">'+escape(sym.slice(1))+'</span>':icon(sym,16))+
      escape(label)+(shortcut?'<kbd>'+escape(shortcut)+'</kbd>':'')
    button.onclick=()=>{hideMenu();Promise.resolve(action(id)).catch(fail)}
    menu.appendChild(button)
  }
  position(anchor)
}
export function tablePicker(anchor,insert) {
  hideMenu()
  menu.innerHTML='<div class="table-label">'+tr('插入表格','Insert table')+'</div><div class="grid"></div>'
  const grid=menu.lastChild
  for(let y=1;y<=8;y++) for(let x=1;x<=8;x++) {
    const button=document.createElement('button')
    button.setAttribute('aria-label',gridSize(y,x,tr(' ',' by ')))
    button.onfocus=button.onmouseenter=()=>{
      menu.firstChild.textContent=gridSize(y,x)
      Array.from(grid.children).forEach((b,i)=>b.classList.toggle('fill', i%8<x && i<8*y))
    }
    button.onclick=()=>{hideMenu();insert(y,x)}
    grid.appendChild(button)
  }
  position(anchor)
}
document.addEventListener('pointerdown',e=>{
  if (!menu.hidden && !menu.contains(e.target)) hideMenu()
},true)
window.addEventListener('resize',hideMenu)
window.addEventListener('blur',hideMenu)
export function modal(title,body,choices,first) {
  if (dialog.open) return Promise.resolve(null)
  hideMenu()
  dialog.innerHTML='<h2>'+escape(title)+'</h2><form method="dialog">'+body+'<div class="buttons">'+choices.map(([id,label,main])=>
    '<button type="button" value="'+id+'" class="'+(main?'primary':'')+'">'+escape(label)+'</button>').join('')+'</div></form>'
  const form=dialog.querySelector('form')
  dialog.returnValue=''
  dialog.showModal()
  const major=dialog.querySelector('.primary')
  form.onsubmit=e=>{e.preventDefault();major?.click()}
  form.onkeydown=e=>{if(e.key==='Enter' && e.target.tagName==='INPUT' && !e.isComposing){e.preventDefault();major?.click()}}
  const focus=first?form.querySelector(first):major
  focus?.focus()
  if(focus?.tagName==='INPUT' && focus.type==='text') focus.select()
  return new Promise(resolve=>{
    // The native close event can arrive after the next keyboard shortcut.
    // Settle immediately so it can never resolve a later dialog by mistake.
    const finish=action=>{
      const fields=Object.fromEntries(new FormData(form).entries())
      dialog.close(action)
      resolve(action && action!=='cancel'?{ ...fields,action }:null)
    }
    dialog.oncancel=e=>{e.preventDefault();finish('cancel')}
    for(const btn of form.querySelectorAll('.buttons button')) btn.onclick=()=>{
      if(btn===major && !form.reportValidity()) return
      finish(btn.value)
    }
  })
}
export async function ask(title,text,actions){
  const choice=await modal(title,'<p>'+escape(text)+'</p>',actions)
  return choice?.action
}
const languages=[
  ['python','Python'],['shell','Shell'],['javascript','JavaScript'],
  ['typescript','TypeScript'],['yaml','YAML'],['json','JSON'],['sql','SQL'],
  ['html','HTML'],['css','CSS'],['java','Java'],['c','C'],['cpp','C++'],['csharp','C#'],
  ['go','Go'],['rust','Rust'],['bash','Bash'],['powershell','PowerShell'],['bat','Batch'],
  ['markdown','Markdown'],['mermaid','Mermaid'],['xml','XML'],['toml','TOML'],['ini','INI'],
  ['dockerfile','Dockerfile'],['diff','Diff'],['jsx','JSX'],['tsx','TSX'],['vue','Vue'],
  ['php','PHP'],['ruby','Ruby'],['swift','Swift'],['kotlin','Kotlin'],['scala','Scala'],
  ['dart','Dart'],['lua','Lua'],['r','R'],['matlab','MATLAB'],['latex','LaTeX']
]

export function languageDialog(language){
  if(dialog.open) return null
  const plain=tr('纯文本','Plain text')
  const showList=tr('展开常用语言','Show common languages')
  const result=modal(tr('代码块语言','Code block language'),
    '<div class="language-field"><label for="language-input">'+tr('语言','Language')+'</label><div class="language-picker">'+
    '<input id="language-input" type="text" name="language" role="combobox" autocomplete="off" spellcheck="false" '+
    'aria-controls="language-list" aria-expanded="false" aria-autocomplete="list" placeholder="'+plain+'" value="'+escape(language)+'">'+
    '<button id="language-toggle" type="button" tabindex="-1" aria-label="'+showList+'" aria-controls="language-list" aria-expanded="false">'+icon('ChevronDown')+'</button>'+
    '<div id="language-list" role="listbox" aria-label="'+tr('常用语言','Common languages')+'" hidden>'+
    [['',plain],...languages].map(([id,label],i)=>'<button type="button" tabindex="-1" role="option" id="lang-'+i+'" data-lang="'+id+'">'+
      label+(id!==label.toLowerCase() && id?'<small>'+id+'</small>':'')+icon('Check',15)+'</button>').join('')+
    '<div class="language-empty" hidden>'+tr('没有匹配项，可直接输入自定义语言','No matches. Type a custom language.')+'</div></div></div></div>',
    [['cancel',tr('取消','Cancel')],['apply',tr('确定','OK'),true]],'#language-input')
  const input=$('language-input'), toggle=$('language-toggle'), list=$('language-list')
  const options=Array.from(list.querySelectorAll('[role=option]'))
  let active=null
  function highlight(item){
    active?.classList.remove('current')
    active=item
    if(!item) return input.removeAttribute('aria-activedescendant')
    item.classList.add('current')
    input.setAttribute('aria-activedescendant',item.id)
    item.scrollIntoView({block:'nearest'})
  }
  function expand(open){
    list.hidden=!open
    for(const el of [input,toggle]) el.setAttribute('aria-expanded',String(open))
    toggle.setAttribute('aria-label',open?tr('收起常用语言','Hide common languages'):showList)
    highlight(null)
    if(open){
      // Opening the arrow always shows every option, even with a saved value.
      const value=input.value.trim().toLowerCase()
      for(const item of options){
        item.hidden=false
        item.setAttribute('aria-selected',String(item.dataset.lang===value))
      }
      list.lastElementChild.hidden=true
      list.scrollTop=0
      input.select()
    }
  }
  function choose(item){
    input.value=item.dataset.lang
    expand(false)
    input.select()
  }
  toggle.onmousedown=e=>e.preventDefault()
  toggle.onclick=()=>expand(list.hidden)
  list.onmousedown=e=>e.preventDefault()
  for(const item of options) item.onclick=()=>choose(item)
  input.onblur=()=>expand(false)
  input.oninput=()=>{
    if(list.hidden) return
    const query=input.value.trim().toLowerCase()
    for(const item of options){
      item.hidden=!item.dataset.lang.includes(query) && !item.textContent.toLowerCase().includes(query)
      item.setAttribute('aria-selected',String(item.dataset.lang===query))
    }
    const first=options.find(item=>!item.hidden)
    list.lastElementChild.hidden=!!first
    highlight(first)
  }
  input.onkeydown=e=>{
    if(e.isComposing) return
    if(e.key==='ArrowDown' || e.key==='ArrowUp'){
      if(list.hidden) expand(true)
      const visible=options.filter(item=>!item.hidden)
      if(visible.length){
        const index=active?visible.indexOf(active):e.key==='ArrowDown'?-1:0
        highlight(visible[(index+(e.key==='ArrowDown'?1:-1)+visible.length)%visible.length])
      }
    } else if(!list.hidden && e.key==='Escape') expand(false)
    else if(e.key==='Enter' && active) choose(active)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return result
}

export function formats(){
  return [
    ['undo',tr('撤销','Undo'),'Undo2','Ctrl+Z',0],['redo',tr('重做','Redo'),'Redo2','Ctrl+Y',0],0,
    ['heading',tr('正文','Normal'),null,'Ctrl+0…6'],null,
    ['bold',tr('加粗','Bold'),'Bold','Ctrl+B'],['italic',tr('斜体','Italic'),'Italic','Ctrl+I','min'],
    ['strike',tr('删除线','Strikethrough'),'Strikethrough','',1],1,
    ['bullet',tr('无序列表','Bulleted list'),'List','',1],['ordered',tr('有序列表','Numbered list'),'ListOrdered','',2],
    ['task',tr('任务清单','Task list'),'ListTodo','',1],['quote',tr('引用','Blockquote'),'TextQuote','',2],2,
    ['link',tr('插入链接','Insert link'),'Link','Ctrl+K',2],['image',tr('插入图片','Insert image'),'Image','',2],
    ['table',tr('插入表格','Insert table'),'Table2','',3],['code',tr('代码块','Code block'),'SquareCode','',3],
    ['format-menu',tr('更多格式','More formatting'),'ChevronDown']
  ]
}
export function buildTools(){
  $('formats').innerHTML=formats().map(x=>{
    if(!Array.isArray(x)) return '<span class="sep priority-'+x+'"></span>'
    const [id,text,sym,keys,priority]=x
    return '<button data-do="'+id+'" title="'+text+(keys?'  '+keys:'')+'" aria-label="'+text+'" class="priority-'+priority+'">'+
       (id==='heading'?'<span id="type">'+text+'</span>'+icon('ChevronDown'):icon(sym))+'</button>'
  }).join('')
}
const emptyFolder=()=>tr('这里还没有 Markdown 文档','No Markdown files here yet')

export class Sidebar {
  constructor(open,run){
    this.open=open
    this.run=run
    this.root=''
    this.recent=get('recent',[]).filter(x=>typeof x==='string')
    this.expanded=new Set()
    this.section='files'
    this.current=''
    this.touched=new Set()
    this.version=0
    this.show('files')
    this.showRecent()
  }
  changeLanguage(){
    for(const message of $('tree').querySelectorAll('.empty')) message.textContent=emptyFolder()
    this.showRecent()
  }
  show(section){
    this.section=section
    for(const id of ['files','outline']){
      $(id).hidden=section!==id
      document.querySelector('[data-do="'+id+'"]').classList.toggle('active',section===id)
    }
  }
  fileButton(item,level=0) {
    const b=document.createElement('button')
    const {name,path,folder}=item
    b.className='tree-item'+(folder?' dir':'')
    b.dataset.path=path
    b.style.setProperty('--level',level)
    b.title=path
    b.innerHTML=icon(folder?'ChevronRight':'FileText',folder?13:16)+(folder?icon('Folder',16):'')+'<span class="cut">'+escape(name)+'</span>'
    if(!folder) {
      b.onclick=()=>this.open(path).catch(fail)
      b.classList.toggle('active',this.current!=='' && this.current===key(path))
      b.classList.toggle('dirty',this.touched.has(key(path)))
    }
    return b
  }
  async populate(target,children,level,version) {
    if(version!==this.version) return
    target.replaceChildren()
    if(!children.length) target.innerHTML='<div class="empty">'+emptyFolder()+'</div>'
    for(const item of children){
      const b=this.fileButton(item,level)
      target.append(b)
      if(item.folder){
        const nested=document.createElement('div')
        nested.hidden=true
        target.append(nested)
        const change=async force=>{
          const show=force || nested.hidden
          if(show) this.expanded.add(item.path)
          else this.expanded.delete(item.path)
          nested.hidden=!show
          b.firstElementChild.style.transform=show?'rotate(90deg)':''
          b.setAttribute('aria-expanded',String(show))
          if(show){
            const data=await call('list',{path:item.path})
            await this.populate(nested,data,level+1,version)
          }
        }
        b.onclick=()=>change(false).catch(fail)
        if(this.expanded.has(item.path)) change(true).catch(fail)
      }
    }
  }
  async load(path,reveal=true){
    if(!path) return
    const list=await call('list',{path})
    if(this.root!==path) this.expanded.clear()
    this.root=path
    put('folder',path)
    $('root-name').title=path
    $('root-name').innerHTML=icon('ChevronDown',14)+'<span class="cut">'+escape(leaf(path))+'</span>'
    $('tree').hidden=false
    await this.populate($('tree'),list,0,++this.version)
    this.showRecent()
    if(reveal) this.show('files')
  }
  toggle(){
    $('tree').hidden=!$('tree').hidden
    const svg=$('root-name').querySelector('svg')
    if(svg) svg.style.transform=$('tree').hidden?'rotate(-90deg)':''
  }
  remember(path) {
    if(!path) return
    this.recent=[path,...this.recent.filter(p=>key(p)!==key(path))].slice(0,20)
    put('recent',this.recent)
    this.showRecent()
  }
  showRecent() {
    const items=this.recent.filter(path=>key(path.slice(0,path.lastIndexOf('\\')))!==key(this.root))
    const group=$('recent')
    group.replaceChildren()
    if(!items.length) return
    group.innerHTML='<div class="history-label">'+tr('最近打开','Recent')+'<button class="end">'+tr('清空','Clear')+'</button></div>'
    group.querySelector('button').onclick=()=>{this.recent=[];put('recent',[]);this.showRecent()}
    for(const path of items) group.append(this.fileButton({path,name:leaf(path)}))
  }
  update(tab,tabs) {
    this.current=key(tab?.path)
    this.touched=new Set(tabs.filter(t=>t.dirty && t.path).map(t=>key(t.path)))
    for(const item of $('files').querySelectorAll('.tree-item:not(.dir)')) {
      const id=key(item.dataset.path)
      item.classList.toggle('active', id===this.current)
      item.classList.toggle('dirty',this.touched.has(id))
    }
  }
  headings(list,onSelect) {
    const target=$('outline')
    target.replaceChildren()
    if(!list.length) target.innerHTML='<div class="empty">'+tr('用 # 添加标题后<br>这里会显示文档大纲','Add headings with # to see the outline here.')+'</div>'
    const min=Math.min(...list.map(h=>h.level))
    for(const h of list){
      const btn=document.createElement('button')
      btn.className='outline-item'+(h.level===min?' root':'')
      btn.innerHTML='<span class="cut">'+escape(h.text || tr('无标题','Untitled'))+'</span>'
      btn.title=h.text
      btn.style.setProperty('--level',h.level-min)
      btn.dataset.line=h.line
      btn.onclick=()=>onSelect(h.line)
      target.append(btn)
    }
  }
  highlight(line) {
    const items=$('outline').children
    let active
    for(const item of items){
      if(!item.dataset.line || +item.dataset.line>line) break
      active=item
    }
    if(active!==this.currentHeading){
      this.currentHeading?.classList.remove('active')
      active?.classList.add('active')
      this.currentHeading=active
    }
  }
}