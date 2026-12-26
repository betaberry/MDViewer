import {EditorState, Compartment} from '@codemirror/state'
import {EditorView, keymap, placeholder, lineNumbers, highlightActiveLine, drawSelection, dropCursor} from '@codemirror/view'
import {defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, undoDepth, redoDepth} from '@codemirror/commands'
import {syntaxHighlighting, HighlightStyle, bracketMatching, indentUnit} from '@codemirror/language'
import {tags as t} from '@lezer/highlight'
import {search, searchKeymap, openSearchPanel, closeSearchPanel} from '@codemirror/search'
import {markdown,markdownLanguage} from '@codemirror/lang-markdown'
import {javascript} from '@codemirror/lang-javascript'
import {pythonLanguage} from '@codemirror/lang-python'
import {htmlLanguage} from '@codemirror/lang-html'
import {cssLanguage} from '@codemirror/lang-css'
import {jsonLanguage} from '@codemirror/lang-json'
import {StandardSQL} from '@codemirror/lang-sql'
import {cppLanguage} from '@codemirror/lang-cpp'
import {javaLanguage} from '@codemirror/lang-java'
import {livePreview,refreshLive} from './live.js'
import {tr,getLanguage} from './i18n.js'

const langs = new Map()
for(const [names,lang] of [
  ['js mjs cjs javascript jsx',javascript({jsx:true}).language],['ts typescript tsx',javascript({jsx:true,typescript:true}).language],
  ['py python python3',pythonLanguage],['html xml svg',htmlLanguage],['css',cssLanguage],['json',jsonLanguage],
  ['sql mysql sqlite',StandardSQL.language],['c cpp c++ csharp cs',cppLanguage],['java',javaLanguage]
]) for(const name of names.split(' ')) langs.set(name,lang)
const md=markdown({base:markdownLanguage,codeLanguages:info=>langs.get(info.toLowerCase())||null,completeHTMLTags:false})
const codeStyle=HighlightStyle.define([
  {tag:[t.keyword,t.modifier,t.operatorKeyword,t.controlKeyword],class:'tok-keyword'},
  {tag:[t.string,t.regexp,t.special(t.string)],class:'tok-string'},
  {tag:[t.number,t.bool,t.null,t.atom],class:'tok-number'},
  {tag:[t.function(t.variableName),t.function(t.propertyName),t.typeName,t.className,t.tagName],class:'tok-function'},
  {tag:[t.comment,t.meta],class:'tok-comment'},
  {tag:[t.propertyName,t.attributeName],class:'tok-attr'}
])
const sourceStyle=HighlightStyle.define([
  {tag:t.heading,class:'source-heading'},{tag:t.strong,class:'md-bold'},{tag:t.emphasis,class:'md-italic'},
  {tag:t.strikethrough,class:'md-strike'},{tag:t.url,class:'md-link'},{tag:t.monospace,class:'source-mono'},
  {tag:[t.processingInstruction,t.quote,t.link],class:'source-punctuation'}
])
const zhPhrases = {Find:'查找',Replace:'替换为',next:'下一个',previous:'上一个',all:'全选',
  'match case':'区分大小写', regexp:'正则', 'by word':'全词', replace:'替换', 'replace all':'全部替换', close:'关闭',
  'Go to line':'跳转到行',go:'前往','current match':'当前匹配','on line':'行',
  'replaced match on line $':'已替换第 $ 行的匹配项','replaced $ matches':'已替换 $ 个匹配项','Selection deleted':'已删除选中内容'}
function editorLanguage(){
  return [
    EditorState.phrases.of(getLanguage()==='en'?{}:zhPhrases),
    placeholder(tr('开始写作…','Start writing…')),
    EditorView.contentAttributes.of({spellcheck:'false','aria-label':tr('Markdown 编辑区','Markdown editor'),autocapitalize:'off'})
  ]
}
export function createEditor(tab,parent,hooks) {
  const mode=new Compartment(), locale=new Compartment()
  const live=livePreview(()=>tab.path)
  const source=[EditorView.editorAttributes.of({class:'source'}),lineNumbers(),highlightActiveLine(),bracketMatching(),syntaxHighlighting(sourceStyle)]
  const view=new EditorView({
    parent,
    state:EditorState.create({doc:tab.initial, extensions:[
      history(),md,syntaxHighlighting(codeStyle),drawSelection(),dropCursor(),
      EditorView.lineWrapping,indentUnit.of('    '),EditorState.tabSize.of(4),
      keymap.of([...historyKeymap,indentWithTab,...searchKeymap,...defaultKeymap]),
      locale.of(editorLanguage()),search({top:true}),
      mode.of(tab.mode==='source'?source:live),
      EditorView.domEventHandlers({
        mousedown(e) {
          const a=e.target.closest('[data-href]')
          if(a && e.ctrlKey){e.preventDefault();hooks.follow(a.dataset.href);return true}
          return false
        },
        paste(e) {
          const file=Array.from(e.clipboardData?.files || []).find(f=>f.type==='image/png')
          if(file){ e.preventDefault(); hooks.paste(file); return true }
          return false
        }
      }),
      EditorView.updateListener.of(update=>{
        if(update.docChanged || update.selectionSet || update.focusChanged) hooks.update(update)
      })
    ]})
  })
  view.scrollDOM.addEventListener('scroll',hooks.scroll,{passive:true})
  return Object.assign(view,{
    changeLanguage(){
      // CodeMirror redraws its panels when the phrases change. Keep the existing
      // editor state (including undo history and the search query) and scroll anchor.
      const scroll=view.scrollSnapshot()
      refreshLive(view,locale.reconfigure(editorLanguage()))
      view.dispatch({effects:scroll,filter:false})
    },
    changeMode(value){
      view.dispatch({effects:mode.reconfigure(value==='source'?source:live)})
      refreshLive(view)
    }
  })
}

