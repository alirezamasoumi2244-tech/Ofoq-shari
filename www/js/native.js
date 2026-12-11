/* Thin wrapper around the Kotlin plugin "AzanPlugin". Works as a no-op in a normal browser. */
(function () {
  const P = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AzanPlugin) || null;
  const call = async (name, args) => {
    const p = P();
    if (!p || !p[name]) return null;
    try { return await p[name](args || {}); } catch (e) { console.warn('AzanPlugin.' + name, e); return { error: String(e && e.message || e) }; }
  };
  window.Native = {
    available: () => !!P(),
    schedule: (events, config) => call('schedule', { events: JSON.stringify(events), config: JSON.stringify(config) }),
    scheduleReminder: reminder => call('scheduleReminder', {
      id: reminder.id, title: reminder.title, note: reminder.note || '',
      timestamp: reminder.timestamp, mode: reminder.mode || 'notification'
    }),
    cancelReminder: id => call('cancelReminder', { id }),
    importAudio: id => call('importAudio', { id }),
    play: (path, volume) => call('play', { path: path || '', volume }),
    stop: () => call('stop'),
    status: () => call('status'),
    vpnStatus: () => call('vpnStatus'),
    askNotifications: () => call('askNotifications'),
    askLocation: () => call('askLocation'),
    batterySettings: () => call('batterySettings'),
    autoStartSettings: () => call('autoStartSettings'),
    appSettings: () => call('appSettings'),
    state: () => call('state'),
    mute: on => call('mute', { on: !!on }),
    fullScreenSettings: () => call('fullScreenSettings'),
    keepAwake: on => call('keepAwake', { on: !!on }),
    volume: v => call('volume', { v }),
    vibrate: pat => call('vibrate', { pattern: [].concat(pat).join(',') }),
    openUrl: url => call('openUrl', { url: url || '' }),
    /* تبلیغات تپسل — بنر پایین صفحه اذان (در مرورگر بی‌اثر است) */
    supportDonate: () => call('supportDonate'),
    adsShow: () => call('adsShow'),
    showInterstitial: placementId => call('showInterstitial', { placementId }),
    adsHide: () => call('adsHide'),
    weatherUpdate: (city, lat, lon, temperature, code) => call('weatherUpdate', { city, lat, lon, temperature, code }),
    weatherAlerts: enabled => call('weatherAlerts', { enabled: !!enabled }),
    schoolLocation: location => call('schoolLocation', {
      province: location && location.province || '',
      city: location && location.city || '',
      grade: location && location.grade || 'همه مقاطع'
    })
  };
})();
