import {modal, $} from './ui.js'
import {serializeGrid,gridSize} from './table.js'
import {tr} from './i18n.js'
import {escape} from './markdown.js'

export async function gridDialog(grid,row=0,col=0){
  if($('dialog').open) return null
  const {rows,align}=grid
  const initial=JSON.stringify(grid)
  const result=modal(tr('编辑表格','Edit table'),
    '<div id="grid-actions"><button type="button" data-grid="add-row">'+tr('＋ 行','Add row')+'</button><button type="button" data-grid="add-col">'+tr('＋ 列','Add column')+'</button>'+
    '<button type="button" data-grid="del-row">'+tr('删除当前行','Delete row')+'</button><button type="button" data-grid="del-col">'+tr('删除当前列','Delete column')+'</button>'+
    '<span class="end" id="grid-size"></span></div><div id="cell-editor"></div>'+
    '<p class="setting-info">'+tr('Tab 切换单元格，Enter 移到下一行。单元格内可以使用 Markdown 标记。','Press Tab to move between cells or Enter to move down. Cells support Markdown.')+'</p>',
    [['cancel',tr('取消','Cancel')],['apply',tr('应用','Apply'),true]])
  const gridBox=$('cell-editor')
  let activeRow=Math.max(0,Math.min(row,rows.length-1)),activeCol=Math.max(0,Math.min(col,align.length-1))
  const button=name=>$('grid-actions').querySelector('[data-grid="'+name+'"]')
  const update=()=>{
    button('add-row').disabled=rows.length>=200
    button('add-col').disabled=align.length>=18
    button('del-row').disabled=activeRow===0
    button('del-col').disabled=align.length<2
    $('grid-size').textContent=gridSize(rows.length,align.length)
  }
  const field=(r,c)=>gridBox.querySelector('[data-cell="'+r+'-'+c+'"]')
  function focus(r,c){
    const input=field(r,c)
    input?.focus()
    input?.select()
  }
  function draw(){
    const options=[['',tr('默认对齐','Default')],['left',tr('左对齐','Left')],['center',tr('居中','Center')],['right',tr('右对齐','Right')]]
    let table='<table><thead><tr>'
    for(let i=0;i<align.length;i++){
      const label=tr('第 '+(i+1)+' 列对齐','Column '+(i+1)+' alignment')
      table+='<th><select aria-label="'+label+'">'+options.map(([id,label])=>'<option value="'+id+'"'+(align[i]===id?' selected':'')+'>'+label+'</option>').join('')+'</select></th>'
    }
    table+='</tr></thead><tbody>'
    rows.forEach((cells,r)=>{
      table+='<tr>'+cells.map((v,c)=>'<td><input spellcheck="false" data-cell="'+r+'-'+c+'" aria-label="'+tr('行 '+(r+1)+' 列 '+(c+1),'Row '+(r+1)+', column '+(c+1))+'" value="'+escape(v)+'"></td>').join('')+'</tr>'
    })
    gridBox.innerHTML=table+'</tbody></table>'
    gridBox.querySelectorAll('select').forEach((select,c)=>{
      select.onchange=()=>{align[c]=select.value;activeCol=c;focus(activeRow,c)}
    })
    for(const input of gridBox.querySelectorAll('input')){
      const [r,c]=input.dataset.cell.split('-').map(Number)
      input.onfocus=()=>{activeRow=r;activeCol=c;update()}
      input.oninput=()=>{rows[r][c]=input.value}
      input.onkeydown=e=>{
        if(e.isComposing) return
        if(e.key==='Enter'){
          e.stopPropagation()
          e.preventDefault()
          if(e.ctrlKey) $('dialog').querySelector('.primary').click()
          else if(r<rows.length-1) focus(r+1,c)
          else if(r===0) button('add-row').click()
          else $('dialog').querySelector('.primary').focus()
        }
      }
      input.onpaste=e=>{
        const text=e.clipboardData.getData('text/plain').replaceAll('\r','').replace(/\n$/,'')
        if(!text.includes('\t')) return
        const m=text.split('\n').map(l=>l.split('\t'))
        const width=c+Math.max(...m.map(a=>a.length))
        if(m.length+r>200 || width>18) return
        e.preventDefault()
        while(align.length<width){align.push('');for(const cells of rows)cells.push('')}
        while(rows.length<m.length+r) rows.push(Array(align.length).fill(''))
        m.forEach((rr,i)=>rr.forEach((v,j)=>{rows[r+i][c+j]=v}))
        draw()
      }
    }
    update()
    focus(activeRow,activeCol)
  }
  button('add-row').onclick=()=>{rows.splice(++activeRow,0,Array(align.length).fill(''));draw()}
  button('add-col').onclick=()=>{
    align.splice(++activeCol,0,'')
    rows.forEach((cells,i)=>cells.splice(activeCol,0,i===0?tr('新列','New column'):''))
    draw()
  }
  button('del-row').onclick=()=>{if(activeRow>0){rows.splice(activeRow,1);activeRow=Math.min(activeRow,rows.length-1);draw()}}
  button('del-col').onclick=()=>{
    if(align.length<2) return
    align.splice(activeCol,1)
    rows.forEach(cells=>cells.splice(activeCol,1))
    activeCol=Math.min(activeCol,align.length-1)
    draw()
  }
  draw()
  return await result ? {text:serializeGrid(grid),changed:JSON.stringify(grid)!==initial}:null
}
