#!/usr/bin/env python3
"""Hourly school closure feed collector.

Primary: the Ministry of Education's official public Telegram channel @irimedu.
It carries province-specific notices and consolidated provincial bulletins.
Never replaces a previously collected feed with an empty result.
"""
import json, re, hashlib
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import requests
from bs4 import BeautifulSoup
import jdatetime

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "www/data/school-closures.json"
PROVINCES = {
 "آذربایجان شرقی":"https://www.ea.medu.ir/fa/","آذربایجان غربی":"https://www.wa.medu.ir/fa/",
 "اردبیل":"https://www.arta.medu.ir/fa/","اصفهان":"https://www.isf.medu.ir/fa/","البرز":"https://www.alborz.medu.ir/fa/",
 "ایلام":"https://www.ilam.medu.ir/fa/","بوشهر":"https://www.bushehr.medu.ir/fa/","تهران":"https://www.tehranedu.ir/fa/",
 "چهارمحال و بختیاری":"https://www.chb.medu.ir/fa/","خراسان جنوبی":"https://www.skh.medu.ir/fa/",
 "خراسان رضوی":"https://www.razavi.medu.ir/fa/","خراسان شمالی":"https://www.khn.medu.ir/fa/",
 "خوزستان":"https://www.khouz.medu.ir/fa/","زنجان":"https://www.zanjan.medu.ir/fa/","سمنان":"https://www.semnan.medu.ir/fa/",
 "سیستان و بلوچستان":"https://www.sb.medu.ir/fa/","فارس":"https://www.fars.medu.ir/fa/","قزوین":"https://www.caspian.medu.ir/fa/",
 "قم":"https://www.qom.medu.ir/fa/","کردستان":"https://www.kurd.medu.ir/fa/","کرمان":"https://www.kerman.medu.ir/fa/",
 "کرمانشاه":"https://www.kermanshah.medu.ir/fa/","کهگیلویه و بویراحمد":"https://www.kb.medu.ir/fa/",
 "گلستان":"https://www.golestan.medu.ir/fa/","گیلان":"https://www.guilan.medu.ir/fa/","لرستان":"https://www.lorestan.medu.ir/fa/",
 "مازندران":"https://www.mazand.medu.ir/fa/","مرکزی":"https://www.markazi.medu.ir/fa/","هرمزگان":"https://www.hormozgan.medu.ir/fa/",
 "همدان":"https://www.hamedan.medu.ir/fa/","یزد":"https://www.yazd.medu.ir/fa/",
}
OFFICIAL_CHANNEL = "https://t.me/s/irimedu"
HEADERS = {"User-Agent":"Mozilla/5.0 (compatible; OfoqShariSchoolFeed/1.0)",
           "Accept":"text/html,application/xhtml+xml"}

# GitHub-hosted runners may not resolve Iranian education domains with their default DNS.
# Use DNS-over-HTTPS as a fallback for those hostnames while preserving TLS hostname validation.
_ORIGINAL_GETADDRINFO = socket.getaddrinfo
_DNS_CACHE = {}
def _doh_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _ORIGINAL_GETADDRINFO(host, port, family, type, proto, flags)
    except socket.gaierror:
        if not (host.endswith(".medu.ir") or host.endswith(".medu.gov.ir") or host.endswith(".tehranedu.ir")):
            raise
        if host not in _DNS_CACHE:
            addresses=[]
            for endpoint in ("https://cloudflare-dns.com/dns-query","https://dns.google/resolve"):
                try:
                    query=urllib.parse.urlencode({"name":host,"type":"A"})
                    request=urllib.request.Request(endpoint+"?"+query,headers={"Accept":"application/dns-json","User-Agent":"OfoqShariSchoolFeed/1.0"})
                    with urllib.request.urlopen(request,timeout=1.5) as response:
                        data=json.loads(response.read().decode("utf-8"))
                    addresses=[x.get("data") for x in data.get("Answer",[]) if x.get("type")==1]
                    if addresses: break
                except Exception:
                    continue
            _DNS_CACHE[host]=addresses
        addresses=_DNS_CACHE.get(host) or []
        if not addresses: raise
        socktype=type or socket.SOCK_STREAM
        protocol=proto or socket.IPPROTO_TCP
        return [(socket.AF_INET,socktype,protocol,"",(ip,port)) for ip in addresses]
socket.getaddrinfo = _doh_getaddrinfo
CLOSURE = re.compile(r"(تعطیل|تعطیلی|غیر\s*حضوری|مجازی|غیرحضوری|غیر فعال|غیرفعال)", re.I)
DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
MONTHS = {"فروردین":1,"اردیبهشت":2,"خرداد":3,"تیر":4,"مرداد":5,"شهریور":6,
          "مهر":7,"آبان":8,"آذر":9,"دی":10,"بهمن":11,"اسفند":12}
