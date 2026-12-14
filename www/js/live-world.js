(function(){
'use strict';
if(window.OfoqLiveWorld)return;
const fa=n=>String(n).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
function persianDate(){try{const p=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()),o={};p.forEach(x=>o[x.type]=Number(x.value));return o;}catch(_){return null;}}
function eventText(){const p=persianDate();if(!p||!window.OfoqFeatures||!window.OfoqFeatures.getCalendarEvents)return '';try{const e=window.OfoqFeatures.getCalendarEvents(p.year,p.month,p.day);return (Array.isArray(e)?e:[]).map(x=>typeof x==='string'?x:(x.text||x.title||x.name||'')).filter(Boolean).join('، ');}catch(_){return '';}}
function weather(){try{const x=JSON.parse(localStorage.getItem('ofoq_feature_state_v1')||'{}');return x.weatherCache&&x.weatherCache.current||null;}catch(_){return null;}}
function weatherKind(w){if(!w)return 'clear';const c=Number(w.weather_code);if([71,73,75,77,85,86].includes(c))return 'snow';if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c))return 'rain';if([45,48].includes(c))return 'fog';if([1,2,3].includes(c))return 'cloud';return 'clear';}
function weatherName(w){return ({clear:'صاف',cloud:'نیمه‌ابری',rain:'بارانی',snow:'برفی',fog:'مه‌آلود'})[weatherKind(w)];}
function modeForEvent(t){if(/شهادت|محرم|تاسوعا|عاشورا|اربعین|وفات|سوگواری/.test(t))return 'mourning';if(/ولادت|میلاد|عید|غدیر|شعبان|فطر|قربان/.test(t))return 'celebration';return 'normal';}
function mount(){
 const host=document.getElementById('ofoqLiveWorld');if(!host)return;
 const canvas=host.querySelector('canvas'),g=canvas&&canvas.getContext('2d',{alpha:false});if(!g)return;
 const info=host.querySelector('[data-world-info]'),badge=host.querySelector('[data-world-weather]');
 let raf=0,disposed=false,lastInfo=0,particles=[],birds=[];
 const dpr=()=>Math.min(window.devicePixelRatio||1,2);
 function resize(){const r=canvas.getBoundingClientRect(),d=dpr();canvas.width=Math.max(1,Math.round(r.width*d));canvas.height=Math.max(1,Math.round(r.height*d));g.setTransform(d,0,0,d,0,0);particles=Array.from({length:75},()=>({x:Math.random(),y:Math.random(),v:.18+Math.random()*.8,s:.7+Math.random()*1.7}));birds=Array.from({length:4},(_,i)=>({x:i*.27,y:.18+Math.random()*.12,v:.012+Math.random()*.012}));}
 function path(points,fill,stroke){g.beginPath();points.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.stroke();}}
 function arch(x,y,w,h,color){g.fillStyle=color;g.beginPath();g.moveTo(x,y+h);g.lineTo(x,y+h*.38);g.quadraticCurveTo(x+w*.5,y-h*.2,x+w,y+h*.38);g.lineTo(x+w,y+h);g.closePath();g.fill();}
 function draw(ts){
  if(disposed)return;const r=canvas.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h){raf=requestAnimationFrame(draw);return;}
  const now=new Date(),hour=now.getHours()+now.getMinutes()/60,night=hour<5.4||hour>19.25,dawn=hour>=4.5&&hour<7.2,dusk=hour>=17&&hour<20.1,weatherData=weather(),kind=weatherKind(weatherData),ev=eventText(),mode=modeForEvent(ev),t=ts/1000;
  const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,night?'#07152e':dawn?'#5f718e':dusk?'#b66c62':'#4b91b5');sky.addColorStop(.58,night?'#253e62':dawn?'#e9a77e':dusk?'#f0b783':'#c6e1df');sky.addColorStop(1,night?'#59627a':'#f4dfbf');g.fillStyle=sky;g.fillRect(0,0,w,h);
  // Atmospheric glow and sun/moon
  const sx=w*(.5+Math.cos((hour-12)/24*Math.PI*2)*.37),sy=h*(.34-Math.sin((hour-6)/12*Math.PI)*.16),orb=Math.min(w,h)*.075;
  if(night){g.fillStyle='rgba(255,255,255,.75)';for(let i=0;i<58;i++){const x=(i*83%w),y=(i*43%Math.max(1,h*.53));g.globalAlpha=.25+.55*Math.abs(Math.sin(t*.35+i));g.fillRect(x,y,1.1,1.1);}g.globalAlpha=1;g.shadowColor='#e9edff';g.shadowBlur=24;g.fillStyle='#f4e8c8';g.beginPath();g.arc(w*.79,h*.17,orb*.68,0,Math.PI*2);g.fill();g.shadowBlur=0;g.fillStyle='#1a3151';g.beginPath();g.arc(w*.82,h*.145,orb*.63,0,Math.PI*2);g.fill();}
  else{const glow=g.createRadialGradient(sx,sy,orb*.2,sx,sy,orb*2.6);glow.addColorStop(0,'rgba(255,244,196,.62)');glow.addColorStop(1,'rgba(255,226,170,0)');g.fillStyle=glow;g.fillRect(sx-orb*3,sy-orb*3,orb*6,orb*6);g.fillStyle=dawn||dusk?'#ffe0ae':'#fff2c1';g.beginPath();g.arc(sx,sy,orb*.65,0,Math.PI*2);g.fill();}
  // distant mountain layers
  path([[0,h*.59],[w*.12,h*.48],[w*.23,h*.56],[w*.39,h*.44],[w*.56,h*.57],[w*.73,h*.46],[w*.9,h*.55],[w,h*.49],[w,h],[0,h]],night?'#20374c':'#78958b');
  path([[0,h*.65],[w*.2,h*.55],[w*.37,h*.62],[w*.59,h*.52],[w*.8,h*.62],[w,h*.54],[w,h],[0,h]],night?'#172f3d':'#648575');
  // skyline with depth and warm windows
  for(let i=0;i<13;i++){const x=i*w/12,bw=w*(.045+(i%3)*.012),bh=h*(.12+(i*7%5)*.025),y=h*.66-bh;g.fillStyle=night?'#152c3b':'#9b9b7e';g.fillRect(x,y,bw,bh);g.fillStyle=night?'#ffd58a':'rgba(255,245,210,.45)';if(night)for(let k=0;k<3;k++)for(let q=0;q<2;q++)g.fillRect(x+bw*(.2+q*.35),y+bh*(.2+k*.22),2,3);}
  // courtyard perspective tiles
  path([[0,h*.72],[w,h*.72],[w,h],[0,h]],night?'#263b43':'#b6a58b');
  const floor=g.createLinearGradient(0,h*.7,0,h);floor.addColorStop(0,'rgba(255,235,190,.12)');floor.addColorStop(1,night?'rgba(5,15,25,.45)':'rgba(92,65,42,.2)');g.fillStyle=floor;g.fillRect(0,h*.7,w,h*.3);
  g.strokeStyle=night?'rgba(241,209,150,.2)':'rgba(255,255,255,.38)';g.lineWidth=1;for(let i=0;i<8;i++){const y=h*(.74+i*.038);g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}for(let i=-5;i<=5;i++){g.beginPath();g.moveTo(w*.5+i*w*.045,h*.7);g.lineTo(w*.5+i*w*.15,h);g.stroke();}
  // mosque facade, layered portico and shadow
  const cx=w*.5,base=h*.76,mw=w*.57,mh=h*.32,left=cx-mw/2;
  g.fillStyle='rgba(0,0,0,.18)';g.beginPath();g.ellipse(cx,base+3,mw*.64,h*.045,0,0,Math.PI*2);g.fill();
  g.fillStyle=night?'#0d3549':'#176078';g.fillRect(left,base-mh*.68,mw,mh*.68);
  g.fillStyle=night?'#12475a':'#26798a';g.fillRect(left+w*.025,base-mh*.64,mw-w*.05,mh*.61);
  // tiled facade panels
  for(let i=0;i<9;i++){const x=left+w*(.035+i*.058);g.fillStyle=i%2?'rgba(219,194,135,.13)':'rgba(255,255,255,.07)';g.fillRect(x,base-mh*.61,w*.043,mh*.57);}
  // central iwan and deep shadow
  arch(cx-mw*.19,base-mh*.67,mw*.38,mh*.68,night?'#092b40':'#10465d');
  arch(cx-mw*.145,base-mh*.61,mw*.29,mh*.62,night?'#061f32':'#0b3c52');
  // ornate arch border
  g.strokeStyle='#d9bd7c';g.lineWidth=2;g.beginPath();g.moveTo(cx-mw*.19,base);g.lineTo(cx-mw*.19,base-mh*.42);g.quadraticCurveTo(cx,base-mh*.94,cx+mw*.19,base-mh*.42);g.lineTo(cx+mw*.19,base);g.stroke();
  // door and illuminated interior
  const door=g.createLinearGradient(cx,base-mh*.5,cx,base);door.addColorStop(0,'#0b1e31');door.addColorStop(1,night?'#b58c55':'#31596a');arch(cx-mw*.105,base-mh*.48,mw*.21,mh*.49,door);
  g.fillStyle='rgba(255,220,148,.35)';g.beginPath();g.ellipse(cx,base-mh*.15,mw*.07,mh*.08,0,0,Math.PI*2);g.fill();
  // side arcades
  for(let side=0;side<2;side++){const sx0=side?cx+mw*.23:cx-mw*.43;for(let j=0;j<3;j++){const x=sx0+j*mw*.07;arch(x,base-mh*.44,mw*.065,mh*.44,night?'#0d4053':'#155b70');g.strokeStyle='rgba(231,201,140,.72)';g.lineWidth=1;g.beginPath();g.moveTo(x,base);g.lineTo(x,base-mh*.27);g.quadraticCurveTo(x+mw*.032,base-mh*.62,x+mw*.065,base-mh*.27);g.lineTo(x+mw*.065,base);g.stroke();}}
  // dome with gradients, ribs and finial
  const domeY=base-mh*.68,domeW=mw*.48,domeH=h*.24,dom=g.createLinearGradient(cx-domeW/2,domeY-domeH,cx+domeW/2,domeY);dom.addColorStop(0,'#0c6879');dom.addColorStop(.5,'#29a4a5');dom.addColorStop(1,'#0b536b');
  g.fillStyle=dom;g.beginPath();g.moveTo(cx-domeW/2,domeY);g.bezierCurveTo(cx-domeW*.53,domeY-domeH*.72,cx-domeW*.19,domeY-domeH,cx,domeY-domeH);g.bezierCurveTo(cx+domeW*.19,domeY-domeH,cx+domeW*.53,domeY-domeH*.72,cx+domeW/2,domeY);g.closePath();g.fill();g.strokeStyle='#e3c782';g.lineWidth=2;g.stroke();
  g.strokeStyle='rgba(229,222,184,.38)';g.lineWidth=1;for(let i=-3;i<=3;i++){g.beginPath();g.moveTo(cx+i*domeW*.055,domeY-2);g.quadraticCurveTo(cx+i*domeW*.08,domeY-domeH*.6,cx+i*domeW*.03,domeY-domeH*.92);g.stroke();}
  g.fillStyle='#e6c77d';g.fillRect(cx-2,domeY-domeH*.99,4,h*.045);g.beginPath();g.arc(cx,domeY-domeH,3,0,Math.PI*2);g.fill();
  // minarets with balconies
  for(const side of [-1,1]){const mx=cx+side*mw*.43,top=base-mh*1.03;g.fillStyle=night?'#0e5268':'#1b7184';g.fillRect(mx-w*.018,top+h*.06,w*.036,base-(top+h*.06));g.fillStyle='#d9bc78';g.fillRect(mx-w*.028,top+h*.055,w*.056,h*.014);g.fillRect(mx-w*.025,top+h*.19,w*.05,h*.012);g.fillStyle=night?'#155c70':'#277e8e';g.beginPath();g.moveTo(mx-w*.026,top+h*.06);g.lineTo(mx,top);g.lineTo(mx+w*.026,top+h*.06);g.fill();g.fillStyle='#e7ca83';g.fillRect(mx-1,top-h*.02,2,h*.025);g.fillRect(mx-3,top+h*.07,6,2);}
  // warm lanterns and garden palms
  for(let i=0;i<7;i++){const x=w*(.08+i*.14),y=h*(.69+(i%2)*.025);g.strokeStyle='#3d4b40';g.lineWidth=2;g.beginPath();g.moveTo(x,y+h*.1);g.lineTo(x,y);g.stroke();g.shadowColor='#ffd58b';g.shadowBlur=night?13:5;g.fillStyle=night?'#ffd58b':'#f7dba4';g.beginPath();g.arc(x,y,3.2,0,Math.PI*2);g.fill();g.shadowBlur=0;}
  // ceremonial flags for calendar occasions
  if(mode!=='normal'){for(const side of [-1,1]){const x=cx+side*w*.34,y=base-mh*.62;g.strokeStyle='#d9bd7c';g.lineWidth=2;g.beginPath();g.moveTo(x,y-h*.22);g.lineTo(x,y+h*.05);g.stroke();g.fillStyle=mode==='mourning'?'#171923':'#258d65';g.beginPath();g.moveTo(x,y-h*.21);g.quadraticCurveTo(x+side*w*.045,y-h*.18+Math.sin(t*2)*2,x+side*w*.09,y-h*.16);g.lineTo(x+side*w*.09,y-h*.08);g.lineTo(x,y-h*.11);g.fill();}if(mode==='celebration'){for(let i=0;i<24;i++){g.fillStyle=['#ffe29b','#42d5a2','#f4f0db'][i%3];g.globalAlpha=.45+.45*Math.sin(t*2+i);g.beginPath();g.arc(w*.07+i*w*.037,h*.43+Math.sin(i*.8)*7,2,0,Math.PI*2);g.fill();}g.globalAlpha=1;}}
  // silhouettes of people in courtyard
  for(let i=0;i<15;i++){const x=w*(.1+((i*.173+t*.008*(i%2?1:-1))%1)*.8),y=h*(.83+(i%4)*.018),s=.55+(i%3)*.18;g.fillStyle=mode==='mourning'?'#20212a':night?'#182b35':'#40554d';g.beginPath();g.arc(x,y-h*.022*s,2.4*s,0,Math.PI*2);g.fill();g.fillRect(x-2*s,y-h*.02*s,4*s,h*.035*s);}
  // birds in distant sky
  if(!night&&kind!=='rain'){g.strokeStyle='rgba(35,55,57,.6)';g.lineWidth=1.2;birds.forEach(b=>{b.x=(b.x+b.v*.016)%1;const x=b.x*w,y=b.y*h+Math.sin(t*1.5+b.x*8)*3;g.beginPath();g.moveTo(x-5,y);g.quadraticCurveTo(x,y-4,x+5,y);g.stroke();});}
  // weather particles and atmosphere
  if(kind==='rain'||kind==='snow'){g.strokeStyle=kind==='rain'?'rgba(194,221,244,.58)':'rgba(255,255,255,.9)';g.fillStyle='rgba(255,255,255,.92)';g.lineWidth=1;particles.forEach(p=>{p.y+=p.v*(kind==='rain'?1.55:.42);p.x+=kind==='rain'?.008:-.001;if(p.y>1){p.y=0;p.x=Math.random();}const x=p.x*w,y=p.y*h*.8;if(kind==='rain'){g.beginPath();g.moveTo(x,y);g.lineTo(x-3,y+9);g.stroke();}else{g.beginPath();g.arc(x,y,p.s,0,Math.PI*2);g.fill();}});}
  if(kind==='fog'){const f=g.createLinearGradient(0,h*.4,0,h*.9);f.addColorStop(0,'rgba(220,232,231,0)');f.addColorStop(.6,'rgba(220,232,231,.42)');f.addColorStop(1,'rgba(220,232,231,.1)');g.fillStyle=f;g.fillRect(0,h*.38,w,h*.58);}
  if(kind==='cloud'||kind==='rain'){g.fillStyle='rgba(231,240,239,.32)';for(let i=0;i<3;i++){const x=((t*5+i*w*.4)%(w+100))-50,y=h*(.13+i*.09);g.beginPath();g.arc(x,y,13,0,Math.PI*2);g.arc(x+15,y-6,17,0,Math.PI*2);g.arc(x+31,y,13,0,Math.PI*2);g.fill();}}
  if(mode==='mourning'){g.fillStyle='rgba(5,8,16,.16)';g.fillRect(0,0,w,h);}
  if(ts-lastInfo>10000){lastInfo=ts;if(badge)badge.textContent=weatherName(weatherData);if(info)info.textContent=ev|| (mode==='mourning'?'فضای سوگواری':mode==='celebration'?'فضای جشن':'نمای زنده حرم و محله');}
  raf=requestAnimationFrame(draw);
 }
 const onVis=()=>{if(document.hidden)cancelAnimationFrame(raf);else raf=requestAnimationFrame(draw);};
 document.addEventListener('visibilitychange',onVis);window.addEventListener('resize',resize);resize();if(badge)badge.textContent=weatherName(weather());if(info)info.textContent=eventText()||'نمای زنده حرم و محله';raf=requestAnimationFrame(draw);
 host._ofoqDispose=()=>{disposed=true;cancelAnimationFrame(raf);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',onVis);};
}
function markup(){return '<section class="live-world card" id="ofoqLiveWorld"><div class="live-world-head"><div><b>نمای زنده مسجد و محله</b><small data-world-info>در حال آماده‌سازی تصویر…</small></div><span class="live-world-weather" data-world-weather>آب‌وهوا</span></div><canvas aria-label="نمای پویای مسجد ایرانی"></canvas></section>';}
window.OfoqLiveWorld={html:markup,mount,mountHome:function(){const h=document.getElementById('ofoqLiveWorld');if(h&&h._ofoqDispose)h._ofoqDispose();mount();}};
})();