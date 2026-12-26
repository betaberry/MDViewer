import {tr} from './i18n.js'

// Delay restarts on every edit. Interval keeps the first deadline, even while typing.
export function autoSaveModes(){
  return [
    ['off',tr('关闭（手动保存）','Off (manual)'),tr('按 Ctrl+S 保存文件。恢复草稿保留在本机，网络图片默认不加载。',
      'Press Ctrl+S to save. Recovery drafts stay on this device. Remote images are blocked by default.')],
    ['cursor',tr('移动光标时','On cursor movement'),tr('点击其他位置或用方向键移动光标时保存。打字时光标自动前移不会触发保存。',
      'Click elsewhere in the text or use the arrow keys to save. Typing alone does not trigger a save.')],
    ['delay',tr('停止输入后','After a pause'),tr('停止编辑达到设定时间后保存。继续编辑会重新计时。',
      'Save after you stop typing for the specified time. Each edit restarts the timer.')],
    ['interval',tr('定时保存','At intervals'),tr('从首次修改开始计时，持续输入时也会按间隔保存。没有修改时不写入。',
      'The first edit starts the timer. Save changes at regular intervals, even while typing.')],
    ['switch',tr('切换标签页或窗口时','On tab or window change'),tr('切换到其他标签页或离开 MDViewer 窗口时保存当前文档。',
      'Save the current document when you switch tabs or leave the MDViewer window.')]
  ]
}
export function timed(mode) {
  return mode==='delay' || mode==='interval'
}
export function validSeconds(value) {
  return Number.isInteger(value) && value>=1 && value<=3600
}

// One pending save per tab. Recheck eligibility after any asynchronous wait.
export function createAutoSave(tab,prefs,blocked,save) {
  let timer
  function cancel(){
    clearTimeout(timer)
    timer=undefined
  }
  function eligible(){
    // Recovered drafts have no saved document until explicitly confirmed.
    return prefs.autoSave!=='off' && tab.path && tab.saved && tab.dirty &&
      !tab.changed && !tab.dismissed && !tab.autoError
  }
  function flush(){
    timer=undefined
    if(!eligible()) return
    if(tab.saving || tab.view.compositionStarted || blocked()){
      timer=setTimeout(flush,250)
      return
    }
    save()
  }
  function edited(){
    if(!eligible()) return cancel()
    if(!timed(prefs.autoSave)) return
    if(prefs.autoSave==='interval' && timer!==undefined) return
    cancel()
    timer=setTimeout(flush,prefs.autoSaveSeconds*1000)
  }
  function trigger(event){
    if(event!==prefs.autoSave || !eligible()) return
    cancel()
    timer=setTimeout(flush,0)
  }
  return {cancel,edited,trigger}
}
