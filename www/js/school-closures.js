/* تعطیلی مدارس — افق شرعی
 * فید JSON اختصاصی و رکوردهای type=school_closure در announcements.json را می‌خواند.
 * فقط موارد verified با منبع HTTPS نمایش داده می‌شوند؛ اعلان اندروید در پس‌زمینه توسط WorkManager است. */
(function () {
  'use strict';
  const DATA_URL = 'data/school-closures.json';
  const REMOTE_DATA_URL = 'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/feature/1.8.5.2-from-1.8.5.1/www/data/school-closures.json';
  const ANNOUNCEMENTS_URL = 'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/feature/1.8.5.2-from-1.8.5.1/www/data/announcements.json';
  const SEEN_KEY = 'ofoq_school_seen_v1';
  const GRADES = ['همه مقاطع', 'پیش‌دبستانی', 'ابتدایی', 'متوسطه اول', 'متوسطه دوم', 'هنرستان'];
  const $ = (s, root = document) => root.querySelector(s);
  let notices = [];
  let loadError = false;
  function selectedCityFilter() {
    try {
      const settings = JSON.parse(localStorage.getItem('azango') || '{}');
      if (settings.custom && settings.custom.name) {
        return { province: '', city: settings.custom.name, grade: 'همه مقاطع' };
      }
      const city = typeof CITIES !== 'undefined'
        ? CITIES.find(item => item.id === settings.cityId)
        : null;
      const fallback = typeof CITIES !== 'undefined'
        ? CITIES.find(item => item.id === 'tehran')
        : null;
      const selected = city || fallback;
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
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  const endOfDay = value => validDate(value) ? Date.parse(value + 'T23:59:59+03:30') : NaN;
  function official(notice) {
    if (!notice || notice.verified !== true || !notice.sourceName || !notice.sourceUrl) return false;
    try { return new URL(notice.sourceUrl).protocol === 'https:'; } catch (_) { return false; }
  }
  async function load() {
    if (loading) return;
    loading = true;
    try {
      let response = null;
      for (const url of [REMOTE_DATA_URL, DATA_URL]) {
        try {
          const candidate = await fetch(url + '?v=' + Date.now(), { cache: 'no-store' });
          if (candidate.ok) { response = candidate; break; }
        } catch (_) {}
      }
      if (!response) throw new Error('School closure feed unavailable');
      const data = await response.json();
      if (!data || !Array.isArray(data.notices)) throw new Error('Invalid feed schema');
      const merged = data.notices.slice();
      try {
        const ar = await fetch(ANNOUNCEMENTS_URL + '?v=' + Date.now(), { cache: 'no-store' });
        if (ar.ok) {
          const ad = await ar.json();
          (Array.isArray(ad.announcements) ? ad.announcements : []).forEach(item => {
            if (item && (item.type === 'school_closure' || item.category === 'school_closure') && item.active !== false) {
              merged.push(item);
            }
          });
        }
      } catch (_) {}
      const unique = new Map();
      merged.forEach(n => {
        if (!n || n.active === false || !n.id || !n.province || !n.city || !validDate(n.date) ||
            (n.endAt != null && !validDate(n.endAt)) || !official(n)) return;
        unique.set(String(n.id), n);
      });
      notices = Array.from(unique.values());
      loadError = false;
      syncNativeLocation();
      notifyNew();
    } catch (_) {
      loadError = true;
      notices = [];
    } finally {
      loading = false;
    }
  }
  function syncNativeLocation() {
    try { if (window.Native && typeof Native.schoolLocation === 'function') Native.schoolLocation(filter); } catch (_) {}
  }
  function notifyNew() {
    if (window.Native && typeof Native.available === 'function' && Native.available()) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    let seen = [];
    try {
      const stored = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
      if (Array.isArray(stored)) seen = stored;
    } catch (_) {}
    const fresh = notices.filter(n => {
      const current = endOfDay(n.endAt || n.date) >= Date.now();
      const matchesCity = (!filter.province || n.province === filter.province) &&
        (!filter.city || n.city === '*' || n.city === filter.city) &&
        (filter.grade === 'همه مقاطع' || !Array.isArray(n.grades) || n.grades.includes(filter.grade));
      return current && matchesCity && !seen.includes(String(n.id));
    });
    fresh.forEach(n => {
      try {
        new Notification('تعطیلی مدارس · افق شرعی', {
          body: ((n.city === '*' ? n.province : n.city) || '') + ' — ' + (n.title || n.mode || 'اطلاعیه جدید')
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
    const now = Date.now();
    const rows = notices.filter(n => {
      const end = endOfDay(n.endAt || n.date);
      const matches = (!filter.province || n.province === filter.province) &&
        (!filter.city || n.city === '*' || n.city === filter.city) &&
        (filter.grade === 'همه مقاطع' || !Array.isArray(n.grades) || n.grades.includes(filter.grade));
      return matches && (showArchive ? end < now : end >= now);
    }).sort((a, b) => b.date.localeCompare(a.date));
    const notifyLabel = ('Notification' in window && Notification.permission === 'granted')
      ? 'اعلان‌ها فعال است' : 'فعال‌سازی اعلان';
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
          <div class="hint">تاریخ شروع: ${safe(n.date)} · ${safe((n.grades || ['همه مقاطع']).join('، '))}</div>
          <div class="hint">وضعیت: ${safe(n.mode || 'تعطیل')}${n.endAt ? ' تا ' + safe(n.endAt) : ''}</div>
          <a href="${safe(n.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="btn alt" style="display:inline-block;margin-top:12px">مشاهده منبع تأییدشده · ${safe(n.sourceName)}</a>
        </section>`).join('') : `
        <section class="card" style="padding:18px;text-align:center;margin:10px 0">
          <div style="font-size:30px;margin-bottom:8px">▤</div>
          <b>${loadError ? 'اطلاعات فعلاً در دسترس نیست' : showArchive ? 'اطلاعیه‌ای در آرشیو ثبت نشده' : 'اطلاعیه تأییدشده‌ای برای این محدوده ثبت نشده است'}</b>
          <p class="hint" style="line-height:1.9;margin-top:8px">نبودن اطلاعیه در افق شرعی به معنی بازبودن مدارس نیست. برای تصمیم نهایی، اطلاعیه اداره‌کل آموزش‌وپرورش و استانداری را بررسی کنید.</p>
        </section>`}
      <p class="hint" style="line-height:1.9;margin:14px 5px">فقط اطلاعیه‌های تأییدشده با منبع HTTPS نمایش داده می‌شوند. در اندروید، اعلان‌های شهر انتخاب‌شده در پس‌زمینه نیز به‌صورت دوره‌ای بررسی می‌شوند؛ دریافت آن‌ها به فعال‌بودن اعلان‌های برنامه و اتصال اینترنت نیاز دارد.</p>
    `;
    $('#scBack').onclick = () => { if (typeof window.go === 'function') window.go('home'); };
    $('#scApply').onclick = () => {
      filterTouched = true;
      filter.province = $('#scProvince').value.trim();
      filter.city = $('#scCity').value.trim();
      filter.grade = $('#scGrade').value;
      syncNativeLocation();
      render();
    };
    $('#scRefresh').onclick = async () => { await load(); render(); };
    $('#scArchive').onclick = () => { showArchive = !showArchive; render(); };
    $('#scNotify').onclick = async () => {
      if (!('Notification' in window)) {
        alert('اعلان در این دستگاه پشتیبانی نمی‌شود.');
        return;
      }
      try {
        if (window.Native && typeof Native.available === 'function' && Native.available()) {
          const result = await Native.askNotifications();
          if (result && result.notifications) {
            syncNativeLocation();
            alert('اعلان‌های تعطیلی مدارس برای شهر انتخاب‌شده فعال شد.');
          } else {
            alert('مجوز اعلان فعال نشد. از تنظیمات برنامه، اجازه اعلان‌ها را روشن کنید.');
          }
          return;
        }
        const permission = await Notification.requestPermission();
        render();
        if (permission === 'granted') {
          new Notification('افق شرعی', { body: 'اعلان اطلاعیه‌های جدید هنگام بازبودن برنامه فعال شد.' });
        }
      } catch (_) {
        alert('فعال‌سازی اعلان توسط این دستگاه پشتیبانی نمی‌شود.');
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
    button.addEventListener('click', async () => {
      if (!filterTouched) filter = selectedCityFilter();
      await load();
      render();
    });
    const heading = Array.from(app.querySelectorAll('h2')).find(el => el.textContent.includes('اوقات امروز'));
    if (heading) heading.insertAdjacentElement('beforebegin', button);
    else app.appendChild(button);
  }
  const observer = new MutationObserver(addHomeEntry);
  let refreshTimerStarted = false;
  function start() {
    const app = $('#app');
    if (app) {
      observer.observe(app, { childList: true, subtree: true });
      addHomeEntry();
    }
    syncNativeLocation();
    load();
    if (!refreshTimerStarted) {
      refreshTimerStarted = true;
      window.setInterval(async () => {
        if (document.visibilityState === 'visible') {
          await load();
          if ($('#app') && $('#app').querySelector('#scBack')) render();
        }
      }, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          load().then(() => {
            if ($('#app') && $('#app').querySelector('#scBack')) render();
          });
        }
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
