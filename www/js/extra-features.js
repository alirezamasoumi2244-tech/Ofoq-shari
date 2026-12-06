/* Extra feature pages for Ofoq Shari 2.2.6. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const place = () => window.OfoqCurrentPlace ? window.OfoqCurrentPlace() : (() => {
    const s = JSON.parse(localStorage.getItem('azango') || '{}');
    const cities = window.CITIES || [];
    return cities.find(c => c.id === s.cityId) || cities[0] || { name: 'تهران', lat: 35.6892, lng: 51.3890 };
  })();
  const fa = value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const distance = (a, b, c, d) => {
    const rad = x => x * Math.PI / 180;
    const dl = rad(c - a), dn = rad(d - b);
    const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(dn / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  };
  const weatherText = code => ({
    0: 'صاف', 1: 'عمدتاً صاف', 2: 'نیمه‌ابری', 3: 'ابری',
    45: 'مه‌آلود', 48: 'مه یخ‌زن', 51: 'نم‌نم باران', 53: 'باران نم‌نم',
    55: 'نم‌نم شدید', 56: 'باران یخ‌زن', 57: 'باران یخ‌زن شدید',
    61: 'باران خفیف', 63: 'باران', 65: 'باران شدید', 66: 'باران یخ‌زن',
    67: 'باران یخ‌زن شدید', 71: 'برف خفیف', 73: 'برف', 75: 'برف شدید',
    77: 'دانه‌های برف', 80: 'رگبار خفیف', 81: 'رگبار', 82: 'رگبار شدید',
    85: 'رگبار برف', 86: 'رگبار برف شدید', 95: 'رعدوبرق',
    96: 'رعدوبرق و تگرگ', 99: 'رعدوبرق و تگرگ شدید'
  })[code] || 'وضعیت نامشخص';

  window.renderWeather = function () {
    const p = place();
    const app = $('app');
    app.innerHTML = '<header class="top"><button class="back" onclick="goBack(\'tools\')">‹ بازگشت</button><h1>آب‌وهوا</h1></header>' +
      '<p class="hint">پیش‌بینی برای ' + esc(p.name) + ' · منبع: Open-Meteo</p>' +
      '<section class="card" id="weatherCard" style="padding:18px;margin:12px 0"><div class="hint">در حال دریافت وضعیت هوا…</div></section>' +
      '<button class="btn alt wide" id="weatherRefresh">بروزرسانی</button>' +
      '<p class="hint">اعلان وضعیت هوا جداگانه از تنظیمات اعلان‌ها فعال می‌شود و در پس‌زمینه با فاصلهٔ هدف ۲۰ دقیقه به‌روزرسانی خواهد شد.</p>';
    const load = async () => {
      const host = $('weatherCard');
      if (!host) return;
      host.innerHTML = '<div class="hint">در حال دریافت…</div>';
      try {
        const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(p.lat) +
          '&longitude=' + encodeURIComponent(p.lng) +
          '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
          '&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto';
        const response = await fetch(url);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json(), c = data.current, d = data.daily;
        host.innerHTML = '<div style="font-size:15px;font-weight:800">' + esc(p.name) + '</div>' +
          '<div style="font-size:48px;font-weight:900;margin:8px 0">' + fa(Math.round(c.temperature_2m)) + '°</div>' +
          '<div style="font-size:17px;font-weight:700">' + weatherText(c.weather_code) + '</div>' +
          '<div class="hint" style="margin-top:12px">کمینه: ' + fa(Math.round(d.temperature_2m_min[0])) + '° · بیشینه: ' + fa(Math.round(d.temperature_2m_max[0])) + '°</div>' +
          '<div class="hint">حس‌شده: ' + fa(Math.round(c.apparent_temperature)) + '° · رطوبت: ' + fa(c.relative_humidity_2m) + '٪</div>' +
          '<div class="hint">سرعت باد: ' + fa(Math.round(c.wind_speed_10m)) + ' کیلومتر بر ساعت</div>' +
          '<div class="hint" style="margin-top:8px">آخرین دریافت: ' + new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }) + '</div>';
      } catch (e) {
        host.innerHTML = '<b>دریافت آب‌وهوا ممکن نشد</b><p class="hint">اتصال اینترنت یا سرویس هواشناسی در دسترس نیست. دوباره تلاش کنید.</p>';
      }
    };
    $('weatherRefresh').onclick = load;
    load();
  };

  let mosqueRequest = 0;
  window.renderMosques = function () {
    const p = place(), request = ++mosqueRequest;
    const app = $('app');
    app.innerHTML = '<header class="top"><button class="back" onclick="goBack(\'tools\')">‹ بازگشت</button><h1>مسجدهای نزدیک</h1></header>' +
      '<p class="hint">جست‌وجو در داده‌های نقشهٔ OpenStreetMap برای محدودهٔ ' + esc(p.name) + '</p>' +
      '<section class="card" id="mosqueResults" style="padding:16px;margin:12px 0"><div class="hint">در حال جست‌وجوی مکان‌های ثبت‌شده…</div></section>' +
      '<button class="btn alt wide" id="mosqueRefresh">جست‌وجوی دوباره</button>' +
      '<p class="hint">کامل‌بودن فهرست به اطلاعات ثبت‌شده در OpenStreetMap بستگی دارد؛ برای اطمینان، اطلاعات مسجد را پیش از حرکت بررسی کنید.</p>';
    const load = async () => {
      const host = $('mosqueResults');
      if (!host) return;
      host.innerHTML = '<div class="hint">در حال جست‌وجو…</div>';
      const query = '[out:json][timeout:20];(node["amenity"="place_of_worship"]["religion"="muslim"](around:10000,' + p.lat + ',' + p.lng + ');way["amenity"="place_of_worship"]["religion"="muslim"](around:10000,' + p.lat + ',' + p.lng + ');relation["amenity"="place_of_worship"]["religion"="muslim"](around:10000,' + p.lat + ',' + p.lng + '););out center tags;';
      const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
      let data = null, lastError = null;
      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'data=' + encodeURIComponent(query) });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          data = await response.json();
          break;
        } catch (e) { lastError = e; }
      }
      if (request !== mosqueRequest || !$('mosqueResults')) return;
      if (!data || !Array.isArray(data.elements)) {
        host.innerHTML = '<b>جست‌وجو ناموفق بود</b><p class="hint">سرویس نقشه موقتاً پاسخ نمی‌دهد. کمی بعد دوباره تلاش کنید.</p>';
        return;
      }
      const rows = data.elements.map(item => {
        const lat = item.lat != null ? item.lat : item.center && item.center.lat;
        const lng = item.lon != null ? item.lon : item.center && item.center.lon;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const tags = item.tags || {};
        return { name: tags.name || tags['name:fa'] || tags['name:en'] || 'مسجد ثبت‌شده', lat, lng, km: distance(p.lat, p.lng, lat, lng), tags, id: item.id };
      }).filter(Boolean).sort((a, b) => a.km - b.km).slice(0, 40);
      if (!rows.length) {
        host.innerHTML = '<b>موردی در شعاع ۱۰ کیلومتری ثبت نشده است</b><p class="hint">این نتیجه به معنی نبود مسجد در محدوده نیست؛ ممکن است اطلاعات نقشه کامل نباشد.</p>';
        return;
      }
      host.innerHTML = rows.map((r, i) => '<section style="padding:12px 0;border-bottom:1px solid var(--line)"><b>' + (i + 1) + '. ' + esc(r.name) + '</b>' +
        '<div class="hint">' + fa(r.km.toFixed(1)) + ' کیلومتر · ' + esc(r.tags['addr:street'] || r.tags['addr:city'] || 'نشانی ثبت نشده') + '</div>' +
        '<a class="btn alt" style="display:inline-block;margin-top:8px" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=' + r.lat + '&mlon=' + r.lng + '#map=18/' + r.lat + '/' + r.lng + '">نمایش روی نقشه</a></section>').join('');
    };
    $('mosqueRefresh').onclick = load;
    load();
  };

  let surahs = [], ayahs = [], audioEl = null, currentAyah = 0, currentSurah = 1;
  let audioRequest = 0;
  const QURAN_PROGRESS = 'ofoq_quran_progress_v1';
  function quranProgress() {
    try { return JSON.parse(localStorage.getItem(QURAN_PROGRESS) || '{"surah":1,"ayah":0}'); }
    catch (_) { return { surah: 1, ayah: 0 }; }
  }
  function saveQuranProgress() {
    try { localStorage.setItem(QURAN_PROGRESS, JSON.stringify({ surah: currentSurah, ayah: currentAyah })); } catch (_) {}
  }
  window.renderQuran = async function () {
    const app = $('app');
    const saved = quranProgress();
    currentSurah = Number(saved.surah) || 1;
    currentAyah = Number(saved.ayah) || 0;
    app.innerHTML = '<header class="top"><button class="back" onclick="goBack(\'tools\')">‹ بازگشت</button><h1>قرآن کریم</h1></header>' +
      '<p class="hint">تلاوت با صدای مشاری العفاسی · ادامه از آخرین آیهٔ ذخیره‌شده</p>' +
      '<section class="form"><label>انتخاب سوره<select id="qSurah"><option>در حال دریافت فهرست سوره‌ها…</option></select></label>' +
      '<section class="card" id="quranAyah" style="padding:18px;margin:12px 0;min-height:110px;text-align:center"><div class="hint">برای دریافت متن و صوت، سوره را انتخاب کنید.</div></section>' +
      '<audio id="qAudio" controls preload="none" style="width:100%;margin:8px 0"></audio>' +
      '<div class="quick"><button class="btn" id="qPlay">ادامهٔ تلاوت</button><button class="btn alt" id="qPause">توقف</button></div>' +
      '<div class="hint" id="qMsg"></div></section>';
    audioEl = $('qAudio');
    audioEl.onended = () => {
      if (currentAyah + 1 < ayahs.length) {
        currentAyah++;
        saveQuranProgress();
        playCurrentAyah();
      } else {
        $('qMsg').textContent = 'تلاوت این سوره به پایان رسید.';
        saveQuranProgress();
      }
    };
    $('qPlay').onclick = () => {
      if (!ayahs.length) return loadSurah(currentSurah, true);
      playCurrentAyah();
    };
    $('qPause').onclick = () => { if (audioEl) audioEl.pause(); saveQuranProgress(); };
    $('qSurah').onchange = () => loadSurah(Number($('qSurah').value), false);
    try {
      const response = await fetch('https://api.alquran.cloud/v1/surah');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const json = await response.json();
      surahs = json.data || [];
      $('qSurah').innerHTML = surahs.map(s => '<option value="' + s.number + '">' + fa(s.number) + ' · ' + esc(s.name) + ' (' + esc(s.englishName) + ')</option>').join('');
      $('qSurah').value = String(currentSurah);
      await loadSurah(currentSurah, false, currentAyah);
    } catch (e) {
      $('qMsg').textContent = 'دریافت فهرست قرآن ممکن نشد. اتصال اینترنت را بررسی کنید.';
    }
  };
  async function loadSurah(number, autoplay, resumeAt) {
    const request = ++audioRequest;
    const msg = $('qMsg');
    if (msg) msg.textContent = 'در حال دریافت سوره…';
    try {
      const response = await fetch('https://api.alquran.cloud/v1/surah/' + number + '/ar.alafasy');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const json = await response.json();
      if (request !== audioRequest) return;
      ayahs = (json.data && json.data.ayahs) || [];
      currentSurah = number;
      currentAyah = Math.max(0, Math.min(Number(resumeAt) || 0, Math.max(0, ayahs.length - 1)));
      saveQuranProgress();
      showAyah();
      if (msg) msg.textContent = 'سوره آماده است · ' + fa(ayahs.length) + ' آیه';
      if (autoplay) playCurrentAyah();
    } catch (e) {
      if (msg) msg.textContent = 'دریافت صوت سوره ممکن نشد. بعداً دوباره تلاش کنید.';
    }
  }
  function showAyah() {
    const host = $('quranAyah'), ayah = ayahs[currentAyah];
    if (!host || !ayah) return;
    host.innerHTML = '<div class="hint">سوره ' + esc((surahs.find(s => s.number === currentSurah) || {}).name || '') + ' · آیهٔ ' + fa(ayah.numberInSurah) + '</div>' +
      '<div dir="rtl" style="font-size:23px;line-height:2.1;margin-top:12px">' + esc(ayah.text) + '</div>';
  }
  function playCurrentAyah() {
    const ayah = ayahs[currentAyah];
    if (!ayah || !ayah.audio || !audioEl) return;
    showAyah();
    audioEl.src = ayah.audio;
    audioEl.play().then(() => {
      const msg = $('qMsg');
      if (msg) msg.textContent = 'در حال پخش · آیهٔ ' + fa(ayah.numberInSurah);
    }).catch(() => {
      const msg = $('qMsg');
      if (msg) msg.textContent = 'برای شروع صدا، دکمهٔ پخش خودِ پخش‌کننده را لمس کنید.';
    });
    saveQuranProgress();
  }
})();
