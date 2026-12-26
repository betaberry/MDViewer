import MarkdownIt from 'markdown-it'
import footnote from 'markdown-it-footnote'
import markdownMath from '@vscode/markdown-it-katex'
import hljs from 'highlight.js/lib/common'
import katex from 'katex'
import {tr,getLanguage} from './i18n.js'

export function escape(s = '') {
  return String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]))
}
export const leaf = path => (path || '').split(/[\\/]/).filter(Boolean).pop() || path
export const key = path => (path || '').replaceAll('/', '\\').toLowerCase()
export const fileId = (base, path) => base.replace(/[\\/]+$/, '') + '\\' + path
export const slug = text => text.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, '').replace(/\s+/g, '-')
export const countWords = text => (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{Script=Latin}\p{N}]+(?:['’\-][\p{Script=Latin}\p{N}]+)*|[\p{L}\p{N}]/gu) || []).length
export function imageUrl(path, src) {
  if (!src) return ''
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(src)) return src
  if (/^(?:\/\/|\\\\|file:\/\/[^/]|(?!file:|[a-z]:[\\/])[a-z][a-z\d+.-]*:)/i.test(src)) return ''
  return '/image?' + encodeURIComponent(path || '') + '&' + encodeURIComponent(src)
}
export function imageHtml(path, src, alt=tr('图片','Image'), title='') {
  const url = imageUrl(path, src)
  if (!url) {
    const reason=tr('为保护隐私，未加载外部图片','External image blocked for privacy')
    return '<span class="blocked-img" title="'+reason+'">▧ '+escape(alt || tr('网络图片','Remote image'))+' · '+tr('离线','Offline')+'</span>'
  }
  return '<img src="'+escape(url)+'" alt="'+escape(alt)+'"'+(title?' title="'+escape(title)+'"':'')+'>'
}
const mathOpts = {trust:false, throwOnError:false, strict:'ignore', maxExpand:750, maxSize:30}
export function formula(tex, displayMode=false) {
  try { return katex.renderToString(tex,{...mathOpts, displayMode}) } catch { return escape(tex) }
}
const md = new MarkdownIt({ html:false, breaks:false, linkify:true, typographer:false })
  .use(footnote)
  .use(markdownMath.default || markdownMath, {...mathOpts,enableFencedBlocks:true,enableMathBlockInHtml:false,enableMathInlineInHtml:false})
const validate = md.validateLink
md.validateLink = href => validate(href) || /^file:\/\/\/[A-Za-z]:\//i.test(href)
md.renderer.rules.image = (tokens,i,opts,env,renderer) => {
  const t=tokens[i]
  return imageHtml(env.path,t.attrGet('src'),renderer.renderInlineAsText(t.children, opts,env), t.attrGet('title'))
}
md.renderer.rules.fence = (tokens,i) => {
  const token=tokens[i], lang=token.info.trim().split(/\s+/)[0]
  if(lang.toLowerCase()==='mermaid') return '<pre class="mermaid-source" data-line="'+(token.map[0]+1)+'"><code>'+escape(token.content)+'</code></pre>\n'
  if(lang==='math') return '<div class="katex-block">'+formula(token.content,true)+'</div>'
  let code = escape(token.content)
  if (token.content.length<180000 && lang && hljs.getLanguage(lang)) {
    try { code = hljs.highlight(token.content,{language:lang,ignoreIllegals:true}).value } catch { /* plain code */ }
  }
  return '<pre data-line="'+(token.map[0]+1)+'" data-lang="'+escape(lang)+'"><code>'+code+'</code></pre>\n'
}
md.core.ruler.after('inline','document-info',state=>{
  const headings=[], used=new Set()
  const tokens=state.tokens
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i]
    if (t.map && t.block && t.type!=='inline' && t.nesting===1) t.attrSet('data-line',String(t.map[0]+1))
    if(t.type==='heading_open'){
      const next=tokens[i+1]
      const text=next.children.filter(c=>c.nesting===0).map(c=>c.content).join('') || next.content
      const base=slug(text) || 'heading'
      let id=base,n=1
      while(used.has(id)) id=base+'-'+n++
      used.add(id)
      t.attrSet('id',id)
      headings.push({line:t.map[0]+1,level:+t.tag[1],text,id})
    }
    if(t.type==='inline' && tokens[i-2]?.type==='list_item_open' && t.children[0]?.type==='text'){
      const first=t.children[0], match=/^\[([ xX])\]\s+/.exec(first.content)
      if(!match) continue
      tokens[i-2].attrJoin('class','task')
      first.content=first.content.slice(match[0].length)
      const box=new state.Token('task_box','input',0)
      box.meta={checked:match[1]!==' '}
      t.children.unshift(box)
    }
  }
  state.env.headings=headings
})
md.renderer.rules.task_box = (tokens,i) => '<input type="checkbox" disabled'+(tokens[i].meta.checked?' checked':'')+'> '
export function render(text,path='') {
  const env={path}
  const html=md.render(text,env)
  return {html,headings:env.headings || []}
}
export function outline(text) {
  const env={}
  md.parse(text, env)
  return env.headings || []
}
export function exportPage(name, article, css) {
  return '<!doctype html><html lang="'+getLanguage()+'"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">'+
    '<title>'+escape(name)+'</title><style>'+css+'</style></head><body class="export"><article class="article">'+article+'</article></body></html>'
}
