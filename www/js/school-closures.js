/* تعطیلی مدارس — افق شرعی ۱.۸.۵
 * داده‌ها فقط از اطلاعیه‌های رسمیِ ثبت‌شده در school-closures.json نمایش داده می‌شوند.
 * اعلان مرورگر فقط هنگام بازبودن برنامه قابل اتکاست؛ اعلان پس‌زمینه نیازمند سرویس/زیرساخت سرور است.
 */
(function () {
  'use strict';
  const DATA_URL = 'data/school-closures.json';
  const SEEN_KEY = 'ofoq_school_seen_v1';
  let known = new Set();
  const GRADES = ['همه مقاطع','پیش‌دبستانی','ابتدایی','متوسطه اول','متوسطه دوم','هنرستان'];
  const $ = (s, root=document) => root.querySelector(s);
  let notices = [], filter = { province:'مرکزی', city:'خمین', grade:'همه مقاطع' }, showArchive = false;
  const fa = v => String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const safe = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function load() {
    try {
      const r = await fetch(DATA_URL + '?v=' + Date.now(), {cache:'no-store'});
      if (!r.ok) throw new Error('feed');
      const j = await r.json();
      notices = Array.isArray(j.notices) ? j.notices : [];
      checkNewNotices();
    } catch (_) { notices = []; }
  }
  function official(n) {
    return !!(n.sourceName && n.sourceUrl && /^https:\/\//i.test(n.sourceUrl));
  }
  function render() {
    const host = $('#app');
    if (!host) return;
    const now = new Date();
    const rows = notices.filter(n =>
      (!filter.province || n.province === filter.province) &&
      (!filter.city || n.city === filter.city) &&
      (filter.grade === 'همه مقاطع' || !n.grades || n.grades.includes(filter.grade)) &&
      (showArchive ? new Date(n.endAt || n.date) < now : new Date((n.endAt || n.date) + 'T23:59:59') >= now)
    ).sort((a,b) => String(b.date).localeCompare(String(a.date)));
    host.innerHTML = `
      <header class="hbar"><button class="ibtn" id="scBack" aria-label="بازگشت">‹</button><b>تعطیلی مدارس</b><span></span></header>
      <section class="card" style="padding:16px;margin:12px 0">
        <div style="font-weight:800;font-size:18px;margin-bottom:6px">وضعیت تعطیلی مدارس</div>
        <div class="hint">اطلاعیه‌های رسمی بر اساس استان، شهر و مقطع تحصیلی</div>
        <div style="display:grid;gap:9px;margin-top:14px">
          <label>استان<input id="scProvince" class="field" value="${safe(filter.province)}" placeholder="نام استان"></label>
          <label>شهر<input id="scCity" class="field" value="${safe(filter.city)}" placeholder="نام شهر"></label>
          <label>مقطع<select id="scGrade" class="field">${GRADES.map(g=>`<option ${g===filter.grade?'selected':''}>${g}</option>`).join('')}</select></label>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn" id="scApply">اعمال فیلتر</button>
          <button class="btn alt" id="scNotify">${('Notification' in window && Notification.permission==='granted')?'اعلان‌ها فعال است':'فعال‌سازی اعلان'}</button>
          <button class="btn alt" id="scArchive">${showArchive?'اطلاعیه‌های جاری':'آرشیو اطلاعیه‌ها'}</button>
        </div>
      </section>
      <div class="hint" style="margin:12px 4px">محدوده انتخاب‌شده: ${safe(filter.province)}، ${safe(filter.city)} · ${safe(filter.grade)}</div>
      ${rows.length ? rows.map(n=>`
        <section class="card" style="padding:15px;margin:10px 0">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
            <b>${safe(n.title || 'اطلاعیه تعطیلی مدارس')}</b>
            <span class="chip">${safe(n.mode || 'تعطیلی')}</span>
          </div>
          <div style="margin:10px 0;line-height:1.9">${safe(n.reason || 'علت در اطلاعیه رسمی درج نشده است.')}</div>
          <div class="hint">تاریخ: ${safe(n.date || '—')} · ${safe((n.grades || ['همه مقاطع']).join('، '))}</div>
          <div class="hint">وضعیت: ${safe(n.mode || 'تعطیل')} ${n.endAt?' تا '+safe(n.endAt):''}</div>
          ${official(n)?`<a href="${safe(n.sourceUrl)}" target="_blank" rel="noopener" class="btn alt" style="display:inline-block;margin-top:12px">مشاهده اطلاعیه رسمی · ${safe(n.sourceName)}</a>`:'<div class="hint" style="margin-top:10px">منبع رسمی برای این مورد ثبت نشده؛ این مورد قابل تأیید نیست.</div>'}
        </section>`).join('') : `
        <section class="card" style="padding:18px;text-align:center;margin:10px 0">
          <div style="font-size:30px;margin-bottom:8px">▤</div>
          <b>${showArchive?'اطلاعیه‌ای در آرشیو ثبت نشده':'اطلاعیه رسمی ثبت‌شده‌ای برای این محدوده وجود ندارد'}</b>
          <p class="hint" style="line-height:1.9;margin-top:8px">نبودن اطلاعیه در افق شرعی به معنی بازبودن مدارس نیست. برای تصمیم نهایی، اطلاعیه آموزش‌وپرورش و مدیریت بحران استان را بررسی کنید.</p>
        </section>`}
      <p class="hint" style="line-height:1.9;margin:14px 5px">اطلاعات فقط با ثبت منبع رسمی نمایش داده می‌شود. اعلان این نسخه هنگام بازبودن برنامه بررسی می‌شود و اعلان تضمینی در حالت بسته‌بودن برنامه، بدون زیرساخت سرور، ارائه نمی‌شود.</p>
    `;
    $('#scBack').onclick = () => { if (typeof window.go==='function') window.go('home'); };
    $('#scApply').onclick = () => {
      filter.province = $('#scProvince').value;
      filter.city = $('#scCity').value.trim() || 'خمین';
      filter.grade = $('#scGrade').value; render();
    };
    $('#scArchive').onclick = () => { showArchive=!showArchive; render(); };
    $('#scNotify').onclick = async () => {
      if (!('Notification' in window)) { alert('اعلان در این دستگاه پشتیبانی نمی‌شود.'); return; }
      const p = await Notification.requestPermission();
      render();
      if (p === 'granted') new Notification('افق شرعی', {body:'اعلان‌های اطلاعیه مدارس در زمان بازبودن برنامه فعال شد.'});
    };
  }
  function checkNewNotices() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;\n    let seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch (_) {}\n    const fresh = notices.filter(n => n.id && official(n) && !seen.includes(n.id));\n    fresh.forEach(n => new Notification('تعطیلی مدارس · افق شرعی', {body: (n.city || '') + ' — ' + (n.title || n.mode || 'اطلاعیه جدید')}));\n    if (fresh.length) { seen = seen.concat(fresh.map(n=>n.id)).slice(-300); localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); }\n  }\n  function addHomeEntry() {
    const app = $('#app');
    if (!app || app.dataset.schoolEntry === '1' || !app.innerHTML.includes('اوقات امروز')) return;
    app.dataset.schoolEntry = '1';
    const b = document.createElement('button');
    b.id = 'scHomeEntry';
    b.className = 'btn alt wide';
    b.style.margin = '12px 0';
    b.textContent = 'تعطیلی مدارس';
    b.addEventListener('click', async () => { await load(); render(); });
    const h = Array.from(app.querySelectorAll('h2')).find(x=>x.textContent.includes('اوقات امروز'));
    if (h) h.insertAdjacentElement('beforebegin', b); else app.appendChild(b);
  }
  const obs = new MutationObserver(() => addHomeEntry());
  function start() {
    const app = $('#app');
    if (app) { obs.observe(app, {childList:true,subtree:true}); addHomeEntry(); setInterval(async () => { if (document.visibilityState === 'visible') await load(); }, 15*60*1000); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();