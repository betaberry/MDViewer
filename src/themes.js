import {icon} from './icons.js'
import {tr} from './i18n.js'

const systemDark=matchMedia('(prefers-color-scheme: dark)')
export const darkTheme=id=>id==='dark' || id==='vscode' || id==='sublime'
export function resolvedTheme(id){
  if(id==='system') return systemDark.matches?'dark':'light'
  return darkTheme(id)?id:'light'
}
export function watchSystemTheme(update){
  systemDark.addEventListener('change',update)
}

// The miniature uses the same CSS colors as the real editor.
function swatch(id){
  if(id==='system') return swatch('light')+swatch('dark')
  return '<svg aria-hidden="true" class="theme-sample" data-theme="'+id+'" viewBox="0 0 88 54">'+
    '<rect width="88" height="54" fill="var(--paper)"/>'+
    '<path fill="var(--bar-bg)" d="M0 0h88v10H0z"/>'+
    '<path fill="var(--side)" d="M0 0h22v54H0z"/>'+
    '<path fill="var(--paper)" d="M23 2h24v8H23z"/>'+
    '<path stroke="var(--accent)" stroke-width="2" d="M23 2h24"/>'+
    '<path stroke="var(--muted)" stroke-width="2" opacity=".75" d="M5 9h12M5 15h9M5 27h10M5 33h8"/>'+
    '<path fill="var(--chosen)" d="M1 18h20v6H1z"/>'+
    '<path stroke="var(--accent)" stroke-width="2" d="M5 21h11"/>'+
    '<g fill="none" stroke-width="3" stroke-linecap="round">'+
    '<path stroke="var(--kw)" d="M30 18h10M36 32h12M30 39h5"/>'+
    '<path stroke="var(--fn)" d="M46 18h16M36 25h8"/>'+
    '<path stroke="var(--attr)" d="M68 18h6M54 32h9"/>'+
    '<path stroke="var(--str)" d="M50 25h25"/></g>'+
    '<path fill="var(--status-bg,var(--side))" d="M0 50h88v4H0z"/></svg>'
}

export function themePicker(selected){
  const presets=[
    {id:'light',label:tr('浅色','Light')},
    {id:'dark',label:tr('深色','Dark')},
    {id:'vscode',label:'VS Code',name:'VS Code · Dark+'},
    {id:'sublime',label:'Sublime',name:'Sublime Text · Monokai'},
    {id:'system',label:tr('跟随系统','System')}
  ]
  return '<fieldset id="themes"><legend>'+tr('外观主题','Theme')+'</legend><div class="theme-options">'+presets.map(({id,label,name})=>
    '<label data-preset="'+id+'" title="'+(name||label)+'">'+
    '<input type="radio" name="theme" value="'+id+'"'+(selected===id?' checked':'')+'>'+
    '<span class="theme-preview">'+swatch(id)+'</span>'+
    '<span class="theme-name">'+icon('Check',13)+label+'</span></label>'
  ).join('')+'</div></fieldset>'
}
