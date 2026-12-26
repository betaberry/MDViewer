import {StateField, StateEffect} from '@codemirror/state'
import {EditorView, Decoration, WidgetType} from '@codemirror/view'
import {syntaxTree} from '@codemirror/language'
import {imageHtml, render, formula} from './markdown.js'
import {drawDiagram} from './diagrams.js'
import {decorateCode,guardCode} from './codeblocks.js'
import {tr,getLanguage} from './i18n.js'

class LiveWidget extends WidgetType {
  constructor(kind, html, from, block=false, to=from, selected=false) {
    super()
    Object.assign(this,{kind,html,from,to,block,selected,locale:getLanguage()})
  }
  sameContent(o) { return this.locale===o.locale && this.kind===o.kind && this.html===o.html && this.from===o.from && this.to===o.to && this.block===o.block }
  eq(o) { return this.sameContent(o) && this.selected===o.selected }
  updateDOM(box,view,previous) {
    // Keep the native editor (including its IME session and selection) mounted
    // during a cell edit. Structural edits still redraw the whole table.
    if(this.kind==='table' && previous.kind==='table' && previous.from===this.from && box.classList.contains('grid-writing')){
      box.dataset.tableTo=this.to
      return true
    }
    // Keep the loaded image in place when only its selection changes.
    if(this.kind!=='picture' || !this.sameContent(previous)) return false
    box.classList.toggle('is-selected',this.selected)
    return true
  }
  toDOM(view) {
    const box=document.createElement(this.block?'div':'span')
    box.className='md-widget md-'+this.kind
    if(this.kind==='diagram') drawDiagram(box,this.html,{view})
    else box.innerHTML=this.html
    if(this.kind==='table'){
      box.dataset.tableFrom=this.from
      box.dataset.tableTo=this.to
    }
    if(this.kind==='picture'){
      box.classList.toggle('is-selected',this.selected)
      box.title=tr('单击编辑图片路径','Click to edit the image path')
    } else if (this.kind==='check') {
      box.setAttribute('role','checkbox')
      box.setAttribute('aria-checked', String(!!this.html))
      box.title=tr('切换任务状态','Toggle task status')
    } else box.title=this.kind==='table'?tr('点击编辑单元格，按住 Alt 点击编辑原文','Click to edit a cell or Alt-click to edit the Markdown'):tr('点击编辑','Click to edit')
    box.addEventListener('mousedown',e=>{
      if(e.button!==0 || (e.target.id==='grid-input' && !e.altKey)) return
      e.preventDefault()
      const pos=this.from
      if(this.kind==='picture'){
        let node=syntaxTree(view.state).resolve(pos+1)
        while(node && node.name!=='Image') node=node.parent
        const url=node?.getChild('URL')
        view.dispatch({selection:{anchor:pos,head:this.to},userEvent:'select.pointer'})
        if(url) box.dispatchEvent(new CustomEvent('edit-image-path',{bubbles:true,
          detail:{view,anchor:box.querySelector('img,.blocked-img') || box,from:url.from,to:url.to}}))
      } else if (this.kind==='check') {
        const value=view.state.doc.sliceString(pos+1,pos+2)
        if (/[ xX]/.test(value)) view.dispatch({changes:{from:pos+1,to:pos+2,insert:value===' '?'x':' '},userEvent:'input.task'})
      } else {
        let anchor=this.kind==='diagram'?view.state.doc.line(view.state.doc.lineAt(pos).number+1).from:pos
        if(this.kind==='table'){
          const cell=e.target.closest('td,th')
          if(cell){
            const row=cell.parentElement.rowIndex
            if(!e.altKey && !box.dispatchEvent(new CustomEvent('edit-table',{bubbles:true,cancelable:true,
              detail:{view,cell}}))) return
            const n=view.state.doc.lineAt(pos).number+(row>0?row+1:0)
            if(n<=view.state.doc.lines){
              const line=view.state.doc.line(n)
              const pipes=Array.from(line.text.matchAll(/(?<!\\)\|/g),x=>x.index)
              const start=pipes[cell.cellIndex-(/^\s*\|/.test(line.text)?0:1)]??-1
              anchor=Math.max(pos+1,line.from+start+1)
            }
          }
        }
        view.dispatch({selection:{anchor}})
        view.focus()
      }
    })
    box.querySelectorAll('img').forEach(img=>{
      img.addEventListener('load',()=>view.requestMeasure())
      img.addEventListener('error',()=>{img.className='missing'; view.requestMeasure()})
    })
    return box
  }
  ignoreEvent(){return true}
}
const focused=StateEffect.define()
const refresh=StateEffect.define()
export function refreshLive(view,...effects) {
  view.dispatch({effects:[refresh.of(true),...effects]})
}
export const largeDocument=doc=>doc.lines>6500 || doc.length>500000

