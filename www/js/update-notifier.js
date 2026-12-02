/* Official release notifier. It reads ONLY the dedicated official-release branch manifest.
   Test commits on main and feature branches cannot trigger an update notice. */
(function () {
  'use strict';
  const MANIFEST_URL = 'https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/official-release/release/update.json';
  const current = document.querySelector('meta[name="app-version"]');
  const currentVersion = current ? current.content.trim() : '';
  if (!currentVersion) return;

  function parts(v) {
    if (typeof v !== 'string' || !/^\d+\.\d+\.\d+$/.test(v)) return null;
    return v.split('.').map(Number);
  }
  function newer(remote, local) {
    const a = parts(remote), b = parts(local);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }
  function show(data) {
    const key = 'ofoq_update_dismissed_' + data.version;
    try { const dismissed = Number(localStorage.getItem(key) || 0); if (dismissed && Date.now() - dismissed < 24 * 60 * 60 * 1000) return; } catch (_) {}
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
    message.textContent = data.message || 'برای دریافت نسخه جدید به مایکت بروید.';
    message.style.cssText = 'line-height:1.9;margin:0 0 18px';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';
    const later = document.createElement('button');
    later.type = 'button'; later.textContent = 'بعداً';
    later.style.cssText = 'flex:1;padding:12px;border:0;border-radius:12px;background:#8882;color:inherit;font:inherit';
    later.addEventListener('click', function () {
      try { localStorage.setItem(key, String(Date.now())); } catch (_) {}
      overlay.remove();
    });
    const install = document.createElement('button');
    install.type = 'button'; install.textContent = 'دریافت از مایکت';
    install.style.cssText = 'flex:1;padding:12px;border:0;border-radius:12px;background:#18794e;color:white;font:inherit;font-weight:700';
    install.addEventListener('click', function () {
      if (window.Native && typeof window.Native.openUrl === 'function') window.Native.openUrl(data.storeUrl);
      else window.location.href = data.storeUrl;
    });
    actions.append(later, install);
    panel.append(title, version, message, actions);
    overlay.append(panel);
    document.body.append(overlay);
  }

  function check() {
    try { const last = Number(localStorage.getItem('ofoq_update_check_at') || 0); if (last && Date.now() - last < 6 * 60 * 60 * 1000) return; localStorage.setItem('ofoq_update_check_at', String(Date.now())); } catch (_) {}
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = setTimeout(function () { if (controller) controller.abort(); }, 7000);
    fetch(MANIFEST_URL + '?_=' + Date.now(), {
      method: 'GET', cache: 'no-store', credentials: 'omit',
      headers: { 'Accept': 'application/json' },
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (!response.ok) throw new Error('manifest unavailable');
      return response.json();
    }).then(function (data) {
      if (!data || data.schema !== 1 || data.published !== true) return;
      if (!newer(data.version, currentVersion)) return;
      let url;
      try { url = new URL(data.storeUrl); } catch (_) { return; }
      if (url.protocol !== 'https:' || url.hostname !== 'myket.ir') return;
      show(Object.assign({}, data, { storeUrl: url.href }));
    }).catch(function () {
      try { localStorage.removeItem('ofoq_update_check_at'); } catch (_) {}
      // Update checks are best-effort; never interrupt normal app usage.
    }).finally(function () { clearTimeout(timeout); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check, { once: true });
  else check();
})();
