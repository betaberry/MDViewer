// Drafts are private to a window. A Web Lock separates crashed sessions
// from notes that are still being edited in another MDViewer window.
const owner = crypto.randomUUID()
const liveLock = 'mdviewer-session-' + owner
const held = new Promise(()=>{})
const active = new Promise((resolve,reject)=>{
  if (!navigator.locks) return reject(new Error('Web Locks unavailable'))
  navigator.locks.request(liveLock,()=>{resolve(); return held}).catch(reject)
})
const database = new Promise((resolve,reject)=>{
  const req=indexedDB.open('mdviewer-local',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('drafts',{keyPath:'id'})
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
async function transaction(fn) {
  const db=await database
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite')
    const req=fn(tx.objectStore('drafts'))
    tx.oncomplete=()=>resolve(req?.result)
    tx.onabort=()=>reject(tx.error)
    tx.onerror=()=>reject(tx.error)
  })
}
export function snapshot(tab) {
  const {id,name,path,stamp,encoding,eol}=tab
  return transaction(store=>store.put({owner,id,name,path,stamp,encoding,eol,text:tab.view.state.doc.toString(),time:Date.now()}))
}
export function clearDraft(id) {
  return transaction(store=>store.delete(id))
}
export async function recover() {
  await active
  return navigator.locks.request('mdviewer-recovery',async()=>{
    const items=await transaction(s=>s.getAll())
    if(!items.length) return []
    const live = new Set((await navigator.locks.query()).held.map(x=>x.name))
    const stale=items.filter(d=>!live.has('mdviewer-session-'+d.owner))
    if(stale.length) await transaction(s=>{for(const d of stale) s.put({...d,owner})})
    return stale.sort((a,b)=>b.time-a.time)
  })
}
