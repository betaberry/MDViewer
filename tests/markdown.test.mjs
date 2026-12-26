import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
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

import {parseGrid, serializeGrid,startGrid} from '../src/table.js'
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
