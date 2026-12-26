// This bundle runs in a dedicated worker. It has no document, file bridge or network access.
import {createMermaid} from 'mermaid'

const engines=new Map()
function renderer(dark) {
  if(!engines.has(dark)){
    const engine=createMermaid()
    engine.initialize({
      startOnLoad:false, securityLevel:'stricter', imageLabels:false, htmlLabels:false,
      theme:dark?'dark':'default', fontFamily:'Segoe UI, Microsoft YaHei, sans-serif',
      maxTextSize:50000, maxEdges:500, output:{cssVariables:false},
      secure:['securityLevel','startOnLoad','secure','maxTextSize','maxEdges','imageLabels','htmlLabels','theme']
    })
    engines.set(dark,engine)
  }
  return engines.get(dark)
}

self.onmessage=async ({data:{source,dark}})=>{
  try {
    const {svg,width,height}=await renderer(dark).render('mdv',source)
    if(!svg || !Number.isFinite(width+height) || width<=0 || height<=0) return self.postMessage({errorCode:'dimensions'})
    if(svg.length>6000000) return self.postMessage({errorCode:'size'})
    const bytes=new TextEncoder().encode(svg)
    let binary=''
    for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
    self.postMessage({url:'data:image/svg+xml;base64,'+btoa(binary),width:Math.ceil(width),height:Math.ceil(height)})
  } catch(err) {
    self.postMessage({error:String(err?.message || err).slice(0,550)})
  }
}
