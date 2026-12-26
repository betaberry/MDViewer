import {icon} from './icons.js'
import {call} from './bridge.js'
import {fail} from './ui.js'

let dismiss
export function closeImagePath(){dismiss?.()}

// Keep the input outside CodeMirror's contenteditable surface. The document
// retains its image selection while the path is being edited.
export function editImagePath(tab,{view,anchor,from,to},cleanUrl,run){
  if(tab?.view!==view || tab.mode!=='edit') return
  closeImagePath()
  const doc=view.state.doc
  const raw=doc.sliceString(from,to)
  const wrapped=raw.startsWith('<') && raw.endsWith('>')
  const original=wrapped?raw.slice(1,-1):raw
  const form=document.createElement('form')
  form.id='image-path-editor'
  form.setAttribute('aria-label','编辑图片路径')
  form.innerHTML='<label for="image-path">图片路径</label>'+
    '<input id="image-path" type="text" autocomplete="off" spellcheck="false" required placeholder="输入路径或选择图片">'+
    '<button type="button" class="ico" title="选择本地图片" aria-label="选择本地图片">'+icon('FolderOpen')+'</button>'+
    '<button type="submit" class="ico primary" title="应用路径  Enter" aria-label="应用路径">'+icon('Check')+'</button>'+
    '<button type="button" class="ico" title="取消  Esc" aria-label="取消">'+icon('X')+'</button>'
  const [input,pick,,cancel]=form.elements
  input.value=original
  document.body.append(form)
  const controller=new AbortController()
  const {signal}=controller
  function close(){
    if(signal.aborted) return
    controller.abort()
    dismiss=null
    form.remove()
  }
  dismiss=close
  function position(){
    if(!anchor.isConnected || view.state.doc!==doc) return close()
    const rect=anchor.getBoundingClientRect(), area=view.scrollDOM.getBoundingClientRect()
    if(rect.bottom<area.top || rect.top>area.bottom) return close()
    const h=form.offsetHeight
    const below=rect.bottom+9, above=rect.top-h-9
    form.style.top=(below+h<=area.bottom || above<area.top?Math.min(below,innerHeight-h-8):above)+'px'
    form.style.left=Math.max(8,Math.min(rect.left,innerWidth-form.offsetWidth-12))+'px'
  }
  function apply(){
    if(!form.isConnected || view.state.doc!==doc) return false
    const path=input.value.trim()
    if(!path){input.setCustomValidity('请输入图片路径');input.reportValidity();return false}
    close()
    if(path!==original){
      const safe=path.replaceAll('<','%3C').replaceAll('>','%3E')
      const insert=wrapped?'<'+safe+'>':cleanUrl(safe)
      view.dispatch({changes:{from,to,insert},userEvent:'input.imagePath'})
    }
    view.focus()
    return true
  }
  input.oninput=()=>input.setCustomValidity('')
  form.onsubmit=e=>{e.preventDefault();apply()}
  cancel.onclick=()=>{close();view.focus()}
  pick.onclick=async()=>{
    try {
      const result=await call('pickImage',{path:tab.path})
      if(signal.aborted) return
      if(result){input.value=result.url;input.setCustomValidity('')}
      input.focus()
      input.select()
    } catch(e){fail(e)}
  }
  form.onkeydown=e=>{
    if(e.isComposing) return
    if(e.key==='Escape'){e.preventDefault();cancel.click()}
    if((e.ctrlKey || e.metaKey) && (e.key==='/' || e.key.toLowerCase()==='s')){
      e.preventDefault()
      if(apply()) run(e.key==='/'?'source':e.shiftKey?'saveAs':'save')
    }
  }
  document.addEventListener('pointerdown',e=>{
    if(!form.contains(e.target)){
      if(e.target.closest('[data-do=save],[data-do=saveAs]')) apply()
      else close()
    }
  },{signal,capture:true})
  view.scrollDOM.addEventListener('scroll',position,{signal,passive:true})
  window.addEventListener('resize',position,{signal})
  const size=new ResizeObserver(position)
  size.observe(anchor)
  signal.addEventListener('abort',()=>size.disconnect())
  position()
  input.focus({preventScroll:true})
  input.select()
}
