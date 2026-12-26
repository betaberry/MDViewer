import {EditorState, Prec} from '@codemirror/state'
import {Decoration, WidgetType, keymap} from '@codemirror/view'
import {tr,getLanguage} from './i18n.js'

class CodeLanguage extends WidgetType {
  constructor(at,language) {
    super()
    this.at=at
    this.language=language
    this.locale=getLanguage()
  }
  eq(other){return this.locale===other.locale && this.at===other.at && this.language===other.language}
  toDOM(view) {
    const button=document.createElement('button')
    button.type='button'
    button.className='md-language'
    button.textContent=this.language || tr('纯文本','Plain text')
    button.title=tr('修改代码块语言','Change code block language')
    button.setAttribute('aria-label',button.title+tr('，当前为',', currently ')+button.textContent)
    button.onmousedown=e=>e.preventDefault()
    button.onclick=()=>button.dispatchEvent(new CustomEvent('edit-code-language',{
      bubbles:true,detail:{view,at:this.at,language:this.language}
    }))
    return button
  }
}

// Collapse both delimiters and their line breaks. The body remains real
// CodeMirror text, so syntax highlighting, selection and IME all stay native.
export function decorateCode(doc,node,marks,info,ranges,fences) {
  const first=doc.lineAt(node.from),last=doc.lineAt(node.to)
  const start=doc.line(first.number+1).from
  const end=Math.max(start,doc.line(last.number-1).to)
  const at=info?.from ?? marks[0].to
  const language=info?doc.sliceString(at,info.to).split(/\s/,1)[0]:''
  const from=first.text.slice(0,node.from-first.from).trim()?node.from:first.from
  fences.push({from,start,end,to:node.to,empty:last.number===first.number+1})
  ranges.push(Decoration.replace({}).range(from,start),
    Decoration.replace({}).range(end,node.to),
    Decoration.widget({widget:new CodeLanguage(at,language),side:1}).range(node.to))

  // The first visible row shares its line decoration with the collapsed opener.
  const bottom=Math.max(first.number+1,last.number-1)
  for(let n=first.number+1;n<=bottom;n++){
    const top=n===first.number+1
    const cls='md-row md-pre'+(top?' first':'')+(n===bottom?' last md-labelled':'')
    ranges.push(Decoration.line({class:cls}).range(top?first.from:doc.line(n).from))
  }
}

// Moving across a collapsed line must skip its entire delimiter, including
// when another code block starts immediately on the other side.
function visiblePosition(blocks,pos){
  for(const b of blocks){
    if(pos>=b.from && pos<b.start) return b.start
    if(pos>b.end && pos<=b.to) return b.end
  }
  return pos
}

export function guardCode(field) {
  function cross(direction,extend=false){
    return view=>{
      const {head,anchor,empty}=view.state.selection.main
      if(!empty && !extend) return false
      const blocks=view.state.field(field).fences
      const edge=blocks.find(b=>head===(direction<0?b.start:b.end))
      if(!edge) return false
      const pos=direction<0?edge.from-1:edge.to+1
      if(pos<0 || pos>view.state.doc.length) return true
      const next=visiblePosition(blocks,pos)
      view.dispatch({selection:{anchor:extend?anchor:next,head:next},scrollIntoView:true,userEvent:'select'})
      return true
    }
  }
  const arrows=Prec.high(keymap.of([
    {key:'ArrowLeft',run:cross(-1),shift:cross(-1,true)},
    {key:'ArrowRight',run:cross(1),shift:cross(1,true)}
  ]))
  const protect=EditorState.transactionFilter.of(tr=>{
    const prev=tr.startState.selection.main
    const blocks=tr.startState.field(field).fences
    if(prev.empty && tr.docChanged && blocks.length){
      const pos=prev.head
      if(tr.isUserEvent('delete')){
        const back=tr.isUserEvent('delete.backward')
        for(const b of blocks){
          if(back && pos===b.start || !back && pos===b.end){
            if(b.start===b.end) return {changes:{from:b.from,to:b.to},userEvent:'delete.selection'}
            return []
          }
          if(back && pos===b.to+1 || !back && pos===b.from-1) return []
        }
      }
      // Adjacent opening and closing fences have no code line yet.
      if(tr.isUserEvent('input') && tr.changes.mapPos(pos,1)>tr.changes.mapPos(pos,-1) && blocks.some(b=>b.empty && pos===b.start)){
        return [tr,{changes:{from:tr.changes.mapPos(pos,1),insert:'\n'},sequential:true}]
      }
    }
    const next=tr.newSelection.main
    if(!tr.docChanged && !tr.selection && !tr.effects.length) return tr
    // Full selections must still copy the untouched Markdown.
    if(!next.empty && (!tr.isUserEvent('select') || next.from===0 && next.to===tr.newDoc.length)) return tr
    const fences=tr.docChanged?tr.state.field(field,false)?.fences:blocks
    if(!fences?.length) return tr
    const head=visiblePosition(fences,next.head)
    if(head===next.head) return tr
    const anchor=next.empty?head:next.anchor
    return [tr,{selection:{anchor,head},sequential:true}]
  })
  return [arrows,protect]
}
