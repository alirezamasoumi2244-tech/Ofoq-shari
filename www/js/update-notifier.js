/* Official update checker for Ofoq Shari 1.8.5+
 * The official-release manifest is the single source of truth.
 * A draft/unpublished manifest never triggers an update prompt.
 */
(function () {
  'use strict';
  const MANIFEST_URL = 'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/official-release/release/update.json';
  const CHECK_KEY = 'ofoq_update_check_at';
  const COOLDOWN_MS = 6 * 60 * 60 * 1000;
  let activeCheck = null;

  function currentVersion() {
    const meta = document.querySelector('meta[name="app-version"]');
    return meta ? meta.content.trim() : '';
  }
  function parseVersion(value) {
    if (typeof value !== 'string' || !/^\\d+\\.\\d+\\.\\d+$/.test(value.trim())) return null;
    return value.trim().split('.').map(Number);
  }
  function isNewer(remote, local) {
    const a = parseVersion(remote), b = parseVersion(local);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }
  function storeLink(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || !['myket.ir', 'www.myket.ir'].includes(url.hostname)) return null;
      return url.href;
    } catch (_) { return null; }
  }
  function openStore(url) {
    const native = window.Native;
    if (native && typeof native.openUrl === 'function') {
      Promise.resolve(native.openUrl(url)).then(result => {
        if (!result || result.error) window.location.href = url;
      }).catch(() => { window.location.href = url; });
      return;
    }
    window.location.href = url;
  }
  function showUpdate(data, url) {
    const key = 'ofoq_update_dismissed_' + data.version;
    try {
      const dismissed = Number(localStorage.getItem(key) || 0);
      if (dismissed && Date.now() - dismissed < 24 * 60 * 60 * 1000) return;
    } catch (_) {}
    if (document.getElementById('ofoq-update-dialog')) return;

    const overlay = document.createElement('div');
    overlay.id = 'ofoq-update-dialog';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'ofoq-update-title');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0009;display:grid;place-items:center;padding:20px;direction:rtl;font-family:inherit';
    const panel = document.createElement('section');
    panel.style.cssText = 'width:min(420px,100%);box-sizing:border-box;background:var(--card,#fff);color:var(--text,#222);border-radius:20px;padding:22px;box-shadow:0 12px 50px #0004';
    const title = document.createElement('h2');
    title.id = 'ofoq-update-title';
    title.textContent = data.title || 'نسخه جدید افق شرعی منتشر شد';
    title.style.cssText = 'font-size:19px;margin:0 0 10px';
    const version = document.createElement('p');
    version.textContent = 'نسخه ' + data.version;
    version.style.cssText = 'font-weight:700;margin:0 0 8px';
    const message = document.createElement('p');
    message.textContent = data.message || 'برای دریافت نسخه جدید، صفحه افق شرعی را در مایکت باز کنید.';
    message.style.cssText = 'line-height:1.9;margin:0 0 18px';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';
    const later = document.createElement('button');
    later.type = 'button';
    later.textContent = 'بعداً';
    later.style.cssText = 'flex:1;padding:12px;border:0;border-radius:12px;background:#8882;color:inherit;font:inherit';
    later.addEventListener('click', function () {
      try { localStorage.setItem(key, String(Date.now())); } catch (_) {}
      overlay.remove();
    });
    const install = document.createElement('button');
    install.type = 'button';
    install.textContent = 'مشاهده نسخه در مایکت';
    install.style.cssText = 'flex:1;padding:12px;border:0;border-radius:12px;background:#18794e;color:white;font:inherit;font-weight:700';
    install.addEventListener('click', function () { openStore(url); });
    actions.append(later, install);
    panel.append(title, version, message, actions);
    overlay.append(panel);
    document.body.append(overlay);
  }

  async function check(manual) {
    if (activeCheck) return activeCheck;
    const local = currentVersion();
    if (!parseVersion(local)) {
      if (manual) alert('شماره نسخه فعلی برنامه قابل تشخیص نیست.');
      return;
    }
    if (!manual) {
      try {
        const last = Number(localStorage.getItem(CHECK_KEY) || 0);
        if (last && Date.now() - last < COOLDOWN_MS) return;
        localStorage.setItem(CHECK_KEY, String(Date.now()));
      } catch (_) {}
    }
    const status = document.getElementById('updateCheckStatus');
    if (manual && status) status.textContent = 'در حال بررسی نسخه جدید…';

    activeCheck = (async function () {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeout = setTimeout(function () { if (controller) controller.abort(); }, 9000);
      try {
        const response = await fetch(MANIFEST_URL + '?_=' + Date.now(), {
          method: 'GET', cache: 'no-store', credentials: 'omit',
          headers: { 'Accept': 'application/json' },
          signal: controller ? controller.signal : undefined
        });
        if (!response.ok) throw new Error('manifest unavailable');
        const data = await response.json();
        if (!data || data.schema !== 1 || data.published !== true ||
            !parseVersion(data.version) || !isNewer(data.version, local)) {
          if (manual) {
            if (status) status.textContent = 'نسخه فعلی شما به‌روز است.';
            else alert('نسخه فعلی افق شرعی به‌روز است.');
          }
          return false;
        }
        const url = storeLink(data.storeUrl);
        if (!url) throw new Error('invalid store link');
        if (status) status.textContent = 'نسخه جدید ' + data.version + ' در دسترس است.';
        showUpdate(data, url);
        return true;
      } catch (_) {
        if (manual) {
          if (status) status.textContent = 'بررسی بروزرسانی انجام نشد؛ اتصال اینترنت را بررسی کنید.';
          else alert('بررسی بروزرسانی انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.');
        } else {
          try { localStorage.removeItem(CHECK_KEY); } catch (_) {}
        }
        return false;
      } finally {
        clearTimeout(timeout);
        activeCheck = null;
      }
    })();
    return activeCheck;
  }

  window.OfoqUpdateChecker = { check: function (manual) { return check(manual !== false); } };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { check(false); }, { once: true });
  } else {
    check(false);
  }
})();
