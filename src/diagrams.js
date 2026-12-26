import {icon} from './icons.js'
import {tr} from './i18n.js'

// Only a static <img> crosses the document boundary. Never inject diagram markup
// into the editor or bind handlers declared by a Markdown file.
const cached=new Map(), pending=new Map(), attached=new WeakMap()
let worker, queue=Promise.resolve(), bytes=0

function renderOne(source,dark) {
  return new Promise((resolve,reject)=>{
    if(!worker) worker=new Worker('/mermaid-worker.js')
    const renderer=worker
    const fail=message=>{
      clearTimeout(timer)
      renderer.terminate()
      if(worker===renderer) worker=null
      reject(new Error(message))
    }
    const timer=setTimeout(()=>fail(tr('绘制超过 10 秒，请尝试简化图表。','Rendering took more than 10 seconds. Try simplifying the diagram.')),10000)
    renderer.onerror=()=>fail(tr('无法启动本地 Mermaid 组件。','Could not start the local Mermaid renderer.'))
    renderer.onmessageerror=()=>fail(tr('图表数据读取失败。','Could not read the diagram data.'))
    renderer.onmessage=({data})=>{
      clearTimeout(timer)
      if(data.errorCode==='dimensions') reject(new Error(tr('图表尺寸无效','Invalid diagram dimensions.')))
      else if(data.errorCode==='size') reject(new Error(tr('图表过大，请拆分后重试。','Diagram too large. Split it into smaller diagrams.')))
      else if(data.error) reject(new Error(data.error))
      else resolve(data)
    }
    renderer.postMessage({source,dark})
  })
}

function diagram(source,dark){
  if(!source.trim()) return Promise.reject(new Error(tr('请在 mermaid 代码块中输入图表。','Enter a diagram in the Mermaid code block.')))
  if(source.length>50000) return Promise.reject(new Error(tr('图表超过 50,000 字符，请拆分后重试。','Diagram exceeds 50,000 characters. Split it into smaller diagrams.')))
  const key=(dark?'D':'L')+source
  const saved=cached.get(key)
  if(saved){
    cached.delete(key)
    cached.set(key,saved)
    return Promise.resolve(saved)
  }
  if(pending.has(key)) return pending.get(key)
  const task=queue.then(()=>renderOne(source,dark))
  pending.set(key,task)
  queue=task.then(data=>{
    cached.set(key,data)
    bytes+=data.url.length
    while(cached.size>40 || bytes>6*1024*1024){
      const oldest=cached.keys().next().value
      bytes-=cached.get(oldest).url.length
      cached.delete(oldest)
    }
  },()=>{}).finally(()=>pending.delete(key))
  return task
}

function enlarge(image) {
  const panel=document.createElement('dialog')
  panel.className='diagram-viewer'
  panel.setAttribute('aria-label',tr('Mermaid 图表','Mermaid diagram'))
  const scroller=document.createElement('div')
  const copy=image.cloneNode()
  const controls=document.createElement('section')
  scroller.append(copy)
  panel.append(controls,scroller)
  document.body.append(panel)
  let zoom=1
  const resize=value=>{
    zoom=Math.min(4,Math.max(.15,value))
    copy.style.width=Math.round(+image.getAttribute('width')*zoom)+'px'
    scale.textContent=Math.round(zoom*100)+'%'
  }
  function button(label,symbol,fn){
    const btn=document.createElement('button')
    btn.title=label
    btn.setAttribute('aria-label',label)
    btn.innerHTML=symbol?icon(symbol,16):label
    btn.onclick=fn
    controls.append(btn)
    return btn
  }
  controls.append('Mermaid')
  button(tr('缩小','Zoom out'),'Minus',()=>resize(zoom/1.25)).className='end'
  const scale=button(tr('原始大小','Actual size'),'',()=>resize(1))
  button(tr('放大','Zoom in'),'Plus',()=>resize(zoom*1.25))
  button(tr('适应窗口','Fit to window'),'',()=>resize(Math.min((scroller.clientWidth-44)/+image.getAttribute('width'),(scroller.clientHeight-44)/+image.getAttribute('height'))))
  button(tr('关闭','Close'),'X',()=>panel.close())
  panel.onclose=()=>panel.remove()
  panel.onclick=e=>{if(e.target===panel)panel.close()}
  panel.showModal()
  resize(1)
}

function errorBox(source,message) {
  const note=document.createElement('div')
  note.className='diagram-error'
  const title=document.createElement('strong')
  const detail=document.createElement('div')
  const raw=document.createElement('pre')
  title.textContent=tr('Mermaid 图表未能绘制','Could not render the Mermaid diagram')
  detail.textContent=message
  raw.textContent=source
  note.append(title,detail,raw)
  return note
}

export async function drawDiagram(box,raw,{view,output=false}={}) {
  const source=raw.replace(/\n$/,'')
  const dark=!output && document.documentElement.dataset.scheme==='dark'
  const job={source,view,output,dark}
  attached.set(box,job)
  box.classList.add('diagram')
  box.dataset.state='loading'
  if(!box.firstChild) box.textContent=tr('正在绘制图表…','Rendering diagram…')
  try {
    const data=await diagram(source,dark)
    if(attached.get(box)!==job) return
    const img=new Image(data.width,data.height)
    img.alt=tr('Mermaid 图表','Mermaid diagram')
    img.src=data.url
    await img.decode()
    if(attached.get(box)!==job) return
    box.replaceChildren(img)
    box.dataset.state='ready'
    if(!output){
      const zoom=document.createElement('button')
      zoom.className='diagram-zoom'
      zoom.innerHTML=icon('Maximize',15)
      zoom.type='button'
      zoom.title=tr('放大查看图表','Enlarge diagram')
      zoom.setAttribute('aria-label',zoom.title)
      zoom.onmousedown=e=>{e.preventDefault();e.stopPropagation()}
      zoom.onclick=e=>{e.stopPropagation();enlarge(img)}
      box.append(zoom)
      if(!view){
        img.title=zoom.title
        img.onclick=()=>enlarge(img)
      }
    }
  } catch(e) {
    if(attached.get(box)!==job) return
    box.dataset.state='error'
    box.replaceChildren(errorBox(source,e.message))
  }
  if(view && box.isConnected) view.requestMeasure()
}

export function drawAll(root,output=false){
  return Promise.all(Array.from(root.querySelectorAll('pre.mermaid-source'),pre=>{
    const box=document.createElement('div')
    box.dataset.line=pre.dataset.line
    const source=pre.querySelector('code').textContent
    pre.replaceWith(box)
    return drawDiagram(box,source,{output})
  }))
}
export function refreshDiagrams(root){
  for(const box of root.querySelectorAll('.diagram')){
    const job=attached.get(box)
    if(job && !job.output && job.dark!==(document.documentElement.dataset.scheme==='dark')) drawDiagram(box,job.source,job)
  }
}
