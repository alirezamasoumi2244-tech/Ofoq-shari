/* تعطیلی مدارس — افق شرعی ۱.۸.۵
 * فقط اطلاعیه‌های دارای پرچم verified و پیوند HTTPS در این صفحه تأییدشده محسوب می‌شوند.
 * قالب تاریخ داده‌ها باید ISO باشد: YYYY-MM-DD. فید تا زمان اتصال منبع رسمی خالی می‌ماند.
 * اعلان مرورگر فقط وقتی برنامه باز است کار می‌کند؛ اعلان پس‌زمینه به FCM/backend نیاز دارد.
 */
(function () {
  'use strict';
  const DATA_URL = 'data/school-closures.json';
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
  const endOfDay = value => validDate(value) ? Date.parse(value + 'T23:59:59') : NaN;
  function official(notice) {
    if (!notice || notice.verified !== true || !notice.sourceName || !notice.sourceUrl) return false;
    try { return new URL(notice.sourceUrl).protocol === 'https:'; } catch (_) { return false; }
  }
  async function load() {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (!data || !Array.isArray(data.notices)) throw new Error('Invalid feed schema');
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
    }
  }
  function notifyNew() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    let seen = [];
    try {
      const stored = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
      if (Array.isArray(stored)) seen = stored;
    } catch (_) {}
    const fresh = notices.filter(n => !seen.includes(String(n.id)));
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
    const now = Date.now();
    const rows = notices.filter(n => {
      const end = endOfDay(n.endAt || n.date);
      const matches = (!filter.province || n.province === filter.province || n.province === 'سراسری') &&
        (!filter.city || n.city === filter.city || n.city === 'همه' || n.city === 'سراسری') &&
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
      <p class="hint" style="line-height:1.9;margin:14px 5px">فقط اطلاعیه‌هایی که منبع رسمی و تأییدشده دارند نمایش داده می‌شوند. اعلان‌های پس‌زمینه با سرویس بومی اندروید بررسی می‌شوند؛ انتشار اطلاعیه در فید رسمی شرط دریافت اعلان است.</p>
      <section class="card" style="padding:14px;margin:12px 0">
        <b>منابع رسمی برای بررسی فوری</b>
        <p class="hint">در صورت خالی بودن فهرست، آخرین اطلاعیه‌ها را مستقیماً از مرجع رسمی بررسی کنید.</p>
        <a class="btn alt" style="display:inline-block;margin:4px" href="https://t.me/irimedu" target="_blank" rel="noopener">کانال وزارت آموزش‌وپرورش</a>
        <a class="btn alt" style="display:inline-block;margin:4px" href="https://medu.gov.ir" target="_blank" rel="noopener">پرتال وزارت آموزش‌وپرورش</a>
      </section>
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
    $('#scNotify').onclick = async () => {
      if (window.Native && Native.available()) {
        await Native.askNotifications();
        alert('درخواست مجوز اعلان اندروید ارسال شد. برای دریافت اعلان‌های پس‌زمینه، گزینه «اعلان تعطیلی مدارس» را نیز در تنظیمات اعلان‌ها روشن نگه دارید.');
        render();
        return;
      }
      if (!('Notification' in window)) {
        alert('اعلان در این دستگاه پشتیبانی نمی‌شود.');
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        render();
        if (permission === 'granted') new Notification('افق شرعی', { body: 'اعلان اطلاعیه‌های جدید هنگام بازبودن برنامه فعال شد.' });
      } catch (_) { alert('فعال‌سازی اعلان توسط این دستگاه پشتیبانی نمی‌شود.'); }
    };
  }
  // Public entry point used by the app's Tools menu.
  window.openSchoolClosures = async function () {
    if (!filterTouched) filter = selectedCityFilter();
    await load();
    render();
  };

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
  function start() {
    const app = $('#app');
    if (!app) return;
    observer.observe(app, { childList: true, subtree: true });
    addHomeEntry();
    window.setInterval(async () => {
      if (document.visibilityState === 'visible') await load();
    }, 15 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
