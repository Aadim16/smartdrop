import {decode,measure,optimize} from './core.js';
import {routeStops,placeIn,typed} from './parse.js';
const $=id=>document.getElementById(id);
const xy=p=>p.lng.toFixed(6)+','+p.lat.toFixed(6), ll=p=>p.lat.toFixed(6)+','+p.lng.toFixed(6);
const km=m=>(m/1000).toFixed(1)+' km', mins=s=>Math.round(s/60)+' min';
const say=(t,c='')=>{$('status').textContent=t; $('status').className=c;};
let stops=null, last=0, busy=false, shown=[], port=null, portTab=null, overlay=null, summary='';
const ready=()=>{$('find').disabled=busy||!stops||!typed($('c').value);};
const near=(x,y)=>Math.hypot(x.lat-y.lat,x.lng-y.lng)<0.002;
const clear=()=>{$('result').replaceChildren(); overlay=null; try{port?.postMessage({type:'clear'});}catch{}};
const activeUrl=async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0]?.url;

const tabNow=async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0];
async function refresh() {
  if (busy) return;
  const found=routeStops(await activeUrl());
  const ours=found&&shown.length&&(near(found[0],shown[0])||shown.some(s=>near(found.at(-1),s)));
  if (found&&!ours&&JSON.stringify(found)!==JSON.stringify(stops)) {
    if (stops) say('Your route changed. Find the drop-off point again.');
    clear(); shown=[]; stops=found; summary='';
  }
  $('ab').textContent=stops?`A ${ll(stops[0])} to B ${ll(stops.at(-1))}. ${summary||'Distance and time appear after you search.'}`:'Open driving directions from A to B in Google Maps.';
  ready();
}
chrome.tabs.onUpdated.addListener(async(id,info)=>{
  await refresh();
  if (info.status==='complete'&&id===portTab&&overlay) show();
});
chrome.tabs.onActivated.addListener(refresh); refresh();
$('c').oninput=$('mode').onchange=()=>{clear(); say(''); ready();};
$('close').onclick=()=>window.close();
$('pick').onclick=async()=>{
  const p=placeIn(await activeUrl());
  if (!p) return say('Search for the place in Google Maps and open it first.','err');
  $('c').value=ll(p); clear(); say('Point C set.','ok'); ready();
};
async function show() {
  try {
    const tab=await tabNow();
    port?.disconnect();
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['overlay.js']});
    port=chrome.tabs.connect(tab.id,{name:'smartdrop'}); portTab=tab.id;
    port.onDisconnect.addListener(()=>{void chrome.runtime.lastError; port=null;});
    port.onMessage.addListener(m=>say(m.ok?'Friend route drawn. If they sit off the roads, click Align.':'Could not draw. Switch to the flat 2D map, pan once and retry.',m.ok?'ok':'err'));
    port.postMessage({type:'draw',data:overlay});
  } catch { say('Could not reach the map. Reload the Google Maps tab and retry.','err'); }
}
// The free server allows about one request per second.
async function osrm(profile,path) {
  await new Promise(r=>setTimeout(r,Math.max(0,last+1100-Date.now())));
  last=Date.now();
  const res=await fetch(`https://routing.openstreetmap.de/routed-${profile}/${path}`,{signal:AbortSignal.timeout(20000)});
  if (!res.ok) throw Error(res.status===429?'The free server is busy. Wait a minute and retry.':'The free server could not process this route.');
  return res.json();
}
async function drive(from,to,profile='car',via=[]) {
  const r=(await osrm(profile,`route/v1/driving/${[from,...via,to].map(xy).join(';')}?overview=full&geometries=polyline`)).routes?.[0];
  if (!r) throw Error('No driving route found.');
  return {distance:r.distance,duration:r.duration,points:decode(r.geometry)};
}
async function matrix(points,c,profile) {
  const j=await osrm(profile,`table/v1/driving/${[...points,c].map(xy).join(';')}?sources=${points.map((_,i)=>i).join(';')}`
    +`&destinations=${points.length}&annotations=distance,duration`
    +(profile==='car'?`&bearings=${points.map(p=>p.heading+',45').join(';')};`:''));
  return points.map((_,i)=>j.distances[i][0]==null?null:{distance:j.distances[i][0],duration:j.durations[i][0]});
}
function button(text,run) {
  const b=Object.assign(document.createElement('button'),{textContent:text});
  b.onclick=run; return b;
}
function block(color,title,text) {
  const d=document.createElement('div'); d.className='k'; d.style.setProperty('--c',color);
  d.append(Object.assign(document.createElement('b'),{textContent:title}),Object.assign(document.createElement('div'),{textContent:text}));
  return d;
}

$('find').onclick=async()=>{
  await refresh();
  const c=typed($('c').value);
  if (!stops) return say('Open A to B directions in Google Maps first.','err');
  if (!c) return say('Set point C as latitude, longitude.','err');
  const a=stops[0], b=stops.at(-1), mode=$('mode').value, profile=mode==='walking'?'foot':'car';
  clear(); busy=true; ready();
  try {
    say('Analysing your route…','busy');
    const route=await drive(a,b,'car',stops.slice(1,-1)), path=measure(route.points);
    say('Finding suitable drop-off points…','busy');
    const {ranked}=await optimize(path,ps=>matrix(ps,c,profile),{budget:300,onProgress:n=>say(`Comparing road distances… ${n} points`,'busy')});
    if (!ranked.length) throw Error('No road route from your journey to C. Try a point C nearer a road.');
    const p=ranked[0], friend=await drive(p,c,profile), f=p.along/path.at(-1).along;
    summary=`${km(route.distance)}, about ${mins(route.duration)} by car. Compare with Google's distance. If they differ, drag Google's blue line slightly along your road, then search again.`;
    overlay={main:[],friend:friend.points,label:`${km(friend.distance)}, ${mins(friend.duration)}`,
      marks:[['A',a,'#1A73E8'],['B',b,'#1A73E8'],['P',p,'#F9AB00'],['C',c,'#9334E6']]};
    const box=document.createElement('section');
    box.append(Object.assign(document.createElement('h2'),{textContent:'Your SmartDrop recommendation'}),
      block('#F9AB00','Drop-off point P',ll(p)),
      block('#1A73E8','My journey, A to B',`A to P ${km(route.distance*f)} (about ${mins(route.duration*f)}), P to B ${km(route.distance*(1-f))} (about ${mins(route.duration*(1-f))}). P is on this route, so no detour.`),
      block('#9334E6','Friend, P to C',`${km(friend.distance)}, about ${mins(friend.duration)}`),
      Object.assign(document.createElement('p'),{textContent:'Please verify that stopping at this location is safe and legally permitted.'}),
      button("Show friend's route on map",show),
      button('Align',()=>{if(!port) return say('Show the routes first.','err'); port.postMessage({type:'align'}); say('Click the exact position of point A on the map.');}),
      button('Copy coordinates',()=>navigator.clipboard.writeText(ll(p)).then(()=>say('Coordinates copied.','ok'),()=>say('Copy failed. Select the coordinates instead.','err'))),
      button('Recalculate',()=>$('find').click()));
    $('result').replaceChildren(box);
    shown=[p,c]; say('Best drop-off point found.','ok'); await refresh();
  } catch(e) {
    say(e.name==='TimeoutError'||e instanceof TypeError?'Could not reach the free server. Try again.':e.message,'err');
  } finally { busy=false; ready(); }
};