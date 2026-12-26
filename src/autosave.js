// Delay restarts on every edit. Interval keeps the first deadline, even while typing.
export const autoSaveModes=[
  ['off','关闭（手动保存）','按 Ctrl+S 保存文件。恢复草稿保留在本机，网络图片默认不加载。'],
  ['cursor','移动光标时','点击其他位置或用方向键移动光标时保存。打字时光标自动前移不会触发保存。'],
  ['delay','停止输入后','停止编辑达到设定时间后保存。继续编辑会重新计时。'],
  ['interval','定时保存','从首次修改开始计时，持续输入时也会按间隔保存。没有修改时不写入。'],
  ['switch','切换标签页或窗口时','切换到其他标签页或离开 MDViewer 窗口时保存当前文档。']
]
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
