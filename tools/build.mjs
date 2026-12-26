import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const verify = process.argv.includes('--verify')
const sha = data => createHash('sha256').update(data).digest('hex')
const read = f => readFileSync(f,'utf8')
const save = (f, bytes) => writeFileSync(f,bytes)
for (const dir of ['.cache','build','build/web','build/assets','build/webview2']) mkdirSync(dir,{recursive:true})
// Pin the WebView2 SDK (not the system-provided evergreen runtime).
const version = '1.0.3537.50'
const sdkHash = '5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa'
const sdkZip = '.cache/webview2.zip'
if (!existsSync(sdkZip) || sha(readFileSync(sdkZip)) !== sdkHash) {
  execFileSync('curl.exe',['-fLsS','--retry','2','https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+version+'/microsoft.web.webview2.'+version+'.nupkg','-o',sdkZip])
}
if (sha(readFileSync(sdkZip)) !== sdkHash) throw Error('Unexpected WebView2 SDK hash')
const native = ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']
const lib = 'build/webview2/lib/net462/'
const loader = 'runtimes/win-x64/native/WebView2Loader.dll'
execFileSync('tar.exe',['-xf',sdkZip,'-C','build/webview2',...native.map(n=>'lib/net462/'+n),loader,'LICENSE.txt','NOTICE.txt'])

const sizes = [16,24,32,48,64,128,256]
const header = Buffer.alloc(6 + sizes.length*16)
header.writeUInt16LE(1,2)
header.writeUInt16LE(sizes.length,4)
let offset = header.length
const layers = sizes.map((width,i) => {
  const png = new Resvg(read('src/icon.svg'),{fitTo:{mode:'width',value:width}}).render().asPng()
  const pos = 6 + i*16
  header[pos] = header[pos+1] = width%256
  header.writeUInt16LE(1,pos+4)
  header.writeUInt16LE(32,pos+6)
  header.writeUInt32LE(png.length,pos+8)
  header.writeUInt32LE(offset,pos+12)
  offset+=png.length
  return png
})
save('build/icon.ico',Buffer.concat([header,...layers]))

const web = verify?'build/web-verify/':'build/web/'
mkdirSync(web,{recursive:true})
const res = []
function embed(name,bytes) {
  const target = 'build/assets/'+name+'.gz'
  save(target,gzipSync(bytes,{level:9}))
  res.push('/resource:'+target+','+name)
}
for (const file of native) embed(file,readFileSync(lib+file))
embed('WebView2Loader.dll',readFileSync('build/webview2/'+loader))
for (const [i,name] of ['开始使用.md','Markdown 速查.md','快捷键.md','山岚.png','Mermaid 图表.md'].entries()) embed('example'+i,readFileSync('examples/'+name))
const assets = ['index.html','icon.svg','style.css','article.css']
for (const file of assets) copyFileSync('src/'+file,web+file)
// WOFF2 is supported by every targeted WebView2. Inlining keeps exports offline too.
const fonts = 'node_modules/katex/dist/'
const katexCss = read(fonts+'katex.min.css').replace(/src:url\(fonts\/([^)]*?\.woff2)\)[^;}]+/g,(_,name) =>
   'src:url(data:font/woff2;base64,'+readFileSync(fonts+'fonts/'+name).toString('base64')+') format("woff2")')
save(web+'math.css',katexCss)
const info = await build({
  entryPoints:['src/app.js','src/mermaid-worker.js'],bundle:true,target:'chrome112',format:'iife',charset:'utf8',
  minify:true, legalComments:'inline', metafile:true, outdir:web,
  define:{__VERIFY__:String(verify)}, logLevel:'warning'
})
for(const f of [...assets,'math.css','app.js','mermaid-worker.js']) embed(f,readFileSync(web+f))

const modules = new Set()
for (const f of Object.keys(info.metafile.inputs)) {
  if(!f.includes('node_modules/')) continue
  let d = path.dirname(f)
  while(d!=='.' && !existsSync(path.join(d,'package.json'))) d=path.dirname(d)
  if(d!=='.') modules.add(d)
}
let notices = 'Microsoft WebView2 SDK '+version+'\n'+read('build/webview2/LICENSE.txt')+'\n'+read('build/webview2/NOTICE.txt')
for (const dir of [...modules].sort()) {
  const meta = JSON.parse(read(path.join(dir,'package.json')))
  const lic = readdirSync(dir).find(f=>/^licen[cs]e(\.md|\.txt)?$/i.test(f))
  if (meta.name) notices += '\n\n----- '+meta.name+' '+meta.version+' ('+meta.license+') -----\n'+(lic ? read(path.join(dir,lic)) : (meta.homepage || ''))
}
notices+='\n\n'+read('node_modules/mermaid/THIRD_PARTY_NOTICES')
save('THIRD-PARTY-NOTICES.txt',notices)
embed('notices.txt',Buffer.from(notices))
const files = readdirSync('desktop').filter(f=>f.endsWith('.cs')).map(f=>'desktop/'+f)
const out=verify?'build/Verify.exe':process.argv.includes('--preview')?'build/MDViewer.exe':'MDViewer.exe'
const args = ['/nologo','/target:'+(verify?'exe':'winexe'),'/platform:x64','/optimize+','/codepage:65001',
  '/win32manifest:desktop/app.manifest','/win32icon:build/icon.ico','/out:'+out,
  '/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll','/r:System.IO.Compression.dll',
  ...native.map(n=>'/r:'+lib+n), ...res,...files]
if(verify) args.push('/define:VERIFY','tests/SelfTest.cs')
save('build/compile.rsp',args.map(arg=>arg.replace(/(?!^)\\?\//g,'\\')).join('\r\n'))
const compiler = path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
execFileSync(compiler,['@build/compile.rsp'],{stdio:'inherit',windowsHide:true})
console.log('Built '+out+'  '+(readFileSync(out).length/1048576).toFixed(2)+' MiB')
if(verify) execFileSync(path.resolve(out),[],{stdio:'inherit',windowsHide:true,timeout:90000})
