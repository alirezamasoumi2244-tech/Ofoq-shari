(function(){
'use strict';
if(window.OfoqLiveWorld)return;
const PHOTO='https://upload.wikimedia.org/wikipedia/commons/thumb/f/f0/Jamkaran_Mosque-3855.jpg/1280px-Jamkaran_Mosque-3855.jpg';
function eventText(){try{const p=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()),o={};p.forEach(x=>o[x.type]=Number(x.value));const e=window.OfoqFeatures&&window.OfoqFeatures.getCalendarEvents?window.OfoqFeatures.getCalendarEvents(o.year,o.month,o.day):[];return(Array.isArray(e)?e:[]).map(x=>typeof x==='string'?x:(x.text||x.title||x.name||'')).filter(Boolean).join('، ');}catch(_){return'';}}
function weather(){try{const x=JSON.parse(localStorage.getItem('ofoq_feature_state_v1')||'{}');return x.weatherCache&&x.weatherCache.current||null;}catch(_){return null;}}
function kind(w){if(!w)return'clear';const c=Number(w.weather_code);if([71,73,75,77,85,86].includes(c))return'snow';if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c))return'rain';if([45,48].includes(c))return'fog';if([1,2,3].includes(c))return'cloud';return'clear';}
function solar(root){const d=new Date(),t=d.getHours()+d.getMinutes()/60,day=Math.max(0,Math.min(1,(t-6)/12));root.style.setProperty('--sun-x',(7+day*86).toFixed(1)+'%');root.style.setProperty('--sun-y',(67-Math.sin(day*Math.PI)*49).toFixed(1)+'%');root.dataset.time=(t<5.5||t>=19.5)?'night':((t<7||t>=17.5)?'golden':'day');}
function mount(){
 const host=document.getElementById('ofoqLiveWorld');if(!host)return;
 const info=host.querySelector('[data-world-info]'),badge=host.querySelector('[data-world-weather]');let timer=0,disposed=false;
 function update(){if(disposed)return;const w=weather(),k=kind(w);solar(host);host.dataset.weather=k;if(badge)badge.textContent=({clear:'صاف',cloud:'نیمه‌ابری',rain:'بارانی',snow:'برفی',fog:'مه‌آلود'})[k];if(info)info.textContent=eventText()||'مسجد مقدس جمکران؛ نمای زنده و پویا';timer=setTimeout(update,30000);}
 update();host._ofoqDispose=()=>{disposed=true;clearTimeout(timer);};
}
function markup(){return '<section class="live-world card" id="ofoqLiveWorld"><div class="live-world-head"><div><b>نمای زنده مسجد و محله</b><small data-world-info>در حال بارگذاری تصویر…</small></div><span class="live-world-weather" data-world-weather>آب‌وهوا</span></div><div class="live-world-scene" role="img" aria-label="نمای عکاسی‌شده از مسجد مقدس جمکران"><div class="world-atmosphere"></div><div class="world-sun"></div><div class="world-clouds"></div><div class="world-rain" aria-hidden="true"></div><div class="world-credit">عکس: Fabien Dany · CC BY-SA 2.5</div></div></section>';}
window.OfoqLiveWorld={html:markup,mount,mountHome:function(){const h=document.getElementById('ofoqLiveWorld');if(h&&h._ofoqDispose)h._ofoqDispose();mount();}};
})();