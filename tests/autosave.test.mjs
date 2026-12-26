import test from 'node:test'
import assert from 'node:assert/strict'
import {createAutoSave} from '../src/autosave.js'

function setup(t,mode){
  t.mock.timers.enable({apis:['setTimeout']})
  const tab={path:'note.md',saved:{},dirty:true,view:{}}
  const prefs={autoSave:mode,autoSaveSeconds:2}
  const writes=[]
  const control=createAutoSave(tab,prefs,()=>tab.modal,()=>writes.push(tab.text))
  return {tab,prefs,writes,control,tick:ms=>t.mock.timers.tick(ms)}
}

test('fixed intervals save the latest edit even during continuous typing and stop when idle',t=>{
  const {tab,control,tick,writes}=setup(t,'interval')
  for(const text of ['a','ab','abc','abcd']){
    tab.text=text
    control.edited()
    tick(500)
  }
  assert.deepEqual(writes,['abcd'])
  tick(4000)
  assert.equal(writes.length,1)
  tab.text='next'
  control.edited()
  tick(2000)
  assert.deepEqual(writes,['abcd','next'])
})

test('delay restarts on edit, cancels on undo, settings change or tab close',t=>{
  const {tab,prefs,control,tick,writes}=setup(t,'delay')
  control.edited()
  tick(1500)
  control.edited()
  tick(1500)
  assert.equal(writes.length,0)
  tab.dirty=false
  control.edited()
  tab.dirty=true
  tick(800)
  control.edited()
  prefs.autoSave='off'
  tick(3000)
  prefs.autoSave='delay'
  control.edited()
  control.cancel()
  tick(3000)
  assert.equal(writes.length,0)
})

test('a pending save waits for composition, dialogs and any in-flight write',t=>{
  const {tab,control,tick,writes}=setup(t,'delay')
  control.edited()
  tab.view.compositionStarted=true
  tick(2000)
  tab.view.compositionStarted=false
  tab.modal=true
  tick(250)
  tab.modal=false
  tab.saving=true
  tick(250)
  assert.equal(writes.length,0)
  tab.saving=false
  tab.text='中文'
  tick(250)
  assert.deepEqual(writes,['中文'])
})

test('automatic saves skip new files, recovered drafts, conflicts and failed writes',t=>{
  const {tab,control,tick,writes}=setup(t,'cursor')
  for(const blocked of [{path:''},{saved:null},{changed:'missing'},{dismissed:'abc'},{autoError:'read only'}]){
    const before={...tab}
    control.trigger('cursor')
    Object.assign(tab,blocked)
    tick(25)
    Object.assign(tab,before)
    delete tab.changed
    delete tab.dismissed
    delete tab.autoError
  }
  control.trigger('switch')
  tick(25)
  assert.equal(writes.length,0)
  control.trigger('cursor')
  tick(25)
  assert.equal(writes.length,1)
})
