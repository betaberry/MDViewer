let language='zh-CN'
export function getLanguage(){ return language }
export function setLanguage(value){ language=value==='en'?'en':'zh-CN' }
export function tr(zh,en){ return language==='en'?en:zh }

// Bind only static interface labels, before any document or file name is loaded.
// Keep the original text nodes so switching back preserves icons and listeners.
export function bindLabels(){
  const labels=[]
  for(const el of document.querySelectorAll('[data-en],[data-en-title],[data-en-label]')){
    if(el.dataset.en) labels.push([el.lastChild,el.lastChild.nodeValue,el.dataset.en])
    for(const [attr,en] of [['title',el.dataset.enTitle],['aria-label',el.dataset.enLabel]]){
      if(en) labels.push([el.getAttributeNode(attr),el.getAttribute(attr),en])
    }
    if(el.dataset.enTitle && !el.dataset.enLabel && el.hasAttribute('aria-label'))
      labels.push([el.getAttributeNode('aria-label'),el.getAttribute('aria-label'),el.dataset.enTitle])
  }
  return ()=>{
    document.documentElement.lang=language
    for(const [node,zh,en] of labels) node.nodeValue=tr(zh,en)
  }
}
