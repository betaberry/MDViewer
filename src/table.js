import {tr} from './i18n.js'

export const gridLimits={rows:200,cols:18}

export function gridSize(rows,columns,separator=' × '){
  return tr(rows+' 行'+separator+columns+' 列',
    rows+(rows===1?' row':' rows')+separator+columns+(columns===1?' column':' columns'))
}

// Keep the outer delimiters and cell padding for edits that don't change shape.
function splitRow(line){
  const cells=[]
  let start=0
  for(let i=0;i<line.length;i++){
    if(line[i]==='\\'){i++;continue}
    if(line[i]==='|'){cells.push(line.slice(start,i));start=i+1}
  }
  cells.push(line.slice(start))
  const left=cells.length>1 && !cells[0].trim()?cells.shift()+'|':''
  const right=cells.length>1 && !cells.at(-1).trim()?'|'+cells.pop():''
  return {left,cells,right}
}
function clean(value){
  // Protect every literal pipe, including adjacent ones. Existing escape pairs
  // are Markdown source and must survive repeated edits without doubling.
  return value.replace(/\r\n?|\n/g,' ').trim().replace(/\\.|[|]/g,s=>s==='|'?'\\|':s)
}
// Lezer and markdown-it disagree on a pipe immediately after an even number
// of backslashes. Leave these tables in source mode rather than edit the wrong cell.
const ambiguousPipe=/(?<!\\)(?:\\\\)+\|/
export function parseGrid(text){
  const lines=text.trimEnd().split('\n')
  if(lines.length<2 || /^(?: {0,3}>| {4}|\t)/m.test(text) || ambiguousPipe.test(text)) return null
  const values=line=>splitRow(line).cells.map(s=>s.trim())
  const header=values(lines[0]),separator=values(lines[1])
  // Existing tables can exceed the insertion limits. Bound padding for sparse rows.
  if(header.length*lines.length>100000 || separator.length!==header.length || !separator.every(s=>/^:?-+:?$/.test(s))) return null
  const rows=[header]
  for(const line of lines.slice(2)){
    const row=values(line)
    if(row.length>header.length) return null
    while(row.length<header.length) row.push('')
    rows.push(row)
  }
  return {rows,align:separator.map(s=>s.startsWith(':')?(s.endsWith(':')?'center':'left'):(s.endsWith(':')?'right':''))}
}
export function startGrid(rowCount,colCount){
  const rows=Array.from({length:rowCount},(_,i)=>Array.from({length:colCount},(_,j)=>i===0?tr('列','Column ')+(j+1):''))
  return {rows,align:Array(colCount).fill('')}
}
export function serializeGrid({rows,align}){
  const line=values=>'| '+values.map(clean).join(' | ')+' |'
  return [line(rows[0]),line(align.map(a=>({left:':---',right:'---:',center:':---:'}[a]||'---'))),...rows.slice(1).map(line)].join('\n')
}

export function updateCellText(source,r,c,value){
  if(ambiguousPipe.test(source)) return source
  const lines=source.split('\n')
  const index=r===0?0:r+1
  if(!Number.isInteger(r) || r<0 || !Number.isInteger(c) || c<0 || index>=lines.length || c>=splitRow(lines[0]).cells.length) return source
  const line=lines[index]
  const cr=line.endsWith('\r')?'\r':''
  let {left,cells,right}=splitRow(cr?line.slice(0,-1):line)
  const text=clean(value)
  if((cells[c] || '').trim()===text) return source
  // Extending a short row adds a new delimiter next to its former last cell.
  if(c>=cells.length && cells.at(-1).endsWith('\\')) cells[cells.length-1]+=' '
  while(cells.length<=c) cells.push('  ')
  const raw=cells[c],old=raw.trim()
  const start=old?raw.indexOf(old):Math.min(raw.length,1)
  cells[c]=raw.slice(0,start)+text+raw.slice(start+old.length)
  if(cells[c].endsWith('\\')) cells[c]+=' '
  // Blank edge cells need outer pipes. Guard block starters too, so the
  // Markdown parser doesn't end the table in the middle of an edit.
  const blockStart=/^(?:[<>#]|\$\$|(?:[-+*]|\d+[.)])(?:\s|$)|~~~|\x60\x60\x60)/
  const loneMarker=!right && cells.length===1 && /^[-=*_\s]+$/.test(text)
  if(!left && c===0 && (!text || blockStart.test(text) || loneMarker)) left='|'
  if(!right && !cells.at(-1).trim()) right='|'
  lines[index]=left+cells.join('|')+right+cr
  return lines.join('\n')
}

export function canGridAction({rows,align},r,c,action){
  if(!Number.isInteger(r) || !rows[r] || !Number.isInteger(c) || c<0 || c>=align.length) return false
  switch(action){
    case 'add-row':return rows.length<gridLimits.rows
    case 'add-col':return align.length<gridLimits.cols
    case 'del-row':return r>0
    case 'del-col':return align.length>1
    default:return /^align-(left|center|right|default)$/.test(action)
  }
}
export function applyGridAction(grid,r,c,action){
  if(!canGridAction(grid,r,c,action)) return null
  const {rows,align}=grid
  switch(action){
    case 'add-row':
      rows.splice(++r,0,Array(align.length).fill(''))
      break
    case 'add-col':
      align.splice(++c,0,'')
      rows.forEach((row,i)=>row.splice(c,0,i===0?tr('新列','New column'):''))
      break
    case 'del-row':
      rows.splice(r,1)
      r=Math.min(r,rows.length-1)
      break
    case 'del-col':
      align.splice(c,1)
      rows.forEach(row=>row.splice(c,1))
      c=Math.min(c,align.length-1)
      break
    default:align[c]=action==='align-default'?'':action.slice(6)
  }
  return {r,c}
}

export function pasteGrid({rows,align},r,c,text){
  if(!text || !Number.isInteger(r) || !rows[r] || !Number.isInteger(c) || c<0 || c>=align.length) return false
  const lines=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n',gridLimits.rows+1)
  if(r+lines.length>gridLimits.rows) return false
  const matrix=lines.map(line=>line.split('\t',gridLimits.cols+1))
  const width=c+Math.max(...matrix.map(row=>row.length))
  if(width>gridLimits.cols) return false
  while(align.length<width){
    align.push('')
    for(const row of rows) row.push('')
  }
  while(rows.length<r+lines.length) rows.push(Array(align.length).fill(''))
  matrix.forEach((values,i)=>rows[r+i].splice(c,values.length,...values))
  return true
}
