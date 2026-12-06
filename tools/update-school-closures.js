/* Refreshes only closure notices published by the Ministry of Education's official public channel.
 * Ambiguous posts are skipped rather than guessed. */
const fs = require('node:fs');

const CHANNEL_URL = 'https://t.me/s/irimedu';
const SOURCE_NAME = 'کانال رسمی وزارت آموزش‌وپرورش (@IRIMedu)';
const ascii = value => String(value || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const clean = value => ascii(String(value || '').replace(/<br\s*\/?>/gi, '\n')
  .replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim());

const citiesSource = fs.readFileSync('www/js/cities.js', 'utf8');
const cities = [];
const cityRe = /\{\s*id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*prov:\s*'([^']+)'/g;
let cm;
while ((cm = cityRe.exec(citiesSource))) cities.push({ id: cm[1], name: cm[2], province: cm[3] });
const provinces = [...new Set(cities.map(c => c.province))];

const months = {
  'فروردین': 1, 'اردیبهشت': 2, 'خرداد': 3, 'تیر': 4, 'مرداد': 5, 'شهریور': 6,
  'مهر': 7, 'آبان': 8, 'آذر': 9, 'دی': 10, 'بهمن': 11, 'اسفند': 12
};
function persianParts(date) {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric'
  }).formatToParts(date);
  const get = type => Number((parts.find(p => p.type === type) || {}).value);
  return { year: get('year'), month: get('month'), day: get('day') };
}
function jalaliToIso(year, month, day) {
  const guess = Date.UTC(year + 621, month - 1, day, 12);
  for (let delta = -55; delta <= 55; delta++) {
    const date = new Date(guess + delta * 86400000);
    const p = persianParts(date);
    if (p.year === year && p.month === month && p.day === day) return date.toISOString().slice(0, 10);
  }
  return null;
}
function tehranIso(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const get = type => (parts.find(p => p.type === type) || {}).value || '00';
  return get('year') + '-' + get('month').padStart(2, '0') + '-' + get('day').padStart(2, '0');
}
function effectiveDates(text, publishedAt) {
  const published = new Date(publishedAt);
  const jalaliYear = persianParts(published).year;
  const monthPattern = Object.keys(months).join('|');
  const range = new RegExp('(\\d{1,2})(?:\\s*(?:و|تا|لغایت|الی|-)\\s*(\\d{1,2}))?\\s*(' + monthPattern + ')(?:\\s*ماه)?(?:\\s*(\\d{4}))?');
  const match = text.match(range);
  if (match) {
    const month = months[match[3]];
    const year = Number(match[4] || jalaliYear);
    const start = jalaliToIso(year, month, Number(match[1]));
    const end = jalaliToIso(year, month, Number(match[2] || match[1]));
    if (start && end && end >= start) return { date: start, endAt: end };
  }
  const today = new Date(publishedAt);
  if (/\bامروز\b/.test(text)) {
    const iso = tehranIso(today);
    return { date: iso, endAt: iso };
  }
  if (/\bفردا\b/.test(text)) {
    const tomorrow = tehranIso(new Date(today.getTime() + 86400000));
    return { date: tomorrow, endAt: tomorrow };
  }
  return null;
}
function regionsFor(text) {
  if (/(سراسر کشور|تمام کشور|همه استان‌ها|کلیه استان‌ها)/.test(text))
    return [{ city: 'سراسری', province: 'سراسری', suffix: 'national' }];
  const foundProvinces = provinces.filter(p => text.includes('استان ' + p));
  const foundCities = cities.filter(c => text.includes(c.name) &&
    !foundProvinces.includes(c.name));
  if (foundCities.length) {
    const unique = new Map(foundCities.map(c => [c.id, c]));
    return [...unique.values()].map(c => ({ city: c.name, province: c.province, suffix: c.id }));
  }
  const resolvedProvinces = foundProvinces.length ? foundProvinces : provinces.filter(p => text.includes(p));
  return resolvedProvinces.map(p => ({ city: 'همه', province: p, suffix: p }));
}
function gradesFor(text) {
  const grades = [];
  if (/ابتدایی/.test(text)) grades.push('ابتدایی');
  if (/متوسطه\s*اول/.test(text)) grades.push('متوسطه اول');
  if (/متوسطه\s*دوم/.test(text)) grades.push('متوسطه دوم');
  if (/هنرستان/.test(text)) grades.push('هنرستان');
  if (/پیش\s*دبستان|کودکستان/.test(text)) grades.push('پیش‌دبستانی');
  return grades.length ? [...new Set(grades)] : ['همه مقاطع'];
}
function modeFor(text) {
  if (/(تعطیل نیست|تعطیلی.{0,20}منتفی|حضوری برقرار|دایر است|تعطیل نخواهد شد)/.test(text)) return null;
  if (/(غیر\s*حضوری|مجازی|آنلاین)/.test(text)) return 'غیرحضوری';
  if (/تعطیل/.test(text)) return 'تعطیل';
  return null;
}
function decodeMessage(block) {
  const textMatch = block.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/i);
  const dateMatch = block.match(/<a class="tgme_widget_message_date" href="https:\/\/t\.me\/irimedu\/(\d+)"[^>]*>\s*<time datetime="([^"]+)"/i);
  if (!textMatch || !dateMatch) return null;
  return { text: clean(textMatch[1]), id: dateMatch[1], publishedAt: dateMatch[2] };
}

async function main() {
  const response = await fetch(CHANNEL_URL, { headers: { 'User-Agent': 'Mozilla/5.0 OfoqShariFeed/1.0' } });
  if (!response.ok) throw new Error('Official Telegram channel returned HTTP ' + response.status);
  const page = await response.text();
  const blocks = page.match(/<div class="tgme_widget_message_wrap[^>]*>[\s\S]*?(?=<div class="tgme_widget_message_wrap|$)/g) || [];
  const notices = [];
  for (const block of blocks) {
    const message = decodeMessage(block);
    if (!message || !/(تعطیل|غیر\s*حضوری|مجازی|آنلاین)/.test(message.text)) continue;
    const mode = modeFor(message.text);
    if (!mode) continue;
    const dates = effectiveDates(message.text, message.publishedAt);
    if (!dates) continue;
    const regions = regionsFor(message.text);
    if (!regions.length) continue;
    const grades = gradesFor(message.text);
    const title = message.text.split(/[.!؟\n]/).filter(Boolean)[0].slice(0, 140) || 'اطلاعیه مدارس';
    for (const region of regions) {
      notices.push({
        id: 'irimedu-' + message.id + '-' + region.suffix + '-' + dates.date,
        title,
        province: region.province,
        city: region.city,
        grades,
        date: dates.date,
        endAt: dates.endAt,
        mode,
        reason: message.text.slice(0, 900),
        sourceName: SOURCE_NAME,
        sourceUrl: 'https://t.me/irimedu/' + message.id,
        verified: true,
        publishedAt: message.publishedAt
      });
    }
  }
  const unique = new Map();
  notices.forEach(n => unique.set(n.id, n));
  const result = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    notices: [...unique.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 400)
  };
  fs.writeFileSync('www/data/school-closures.json', JSON.stringify(result, null, 2) + '\n');
  console.log('Verified official notices:', result.notices.length);
}
main().catch(error => { console.error(error); process.exit(1); });