export function searchFor(view,replace=false){
  openSearchPanel(view)
  const input=view.dom.querySelector('input[name="'+(replace?'replace':'search')+'"]')
  input?.focus()
  input?.select()
}
export {closeSearchPanel,undoDepth,redoDepth}
function apply(view,changes,anchor,head=anchor){
  view.dispatch({changes,selection:{anchor,head},scrollIntoView:true,userEvent:'input.format'})
  view.focus()
}
export function insert(view,text,offset=text.length,length=0) {
  const {from,to}=view.state.selection.main
  apply(view,{from,to,insert:text},from+offset,from+offset+length)
}
export function selected(view){ return view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to) }
function wrap(view,left,right,placeholder) {
  const {state}=view,{from,to}=state.selection.main, value=selected(view)
  if (from>=left.length && state.sliceDoc(from-left.length,from)===left && state.sliceDoc(to,to+right.length)===right) {
    apply(view,{from:from-left.length,to:to+right.length,insert:value},from-left.length,to-left.length)
  } else if (value.startsWith(left) && value.endsWith(right) && value.length>=left.length+right.length) {
    const inner=value.slice(left.length,value.length-right.length)
    apply(view,{from,to,insert:inner},from,from+inner.length)
  } else {
    const inner=value||placeholder
    insert(view,left+inner+right,left.length,inner.length)
  }
}
const blocks={bullet:'- ',ordered:'1. ',task:'- [ ] ',quote:'> '}
const listRx=/^(\s*)(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/
const prefixTypes={bullet:/^\s*[-+*]\s+(?!\[[ xX]\])/,ordered:/^\s*\d+[.)]\s+/,task:/^\s*[-+*]\s+\[[ xX]\]\s+/,quote:/^\s*>\s?/}
function lines(view,type) {
  const {doc,selection}=view.state,{from,to}=selection.main
  const start=doc.lineAt(from),end=doc.lineAt(Math.max(from,to-1))
  const raw=doc.sliceString(start.from,end.to).split('\n')
  const isHeading=/^h[0-6]$/.test(type), level=Number(type[1])
  const remove=!isHeading && raw.every(line=>prefixTypes[type].test(line))
  const updated=raw.map((line,index)=>{
    if(isHeading) return '#'.repeat(level)+(level?' ':'')+line.replace(/^ {0,3}#{1,6}(?:[ \t]+|$)/,'')
    if(type==='quote') return remove ? line.replace(/^(\s*)>\s?/,'$1') : '> '+line
    const plain=line.replace(listRx,'$1')
    const prefix=remove?'':type==='ordered'?(index+1)+'. ':blocks[type]
    return plain.replace(/^(\s*)/,'$1'+prefix)
  })
  const text=updated.join('\n')
  if (from===to){
    const diff=updated[0].length-raw[0].length
    const prefix=isHeading ? level+(level?1:0) : remove?0:blocks[type].length
    apply(view,{from:start.from,to:end.to,insert:text},Math.max(start.from+prefix,from+diff))
  } else apply(view,{from:start.from,to:end.to,insert:text},start.from,start.from+text.length)
}
export function insertBlock(view,body,offset=body.length,length=0) {
  const {from,to}=view.state.selection.main
  const prev=view.state.sliceDoc(Math.max(from-2,0),from)
  const after=view.state.sliceDoc(to,to+2)
  const prefix=!prev || prev.endsWith('\n\n')?'':prev.endsWith('\n')?'\n':'\n\n'
  const suffix=after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n'
  insert(view,prefix+body+suffix,prefix.length+offset,length)
}
export function format(view,action){
  const tick=String.fromCharCode(96)
  switch(action){
    case 'undo': undo(view);view.focus();break
    case 'redo': redo(view);view.focus();break
    case 'bold': wrap(view,'**','**',tr('粗体文字','Bold text'));break
    case 'italic': wrap(view,'*','*',tr('斜体文字','Italic text'));break
    case 'strike': wrap(view,'~~','~~',tr('删除线','Strikethrough'));break
    case 'inline': wrap(view,tick,tick,tr('代码','Code'));break
    case 'math': wrap(view,'$','$','x^2');break
    case 'code': {
      const code=selected(view)||tr('代码','Code')
      const fence=tick.repeat(Math.max(3,...Array.from(code.matchAll(/\x60+/g),m=>m[0].length+1)))
      insertBlock(view,fence+'\n'+code+'\n'+fence,fence.length+1,code.length);break
    }
    case 'rule': insertBlock(view,'---');break
    case 'equation': {
      const tex=selected(view)||'E = mc^2'
      insertBlock(view,'$$\n'+tex+'\n$$',3,tex.length);break
    }
    default: if(action in blocks || /^h[0-6]$/.test(action)) lines(view,action)
  }
}
