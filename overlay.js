(() => {
if (window.__smartdrop) return; window.__smartdrop = true;
const NS='http://www.w3.org/2000/svg';
let data=null, svg=null, off={x:0,y:0}, aligning=false, drag=null, seen='', timer;
const map=()=>[...document.querySelectorAll('canvas')].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
function view(h){
  const m=location.href.match(/@(-?[\d.]+),(-?[\d.]+),([\d.]+)([zm])/);
  if(!m) return null;
  const lat=+m[1];
  const z=m[4]==='z'?+m[3]:Math.log2(156543.03392*Math.cos(lat*Math.PI/180)*h/+m[3]);
  return {lat,lng:+m[2],z};
}
const world=(p,z)=>{const s=256*2**z, n=Math.sin(p.lat*Math.PI/180);
  return [(p.lng+180)/360*s,(0.5-Math.log((1+n)/(1-n))/(4*Math.PI))*s];};
function el(tag,attrs,text){const e=document.createElementNS(NS,tag);
  for(const k in attrs) e.setAttribute(k,attrs[k]); if(text) e.textContent=text; svg.appendChild(e);}
function draw(){
  svg?.remove(); svg=null;
  const c=map(); if(!data||!c) return false;
  const w=c.clientWidth,h=c.clientHeight,v=view(h); if(!v) return false;
  svg=document.createElementNS(NS,'svg');
  Object.assign(svg.style,{position:'absolute',left:0,top:0,width:w+'px',height:h+'px',pointerEvents:'none',overflow:'hidden'});
  const o=world(v,v.z);
  const at=p=>{const q=world(p,v.z);return [q[0]-o[0]+w/2+off.x,q[1]-o[1]+h/2+off.y];};
  for(const [pts,color] of [[data.main,'#1A73E8'],[data.friend,'#9334E6']]){
    const points=pts.map(p=>at(p).join()).join(' ');
    for(const [s,wd] of [['#fff',9],[color,5]]) el('polyline',{points,fill:'none',stroke:s,'stroke-width':wd,'stroke-linejoin':'round','stroke-linecap':'round'});
  }
  for(const [t,p,color] of data.marks){const [x,y]=at(p);
    el('circle',{cx:x,cy:y,r:11,fill:color,stroke:'#fff','stroke-width':2});
    el('text',{x,y:y+4,'text-anchor':'middle',fill:t==='P'?'#202124':'#fff',style:'font:700 12px sans-serif'},t);}
  const [x,y]=at(data.marks[2][1]);
  el('text',{x:x+16,y:y+18,fill:'#6b21a8',stroke:'#fff','stroke-width':4,style:'font:700 13px sans-serif;paint-order:stroke'},data.label);
  c.parentElement.appendChild(svg); return true;
}
function tick(){const k=location.href+innerWidth+'x'+innerHeight;
  if(data&&(k!==seen||(svg&&!svg.isConnected))){seen=k;draw();}}
const on=e=>e.target===map();
const handlers={
  pointerdown:e=>{if(!on(e)||!data)return;
    if(aligning){const c=map(),r=c.getBoundingClientRect();
      off={x:0,y:0};draw();const v=view(c.clientHeight);if(!v)return;
      const a=world(data.marks[0][1],v.z),o=world(v,v.z);
      off={x:e.clientX-r.left-(a[0]-o[0]+r.width/2),y:e.clientY-r.top-(a[1]-o[1]+r.height/2)};
      aligning=false;draw();return;}
    drag={x:e.clientX,y:e.clientY};},
  pointermove:e=>{if(drag&&svg) svg.style.transform=`translate(${e.clientX-drag.x}px,${e.clientY-drag.y}px)`;},
  pointerup:()=>{drag=null;},
  wheel:e=>{if(!on(e)||!svg)return; svg.style.display='none';clearTimeout(timer);timer=setTimeout(draw,1500);}
};
function stop(){data=null;svg?.remove();svg=null;}
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='smartdrop')return;
  for(const k in handlers) addEventListener(k,handlers[k],true);
  const loop=setInterval(tick,250);
  port.onMessage.addListener(m=>{
    if(m.type==='draw'){data=m.data;seen=location.href+innerWidth+'x'+innerHeight;port.postMessage({ok:draw()});}
    if(m.type==='align')aligning=true;
    if(m.type==='clear')stop();
  });
  port.onDisconnect.addListener(()=>{clearInterval(loop);for(const k in handlers)removeEventListener(k,handlers[k],true);stop();});
});
})();
