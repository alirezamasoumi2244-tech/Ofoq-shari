(function(){
'use strict';
if(window.OfoqLiveWorld)return;
const fa=n=>String(n).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function persianDate(){try{const p=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date());const o={};p.forEach(x=>o[x.type]=Number(x.value));return o;}catch(_){return null;}}
function eventText(){const p=persianDate();if(!p||!window.OfoqFeatures||!window.OfoqFeatures.getCalendarEvents)return '';try{const e=window.OfoqFeatures.getCalendarEvents(p.year,p.month,p.day);return (Array.isArray(e)?e:[]).map(x=>typeof x==='string'?x:(x.text||x.title||x.name||'')).filter(Boolean).join('، ');}catch(_){return '';}}
function weather(){try{const x=JSON.parse(localStorage.getItem('ofoq_feature_state_v1')||'{}');return x.weatherCache&&x.weatherCache.current||null;}catch(_){return null;}}
function modeForEvent(t){if(/شهادت|محرم|تاسوعا|عاشورا|اربعین|وفات|سوگواری/.test(t))return 'mourning';if(/ولادت|میلاد|عید|غدیر|شعبان|فطر|قربان/.test(t))return 'celebration';return 'normal';}
function weatherName(w){if(!w)return 'در انتظار آب‌وهوا';const c=Number(w.weather_code);if([71,73,75,77,85,86].includes(c))return 'برفی';if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c))return 'بارانی';if([45,48].includes(c))return 'مه‌آلود';if([1,2,3].includes(c))return 'نیمه‌ابری';return 'آسمان صاف';}
function weatherKind(w){if(!w)return 'clear';const c=Number(w.weather_code);if([71,73,75,77,85,86].includes(c))return 'snow';if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c))return 'rain';if([45,48].includes(c))return 'fog';if([1,2,3].includes(c))return 'cloud';return 'clear';}
function mount(opts){
 const host=document.getElementById('ofoqLiveWorld');if(!host)return;
 const canvas=host.querySelector('canvas'),ctx=canvas&&canvas.getContext('2d');if(!ctx)return;
 const info=host.querySelector('[data-world-info]'),badge=host.querySelector('[data-world-weather]');
 const c=opts&&opts.city||{}, prayer=opts&&opts.prayer||'';
 let angle=0,drag=null,raf=0,last=0,particles=[],people=[],tapPoint=null,disposed=false;
 const dpr=()=>Math.min(window.devicePixelRatio||1,1.5);
 function resize(){const r=canvas.getBoundingClientRect(),d=dpr();canvas.width=Math.max(1,Math.round(r.width*d));canvas.height=Math.max(1,Math.round(r.height*d));ctx.setTransform(d,0,0,d,0,0);seed();}
 function seed(){particles=Array.from({length:45},()=>({x:Math.random(),y:Math.random(),v:.15+Math.random()*.6,s:1+Math.random()*2}));people=Array.from({length:12},(_,i)=>({x:(i/12),z:Math.random(),v:.006+Math.random()*.008}));}
 function draw(ts){
  if(disposed)return;const r=canvas.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h){raf=requestAnimationFrame(draw);return;}
  const now=new Date(),hour=now.getHours()+now.getMinutes()/60,night=hour<5.5||hour>19.2,dusk=(hour>17&&hour<20)||(hour>4.5&&hour<6.5),weatherData=weather(),kind=weatherKind(weatherData),ev=eventText(),mode=modeForEvent(ev),t=ts/1000;
  const g=ctx;g.clearRect(0,0,w,h);
  const top=night?'#09162f':dusk?'#b96f59':'#69a8c6',bottom=night?'#253c62':dusk?'#f0b47b':'#d7e7dc';
  const sky=g.createLinearGradient(0,0,0,h*.78);sky.addColorStop(0,top);sky.addColorStop(1,bottom);g.fillStyle=sky;g.fillRect(0,0,w,h);
  const sunX=w*(.5+Math.cos((hour-12)/24*Math.PI*2)*.37),sunY=h*(.35-Math.sin((hour-6)/12*Math.PI)*.2);
  if(night){g.fillStyle='rgba(255,255,255,.75)';for(let i=0;i<32;i++){let x=(i*71%w),y=(i*37%Math.max(1,h*.55));g.globalAlpha=.25+.6*Math.abs(Math.sin(t+i));g.fillRect(x,y,1.2,1.2);}g.globalAlpha=1;g.fillStyle='#f4e9c4';g.beginPath();g.arc(w*.78,h*.18,Math.min(w,h)*.055,0,Math.PI*2);g.fill();g.fillStyle='#142744';g.beginPath();g.arc(w*.805,h*.155,Math.min(w,h)*.05,0,Math.PI*2);g.fill();}
  else{g.fillStyle=dusk?'#ffd59a':'#fff0b0';g.shadowColor='rgba(255,221,150,.7)';g.shadowBlur=22;g.beginPath();g.arc(sunX,sunY,Math.min(w,h)*.065,0,Math.PI*2);g.fill();g.shadowBlur=0;}
  // Distant hills and neighborhood
  g.fillStyle=night?'#172b3b':'#6f9787';g.beginPath();g.moveTo(0,h*.58);g.quadraticCurveTo(w*.18,h*.43,w*.35,h*.58);g.quadraticCurveTo(w*.65,h*.42,w,h*.57);g.lineTo(w,h);g.lineTo(0,h);g.fill();
  for(let i=0;i<9;i++){const x=i*w/8,hh=h*(.11+(i%3)*.035);g.fillStyle=night?'#203747':'#8b9c83';g.fillRect(x,h*.58-hh,w*.07,hh);g.fillStyle=night?'#f5c978':'#f9e6ad';for(let j=0;j<3;j++)if(night){g.globalAlpha=.3+.4*Math.abs(Math.sin(t+i+j));g.fillRect(x+w*.018+j*w*.012,h*.58-hh*.65,w*.009,h*.018);}g.globalAlpha=1;}
  // courtyard
  g.fillStyle=night?'#263b3b':'#b7a78a';g.beginPath();g.moveTo(w*.06,h*.69);g.lineTo(w*.94,h*.69);g.lineTo(w,h);g.lineTo(0,h);g.closePath();g.fill();
  g.strokeStyle=night?'rgba(255,221,166,.16)':'rgba(255,255,255,.35)';g.lineWidth=1;for(let i=0;i<7;i++){let y=h*(.73+i*.045);g.beginPath();g.moveTo(w*.04,y);g.lineTo(w*.96,y);g.stroke();}for(let i=-4;i<=4;i++){g.beginPath();g.moveTo(w*.5+i*w*.08,h*.69);g.lineTo(w*.5+i*w*.16,h);g.stroke();}
  // architecture perspective changes slightly with drag
  const shift=angle*w*.035,base=h*.73,cx=w*.5+shift,scale=Math.min(w/360,1.2);
  g.fillStyle=night?'#123d53':'#17637a';g.strokeStyle='#d8b66d';g.lineWidth=1.4;
  g.fillRect(cx-w*.23,base-h*.22,w*.46,h*.22);
  // central iwan
  g.fillStyle=night?'#0b3045':'#12516a';g.beginPath();g.moveTo(cx-w*.12,base);g.lineTo(cx-w*.12,base-h*.18);g.quadraticCurveTo(cx,base-h*.34,cx+w*.12,base-h*.18);g.lineTo(cx+w*.12,base);g.closePath();g.fill();g.stroke();
  // dome
  g.fillStyle=night?'#168a9b':'#168fa0';g.beginPath();g.moveTo(cx-w*.14,base-h*.19);g.quadraticCurveTo(cx-w*.13,base-h*.36,cx,base-h*.38);g.quadraticCurveTo(cx+w*.13,base-h*.36,cx+w*.14,base-h*.19);g.closePath();g.fill();g.strokeStyle='#e5c47d';g.stroke();
  g.fillStyle='#e4c47b';g.fillRect(cx-2,base-h*.42,4,h*.045);g.beginPath();g.arc(cx,base-h*.43,3,0,Math.PI*2);g.fill();
  // minarets
  for(const side of [-1,1]){const mx=cx+side*w*.205;g.fillStyle=night?'#15566d':'#1a7185';g.fillRect(mx-w*.022,base-h*.31,w*.044,h*.31);g.fillStyle='#d7b56c';g.fillRect(mx-w*.03,base-h*.32,w*.06,h*.025);g.beginPath();g.moveTo(mx-w*.025,base-h*.32);g.lineTo(mx,base-h*.39);g.lineTo(mx+w*.025,base-h*.32);g.fill();g.fillStyle='#e7c878';g.fillRect(mx-w*.006,base-h*.4,w*.012,h*.012);}
  // windows and lamps
  for(let row=0;row<2;row++)for(let i=0;i<5;i++){const x=cx-w*.19+i*w*.075,y=base-h*(.06+row*.09);g.fillStyle=night?'#ffd78a':'#d7c18d';g.globalAlpha=night?.9:.55;g.beginPath();g.arc(x,y,w*.012,Math.PI,0);g.lineTo(x+w*.012,y+h*.025);g.lineTo(x-w*.012,y+h*.025);g.fill();}g.globalAlpha=1;
  // celebration / mourning flags and festive lights
  if(mode!=='normal'){g.strokeStyle=mode==='mourning'?'#1b1b24':'#d7bd73';g.lineWidth=2;for(const side of [-1,1]){const x=cx+side*w*.31;g.beginPath();g.moveTo(x,base-h*.28);g.lineTo(x,base-h*.04);g.stroke();g.fillStyle=mode==='mourning'?'#171923':'#2d9a70';g.beginPath();g.moveTo(x,base-h*.27);g.lineTo(x+side*w*.09,base-h*.23);g.lineTo(x+side*w*.09,base-h*.17);g.lineTo(x,base-h*.19);g.fill();}if(mode==='celebration'){for(let i=0;i<16;i++){g.fillStyle=['#f5d67c','#4fd2a2','#f7f0d4'][i%3];g.globalAlpha=.65+.3*Math.sin(t*2+i);g.beginPath();g.arc(w*.12+i*w*.05,h*.48+Math.sin(i)*8,2.2,0,Math.PI*2);g.fill();}g.globalAlpha=1;}}
  // moving visitors
  const busy=/نماز|اذان/.test(prayer)||Math.abs(hour-12)<.25||Math.abs(hour-18)<.25;
  people.forEach((p,i)=>{p.x=(p.x+p.v*(busy?1.8:1))%1;const x=w*(.12+p.x*.76),y=h*(.78+p.z*.12);g.fillStyle=mode==='mourning'?'#20212a':night?'#263b43':'#394d48';g.beginPath();g.arc(x,y-h*.018,2.4,0,Math.PI*2);g.fill();g.fillRect(x-2,y-h*.018,4,h*.025);});
  // weather effects
  if(kind==='rain'||kind==='snow'){g.strokeStyle=kind==='rain'?'rgba(190,220,245,.55)':'rgba(255,255,255,.9)';g.fillStyle='rgba(255,255,255,.9)';g.lineWidth=1;particles.forEach(p=>{p.y+=p.v*(kind==='rain'?1.7:.5);p.x+=kind==='rain'?.015:-.002;if(p.y>1){p.y=0;p.x=Math.random();}const x=p.x*w,y=p.y*h*.78;if(kind==='rain'){g.beginPath();g.moveTo(x,y);g.lineTo(x-3,y+8);g.stroke();}else{g.beginPath();g.arc(x,y,p.s,0,Math.PI*2);g.fill();}});}
  if(kind==='fog'){const fog=g.createLinearGradient(0,h*.45,0,h*.9);fog.addColorStop(0,'rgba(220,230,225,0)');fog.addColorStop(.6,'rgba(220,230,225,.38)');fog.addColorStop(1,'rgba(220,230,225,.08)');g.fillStyle=fog;g.fillRect(0,h*.4,w,h*.55);}
  if(kind==='cloud'||kind==='rain'){g.fillStyle='rgba(225,235,235,.25)';for(let i=0;i<3;i++){let x=((t*8+i*w*.38)%(w+100))-50,y=h*(.15+i*.08);g.beginPath();g.arc(x,y,12,0,Math.PI*2);g.arc(x+14,y-5,16,0,Math.PI*2);g.arc(x+30,y,12,0,Math.PI*2);g.fill();}}
  if(tapPoint){g.strokeStyle='rgba(255,232,170,.9)';g.lineWidth=2;g.beginPath();g.arc(tapPoint.x,tapPoint.y,10+Math.sin(t*5)*4,0,Math.PI*2);g.stroke();}
  if(mode==='mourning'){g.fillStyle='rgba(8,10,18,.12)';g.fillRect(0,0,w,h);}
  if(ts-last>30000){last=ts;if(badge)badge.textContent=weatherName(weatherData);if(info)info.textContent=ev|| (mode==='mourning'?'فضای سوگواری':mode==='celebration'?'فضای جشن':'زندگی روزمره محله');}
  raf=requestAnimationFrame(draw);
 }
 function onDown(e){drag={x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture&&canvas.setPointerCapture(e.pointerId);}
 function onMove(e){if(!drag)return;const dx=e.clientX-drag.x;if(Math.abs(dx)>2)drag.moved=true;angle=Math.max(-1.3,Math.min(1.3,angle+dx/Math.max(120,canvas.clientWidth)*1.8));drag.x=e.clientX;drag.y=e.clientY;}
 function onUp(e){if(!drag)return;if(!drag.moved){const r=canvas.getBoundingClientRect();tapPoint={x:e.clientX-r.left,y:e.clientY-r.top};if(info)info.textContent='محیط مسجد ایرانی · برای چرخش، تصویر را بکشید؛ برای تعامل، لمس کنید.';}drag=null;}
 canvas.addEventListener('pointerdown',onDown);canvas.addEventListener('pointermove',onMove);canvas.addEventListener('pointerup',onUp);canvas.addEventListener('pointercancel',onUp);
 const onVis=()=>{if(document.hidden){cancelAnimationFrame(raf);}else{raf=requestAnimationFrame(draw);}};
 document.addEventListener('visibilitychange',onVis);window.addEventListener('resize',resize);resize();if(badge)badge.textContent=weatherName(weather());if(info)info.textContent=eventText()||'زندگی روزمره محله';raf=requestAnimationFrame(draw);
 host._ofoqDispose=()=>{disposed=true;cancelAnimationFrame(raf);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',onVis);};
}
function markup(){return '<section class="live-world card" id="ofoqLiveWorld"><div class="live-world-head"><div><b>دنیای زنده افق شرعی</b><small data-world-info>در حال آماده‌سازی محله…</small></div><span class="live-world-weather" data-world-weather>آب‌وهوا</span></div><canvas aria-label="محیط زنده مسجد ایرانی؛ برای چرخش بکشید و برای تعامل لمس کنید"></canvas><div class="live-world-foot"><span>برای چرخش، محیط را بکشید</span><span>لمس برای تعامل</span></div></section>';}
window.OfoqLiveWorld={html:markup,mount,mountHome:function(opts){const h=document.getElementById('ofoqLiveWorld');if(h&&h._ofoqDispose)h._ofoqDispose();mount(opts);}};
})();