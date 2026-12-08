(function () {
  'use strict';
  const API = 'https://api.alquran.cloud/v1';
  const STORE = 'ofoq_feature_state_v1';
  const state = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (_) { return {}; } })();
  let currentSurah = 1, currentVerses = [], audio = null, audioList = [], audioIndex = 0;
  const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (_) {} };
  const card = (x) => '<section class="card feature-card">' + x + '</section>';
  const head = (title) => '<header class="top"><button class="back" onclick="goBack(\'tools\')">‹ بازگشت</button><h1>' + title + '</h1></header>';
  const request = async (url, timeout=10000) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    try { const r = await fetch(url, {signal:ctl.signal, cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
    finally { clearTimeout(timer); }
  };
  function weatherText(code) {
    if(code===0) return 'آسمان صاف';
    if([1,2,3].includes(code)) return 'کمی تا نیمه‌ابری';
    if([45,48].includes(code)) return 'مه‌آلود';
    if([51,53,55,56,57].includes(code)) return 'نم‌نم باران';
    if([61,63,65,66,67,80,81,82].includes(code)) return 'بارانی';
    if([71,73,75,77,85,86].includes(code)) return 'برفی';
    if([95,96,99].includes(code)) return 'رعدوبرق';
    return 'وضعیت نامشخص';
  }
  function weatherCard(city) {
    const id='ofoq-weather-home';
    setTimeout(() => loadWeather(city, id), 0);
    return '<button type="button" class="card weather-card weather-open" id="'+id+'" onclick="go(\'weather\')" aria-label="مشاهده جزئیات آب‌وهوا"><span class="hint">آب‌وهوای '+esc(city.name)+'</span><b>در حال دریافت اطلاعات هواشناسی…</b><small>برای پیش‌بینی کامل لمس کنید ←</small></button>';
  }
  async function loadWeather(city, id) {
    const el=document.getElementById(id); if(!el) return;
    if(!city || !Number.isFinite(Number(city.lat)) || !Number.isFinite(Number(city.lng))) { el.innerHTML='<span class="hint">برای نمایش آب‌وهوا، شهر دارای مختصات انتخاب کنید.</span>'; return; }
    try {
      const q=new URLSearchParams({latitude:city.lat,longitude:city.lng,current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',timezone:'auto'});
      const cache=state.weatherCache;
      if(cache&&cache.city===city.id&&Date.now()-cache.savedAt<30*60*1000){showWeather(el,city,cache.current);return;}
      const data=await request('https://api.open-meteo.com/v1/forecast?'+q.toString());
      if(!el.isConnected) return;
      const c=data.current;
      state.weatherCache={city:city.id,savedAt:Date.now(),current:c};save();
      showWeather(el,city,c);
    } catch (_) { if(el.isConnected) el.innerHTML='<span class="hint">اطلاعات آب‌وهوا فعلاً در دسترس نیست.</span>'; }
  }
  function showWeather(el,city,c){el.innerHTML='<div><span class="hint">'+esc(city.name)+'</span><b class="weather-temp">'+fa(Math.round(c.temperature_2m))+'°</b></div><div><b>'+weatherText(c.weather_code)+'</b><small>حسّی '+fa(Math.round(c.apparent_temperature))+'° · رطوبت '+fa(c.relative_humidity_2m)+'٪ · باد '+fa(Math.round(c.wind_speed_10m))+' کیلومتر/ساعت</small></div>'; try { if(window.Native&&Native.weatherUpdate) Native.weatherUpdate(city.name,Number(city.lat),Number(city.lng),Number(c.temperature_2m),Number(c.weather_code)); } catch(_) {} }
  async function renderQuran(app) {
    app.innerHTML=head('قرآن کریم')+card('<p class="hint">متن عربی و ترجمه فارسی از سرویس آنلاین دریافت می‌شود. آخرین سوره و آیه مطالعه‌شده روی همین دستگاه ذخیره می‌شود.</p><div class="form"><label>جست‌وجو در متن سوره بارگذاری‌شده<input id="quranSearch" placeholder="عبارت عربی یا فارسی"></label><label>انتخاب سوره<select id="quranSurah"><option>در حال دریافت فهرست سوره‌ها…</option></select></label><label>انتخاب قاری<select id="quranReciter"><option value="ar.alafasy">مشاری العفاسی</option><option value="ar.abdurrahmaansudais">عبدالرحمن السدیس</option><option value="ar.husary">محمود خلیل الحصری</option><option value="ar.minshawi">محمد صدیق منشاوی</option><option value="ar.mahermuaiqly">ماهر المعیقلی</option></select></label></div><div id="quranProgress" class="hint"></div><div id="quranVerses"></div><div class="quick"><button class="btn alt" id="quranResume">ادامه مطالعه</button><button class="btn alt" id="quranPlay">پخش صوت سوره</button><button class="btn alt" id="quranDownload">ذخیره آفلاین سوره</button><button class="btn alt" id="quranStop">توقف</button></div><div id="quranMsg" class="hint"></div>');
    try {
      const data=await request(API+'/surah');
      const sel=document.getElementById('quranSurah'); if(!sel) return;
      sel.innerHTML=data.data.map(x=>'<option value="'+x.number+'">'+fa(x.number)+'. '+esc(x.name)+' — '+esc(x.englishName)+'</option>').join('');
      sel.value=String(state.surah||1); currentSurah=Number(sel.value); await loadSurah(currentSurah);
    } catch (_) { const m=document.getElementById('quranMsg'); if(m)m.textContent='دریافت فهرست قرآن ممکن نشد. اتصال اینترنت را بررسی کنید.'; }
  }
  async function loadSurah(n) {
    currentSurah=n;
    const host=document.getElementById('quranVerses'); if(host) host.innerHTML='<p class="hint">در حال دریافت آیات…</p>';
    try {
      const data=await request(API+'/surah/'+n+'/editions/quran-uthmani,fa.makarem',15000);
      const arabic=data.data[0].ayahs, persian=data.data[1].ayahs;
      currentVerses=arabic.map((a,i)=>({number:a.numberInSurah,ar:a.text,fa:persian[i]&&persian[i].text||''}));
      const last=state.surah===n?Number(state.ayah||1):1;
      renderVerses(last);
      const sel=document.getElementById('quranSurah'); if(sel)sel.value=String(n);
    } catch (_) { if(host)host.innerHTML='<p class="hint">متن این سوره دریافت نشد. بعداً دوباره تلاش کنید.</p>'; }
  }
  function renderVerses(focus) {
    const host=document.getElementById('quranVerses'); if(!host)return;
    const q=(document.getElementById('quranSearch')||{}).value||'';
    const filtered=currentVerses.filter(v=>!q || (v.ar+' '+v.fa).includes(q));
    host.innerHTML=filtered.map(v=>'<article class="quran-ayah" id="ayah-'+v.number+'"><button class="quran-save" data-ayah="'+v.number+'">آیه '+fa(v.number)+' · ذخیره موقعیت</button><p class="quran-ar">'+esc(v.ar)+'</p><p class="quran-fa">'+esc(v.fa)+'</p></article>').join('') || '<p class="hint">موردی پیدا نشد.</p>';
    const msg=document.getElementById('quranProgress'); if(msg)msg.textContent='آخرین موقعیت: سوره '+fa(currentSurah)+'، آیه '+fa(state.ayah||1);
    if(focus) setTimeout(()=>{const el=document.getElementById('ayah-'+focus);if(el)el.scrollIntoView({block:'start'});},100);
    if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{const visible=entries.filter(x=>x.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(visible){const n=Number(visible.target.dataset.ayah);if(n&& (state.surah!==currentSurah||state.ayah!==n)){state.surah=currentSurah;state.ayah=n;save();const p=document.getElementById('quranProgress');if(p)p.textContent='آخرین موقعیت: سوره '+fa(currentSurah)+'، آیه '+fa(n);}}},{threshold:[0.6]});host.querySelectorAll('.quran-ayah').forEach(el=>{el.dataset.ayah=el.id.split('-')[1];observer.observe(el);});}
  }
  let audioDbPromise = null, activeObjectUrls = [];
  function audioDb() {
    if(audioDbPromise)return audioDbPromise;
    audioDbPromise=new Promise((resolve,reject)=>{
      if(!('indexedDB' in window)){reject(new Error('ذخیره‌سازی آفلاین پشتیبانی نمی‌شود'));return;}
      const req=indexedDB.open('OfoqQuranAudio',1);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('audio'))db.createObjectStore('audio',{keyPath:'id'});};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('db'));
    });
    return audioDbPromise;
  }
  async function audioGet(id){const db=await audioDb();return new Promise((resolve,reject)=>{const r=db.transaction('audio','readonly').objectStore('audio').get(id);r.onsuccess=()=>resolve(r.result&&r.result.blob||null);r.onerror=()=>reject(r.error);});}
  async function audioPut(id,blob){const db=await audioDb();return new Promise((resolve,reject)=>{const r=db.transaction('audio','readwrite').objectStore('audio').put({id,blob});r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);});}
  async function cachedAudioList(surah,edition){const key=surah+'-'+edition;let count=state.audioCache&&state.audioCache[key];if(!count){const d=await request(API+'/surah/'+surah+'/'+edition);count=(d.data.ayahs||[]).length;}const out=[];for(let i=0;i<count;i++){const blob=await audioGet(surah+'-'+edition+'-'+(i+1));if(!blob)return null;out.push(URL.createObjectURL(blob));}return out;}
  async function downloadSurahAudio(){
    const m=document.getElementById('quranMsg');const btn=document.getElementById('quranDownload');
    if(btn)btn.disabled=true;if(m)m.textContent='در حال آماده‌سازی فهرست صوت…';
    try{
      const edition=(document.getElementById('quranReciter')||{}).value||'ar.alafasy';
      const d=await request(API+'/surah/'+currentSurah+'/'+edition,15000), ayahs=d.data.ayahs||[];
      for(let i=0;i<ayahs.length;i++){
        const id=currentSurah+'-'+edition+'-'+(i+1);
        if(await audioGet(id))continue;
        const response=await fetch(ayahs[i].audio);if(!response.ok)throw new Error('audio');
        await audioPut(id,await response.blob());
        if(m)m.textContent='ذخیره آفلاین: '+fa(i+1)+' از '+fa(ayahs.length)+' آیه';
      }
      state.audioCache=state.audioCache||{};state.audioCache[currentSurah+'-'+edition]=ayahs.length;save();
      if(m)m.textContent='صوت کامل این سوره برای پخش آفلاین ذخیره شد.';
    }catch(_){if(m)m.textContent='ذخیره آفلاین کامل نشد. فضای ذخیره‌سازی و اتصال اینترنت را بررسی کنید.';}
    finally{if(btn)btn.disabled=false;}
  }
    async function playSurah() {
    try {
      const edition=(document.getElementById('quranReciter')||{}).value||'ar.alafasy';
      const cached=await cachedAudioList(currentSurah,edition).catch(()=>null);
      const offline=!!cached;
      if(cached) {audioList=cached;activeObjectUrls=cached.slice();}
      else {const d=await request(API+'/surah/'+currentSurah+'/'+edition);audioList=(d.data.ayahs||[]).map(x=>x.audio).filter(Boolean);}
      audioIndex=0;
      if(audio){audio.pause();audio=null;}
      const playNext=()=>{
        if(audioIndex>=audioList.length){const m=document.getElementById('quranMsg');if(m)m.textContent='پخش سوره به پایان رسید.';audio=null;activeObjectUrls.forEach(u=>URL.revokeObjectURL(u));activeObjectUrls=[];return;}
        audio=new Audio(audioList[audioIndex++]);audio.onended=playNext;audio.onerror=playNext;
        audio.play().catch(()=>{const m=document.getElementById('quranMsg');if(m)m.textContent='پخش صوت شروع نشد؛ اتصال اینترنت را بررسی کنید.';});
      };
      playNext();
      const m=document.getElementById('quranMsg');if(m)m.textContent=offline?'پخش آفلاین سوره آغاز شد.':'پخش کامل سوره آغاز شد؛ برای این قاری اتصال اینترنت لازم است.';
    } catch (_) { const m=document.getElementById('quranMsg');if(m)m.textContent='پخش صوت در دسترس نیست.'; }
  }
  let mosqueMap = null, mosqueLayer = null, mosqueSearchRun = 0;
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (window.__ofoqLeafletPromise) return window.__ofoqLeafletPromise;
    window.__ofoqLeafletPromise = new Promise((resolve,reject) => {
      if (!document.querySelector('link[data-ofoq-leaflet]')) {
        const css=document.createElement('link'); css.rel='stylesheet';
        css.href='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
        css.dataset.ofoqLeaflet='1'; document.head.appendChild(css);
      }
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      script.onload=resolve;
      script.onerror=()=>{
        script.remove();
        const fallback=document.createElement('script');
        fallback.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        fallback.onload=resolve;
        fallback.onerror=()=>{window.__ofoqLeafletPromise=null;reject(new Error('کتابخانه نقشه بارگذاری نشد؛ دسترسی اینترنت به سرویس نقشه برقرار نیست.'));};
        document.head.appendChild(fallback);
      };
      document.head.appendChild(script);
    });
    return window.__ofoqLeafletPromise;
  }
  function mosqueDistanceKm(a,b,c,d) {
    const rad=Math.PI/180,dl=(c-a)*rad,dg=(d-b)*rad;
    const h=Math.sin(dl/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin(dg/2)**2;
    return 6371*2*Math.asin(Math.sqrt(h));
  }
  async function fetchNearbyMosques(lat,lon) {
    const around=15000;
    const query='[out:json][timeout:25];('+
      'nwr["amenity"="place_of_worship"]["religion"~"muslim|islam",i](around:'+around+','+lat+','+lon+');'+
      'nwr["building"="mosque"](around:'+around+','+lat+','+lon+');'+
      'nwr["amenity"="place_of_worship"]["name"~"مسجد|mosque",i](around:'+around+','+lat+','+lon+');'+
      ');out center tags 150;';
    const endpoints=['https://overpass.kumi.systems/api/interpreter','https://overpass-api.de/api/interpreter'];
    let lastError=null;
    for(const endpoint of endpoints) {
      try {
        const data=await request(endpoint+'?data='+encodeURIComponent(query),30000);
        const rows=(data.elements||[]).map(el=>{
          const tags=el.tags||{},center=el.center||{};
          const mlat=Number(el.lat!=null?el.lat:center.lat),mlon=Number(el.lon!=null?el.lon:center.lon);
          return {id:el.id,name:tags['name:fa']||tags.name||tags['name:en']||'مسجد',address:[tags['addr:city'],tags['addr:suburb'],tags['addr:street']].filter(Boolean).join('،')||'نشانی ثبت نشده',lat:mlat,lon:mlon};
        }).filter(m=>Number.isFinite(m.lat)&&Number.isFinite(m.lon));
        const unique=Array.from(new Map(rows.map(m=>[m.id,m])).values());
        return unique.map(m=>({...m,distance:mosqueDistanceKm(lat,lon,m.lat,m.lon)})).sort((a,b)=>a.distance-b.distance).slice(0,20);
      } catch(error) { lastError=error; }
    }
    throw lastError||new Error('سرویس اطلاعات مسجدها پاسخ نداد.');
  }
  async function renderMosques(app, city) {
    app.innerHTML=head('مسجد‌یاب')+card('<p class="hint">مسجدهای ثبت‌شده در OpenStreetMap تا شعاع ۱۵ کیلومتری جست‌وجو می‌شوند. برای نمایش موقعیت دقیق، اجازه GPS را بدهید؛ در غیر این صورت از شهر انتخاب‌شده استفاده می‌شود.</p><div id="mosqueMap" class="mosque-map" role="application" aria-label="نقشه مسجدهای اطراف"></div><div class="quick"><button class="btn" id="mosqueSearch">به‌روزرسانی موقعیت و جست‌وجوی دوباره</button></div><div id="mosqueResults" class="hint">در حال آماده‌سازی نقشه…</div><small class="mosque-attribution">داده‌ها: © مشارکت‌کنندگان OpenStreetMap · برای دریافت اطلاعات و کاشی‌های نقشه اینترنت لازم است.</small>');
    const out=document.getElementById('mosqueResults'), mapEl=document.getElementById('mosqueMap');
    if(!out||!mapEl)return;
    const getPosition=()=>new Promise(resolve=>{
      if(!navigator.geolocation){resolve(null);return;}
      navigator.geolocation.getCurrentPosition(
        p=>resolve({lat:p.coords.latitude,lon:p.coords.longitude,source:'gps'}),
        ()=>resolve(null),
        {enableHighAccuracy:true,timeout:10000,maximumAge:120000}
      );
    });
    const cityPoint={lat:Number(city.lat),lon:Number(city.lng),source:'city'};
    const runSearch=async()=>{
      const run=++mosqueSearchRun;
      out.textContent='در حال تعیین موقعیت…';
      try{
        const gps=await getPosition();
        if(run!==mosqueSearchRun||!mapEl.isConnected)return;
        const point=gps||cityPoint,lat=Number(point.lat),lon=Number(point.lon);
        if(!Number.isFinite(lat)||!Number.isFinite(lon)){out.textContent='مختصات معتبر نیست. شهر را از تنظیمات انتخاب کنید یا GPS را فعال کنید.';return;}

        // نقشه را پیش از درخواست Overpass بساز تا تأخیر سرویس مسجدها صفحه را خالی نگذارد.
        await loadLeaflet();
        if(run!==mosqueSearchRun||!mapEl.isConnected)return;
        if(mosqueMap){mosqueMap.remove();mosqueMap=null;}
        mosqueMap=L.map(mapEl,{zoomControl:true}).setView([lat,lon],14);
        const tiles=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
          maxZoom:19,attribution:'© OpenStreetMap'
        }).addTo(mosqueMap);
        tiles.on('tileerror',()=>{if(run===mosqueSearchRun&&out.isConnected)out.textContent='نقشه آماده است، اما دریافت تصویر نقشه از سرویس نقشه با مشکل روبه‌رو شده است.';});
        mosqueLayer=L.layerGroup().addTo(mosqueMap);
        L.circleMarker([lat,lon],{radius:8,color:'#1565c0',weight:3,fillColor:'#42a5f5',fillOpacity:1})
          .addTo(mosqueLayer).bindPopup(point.source==='gps'?'موقعیت فعلی شما':'مرکز شهر انتخاب‌شده');
        mosqueMap.setView([lat,lon],14);
        requestAnimationFrame(()=>{if(mosqueMap&&mapEl.isConnected)mosqueMap.invalidateSize(true);});
        setTimeout(()=>{if(mosqueMap&&mapEl.isConnected)mosqueMap.invalidateSize(true);},450);

        out.textContent='نقشه نمایش داده شد؛ در حال جست‌وجوی مسجدهای اطراف…';
        const nearest=await fetchNearbyMosques(lat,lon);
        if(run!==mosqueSearchRun||!mapEl.isConnected)return;
        if(!nearest.length){
          out.textContent='نقشه آماده است، اما در شعاع ۱۵ کیلومتری مسجدی در OpenStreetMap ثبت نشده است. ممکن است اطلاعات این منطقه هنوز کامل نباشد.';
          return;
        }
        const mosqueIcon=L.divIcon({className:'mosque-marker',html:'<span style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border:2px solid white;border-radius:50%;background:#087f5b;color:white;box-shadow:0 2px 7px #0006;font-size:21px">🕌</span>',iconSize:[34,34],iconAnchor:[17,17],popupAnchor:[0,-16]});
        const nearestIcon=L.divIcon({className:'mosque-marker mosque-marker-nearest',html:'<span style="display:flex;align-items:center;justify-content:center;width:40px;height:40px;border:3px solid white;border-radius:50%;background:#d97706;color:white;box-shadow:0 0 0 5px #f59e0b55,0 2px 8px #0008;font-size:24px">🕌</span>',iconSize:[40,40],iconAnchor:[20,20],popupAnchor:[0,-18]});
        nearest.forEach((m,index)=>{
          const marker=L.marker([m.lat,m.lon],{icon:index===0?nearestIcon:mosqueIcon}).addTo(mosqueLayer);
          marker.bindPopup('<b>'+esc(m.name)+'</b><br>'+esc(m.address)+'<br>فاصله مستقیم: '+fa(m.distance.toFixed(1))+' کیلومتر'+(index===0?'<br><b>نزدیک‌ترین مسجد</b>':''));
        });
        const bounds=mosqueLayer.getBounds();if(bounds.isValid())mosqueMap.fitBounds(bounds.pad(0.18),{maxZoom:15});
        const first=nearest[0];
        out.innerHTML='<div class="mosque-summary"><b>نزدیک‌ترین مسجد</b><strong>'+esc(first.name)+'</strong><span>فاصلهٔ مستقیم: '+fa(first.distance.toFixed(1))+' کیلومتر</span><small>'+esc(first.address)+'</small></div><p class="hint">'+fa(nearest.length)+' مسجد پیدا شد. '+(point.source==='gps'?'موقعیت دقیق با GPS دریافت شد.':'GPS در دسترس نبود؛ از مختصات شهر انتخاب‌شده استفاده شد.')+'</p>';
        setTimeout(()=>{if(mosqueMap&&mapEl.isConnected)mosqueMap.invalidateSize(true);},180);
      }catch(error){
        if(run!==mosqueSearchRun)return;
        out.textContent=(error&&error.message?error.message:'دریافت اطلاعات مسجدها ناموفق بود.')+' نقشه ممکن است به‌دلیل محدودیت اینترنت یا سرویس نقشه بارگذاری نشود؛ دوباره تلاش کنید.';
      }
    };
    document.getElementById('mosqueSearch').onclick=runSearch;
    runSearch();
  }
  function renderRamadan(app, ctx) {
    const now=new Date(), p=ctx.city;
    app.innerHTML=head('حالت ماه رمضان')+card('<p class="hint">برنامه روزانه رمضان بر اساس زمان‌های شرعی شهر انتخاب‌شده.</p><div class="ramadan-grid"><div><small>سحر / امساک</small><b id="ramImsak">—</b></div><div><small>افطار</small><b id="ramIftar">—</b></div></div><div class="ramadan-status" id="ramStatus"></div><button class="btn" id="ramFastToggle">ثبت روزه امروز</button><div class="hint" id="ramFastInfo"></div><h3>برنامه پیشنهادی روزانه</h3><ul class="ramadan-plan"><li>سحر و نیت روزه</li><li>قرائت قرآن و ذکر روزانه</li><li>نمازهای واجب در وقت خود</li><li>استراحت و رسیدگی به امور روزانه</li><li>آمادگی برای افطار و دعای پیش از آن</li></ul>');
    const times=ctx.times;
    if(times){document.getElementById('ramImsak').textContent=times.imsak||'—';document.getElementById('ramIftar').textContent=times.maghrib||'—';}
    const hijriFmt=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura',{timeZone:'UTC',month:'numeric',day:'numeric'});
    const hp=hijriFmt.formatToParts(now),currentMonth=Number((hp.find(x=>x.type==='month')||{}).value);
    let remain=0,label='تا آغاز ماه رمضان';
    if(currentMonth===9){label='تا پایان ماه رمضان';for(let n=1;n<31;n++){const parts=hijriFmt.formatToParts(new Date(now.getTime()+n*86400000));if(Number((parts.find(x=>x.type==='month')||{}).value)!==9){remain=n;break;}}}
    else{for(let n=0;n<370;n++){const parts=hijriFmt.formatToParts(new Date(now.getTime()+n*86400000));const mo=Number((parts.find(x=>x.type==='month')||{}).value);const dy=Number((parts.find(x=>x.type==='day')||{}).value);if(mo===9&&dy===1){remain=n;break;}}}
    const countdown=document.createElement('p');countdown.className='hint';countdown.textContent=(remain===0&&currentMonth===9?'امروز آخرین روز ماه رمضان است.':label+': '+fa(remain)+' روز');document.getElementById('ramStatus').appendChild(countdown);
    const day=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const key=day;
    const update=()=>{const on=!!(state.fastDays&&state.fastDays[key]);document.getElementById('ramFastToggle').textContent=on?'روزه امروز ثبت شده':'ثبت روزه امروز';document.getElementById('ramFastInfo').textContent=on?'وضعیت روزه امروز در همین دستگاه ذخیره شده است.':'ثبت وضعیت اختیاری است.';};
    document.getElementById('ramFastToggle').onclick=()=>{state.fastDays=state.fastDays||{};if(state.fastDays[key])delete state.fastDays[key];else state.fastDays[key]=true;save();update();};update();
    document.getElementById('ramStatus').insertAdjacentText('afterbegin','شهر: '+p.name+' · تاریخ: '+now.toLocaleDateString('fa-IR')+' · ');
  }
  const calendarYears = {}, calendarLoading = {};
  async function loadCalendarYear(year) {
    if(calendarYears[year]) return calendarYears[year];
    if(calendarLoading[year]) return calendarLoading[year];
    calendarLoading[year] = true;
    const base='https://raw.githubusercontent.com/MiladJoodi/FarsiUI/main/calendar/years/'+year+'/';
    try {
      const [ev,hol]=await Promise.all([request(base+'events.json'),request(base+'holidays.json')]);
      const all=[...(ev.items||[]),...(hol.items||[])];
      const map={};
      all.forEach(x=>{
                        const m=String(x.date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if(!m)return;
        const key=Number(m[2])+'/'+Number(m[3]);
        (map[key]||(map[key]=[])).push({text:x.title&&x.title.fa||'مناسبت',holiday:!!x.isHoliday,type:(x.categories||[]).join('، ')});
      });
      calendarYears[year]=map;
      calendarLoading[year] = false;
      if(typeof window.refreshCalendarEvents==='function')window.refreshCalendarEvents();
      return map;
    } catch (_) { calendarLoading[year] = false; return {}; }
  }
  function getCalendarEvents(year,month,day) {
    const y=Number(year),key=Number(month)+'/'+Number(day);
    if(!calendarYears[y]) { loadCalendarYear(y); return []; }
    return calendarYears[y][key]||[];
  }
  try {
    const y=Number(new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric'}).format(new Date()));
    loadCalendarYear(y);
  } catch (_) {}
  function renderWidgets(app) {
    const rows=[
      ['اذان بعدی','نمایش اذان بعدی و زمان باقی‌مانده'],
      ['اوقات کامل امروز','نمایش همه اوقات شرعی روز'],
      ['ابزارک جمع‌وجور','نمایش فشرده اذان بعدی'],
      ['شمارش معکوس پیشرفته','نمایش زمان باقی‌مانده و نوار پیشرفت'],
      ['شبکه اوقات شرعی','نمایش اوقات در قالب جدول'],
      ['تاریخ قمری و شمسی','نمایش تاریخ و مناسبت‌ها'],
      ['تقویم عریض','نمایش تاریخ و مناسبت‌ها در اندازه بزرگ‌تر']
    ];
    app.innerHTML=head('ابزارک‌های افق شرعی')+card('<p class="hint">هفت طرح ابزارک اندرویدی در برنامه وجود دارد. برای افزودن، روی فضای خالی صفحه اصلی گوشی چند لحظه نگه دارید، بخش ابزارک‌ها را باز کنید و «افق شرعی» را انتخاب کنید. اندازه بعضی ابزارک‌ها را می‌توانید از لانچر تغییر دهید.</p>'+rows.map((x,i)=>'<div class="mosque-item"><b>'+fa(i+1)+'. '+x[0]+'</b><small>'+x[1]+'</small></div>').join('')+'<p class="hint">ابزارک‌ها پس از بازشدن برنامه و به‌روزرسانی اوقات، اطلاعات تازه را دریافت می‌کنند.</p>');
  }
  async function renderWeather(app, city) {
    app.innerHTML=head('پیش‌بینی آب‌وهوا')+card('<div class="weather-detail-loading">در حال دریافت وضعیت فعلی، پیش‌بینی ساعتی و هفتگی…</div>');
    try {
      const q=new URLSearchParams({
        latitude:city.lat,longitude:city.lng,timezone:'auto',
        current:'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,uv_index',
        hourly:'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m',
        daily:'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum',
        forecast_days:'7'
      });
      const data=await request('https://api.open-meteo.com/v1/forecast?'+q.toString(),15000);
      if(!document.getElementById('app'))return;
      const cur=data.current,h=data.hourly,d=data.daily;
      try {
        if(window.Native&&Native.weatherUpdate) {
          Native.weatherUpdate(city.name,Number(city.lat),Number(city.lng),Number(cur.temperature_2m),Number(cur.weather_code));
          Native.weatherAlerts(state.weatherAlertsEnabled!==false);
        }
      } catch(_) {}

      const now=new Date(), hourRows=[];
      for(let i=0;i<Math.min(24,h.time.length);i++){
        const tm=new Date(h.time[i]);
        if(tm.getTime()<now.getTime()-3600000)continue;
        hourRows.push('<div class="weather-hour"><small>'+fa(tm.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}))+'</small><b>'+fa(Math.round(h.temperature_2m[i]))+'°</b><small>'+fa(h.precipitation_probability[i]||0)+'٪ بارش</small></div>');
      }
      const days=d.time.map((day,i)=>{
        const dt=new Date(day+'T12:00:00');
        return '<div class="weather-day"><b>'+esc(dt.toLocaleDateString('fa-IR',{weekday:'long',day:'numeric',month:'short'}))+'</b><span>'+weatherText(d.weather_code[i])+'</span><strong>'+fa(Math.round(d.temperature_2m_max[i]))+'° / '+fa(Math.round(d.temperature_2m_min[i]))+'°</strong><small>احتمال بارش '+fa(d.precipitation_probability_max[i]||0)+'٪ · مجموع '+fa(d.precipitation_sum[i]||0)+' میلی‌متر</small></div>';
      }).join('');
      app.innerHTML=head('پیش‌بینی آب‌وهوا')+
        '<section class="card weather-detail"><span class="hint">'+esc(city.name)+' · وضعیت فعلی</span><div class="weather-current"><b>'+fa(Math.round(cur.temperature_2m))+'°</b><strong>'+weatherText(cur.weather_code)+'</strong></div><p class="hint">دمای حسی '+fa(Math.round(cur.apparent_temperature))+'°</p><div class="weather-stats">'+
        [['رطوبت',fa(cur.relative_humidity_2m)+'٪'],['باد',fa(Math.round(cur.wind_speed_10m))+' km/h'],['جهت باد',fa(Math.round(cur.wind_direction_10m))+'°'],['بارش فعلی',fa(cur.precipitation)+' mm'],['فشار',fa(Math.round(cur.pressure_msl))+' hPa'],['شاخص UV',fa(Math.round(cur.uv_index||0))]].map(x=>'<div><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')+'</div></section>'+
        '<section class="card weather-detail"><h3>پیش‌بینی ساعتی</h3><div class="weather-hours">'+hourRows.join('')+'</div></section>'+
        '<section class="card weather-detail"><h3>پیش‌بینی ۷ روز آینده</h3>'+days+'</section>'+
        '<section class="card weather-detail"><h3>طلوع و غروب خورشید</h3>'+d.sunrise.map((x,i)=>'<div class="weather-sun"><span>'+esc(new Date(d.time[i]+'T12:00:00').toLocaleDateString('fa-IR',{weekday:'long'}))+'</span><b>طلوع '+fa(new Date(x).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}))+'</b><b>غروب '+fa(new Date(d.sunset[i]).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}))+'</b></div>').join('')+'</section>'+
        '<section class="card weather-detail"><h3>اعلان‌های آب‌وهوا</h3><label class="weather-alert-setting"><input type="checkbox" id="weatherAlertsToggle" '+(state.weatherAlertsEnabled===false?'':'checked')+'> دریافت هشدار خودکار بارندگی و تغییر محسوس دما از افق شرعی</label><small class="hint">وضعیت اعلان هر ۲۰ دقیقه به‌روزرسانی می‌شود؛ مدیریت باتری اندروید ممکن است زمان اجرا را کمی عقب بیندازد. هشدارهای مهم برای جلوگیری از مزاحمت محدود می‌شوند.</small></section>'+
        '<p class="hint">منبع داده: Open-Meteo · پیش‌بینی‌ها تقریبی‌اند و ممکن است با شرایط محلی تفاوت داشته باشند.</p>';
    } catch(e) {
      app.innerHTML=head('پیش‌بینی آب‌وهوا')+card('<p class="hint">دریافت پیش‌بینی کامل ممکن نشد. اتصال اینترنت را بررسی و دوباره وارد این صفحه شوید.</p>');
    }
  }
  function render(page, app, ctx) {
    if(page==='weather')renderWeather(app,ctx.city);
    if(page==='quran')renderQuran(app);
    if(page==='mosques')renderMosques(app,ctx.city);
    if(page==='ramadan')renderRamadan(app,{city:ctx.city,times:ctx.times});
    if(page==='widgets')renderWidgets(app);
  }
  document.addEventListener('change',e=>{
    if(e.target.id==='weatherAlertsToggle'){
      state.weatherAlertsEnabled=!!e.target.checked;save();
      try{if(window.Native&&Native.weatherAlerts)Native.weatherAlerts(state.weatherAlertsEnabled);}catch(_){}
    }
  });
  document.addEventListener('change',e=>{if(e.target.id==='quranSurah')loadSurah(Number(e.target.value));});
  document.addEventListener('input',e=>{if(e.target.id==='quranSearch')renderVerses(state.ayah||1);});
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.ayah){state.surah=currentSurah;state.ayah=Number(b.dataset.ayah);save();const m=document.getElementById('quranProgress');if(m)m.textContent='موقعیت ذخیره شد: سوره '+fa(state.surah)+'، آیه '+fa(state.ayah);}
    if(b.id==='quranResume'){const sel=document.getElementById('quranSurah');if(sel){sel.value=String(state.surah||1);loadSurah(Number(sel.value)).then(()=>renderVerses(state.ayah||1));}}
    if(b.id==='quranPlay')playSurah();
    if(b.id==='quranDownload')downloadSurahAudio();
    if(b.id==='quranStop'&&audio){audio.pause();audio=null;audioList=[];audioIndex=0;activeObjectUrls.forEach(u=>URL.revokeObjectURL(u));activeObjectUrls=[];}
  });
  window.OfoqFeatures={weatherCard,render,getCalendarEvents,loadCalendarYear};
})();
