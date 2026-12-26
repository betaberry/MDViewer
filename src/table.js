import {tr} from './i18n.js'

export function gridSize(rows,columns,separator=' × '){
  return tr(rows+' 行'+separator+columns+' 列',
    rows+(rows===1?' row':' rows')+separator+columns+(columns===1?' column':' columns'))
}

// A table is edited as raw Markdown cells. Only this table is rewritten, and
// only on explicit confirmation. Unrepresentable shapes use the source editor.
function splitRow(line) {
  let value=line.trim()
  if (value.startsWith('|')) value=value.slice(1)
  if (value.endsWith('|') && !value.endsWith('\\|')) value=value.slice(0,-1)
  const cells=[]
  let start=0
  for(let i=0;i<value.length;i++){
    if(value[i]==='\\'){i++;continue}
    if(value[i]==='|') { cells.push(value.slice(start,i).trim()); start=i+1 }
  }
  cells.push(value.slice(start).trim())
  return cells
}
export function parseGrid(text) {
  const lines=text.split('\n')
  if(lines.length<2 || lines.length>202 || /^(?:\s*>|\s{4}|\t)/m.test(text)) return null
  const [header,separator,...rows]=lines.map(splitRow)
  if(header.length<1 || header.length>18 || separator.length!==header.length || rows.some(r=>r.length>header.length)) return null
  if(!separator.every(s=>/^:?-+:?$/.test(s))) return null
  for(const row of rows) while(row.length<header.length) row.push('')
  return {rows:[header,...rows],align:separator.map(s=>s.startsWith(':')?(s.endsWith(':')?'center':'left'):(s.endsWith(':')?'right':''))}
}
export function startGrid(rowCount,colCount){
  const rows=Array.from({length:rowCount},(_,i)=>Array.from({length:colCount},(_,j)=>i===0?tr('列','Column ')+(j+1):''))
  return {rows,align:Array(colCount).fill('')}
}
export function serializeGrid({rows,align}){
  function clean(value){
    return value.replace(/\r?\n/g,' ').replace(/(^|[^\\])((?:\\\\)*)\|/g,'$1$2\\|').trim().replace(/(?<!\\)((?:\\\\)*)\\$/,'$1\\\\')
      .replace(/(?<!\\)\|/g,'\\|')
  }
  const line=values=>'| '+values.map(clean).join(' | ')+' |'
  return [line(rows[0]),line(align.map(a=>({left:':---',right:'---:',center:':---:'}[a]||'---'))),...rows.slice(1).map(line)].join('\n')
}
