import {isolateHistory,undo,redo} from '@codemirror/commands'
import {$,popup,say} from './ui.js'
import {icon} from './icons.js'
import {render} from './markdown.js'
import {tr} from './i18n.js'
import {parseGrid,serializeGrid,updateCellText,canGridAction,applyGridAction,pasteGrid} from './table.js'

let active=null

function actions({grid,r,c}){
  return [
    ['add-row',tr('增加行','Add row'),'AddRow',tr('在下方插入行','Insert row below')],
    ['add-col',tr('增加列','Add column'),'AddColumn',tr('在右侧插入列','Insert column to the right')],
    ['del-row',tr('删除行','Delete row'),'DeleteRow',tr('删除当前行','Delete current row')],
    ['del-col',tr('删除列','Delete column'),'DeleteColumn',tr('删除当前列','Delete current column')]
  ].map(([id,label,sym,title])=>({id,label,sym,title,disabled:!canGridAction(grid,r,c,id)}))
}

function alignment(s){
  return [
    ['align-default',tr('默认对齐','Default alignment'),'AlignJustify'],
    ['align-left',tr('左对齐','Align left'),'AlignLeft'],
    ['align-center',tr('居中','Center'),'AlignCenter'],
    ['align-right',tr('右对齐','Align right'),'AlignRight']
  ].map(([id,label,sym])=>[id,label,sym,id==='align-'+(s.grid.align[s.c]||'default')?'✓':''])
}

function toolbar(s){
  const bar=$('grid-actions')
  bar.replaceChildren()
  const add=({id,label,sym,title,disabled})=>{
    const button=document.createElement('button')
    button.type='button'
    button.dataset.grid=id
    button.title=title
    button.disabled=!!disabled
    button.setAttribute('aria-label',label)
    button.innerHTML=icon(sym)
    if(id==='align') button.insertAdjacentHTML('beforeend',icon('ChevronDown',12))
    else {
      const text=document.createElement('span')
      text.textContent=label
      button.append(text)
    }
    button.onclick=()=>{
      if(id==='done') endTable(true)
      else if(id==='align') popup(button,alignment(s),action=>change(s,action))
      else change(s,id)
    }
    bar.append(button)
  }
  for(const item of actions(s)) add(item)
  const divider=document.createElement('span')
  divider.className='sep'
  bar.append(divider)
  const current=alignment(s).find(item=>item[3])
  const label=tr('列对齐方式','Column alignment')
  add({id:'align',label,title:label+' · '+current[1],sym:current[2]})
  add({id:'done',label:tr('完成','Done'),title:tr('完成编辑 (Esc)','Finish editing (Esc)'),sym:'Check'})
  bar.hidden=false
}

function valid(s){
  return active===s && s.input.isConnected && s.tab.view.state.sliceDoc(s.from,s.to)===s.source
}

// Use the same document history, dirty flag, autosave and recovery as normal
// typing. Never leave unsaved cell text waiting for a dialog to be confirmed.
function writeCell(s){
  if(!valid(s)) return
  const {input,source,r,c,box,tab,from}=s
  const next=updateCellText(source,r,c,input.value)
  s.mirror.textContent=input.value || '\u00a0'
  if(next===source) return
  // Keep the transaction local so selections and undo entries outside the
  // changed text are mapped correctly, even in a large table.
  let start=0,oldEnd=source.length,newEnd=next.length
  while(start<oldEnd && start<newEnd && source[start]===next[start]) start++
  while(oldEnd>start && newEnd>start && source[oldEnd-1]===next[newEnd-1]){oldEnd--;newEnd--}
  box.classList.add('grid-writing')
  try {
    tab.view.dispatch({changes:{from:from+start,to:from+oldEnd,insert:next.slice(start,newEnd)},userEvent:'input.type',
      annotations:s.edited?[]:isolateHistory.of('before')})
  } finally {box.classList.remove('grid-writing')}
  s.edited=true
  s.source=next
  s.to=from+next.length
  s.grid.rows[r][c]=input.value
}

export function endTable(focus=false){
  const s=active
  if(!s) return
  const {cell,tab,r,c,original}=s
  active=null
  $('grid-actions').hidden=true
  $('grid-actions').replaceChildren()
  if(!cell.isConnected) return
  cell.classList.remove('grid-active')
  if(s.edited){
    // Use the regular Markdown renderer for links, formatting and escaped pipes.
    const template=document.createElement('template')
    template.innerHTML=render(s.source,tab.path).html
    const updated=template.content.querySelector('table')?.rows[r]?.cells[c]
    if(updated) cell.replaceChildren(...updated.childNodes)
    else cell.textContent=s.input.value
    tab.autoSave.trigger('cursor')
  } else cell.replaceChildren(...original)
  tab.view.requestMeasure()
  if(focus){
    // Leave the caret beside the table. A selection inside it asks live
    // preview to show Markdown, which would undo the visual effect of Done.
    const {view}=tab
    const anchor=s.to<view.state.doc.length?s.to+1:Math.max(0,s.from-1)
    view.dispatch({selection:{anchor}})
    view.focus()
  }
}