ALIASES = {
 "آذربایجان شرقی":["آذربایجان شرقی"],"آذربایجان غربی":["آذربایجان غربی"],
 "چهارمحال و بختیاری":["چهارمحال و بختیاری"],"خراسان جنوبی":["خراسان جنوبی"],
 "خراسان رضوی":["خراسان رضوی"],"خراسان شمالی":["خراسان شمالی"],
 "سیستان و بلوچستان":["سیستان و بلوچستان"],"کهگیلویه و بویراحمد":["کهگیلویه و بویراحمد"],
 "تهران":["استان تهران","شهر تهران","تهران"],"البرز":["استان البرز","البرز"],
}
ALIASES.update({p:[p] for p in PROVINCES if p not in ALIASES})
CITY_PROVINCE = {}
def norm(s):
    return re.sub(r"\s+"," ",(s or "").replace("ي","ی").replace("ك","ک")).strip()
def gregorian_from_jalali(y,m,d):
    try: return jdatetime.date(y,m,d).togregorian()
    except ValueError: return None
def jalali_year_for(gdate):
    return jdatetime.date.fromgregorian(date=gdate).year
def parse_dates(text, post_date):
    """Parse explicit dates and common Iranian closure ranges from official notices."""
    text = text.translate(DIGITS)
    found = []
    for m in re.finditer(r"(?<!\d)(14\d{2})[/-](\d{1,2})[/-](\d{1,2})(?!\d)", text):
        try:
            found.append(jdatetime.date(int(m.group(1)), int(m.group(2)), int(m.group(3))).togregorian())
        except ValueError:
            pass
    for m in re.finditer(r"(\d{1,2})\s*(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)(?:ماه)?", text):
        month = MONTHS[m.group(2)]
        year = jalali_year_for(post_date)
        dt = gregorian_from_jalali(year, month, int(m.group(1)))
        if dt and dt < post_date - timedelta(days=45):
            dt = gregorian_from_jalali(year + 1, month, int(m.group(1)))
        if dt:
            found.append(dt)

    if not found and re.search(r"فردا", text):
        found.append(post_date + timedelta(days=1))
    if not found and re.search(r"امروز", text):
        found.append(post_date)

    found = sorted(set(found))
    start = found[0] if found else None
    end = found[-1] if found else None

    month_end = re.search(r"تا\s+(?:پایان|آخر)\s+(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)(?:ماه)?", text)
    if month_end:
        target_month = MONTHS[month_end.group(1)]
        anchor = start or post_date
        year = jalali_year_for(anchor)
        current_month = jdatetime.date.fromgregorian(date=anchor).month
        if target_month < current_month:
            year += 1
        last_day = 31 if target_month <= 6 else 30 if target_month <= 11 else (30 if jdatetime.j_is_leap(year) else 29)
        month_last = gregorian_from_jalali(year, target_month, last_day)
        if month_last:
            if start is None:
                start = post_date
            if month_last >= start:
                end = month_last

    duration_words = {
        "یک": 1, "دو": 2, "سه": 3, "چهار": 4, "پنج": 5,
        "شش": 6, "شیش": 6, "هفت": 7, "هشت": 8, "نه": 9,
        "ده": 10, "یازده": 11, "دوازده": 12, "سیزده": 13,
        "چهارده": 14, "پانزده": 15
    }
    duration = re.search(r"به\s*مدت\s*(\d{1,2}|یک|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|یازده|دوازده|سیزده|چهارده|پانزده)\s*روز", text)
    if duration and start:
        token = duration.group(1)
        days = int(token) if token.isdigit() else duration_words[token]
        end = max(end or start, start + timedelta(days=max(0, days - 1)))

    if re.search(r"تا\s+(?:پایان|آخر)\s+هفته", text):
        anchor = start or post_date
        end_of_week = anchor + timedelta(days=(4 - anchor.weekday()) % 7)
        if start is None:
            start = post_date
        end = max(end or start, end_of_week)

    if start is None:
        return None, None
    return start, end or start
def known_cities(province):
    path=ROOT/"www/js/cities.js"
    if not path.exists(): return []
    source=path.read_text(encoding="utf-8")
    pattern=re.compile(r"\{\s*id:\s*'[^']+'\s*,\s*name:\s*'([^']+)'\s*,\s*prov:\s*'([^']+)'")
    return [norm(name) for name,prov in pattern.findall(source) if norm(prov)==norm(province)]
