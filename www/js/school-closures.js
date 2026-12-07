/* تعطیلی مدارس — افق شرعی ۱.۸.۵
 * فقط اطلاعیه‌های دارای پرچم verified و پیوند HTTPS در این صفحه تأییدشده محسوب می‌شوند.
 * قالب تاریخ داده‌ها باید ISO باشد: YYYY-MM-DD. فید تا زمان اتصال منبع رسمی خالی می‌ماند.
 * اعلان‌های پس‌زمینه توسط WorkManager اندروید بررسی می‌شوند؛ زمان ۲۰ دقیقه‌ای هدف است و ممکن است با محدودیت باتری عقب بیفتد.
 */
(function () {
  'use strict';
  const DATA_URLS = [
    'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/fix/1.8.5-weather-school-integration/www/data/school-closures.json',
    'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/main/www/data/school-closures.json',
    'data/school-closures.json'
  ];
  const SEEN_KEY = 'ofoq_school_seen_v1';
  const GRADES = ['همه مقاطع', 'پیش‌دبستانی', 'ابتدایی', 'متوسطه اول', 'متوسطه دوم', 'هنرستان'];
  const $ = (s, root = document) => root.querySelector(s);
  let notices = [];
  let loadError = false;
  function selectedCityFilter() {
    try {
      const settings = JSON.parse(localStorage.getItem('azango') || '{}');
      if (settings.custom && settings.custom.name) {
        return { province: settings.custom.prov || settings.custom.province || '', city: settings.custom.name, grade: 'همه مقاطع' };
      }
      const selected = typeof CITIES !== 'undefined'
        ? CITIES.find(item => item.id === settings.cityId)
        : null;
      // Use only the user's actual selection; never substitute a fixed city or province.
      return {
        province: selected ? (selected.prov || '') : '',
        city: selected ? selected.name : '',
        grade: 'همه مقاطع'
      };
    } catch (_) {
      return { province: '', city: '', grade: 'همه مقاطع' };
    }
  }
  let filter = selectedCityFilter();
  let filterTouched = false;
  let showArchive = false;
  let loading = false;
  let loadPromise = null;
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  const endOfDay = value => validDate(value) ? Date.parse(value + 'T23:59:59') : NaN;
  function official(notice) {
    if (!notice || notice.verified !== true || !notice.sourceName || !notice.sourceUrl) return false;
    try { return new URL(notice.sourceUrl).protocol === 'https:'; } catch (_) { return false; }
  }
  function load() {
    if (loadPromise) return loadPromise;
    loading = true;
    loadPromise = (async function () {
      try {
        let data = null;
        let lastError = null;
        for (const url of DATA_URLS) {
          try {
            const response = await fetch(url + '?v=' + Date.now(), { cache: 'no-store' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const candidate = await response.json();
            if (!candidate || !Array.isArray(candidate.notices)) throw new Error('Invalid feed schema');
            data = candidate;
            break;
          } catch (error) { lastError = error; }
        }
        if (!data) throw lastError || new Error('No school feed available');
        notices = data.notices.filter(n =>
          n && n.id && n.province && n.city && validDate(n.date) &&
          (n.endAt == null || validDate(n.endAt)) && official(n)
        );
        loadError = false;
        notifyNew();
      } catch (_) {
        loadError = true;
        notices = [];
      } finally {
        loading = false;
        loadPromise = null;
      }
    })();
    return loadPromise;
  }
  function matchesFilter(notice, target = filter) {
    const allCity = ['همه', 'سراسری', 'همه شهرها', 'تمام شهرها', 'کل استان', 'استانی'].includes(String(notice.city || '').trim());
    const allProvince = ['همه', 'سراسری', 'همه استان‌ها', 'کل کشور'].includes(String(notice.province || '').trim());
    const normalize = value => String(value || '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ');
    const provinceMatch = !target.province || normalize(notice.province) === normalize(target.province) || allProvince;
    const cityMatch = !target.city || normalize(notice.city) === normalize(target.city) || allCity;
    const gradeMatch = target.grade === 'همه مقاطع' || !Array.isArray(notice.grades) || notice.grades.includes(target.grade) || notice.grades.includes('همه مقاطع');
    return provinceMatch && cityMatch && gradeMatch;
  }
  function notificationsEnabled() {
    try { return JSON.parse(localStorage.getItem('azango') || '{}').schoolNotifEnabled !== false; } catch (_) { return true; }
  }
  function notifyNew() {
    if (!notificationsEnabled() || !('Notification' in window) || Notification.permission !== 'granted') return;
    let seen = [];
    try {
      const stored = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
      if (Array.isArray(stored)) seen = stored;
    } catch (_) {}
    const fresh = notices.filter(n => {
      const current = endOfDay(n.endAt || n.date) >= Date.now();
      return current && matchesFilter(n) && !seen.includes(String(n.id));
    });
    fresh.forEach(n => {
      try {
        new Notification('تعطیلی مدارس · افق شرعی', {
          body: (n.city || '') + ' — ' + (n.title || n.mode || 'اطلاعیه جدید')
        });
      } catch (_) {}
    });
    if (fresh.length) {
      seen = seen.concat(fresh.map(n => String(n.id))).slice(-300);
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (_) {}
    }
  }
  function render() {
    const host = $('#app');
    if (!host) return;
    const today = todayInTehran();
    const rows = notices.filter(n => {
      const end = n.endAt || n.date;
      const matches = matchesFilter(n);
      return matches && (showArchive ? end < today : end >= today);
    }).sort((a, b) => b.date.localeCompare(a.date));
    const notifyLabel = notificationsEnabled() ? 'خاموش کردن اعلان‌ها' : 'فعال کردن اعلان‌ها';
    host.innerHTML = `
      <header class="hbar"><button class="ibtn" id="scBack" aria-label="بازگشت">‹</button><b>تعطیلی مدارس</b><span></span></header>
      <section class="card" style="padding:16px;margin:12px 0">
        <div style="font-weight:800;font-size:18px;margin-bottom:6px">وضعیت تعطیلی مدارس</div>
        <div class="hint">اطلاعیه‌های تأییدشده بر اساس استان، شهر و مقطع تحصیلی</div>
        <div style="display:grid;gap:9px;margin-top:14px">
          <label>استان<input id="scProvince" class="field" value="${safe(filter.province)}" placeholder="نام استان"></label>
          <label>شهر<input id="scCity" class="field" value="${safe(filter.city)}" placeholder="نام شهر"></label>
          <label>مقطع<select id="scGrade" class="field">${GRADES.map(g => `<option value="${safe(g)}" ${g === filter.grade ? 'selected' : ''}>${safe(g)}</option>`).join('')}</select></label>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn" id="scApply">اعمال فیلتر</button>
          <button class="btn alt" id="scRefresh" ${loading ? 'disabled' : ''}>بروزرسانی</button>
          <button class="btn alt" id="scNotify">${notifyLabel}</button>
          <button class="btn alt" id="scArchive">${showArchive ? 'اطلاعیه‌های جاری' : 'آرشیو اطلاعیه‌ها'}</button>
        </div>
      </section>
      <div class="hint" style="margin:12px 4px">محدوده انتخاب‌شده: ${safe(filter.province)}، ${safe(filter.city)} · ${safe(filter.grade)}</div>
      ${loadError ? '<section class="card" style="padding:16px;margin:10px 0"><b>دریافت اطلاعات ناموفق بود</b><p class="hint">اتصال اینترنت یا فایل اطلاعیه‌ها در دسترس نیست. دوباره بروزرسانی کنید.</p></section>' : ''}
      ${rows.length ? rows.map(n => `
        <section class="card" style="padding:15px;margin:10px 0">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
            <b>${safe(n.title || 'اطلاعیه مدارس')}</b><span class="chip">${safe(n.mode || 'تعطیلی')}</span>
          </div>
          <div style="margin:10px 0;line-height:1.9">${safe(n.reason || 'علت در اطلاعیه رسمی درج نشده است.')}</div>
          <div class="hint">استان: ${safe(n.province)} · شهر: ${safe(n.city)}</div>
          <div class="hint">تاریخ شروع: ${safe(n.date)} · ${safe((n.grades || ['همه مقاطع']).join('، '))}</div>
          <div class="hint">وضعیت: ${safe(n.mode || 'تعطیل')}${n.endAt ? ' تا ' + safe(n.endAt) : ''}</div>
          <a href="${safe(n.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="btn alt" style="display:inline-block;margin-top:12px">مشاهده منبع تأییدشده · ${safe(n.sourceName)}</a>
        </section>`).join('') : `
        <section class="card" style="padding:18px;text-align:center;margin:10px 0">
          <div style="font-size:30px;margin-bottom:8px">▤</div>
          <b>${loadError ? 'اطلاعات فعلاً در دسترس نیست' : showArchive ? 'اطلاعیه‌ای در آرشیو ثبت نشده' : 'اطلاعیه تأییدشده‌ای برای این محدوده ثبت نشده است'}</b>
          <p class="hint" style="line-height:1.9;margin-top:8px">نبودن اطلاعیه در افق شرعی به معنی بازبودن مدارس نیست. برای تصمیم نهایی، اطلاعیه اداره‌کل آموزش‌وپرورش و استانداری را بررسی کنید.</p>
        </section>`}
      <p class="hint" style="line-height:1.9;margin:14px 5px">فقط موارد دارای منبع HTTPS و تأیید ثبت‌کننده نمایش داده می‌شوند. اعلان پس‌زمینه در اندروید از طریق سرویس زمان‌بندی‌شده بررسی می‌شود؛ بازه ۲۰ دقیقه‌ای هدف است و ممکن است با محدودیت‌های سیستم‌عامل کمی تأخیر داشته باشد.</p>
    `;
    $('#scBack').onclick = () => { if (typeof window.go === 'function') window.go('home'); };
    $('#scApply').onclick = () => {
      filterTouched = true;
      filter.province = $('#scProvince').value.trim();
      filter.city = $('#scCity').value.trim();
      filter.grade = $('#scGrade').value;
      render();
    };
    $('#scRefresh').onclick = async () => { await load(); render(); };
    $('#scArchive').onclick = () => { showArchive = !showArchive; render(); };
    $('#scNotify').onclick = () => {
      const enabled = notificationsEnabled();
      if (typeof window.setSchoolNotificationsEnabled === 'function') {
        window.setSchoolNotificationsEnabled(!enabled);
        render();
      } else {
        alert('تنظیم اعلان‌ها در دسترس نیست؛ از بخش تنظیمات اعلان‌ها اقدام کنید.');
      }
    };
  }
  function addHomeEntry() {
    const app = $('#app');
    if (!app || $('#scHomeEntry', app) || !app.innerHTML.includes('اوقات امروز')) return;
    const button = document.createElement('button');
    button.id = 'scHomeEntry';
    button.className = 'btn alt wide';
    button.style.margin = '12px 0';
    button.textContent = 'تعطیلی مدارس';
    button.addEventListener('click', () => {
      if (!filterTouched) filter = selectedCityFilter();
      if (typeof window.go === 'function') window.go('school');
    });
    const heading = Array.from(app.querySelectorAll('h2')).find(el => el.textContent.includes('اوقات امروز'));
    if (heading) heading.insertAdjacentElement('beforebegin', button);
    else app.appendChild(button);
  }
  const observer = new MutationObserver(addHomeEntry);
  function start() {
    const app = $('#app');
    if (!app) return;
    observer.observe(app, { childList: true, subtree: true });
    addHomeEntry();
    window.setInterval(async () => {
      if (document.visibilityState === 'visible') await load();
    }, 15 * 60 * 1000);
  }
  function todayInTehran() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const part = type => (parts.find(item => item.type === type) || {}).value || '';
    return part('year') + '-' + part('month') + '-' + part('day');
  }
  window.OfoqSchoolClosures = {
    renderPage: function () {
      filter = selectedCityFilter();
      render();
      load().then(render);
    },
    refresh: async function () { await load(); render(); },
    getCurrentNotice: async function () {
      await load();
      const target = selectedCityFilter();
      const today = todayInTehran();
      return notices.filter(n =>
        matchesFilter(n, target) && n.date <= today && (n.endAt || n.date) >= today
      ).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