export function focusTable(tab,from,r=0,c=0){
  const box=tab.view.dom.querySelector('.md-table[data-table-from="'+from+'"]')
  const cell=box?.querySelector('table')?.rows[r]?.cells[c]
  if(!cell || !beginTable(tab,cell)) return false
  cell.scrollIntoView({block:'nearest',inline:'nearest'})
  return true
}

function rewrite(s,target){
  const {tab,from,to,source}=s
  const next=serializeGrid(s.grid)
  endTable()
  if(next!==source){
    tab.view.dispatch({changes:{from,to,insert:next},userEvent:'input.table',annotations:isolateHistory.of('full')})
    tab.autoSave.trigger('cursor')
  }
  focusTable(tab,from,target.r,target.c)
}
function change(s,action){
  if(!valid(s)) return
  const target=applyGridAction(s.grid,s.r,s.c,action)
  if(target) rewrite(s,target)
}

function keydown(s,e){
  e.stopPropagation()
  if(e.isComposing || !valid(s)) return
  const ctrl=e.ctrlKey || e.metaKey
  const key=e.key.toLowerCase()
  if(ctrl && (key==='z' || key==='y')){
    e.preventDefault()
    endTable()
    const view=s.tab.view
    if((key==='y' || e.shiftKey?redo:undo)(view) && focusTable(s.tab,s.from,s.r,s.c)) return
    view.focus()
    return
  }
  if(key!=='enter' && key!=='tab') return
  e.preventDefault()
  if(ctrl) return endTable(true)
  const {grid,tab,from}=s
  let {r,c}=s
  const step=e.shiftKey?-1:1
  if(key==='enter') r+=step
  else {
    c+=step
    if(c<0){r--;c=grid.align.length-1}
    if(c===grid.align.length){r++;c=0}
  }
  if(r===grid.rows.length && canGridAction(grid,s.r,s.c,'add-row')){
    applyGridAction(grid,s.r,s.c,'add-row')
    rewrite(s,{r,c})
  } else if(grid.rows[r]) focusTable(tab,from,r,c)
  else endTable(true)
}

export function beginTable(tab,cell){
  if(active?.cell===cell && valid(active)){
    active.input.focus({preventScroll:true})
    return true
  }
  endTable()
  const box=cell.closest('.md-table')
  if(!box || !tab.view.dom.contains(box)) return false
  const from=Number(box.dataset.tableFrom), to=Number(box.dataset.tableTo)
  const source=tab.view.state.sliceDoc(from,to),grid=parseGrid(source)
  const r=cell.parentElement.rowIndex,c=cell.cellIndex
  if(!grid?.rows[r] || c>=grid.align.length) return false
  const input=document.createElement('textarea')
  input.id='grid-input'
  input.rows=1
  input.spellcheck=false
  input.value=grid.rows[r][c]
  input.setAttribute('aria-label',tr('第 '+(r+1)+' 行第 '+(c+1)+' 列','Row '+(r+1)+', column '+(c+1)))
  const mirror=document.createElement('span')
  mirror.className='grid-mirror'
  mirror.setAttribute('aria-hidden','true')
  mirror.textContent=input.value || '\u00a0'
  const original=Array.from(cell.childNodes)
  const s=active={tab,box,cell,input,mirror,original,from,to,source,grid,r,c,edited:false}
  cell.classList.add('grid-active')
  cell.replaceChildren(mirror,input)
  toolbar(s)
  input.onkeydown=e=>keydown(s,e)
  input.oninput=e=>{
    if(e.isComposing) mirror.textContent=input.value || '\u00a0'
    else writeCell(s)
  }
  input.addEventListener('compositionend',()=>writeCell(s))
  input.onpaste=e=>{
    e.stopPropagation()
    const text=e.clipboardData.getData('text/plain')
    if(!/[\t\r\n]/.test(text)) return
    e.preventDefault()
    if(!valid(s)) return
    if(pasteGrid(grid,r,c,text)) rewrite(s,{r,c})
    else say(tr('粘贴的数据超出了表格大小限制。','The pasted data exceeds the table size limit.'),true)
  }
  input.onblur=()=>{
    if(active===s && document.hasFocus()) endTable()
  }
  input.focus({preventScroll:true})
  input.select()
  tab.view.requestMeasure()
  return true
}

export function tableContext(tab,e){
  const cell=e.target.closest('.md-table th,.md-table td')
  if(!cell || !beginTable(tab,cell)) return false
  const s=active
  const items=actions(s).map(({id,title,sym,disabled})=>[id,title,sym,'',disabled])
  popup({left:e.clientX,top:e.clientY,bottom:e.clientY},[...items,null,...alignment(s)],action=>change(s,action))
  return true
}
