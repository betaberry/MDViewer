import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {markdownLanguage} from '@codemirror/lang-markdown'
import {render, outline, escape, imageUrl, exportPage, countWords, slug} from '../src/markdown.js'

test('renders headings, Markdown, task lists, footnotes, syntax and math',()=>{
  const doc=readFileSync(new URL('../examples/Markdown 速查.md',import.meta.url),'utf8')
  const {html,headings}=render(doc)
  assert.ok(headings.length>=6)
  for (const part of ['<table','<code','<s>','<em>','<strong>','footnotes','class="hljs-','class="katex"','katex-display']) assert.ok(html.includes(part),part)
  assert.ok(!html.includes('katex-error'))
  assert.equal((render('- [ ] 明天\n- [X] 今天').html.match(/type="checkbox"/g)||[]).length,2)
  assert.equal((render('- [ ] 明天\n- [X] 今天').html.match(/disabled checked/g)||[]).length,1)
})
test('outline respects fences, inline formatting, setext and duplicate targets',()=>{
  const text='## **标题**\n\n~~~py\n# not a heading\n~~~\n\n## 标题\n\nHello there\n==='
  assert.deepEqual(outline(text),[
    {line:1,level:2,text:'标题',id:'标题'},
    {line:7,level:2,text:'标题',id:'标题-1'},
    {line:9,level:1,text:'Hello there',id:'hello-there'}
  ])
  assert.deepEqual(outline(text),render(text).headings)
  assert.equal(slug('MDViewer  快速指南！'),'mdviewer-快速指南')
})
test('raw HTML and dangerous links stay inert in notes and exports',()=>{
  const content='<img src=x onerror="bad()">\n\n<script>bad()</script>\n\n[x](javascript:bad)\n\n~~~html\n<img src=x>\n~~~'
  const {html}=render(content)
  assert.doesNotMatch(html,/<(?:script|img|iframe|object)\b/i)
  assert.doesNotMatch(html,/href="javascript:/i)
  assert.match(html,/&lt;script/)
  assert.ok(escape('a"<x>&').includes('&quot;&lt;x&gt;&amp;'))
  const page=exportPage('</title><script>bad</script>',html,'')
  assert.doesNotMatch(page,/<script\b/i)
  assert.match(page,/default-src 'none'/)
})
test('only local files and raster data URLs are candidates for display',()=>{
  for(const remote of ['https://example.invalid/x.png','//example.invalid/x.png','file://server/photo.png','ftp://host/a.jpg','data:text/html,hello','data:image/svg+xml;base64,AAAA','\\\\server\\folder\\a.png']) assert.equal(imageUrl('D:\\doc.md',remote),'')
  assert.ok(imageUrl('D:\\doc.md','中文 图片.png').startsWith('/image?'))
  assert.ok(imageUrl('D:\\doc.md','file:///D:/images/p.png').includes('file%3A'))
  assert.equal(imageUrl('','data:image/png;base64,YQ=='),'data:image/png;base64,YQ==')
  const {html}=render('![远程](https://example.invalid/img.jpg)\n\n![图](photo.jpg)','D:\\test\\doc.md')
  assert.equal((html.match(/<img /g) || []).length,1)
  assert.ok(!html.includes('example.invalid'))
})
test('fenced code and math cannot activate untrusted commands',()=>{
  const html=render('~~~js\nconsole.log("<script>")\n~~~\n\n$\\href{https://example.invalid}{hi}$').html
  assert.doesNotMatch(html,/<script>|<a href="https?:/)
  assert.ok(html.includes('katex'))
})
test('word counter handles Chinese and English writing',()=>{
  assert.equal(countWords('清晨，the lake 和 MDViewer 3.0'),8)
  assert.equal(countWords('  #  **  ** \n\n'),0)
})
test('guide can be read without external fonts, scripts or images',()=>{
  const {html}=render(readFileSync(new URL('../examples/开始使用.md',import.meta.url),'utf8'))
  assert.match(html,/src="\/image\?/)
  assert.doesNotMatch(html,/(src|href)="https?:/)
  const css=readFileSync(new URL('../build/web/math.css',import.meta.url),'utf8')
  assert.match(css,/data:font\/woff2;base64/)
  assert.doesNotMatch(css,/url\(fonts/)
})

import {parseGrid,serializeGrid,startGrid,updateCellText,applyGridAction,canGridAction,pasteGrid,gridLimits} from '../src/table.js'
test('table editing retains alignment and Markdown, protects literal pipes',()=>{
  const source='| 名称 | 价格 | 备注 |\n| :--- | ---: | :---: |\n| 绿茶 | 12 | **熟客** \\| 2 人 |'
  const parsed=parseGrid(source)
  assert.deepEqual(parsed.align,['left','right','center'])
  assert.equal(serializeGrid(parsed),source)
  const fresh=startGrid(3,3)
  fresh.rows[2][0]='一个 | 两个'
  assert.equal(parseGrid(serializeGrid(fresh)).rows[2][0],'一个 \\| 两个')
  assert.equal(parseGrid('|a|b|\n|--|--|\n|1|2|3|'),null)
})

test('inline updates preserve all other Markdown, delimiters, padding and line endings',()=>{
  const source=' Name  | Value | Tail \r\n :-- | -: | :-: \r\n **a** | `x`  | keep\\|this\r\none'
  const changed=updateCellText(source,1,1,'a||b\\|c')
  assert.equal(changed,source.replace('`x`','a\\|\\|b\\|c'))
  assert.equal(updateCellText(changed,1,1,'a||b\\|c'),changed)
  assert.deepEqual(parseGrid(changed).rows[1],['**a**','a\\|\\|b\\|c','keep\\|this'])
  const padded=updateCellText(changed,2,2,'more')
  assert.ok(padded.startsWith(changed))
  assert.deepEqual(parseGrid(padded).rows[2],['one','','more'])
  assert.deepEqual(parseGrid(padded).align,['left','right','center'])
})

test('empty edge cells and trailing backslashes do not change table shape',()=>{
  const source='A | B\n--- | ---\none | two'
  const changed=updateCellText(updateCellText(source,0,0,''),1,1,'')
  assert.deepEqual(parseGrid(changed).rows,[['','B'],['one','']])
  assert.equal((render(changed).html.match(/<th>/g)||[]).length,2)
  const slash=updateCellText('|a|b|\n|--|--|\n|x|y|',1,0,'C:\\')
  assert.deepEqual(parseGrid(slash).rows[1],['C:\\','y'])
  assert.ok(render(slash).html.includes('<td>y</td>'))
  const pipes=updateCellText(slash,1,0,'\\\\|\\|')
  assert.deepEqual(parseGrid(pipes).rows[1],['\\\\\\|\\|','y'])
  assert.equal(updateCellText(source,-1,0,'invalid'),source)
  assert.equal(updateCellText(source,1,2,'invalid'),source)
})

test('block starters in a bare first cell cannot split the rest of a table',()=>{
  for(const [line,value] of [['old  | keep','<div>'],['old  | keep','<!--'],['old  | keep','$$'],['old','-'],['old','***']]){
    const source='A | B\n--- | ---\n'+line+'\nnext | row'
    const updated=updateCellText(source,1,0,value)
    assert.equal(updated,source.replace('old',()=>'|'+value))
    const first=markdownLanguage.parser.parse(updated).topNode.firstChild
    assert.equal(first.name,'Table')
    assert.equal(first.to,updated.length)
    assert.match(render(updated).html,/<td>next<\/td>\s*<td>row<\/td>/)
  }
})

test('ambiguous backslash separators fall back to source without changing another column',()=>{
  for(const count of [1,2,3,4]){
    const value='xx'+'\\'.repeat(count)
    const short='A | B | C\n--- | --- | ---\n'+value
    const padded=updateCellText(short,1,2,'last')
    assert.deepEqual(parseGrid(padded).rows[1],[value,'','last'])
    assert.match(render(padded).html,/<td><\/td>\s*<td>last<\/td>/)
    const source='|a|b|\n|---|---|\n|'+value+'|yy|'
    if(count%2){
      assert.deepEqual(parseGrid(source).rows[1],[value+'|yy',''])
    } else {
      assert.equal(parseGrid(source),null)
      assert.equal(updateCellText(source,1,1,'new'),source)
      assert.deepEqual(parseGrid(source.replace('|yy',' |yy')).rows[1],[value,'yy'])
    }
  }
})

test('table actions retain column alignment, protect the header and keep a valid selection',()=>{
  const grid=parseGrid('| a | b |\n| :-- | --: |\n| x | y |')
  const original=structuredClone(grid)
  assert.equal(applyGridAction(grid,0,1,'del-row'),null)
  assert.deepEqual(applyGridAction(grid,0,0,'add-col'),{r:0,c:1})
  assert.deepEqual(grid.align,['left','','right'])
  assert.deepEqual(grid.rows[1],['x','','y'])
  assert.deepEqual(applyGridAction(grid,1,1,'align-center'),{r:1,c:1})
  assert.deepEqual(parseGrid(serializeGrid(grid)).align,['left','center','right'])
  applyGridAction(grid,1,1,'align-default')
  assert.equal(grid.align[1],'')
  assert.deepEqual(applyGridAction(grid,1,1,'add-row'),{r:2,c:1})
  assert.deepEqual(grid.rows[2],['','',''])
  assert.deepEqual(applyGridAction(grid,2,1,'del-row'),{r:1,c:1})
  assert.deepEqual(applyGridAction(grid,1,1,'del-col'),{r:1,c:1})
  assert.deepEqual(grid,original)
  assert.deepEqual(applyGridAction(grid,1,1,'del-col'),{r:1,c:0})
  assert.equal(canGridAction(grid,1,0,'del-col'),false)
  assert.equal(applyGridAction(grid,1,0,'del-col'),null)
})

test('TSV paste grows only within limits and rejects oversize changes atomically',()=>{
  const grid=startGrid(2,2)
  assert.ok(pasteGrid(grid,1,1,'one\t中文 | 内容\r\ntwo\t**bold**\r\n'))
  assert.deepEqual(grid.rows.slice(1),[['','one','中文 | 内容'],['','two','**bold**']])
  assert.deepEqual(parseGrid(serializeGrid(grid)).rows[1],['','one','中文 \\| 内容'])
  const before=structuredClone(grid)
  assert.equal(pasteGrid(grid,1,1,'x\t'.repeat(gridLimits.cols)),false)
  assert.equal(pasteGrid(grid,1,1,'x\n'.repeat(gridLimits.rows)),false)
  assert.deepEqual(grid,before)
  const full=startGrid(gridLimits.rows,gridLimits.cols)
  assert.equal(canGridAction(full,1,1,'add-col'),false)
  assert.equal(canGridAction(full,1,1,'add-row'),false)
})

test('Mermaid fences stay inert until a view requests a diagram',()=>{
  const md='### 图表\n\n~~~MerMaid title\nflowchart LR\n  A["</code><img src=x>"] --> B\n~~~\n\n~~~js\nconst mermaid=1\n~~~'
  const {html,headings}=render(md)
  assert.equal((html.match(/class="mermaid-source"/g)||[]).length,1)
  assert.match(html,/mermaid-source" data-line="3"/)
  assert.match(html,/&lt;\/code&gt;&lt;img src=x&gt;/)
  assert.doesNotMatch(html,/<img|<script/)
  assert.match(html,/data-lang="js"/)
  assert.deepEqual(headings,outline(md))
})

test('all five included Mermaid examples and both README snippets render',async()=>{
  const {createMermaid}=await import('mermaid')
  const api=createMermaid()
  api.initialize({startOnLoad:false,securityLevel:'stricter'})
  for(const [name,count] of [['examples/Mermaid 图表.md',5],['README.md',1],['README.en.md',1]]){
    const doc=readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
    const blocks=Array.from(doc.matchAll(/^\x60{3}mermaid\n([\s\S]*?)^\x60{3}$/gm))
    assert.equal(blocks.length,count,name)
    for(const [,source] of blocks){
      const {svg,width,height}=await api.render('example',source)
      assert.ok(width>0 && height>0)
      assert.match(svg,/^<svg /)
      assert.doesNotMatch(svg,/<script|<foreignObject|<iframe/)
    }
  }
})
