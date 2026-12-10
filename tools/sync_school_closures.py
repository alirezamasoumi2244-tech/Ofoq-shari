#!/usr/bin/env python3
"""Hourly school closure feed collector.

Primary: provincial education portals (official medu.ir domains).
Fallback: the Ministry of Education's official public Telegram channel @irimedu.
Never replaces a previously collected feed with an empty result.
"""
import json, re, time, hashlib, socket, urllib.request, urllib.parse
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse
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
PORTALS = dict(PROVINCES)
PORTALS["تهران - شهرستان‌ها"] = "https://www.teo.medu.ir/fa/"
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
                    with urllib.request.urlopen(request,timeout=2) as response:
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
    text = text.translate(DIGITS)
    found = []
    for m in re.finditer(r"(?<!\d)(14\d{2})[/-](\d{1,2})[/-](\d{1,2})(?!\d)", text):
        try: found.append(jdatetime.date(int(m.group(1)),int(m.group(2)),int(m.group(3))).togregorian())
        except ValueError: pass
    for m in re.finditer(r"(\d{1,2})\s*(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)(?:ماه)?", text):
        dt=gregorian_from_jalali(jalali_year_for(post_date),MONTHS[m.group(2)],int(m.group(1)))
        if dt: found.append(dt)
    if not found and re.search(r"فردا",text):
        found.append(post_date + timedelta(days=1))
    if not found and re.search(r"امروز",text):
        found.append(post_date)
    found=sorted(set(found))
    if not found: return None,None
    start=found[0]; end=found[-1]
    # Support "تا پایان [ماه]" by extending to the Jalali month end.
    month_end=re.search(r"تا\s+(?:پایان|آخر)\s+(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)",text)
    if month_end:
        jy=jalali_year_for(start); jm=MONTHS[month_end.group(1)]
        last_day=31 if jm<=6 else 30 if jm<=11 else (30 if jdatetime.j_is_leap(jy) else 29)
        converted=gregorian_from_jalali(jy,jm,last_day)
        if converted and converted>=start: end=converted
    return start,end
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
def portal_url_candidates(home):
    """Try current .gov.ir addresses first, then legacy .medu.ir hostnames."""
    parsed=urlparse(home)
    host=(parsed.hostname or "").lower().removeprefix("www.")
    sub=host.split(".")[0]
    candidates=[
        f"https://{sub}.medu.gov.ir/fa/",
        f"https://{sub}.medu.ir/fa/",
        f"https://www.{sub}.medu.ir/fa/",
    ]
    # Keep the configured address as a final fallback for non-standard portals.
    candidates.append(home)
    return list(dict.fromkeys(candidates))
def parse_provincial_portals(session):
    notices=[]; checked=[]; errors=[]
    for province,configured_home in PORTALS.items():
        province_name=province.replace(" - شهرستان‌ها","")
        response=None; used_home=None; attempts=[]
        for home in portal_url_candidates(configured_home):
            try:
                candidate=session.get(home,timeout=8)
                candidate.raise_for_status()
                response=candidate; used_home=home
                break
            except Exception as exc:
                attempts.append({"url":home,"error":str(exc)[:120]})
        if response is None:
            errors.append({"province":province_name,"url":configured_home,
                           "error":"All official portal host variants failed",
                           "attempts":attempts[:3]})
            continue
        try:
            soup=BeautifulSoup(response.text,"html.parser")
            checked.append(province_name)
            candidates={}
            for a in soup.select("a[href]"):
                title=norm(a.get_text(" ",strip=True)); href=urljoin(response.url,a.get("href",""))
                host=(urlparse(href).hostname or "").lower()
                if len(title)<5 or not (host.endswith("medu.ir") or host.endswith("medu.gov.ir") or host.endswith("tehranedu.ir")): continue
                if re.search(r"(مدرسه|تعطیل|غیر.?حضوری|آموزش|دانش.?آموز)",title): candidates[href]=title
            for article_url,title in list(candidates.items())[:20]:
                try:
                    article=session.get(article_url,timeout=6); article.raise_for_status()
                    page=BeautifulSoup(article.text,"html.parser")
                    date_node=page.select_one("time[datetime], time[content], meta[property='article:published_time']")
                    post_date=date.today()
                    if date_node:
                        raw=date_node.get("datetime") or date_node.get("content")
                        if raw:
                            try: post_date=datetime.fromisoformat(raw.replace("Z","+00:00")).date()
                            except Exception: pass
                    for node in page(["script","style","nav","footer","header"]): node.decompose()
                    body=norm(page.get_text(" ",strip=True)); combined=title+" "+body[:20000]
                    if not CLOSURE.search(combined): continue
                    item=make_notice(province_name,"*",title,combined,article_url,
                        "اداره‌کل آموزش‌وپرورش "+province_name,post_date)
                    if item: notices.append(item)
                except Exception as exc:
                    errors.append({"province":province_name,"url":article_url,"error":str(exc)[:150]})
        except Exception as exc:
            errors.append({"province":province_name,"url":used_home,"error":str(exc)[:150]})
    return notices,checked,errors
def main():
    session=requests.Session(); session.headers.update(HEADERS)
    portal_notices,checked,errors=parse_provincial_portals(session)
    channel_notices=[]; channel_error=None
    try: channel_notices=parse_official_channel(session)
    except Exception as exc: channel_error=str(exc)[:250]
    old={}
    if OUT.exists():
        try:
            for item in json.loads(OUT.read_text(encoding="utf-8")).get("notices",[]):
                if item.get("id"): old[item["id"]]=item
        except Exception: pass
    fresh=portal_notices+channel_notices
    for item in fresh: old[item["id"]]=item
    # Do not erase a previously good feed when every source is temporarily unreachable.
    payload={"schemaVersion":2,"updatedAt":datetime.now(timezone.utc).isoformat(),
      "notices":sorted(old.values(),key=lambda x:x.get("date",""),reverse=True),
      "collector":{"checkedPortals":checked,"checkedCount":len(checked),"portalAttempts":len(PORTALS),
        "portalNoticeCount":len(portal_notices),"officialChannel":"@irimedu",
        "officialChannelNoticeCount":len(channel_notices),"channelError":channel_error,
        "errorCount":len(errors)+(1 if channel_error else 0),"errors":errors[:30]}}
    OUT.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(payload["collector"],ensure_ascii=False))
if __name__=="__main__": main()
