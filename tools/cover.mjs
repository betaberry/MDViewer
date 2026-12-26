// An original panoramic illustration for the included Markdown sample.
import {Resvg} from '@resvg/resvg-js'
import {PNG} from 'pngjs'
import {writeFileSync} from 'node:fs'
let seed=707
const rand=()=> (seed=seed*16807%2147483647)/2147483647
const between=(lo,hi)=>lo+(hi-lo)*rand()
const n=x=>Number(x.toFixed(2))
let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 216" width="2160" height="432"><defs>'
function grad(id,colors) {
  svg+='<linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1">'+colors.map((color,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+color+'"/>').join('')+'</linearGradient>'
}
grad('sky',['#c5ddda','#e1ebe3','#fff1d6','#ffdeb1'])
grad('far',['#93bbba','#c0d8cf','#f9ead0'])
grad('middle',['#628f97','#a7c8bf','#eff0da'])
grad('ridge',['#468080','#71aaa0','#d4e6d3'])
grad('pine',['#326866','#578d83','#93b6a3'])
grad('woods',['#1c494d','#30685e','#519082'])
grad('water',['#faeccc','#b4d5ca','#649d99'])
grad('shadow',['#58918d','#397b74'])
grad('a',['#1b4547','#285e55'])
svg+='<radialGradient id="light"><stop stop-color="#fff5c8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe9cd" stop-opacity="0"/></radialGradient></defs>'
svg+='<rect width="1080" height="216" fill="url(#sky)"/><ellipse cx="724" cy="94" rx="357" ry="156" fill="url(#light)"/><circle cx="724" cy="70" r="29" fill="#fffcdf"/>'
for(let i=0;i<62;i++) {
  let x=between(-10,1090),y=between(14,110)
  svg+='<ellipse cx="'+x+'" cy="'+y+'" rx="'+between(15,121)+'" ry="'+between(.2,2.1)+'" opacity="'+between(.05,.25)+'" fill="#fffef0"/>'
}
function height(points,x) {
  for(let i=1;i<points.length;i++) if(x<=points[i][0]){
    const [a,b]=points[i-1],[c,d]=points[i]
    return b+(d-b)*(x-a)/(c-a)
  }
  return points.at(-1)[1]
}
const noise=(x,amt)=>amt*(.38*Math.sin(x/19)+.21*Math.sin(x/8)+.14*Math.sin(x/4.9)+rand()*.27)
function tree(x,y,h,fill){
  let path='M'+n(x)+' '+n(y-h)
  for(let s of [-1,1]) {
    path+='M'+n(x)+' '+n(y-h)
    for(let j=1;j<13;j++) {
      const k=j/13
      path+='L'+n(x+s*h*(.02+k*.106)*between(.76,1.3))+' '+n(y-h*(1-k))
      path+='L'+n(x+s*h*k*.057)+' '+n(y-h*(1-k+.034))
    }
    path+='L'+n(x)+' '+n(y)+'Z'
  }
  svg+='<path d="'+path+'" fill="'+fill+'"/><path d="M'+n(x)+' '+n(y)+'v-'+n(h)+'" stroke="'+fill+'" stroke-width="'+n(h*.018)+'"/>'
}
function ridge(points,fill,amount=8,base=158,pines=0,ink) {
  let p='M-2 '+base
  for(let x=-2;x<=1082;x+=1) {
    const y=Math.min(base,height(points,x)+noise(x,amount))
    p+='L'+x+' '+n(y)
    if(pines && rand()<.4 && y<base-2) tree(x,y+3,between(.25,1.14)*pines,ink)
  }
  svg+='<path d="'+p+'L1082 '+base+'Z" fill="url(#'+fill+')"/>'
}
ridge([[0,65],[190,71],[248,62],[275,73],[349,31],[377,49],[413,36],[491,78],[522,68],[562,90],[629,74],[720,112],[790,74],[811,81],[861,51],[886,60],[960,35],[1080,69]],'far',13)
ridge([[0,54],[65,45],[174,84],[230,57],[313,97],[390,67],[431,76],[494,100],[557,90],[626,114],[710,125],[780,95],[814,103],[875,83],[991,41],[1045,64],[1080,57]],'middle',10)
ridge([[0,63],[133,85],[220,102],[282,87],[357,117],[437,107],[503,126],[613,131],[720,149],[787,137],[846,115],[934,86],[1001,98],[1080,60]],'ridge',7,159,5,'#7caba2')
ridge([[0,77],[70,93],[127,81],[203,109],[286,126],[362,123],[445,141],[566,150],[595,166],[766,160],[866,129],[924,128],[1010,99],[1080,96]],'pine',5,156,12,'#5d9489')
svg+='<path fill="url(#water)" d="M0 154H1080V216H0z"/>'
for(let i=0;i<390;i++) {
 let y=between(153,216),x=between(40,1080)
 if(i<100) x=724+between(-1,1)*(30+.71*(y-150))
 let color=i<100?'#fffbdb':rand()>.49?'#457c75':'#fff7e2'
 svg+='<ellipse cx="'+n(x)+'" cy="'+n(y)+'" rx="'+n(between(.5,i<100?17:32))+'" ry="'+n(between(.12,.94))+'" fill="'+color+'" opacity="'+between(.09,i<100?.85:.42)+'"/>'
}
ridge([[0,78],[53,90],[89,113],[167,118],[273,148],[396,172],[435,170],[490,181],[580,208],[759,214],[863,171],[933,160],[985,140],[1080,125]],'woods',3,171,18,'#326966')
ridge([[0,133],[80,149],[140,164],[305,193],[431,225],[836,232],[967,174],[1080,151]],'a',5,218,30,'#224f4b')
for(let i=0;i<36;i++) {
 let x=between(0,197)
 tree(x,193+Math.min(23,x*.32),between(56,159)-x*.39,'#163e40')
}
for(let i=0;i<18;i++){
 let x=between(951,1090)
 tree(x,219,between(30,116)-(1080-x)*.47,'#193f3f')
}
for (let [x,y,s] of [[494,47,1],[515,33,1.23],[540,42,.86],[555,29,.54],[462,39,.63],[589,21,.57]]) {
 svg+='<path d="M-7 -2Q-2 -2 0 1Q2 -2 7 -2Q3 -1 0 2Q-4 -1 -7 -2" transform="translate('+x+' '+y+') scale('+s+')" fill="#335753"/>'
}
svg+='<g transform="translate(617 179)"><path d="M-23 -3 Q0 1 20 -4L13 1H-17Z" fill="#305956"/><path d="M-9 -2L-7 -8L-4 -9L0 -3Z" fill="#244a45"/><circle cx="-6" cy="-10" r="1.8" fill="#244a45"/><path d="M-13 2L4 -8" stroke="#294944" stroke-width=".9"/><ellipse cy="3" rx="17" ry=".6" fill="#416b5d" opacity=".56"/></g></svg>'
const img=PNG.sync.read(new Resvg(svg).render().asPng())
for(let i=0;i<img.data.length;i+=4) {
 let grain=between(-3.1,3.1)
 for(let c=0;c<3;c++) img.data[i+c]=Math.max(0,Math.min(255,Math.round(img.data[i+c]+grain)))
}
writeFileSync('examples/山岚.png',PNG.sync.write(img))
