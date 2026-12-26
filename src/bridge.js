import {tr} from './i18n.js'

// Only the desktop host is allowed to resolve file paths and display dialogs.
const bridge = window.chrome?.webview
const requests = new Map()
let next = 0
function receive({data}) {
  if (data.command) {
    window.dispatchEvent(new CustomEvent('native', {detail:data.command}))
    return
  }
  const request=requests.get(data.id)
  if (!request) return
  requests.delete(data.id)
  if (data.error) request.reject(new Error(data.error))
  else request.resolve(data.value)
}
bridge?.addEventListener('message',receive)
export function call(method, args={}, files) {
  return new Promise((resolve,reject) => {
    if (!bridge) return reject(new Error(tr('请使用 MDViewer.exe 打开编辑器。','Open the editor with MDViewer.exe.')))
    const id=++next
    requests.set(id,{resolve,reject})
    try {
      if (files) bridge.postMessageWithAdditionalObjects({method,id,...args},files)
      else bridge.postMessage({method,id,...args})
    } catch(e) { requests.delete(id); reject(e) }
  })
}
export function send(method,args={}) {
  bridge?.postMessage({method,...args})
}
export function get(key,fallback) {
  try { return JSON.parse(localStorage.getItem('mdv.'+key)) ?? fallback } catch { return fallback }
}
export function put(key,value) {
  try { localStorage.setItem('mdv.'+key,JSON.stringify(value)) } catch { /* Storage can be disabled. */ }
}