export function livePreview(getPath) {
  function paint(state,hasFocus) {
    const fences=[]
    const doc=state.doc, sel=state.selection.main, tree=syntaxTree(state)
    if(largeDocument(doc)) return {hasFocus,fences,value:Decoration.none,pictures:Decoration.none}
    const ranges=[], pictures=[], math=[], skipped=[]
    const inside=(from,to)=>hasFocus && sel.from<=to && sel.to>=from
    const row=(pos,cls)=>ranges.push(Decoration.line({class:'md-row '+cls}).range(doc.lineAt(pos).from))
    const mark=(a,b,cls,attrs)=>{if(a<b) ranges.push(Decoration.mark({class:cls,attributes:attrs}).range(a,b))}
    const hide=(a,b)=>{if(a<b) ranges.push(Decoration.replace({}).range(a,b))}
    const widget=(a,b,kind,html,block=false)=>{
      const selected=kind==='picture' && sel.from===a && sel.to===b
      const range=Decoration.replace({widget:new LiveWidget(kind,html,a,block,b,selected),block}).range(a,b)
      ranges.push(range)
      if(kind==='picture') pictures.push(range)
    }
    const data=(a,b)=>doc.sliceString(a,b)
    const skipSpace=(pos,end)=>pos<end && /[ \t]/.test(data(pos,pos+1))?pos+1:pos
    const templated=(line)=>/^(\s{0,3})\$\$/.test(line.text)
    const codeAt=pos=>{
      for(let node=tree.resolveInner(pos,1);node;node=node.parent){
        if(/^(FencedCode|CodeBlock|InlineCode|Link|Image|Table|URL)$/.test(node.name)) return true
      }
      return false
    }
    for(let i=1;i<=doc.lines;i++){
      const line=doc.line(i)
      if(!line.length && !inside(line.from,line.to)) row(line.from,'md-gap')
      if(!line.text.includes('$')) continue
      if(templated(line) && !codeAt(line.from)){
        let end=i
        if(!/^\s*\$\$.+\$\$\s*$/.test(line.text)){
          for(let q=i+1;q<=doc.lines;q++){
            if(/\$\$\s*$/.test(doc.line(q).text)){ end=q;break }
            if(q-i>200) break
          }
        }
        const to=doc.line(end).to
        if((end!==i || line.text.trim().length>4 && line.text.trim().endsWith('$$')) && !inside(line.from,to)){
          const tex=data(line.from,to).trim().slice(2,-2)
          widget(line.from,to,'equation',formula(tex,true),true)
          skipped.push([line.from,to])
          i=end
          continue
        }
      }
      if (line.length>5000) continue
      for(const match of line.text.matchAll(/(?<![\\$])\$(?![\s$])([^$\n]+?)(?<!\s)\$(?![\d$])/g)){
        const from=line.from+match.index, to=from+match[0].length
        if(!inside(from,to) && !codeAt(from) && !codeAt(to-1)) math.push([from,to,match[1]])
      }
    }
    let skipIdx=0, mathIdx=0
    tree.iterate({enter(n){
      const {name,from,to}=n
      while(skipped[skipIdx] && skipped[skipIdx][1]<from) skipIdx++
      if(skipped[skipIdx] && skipped[skipIdx][0]<=from && skipped[skipIdx][1]>=to && name!=='Document') return false
      while(math[mathIdx] && math[mathIdx][1]<=from) mathIdx++
      if(math[mathIdx] && from>=math[mathIdx][0] && to<=math[mathIdx][1] && name!=='Document' && name!=='Paragraph') return false
      const active=inside(from,to)
      if(/^(?:ATX|Setext)Heading[1-6]$/.test(name)){
        row(from,'md-heading md-h'+name.slice(-1))
        return
      }
      switch(name){
        case 'HeaderMark': {
          const l=doc.lineAt(from)
          if(!inside(n.node.parent.from,n.node.parent.to)){
            if (n.node.parent.name.startsWith('Setext')) { row(from,'md-gap');hide(from,to) }
            else hide(from,skipSpace(to,l.to))
          } else mark(from,to,'md-punct')
          break
        }
        case 'InlineCode':
        case 'Strikethrough':
        case 'Emphasis':
        case 'StrongEmphasis': {
          const cls={StrongEmphasis:'bold',Emphasis:'italic',Strikethrough:'strike',InlineCode:'code'}[name]
          mark(from,to,'md-'+cls)
          const first=n.node.firstChild, last=n.node.lastChild
          if(first && last && first.from!==last.from){
            if(!active){ hide(first.from,first.to); hide(last.from,last.to) }
            else {mark(first.from,first.to,'md-punct'); mark(last.from,last.to,'md-punct')}
          }
          return name!=='InlineCode'
        }
        case 'Link': {
          const url=n.node.getChild('URL')
          const closing=n.node.getChildren('LinkMark')[1]
          if(!url || !closing) return
          const href=data(url.from,url.to)
          if(!active){
            hide(from,from+1)
            hide(closing.from,to)
          }
          mark(from+1,closing.from,'md-link',{'data-href':href,title:tr('Ctrl + 单击打开 ','Ctrl-click to open ')+href})
          if(active) mark(closing.from,to,'md-punct')
          return false
        }
        case 'Autolink':
        case 'URL': {
          const raw=data(from,to).replace(/^<|>$/g,'')
          mark(from,to,'md-link',{'data-href':raw,title:tr('Ctrl + 单击打开链接','Ctrl-click to open link')})
          return false
        }
        case 'Image': {
          const url=n.node.getChild('URL')
          if(url){
            const alt=data(from+2,to).split(']')[0]
            const src=data(url.from,url.to).replace(/^<|>$/g,'')
            const block=from===doc.lineAt(from).from && to===doc.lineAt(to).to
            widget(from,to,'picture',imageHtml(getPath(),src,alt),block)
          }
          return false
        }
        case 'ListMark': {
          const line=doc.lineAt(from)
          const task=/^\s+\[[ xX]\]\s/.test(data(to,line.to))
          if (task && !inside(from,to)) hide(from,skipSpace(to,line.to))
          else if (to-from===1 && !inside(from,to)) widget(from,to,'bullet','')
          else mark(from,to,'md-list-number')
          return
        }
        case 'TaskMarker':
          widget(from,to,'check',data(from+1,to-1)===' '?'':'✓')
          if(data(from+1,to-1)!==' ') mark(to,doc.lineAt(to).to,'md-done')
          return false
        case 'Blockquote': {
          const start=doc.lineAt(from).number,end=doc.lineAt(to).number
          for(let k=start;k<=end;k++) row(doc.line(k).from,'md-quote'+(k===start?' first':'')+(k===end?' last':''))
          return
        }
        case 'QuoteMark':
          if(!inside(from,to)) hide(from,skipSpace(to,doc.lineAt(to).to))
          else mark(from,to,'md-punct')
          return
        case 'HorizontalRule':
          if(!active) widget(from,to,'rule','<hr>',true)
          return false
        case 'Table':
          // With no preceding line, position zero is the only place to park
          // the caret before a table. Alt-click always places it inside.
          if(!active || (from===0 && sel.empty && sel.head===0)) widget(from,to,'table',render(data(from,to),getPath()).html,true)
          else for(let i=doc.lineAt(from).number;i<=doc.lineAt(to).number;i++) row(doc.line(i).from,'md-grid')
          return false
        case 'CodeBlock':
        case 'FencedCode': {
          const start=doc.lineAt(from).number,end=doc.lineAt(to).number
          if(name==='FencedCode' && end>start){
            const info=n.node.getChild('CodeInfo')
            const marks=n.node.getChildren('CodeMark')
            if(marks.length===2 && info && /^mermaid(?:\s|$)/i.test(data(info.from,info.to).trim())){
              if(!active){
                const body=n.node.getChildren('CodeText').map(node=>data(node.from,node.to)).join('')
                widget(from,to,'diagram',body,true)
                return false
              }
              row(from,'md-diagram-editing')
            }
            if(marks.length===2){
              decorateCode(doc,n.node,marks,info,ranges,fences)
              return false
            }
          }
          for(let k=start;k<=end;k++){
            const l=doc.line(k)
            const fence=name==='FencedCode' && (k===start || k===end && /^\s*(?:~~~+|`{3,})/.test(l.text))
            row(l.from,'md-pre'+(k===start?' first':'')+(k===end?' last':'')+(fence?' md-fence':''))
          }
          return false
        }
      }
    }})
    for(const [a,b,tex] of math) widget(a,b,'formula',formula(tex))
    return {hasFocus,fences,value:Decoration.set(ranges,true),pictures:Decoration.set(pictures,true)}
  }
  const field=StateField.define({
    create:state=>paint(state,false),
    update(old,tr) {
      let hasFocus=old.hasFocus, force=false
      for(const e of tr.effects){
        if(e.is(focused)) hasFocus=e.value
        if(e.is(refresh)) force=true
      }
      if(!tr.docChanged && !tr.selection && !force && hasFocus===old.hasFocus && syntaxTree(tr.startState)===syntaxTree(tr.state)) return old
      return paint(tr.state,hasFocus)
    },
    provide:field=>EditorView.decorations.from(field,v=>v.value)
  })
  return [field,guardCode(field),
    EditorView.atomicRanges.of(view=>view.state.field(field).pictures),
    EditorView.focusChangeEffect.of((state,focus)=>focused.of(focus))]
}