def make_notice(province, city, title, text, source_url, source_name, post_date):
    start,end=parse_dates(text,post_date)
    if not start: return None
    today=datetime.now(timezone(timedelta(hours=3,minutes=30))).date()
    if end < today-timedelta(days=1) or start > today+timedelta(days=20): return None
    grades=[]
    for label,pattern in [
      ("پیش‌دبستانی",r"پیش.?دبستان|کودکستان"),
      ("ابتدایی",r"ابتدایی"),
      ("متوسطه اول",r"متوسطه\s*اول|دوره اول متوسطه"),
      ("متوسطه دوم",r"متوسطه\s*دوم|دوره دوم متوسطه"),
      ("هنرستان",r"هنرستان|فنی.?حرفه.?ای|کاردانش")]:
        if re.search(pattern,text): grades.append(label)
    if not grades: grades=["همه مقاطع"]
    mode="غیرحضوری" if re.search(r"غیر\s*حضوری|مجازی",text) else "تعطیل"
    digest=hashlib.sha256((province+"|"+city+"|"+source_url+"|"+start.isoformat()).encode()).hexdigest()[:18]
    return {"id":"auto-"+digest,"type":"school_closure","active":True,"verified":True,
      "province":province,"city":city,"grades":grades,"date":start.isoformat(),"endAt":end.isoformat(),
      "mode":mode,"title":title[:180] or "اطلاعیه وضعیت مدارس",
      "reason":"بر اساس اطلاعیه منتشرشده در منبع رسمی آموزش‌وپرورش.",
      "sourceName":source_name,"sourceUrl":source_url}
def parse_official_channel(session):
    url=OFFICIAL_CHANNEL
    response=session.get(url,timeout=30); response.raise_for_status()
    soup=BeautifulSoup(response.text,"html.parser")
    notices=[]
    for msg in soup.select(".tgme_widget_message"):
        text_node=msg.select_one(".tgme_widget_message_text")
        if not text_node: continue
        text=norm(text_node.get_text(" ",strip=True))
        if not CLOSURE.search(text): continue
        time_node=msg.select_one("time[datetime]")
        try: post_date=datetime.fromisoformat(time_node["datetime"].replace("Z","+00:00")).astimezone(timezone(timedelta(hours=3,minutes=30))).date()
        except Exception: post_date=date.today()
        provinces=[]
        for province,aliases in ALIASES.items():
            if any(norm(alias) in text for alias in aliases): provinces.append(province)
        # Require at least one explicit province; never turn a nationwide headline into guessed local records.
        if not provinces: continue
        link_node=msg.select_one(".tgme_widget_message_date")
        source_url=link_node.get("href") if link_node and link_node.get("href") else url
        title=text[:150]
        for province in provinces:
            province_wide = bool(re.search(r"(تمام|کلیه|همه|سراسر).{0,35}(مدارس|مقاطع|کلاس)|مدارس.{0,25}استان",text))
            cities=["*"] if province_wide else [c for c in known_cities(province) if c and c in text]
            # If the notice names a city/district but it is not in the app's city table,
            # do not mislabel it as province-wide.
            city_scoped = bool(re.search(r"(شهرستان|شهرهای|شهرِ|شهر )",text))
            if not cities and not province_wide and city_scoped:
                continue
            if not cities:
                cities=["*"]
            for city in cities:
                item=make_notice(province,city,title,text,source_url,"مرکز اطلاع‌رسانی وزارت آموزش‌وپرورش (@irimedu)",post_date)
                if item: notices.append(item)
    return notices
def self_test():
    posted = date(2026, 12, 10)
    checks = [
        ("غیرحضوری شدن تمامی مدارس استان تهران تا پایان آذرماه", date(2026, 12, 10), date(2026, 12, 21)),
        ("مدارس استان هرمزگان از شنبه ۲۱ آذرماه به مدت سه روز غیرحضوری شد", date(2026, 12, 12), date(2026, 12, 14)),
    ]
    for sample, expected_start, expected_end in checks:
        actual = parse_dates(sample, posted)
        if actual != (expected_start, expected_end):
            raise SystemExit(f"Parser self-test failed: {sample!r}: {actual!r}")
    print("School closure parser self-test passed.")

def main():
    import sys
    if "--self-test" in sys.argv:
        self_test()
        return

    session = requests.Session()
    session.headers.update(HEADERS)
    channel_notices = []
    channel_error = None
    try:
        channel_notices = parse_official_channel(session)
    except Exception as exc:
        channel_error = str(exc)[:250]

    old = {}
    if OUT.exists():
        try:
            for item in json.loads(OUT.read_text(encoding="utf-8")).get("notices", []):
                if item.get("id"):
                    old[item["id"]] = item
        except Exception:
            pass

    for item in channel_notices:
        old[item["id"]] = item

    payload = {
        "schemaVersion": 2,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "notices": sorted(old.values(), key=lambda x: x.get("date", ""), reverse=True),
        "collector": {
            "sourceMode": "official_ministry_telegram",
            "officialChannel": "@irimedu",
            "officialChannelNoticeCount": len(channel_notices),
            "channelError": channel_error,
            "errorCount": 1 if channel_error else 0,
            "checkedPortals": [],
            "checkedCount": 0,
            "portalAttempts": 0,
            "portalNoticeCount": 0,
            "note": "Provincial portal polling is disabled because GitHub-hosted runners cannot reliably reach those hosts. The official Ministry channel publishes province-specific closure notices and consolidated provincial bulletins."
        }
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload["collector"], ensure_ascii=False))

if __name__ == "__main__":
    main()
