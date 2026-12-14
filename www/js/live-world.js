(function(){
'use strict';
if(window.OfoqLiveWorld)return;
function eventText(){try{const p=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()),o={};p.forEach(x=>o[x.type]=Number(x.value));const e=window.OfoqFeatures&&window.OfoqFeatures.getCalendarEvents?window.OfoqFeatures.getCalendarEvents(o.year,o.month,o.day):[];return(Array.isArray(e)?e:[]).map(x=>typeof x==='string'?x:(x.text||x.title||x.name||'')).filter(Boolean).join('، ');}catch(_){return'';}}
function weather(){try{const x=JSON.parse(localStorage.getItem('ofoq_feature_state_v1')||'{}');return x.weatherCache&&x.weatherCache.current||null;}catch(_){return null;}}
function kind(w){if(!w)return'clear';const c=Number(w.weather_code);if([71,73,75,77,85,86].includes(c))return'snow';if([95,96,99].includes(c))return'storm';if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(c))return'rain';if([45,48].includes(c))return'fog';if([1,2,3].includes(c))return'cloud';return'clear';}
function frame(k,t){const map={
clear:{d:[0,0],a:[4,3],s:[1,0],n:[2,0]},
cloud:{d:[3,0],a:[0,1],s:[0,1],n:[1,1]},
rain:{d:[2,1],a:[2,1],s:[3,1],n:[4,1]},
storm:{d:[1,3],a:[1,3],s:[2,3],n:[3,3]},
fog:{d:[0,2],a:[0,2],s:[1,2],n:[2,2]},
snow:{d:[3,2],a:[3,2],s:[4,2],n:[0,3]}
};return(map[k]||map.clear)[t]||[0,0];}
function apply(host){const d=new Date(),h=d.getHours()+d.getMinutes()/60;const t=(h>=4.5&&h<7)?'a':(h>=7&&h<16.5)?'d':(h>=16.5&&h<19.5)?'s':'n';const k=kind(weather()),f=frame(k,t);host.dataset.time=t;host.dataset.weather=k;host.style.setProperty('--frame-x',(f[0]*25)+'%');host.style.setProperty('--frame-y',(f[1]*100/3)+'%');const labels={clear:'صاف',cloud:'ابری',rain:'بارانی',snow:'برفی',fog:'مه‌آلود'};const badge=host.querySelector('[data-world-weather]'),info=host.querySelector('[data-world-info]');if(badge)badge.textContent=labels[k]+' · '+({a:'سپیده‌دم',d:'روز',s:'غروب',n:'شب'}[t]);if(info)info.textContent=eventText()||'نمای مسجد هماهنگ با ساعت و وضعیت آب‌وهوا';}
function mount(){const host=document.getElementById('ofoqLiveWorld');if(!host)return;let timer=0,disposed=false;function update(){if(disposed)return;apply(host);timer=setTimeout(update,30000);}update();host._ofoqDispose=()=>{disposed=true;clearTimeout(timer);};}
function markup(){return '<section class="live-world card" id="ofoqLiveWorld"><div class="live-world-head"><div><b>نمای زنده مسجد و محله</b><small data-world-info>در حال آماده‌سازی نمای زنده…</small></div><span class="live-world-weather" data-world-weather>آب‌وهوا</span></div><div class="live-world-scene" role="img" aria-label="نمای واقع‌گرایانه مسجد با ۲۰ حالت مختلف ساعت و آب‌وهوا"></div></section>';}
window.OfoqLiveWorld={html:markup,mount,mountHome:function(){const h=document.getElementById('ofoqLiveWorld');if(h&&h._ofoqDispose)h._ofoqDispose();mount();}};
})();