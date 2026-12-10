#!/usr/bin/env python3
"""Collect explicitly dated school-closure notices from official provincial MoE portals.

Only articles hosted on the listed medu.ir portals are eligible. The collector is
intentionally conservative: it emits a notice only when the article contains a
clear closure/remote-learning phrase AND an explicit Jalali or Gregorian date.
"""
import json, re, time, hashlib
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlparse
import requests
from bs4 import BeautifulSoup
import jdatetime

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "www/data/school-closures.json"
PROVINCES = {
 "آذربایجان شرقی":"https://ea.medu.ir/fa/","آذربایجان غربی":"https://wa.medu.ir/fa/",
 "اردبیل":"https://arta.medu.ir/fa/","اصفهان":"https://isf.medu.ir/fa/","البرز":"https://alborz.medu.ir/fa/",
 "ایلام":"https://ilam.medu.ir/fa/","بوشهر":"https://bushehr.medu.ir/fa/","تهران":"https://tehran.medu.ir/fa/",
 "چهارمحال و بختیاری":"https://chb.medu.ir/fa/","خراسان جنوبی":"https://skh.medu.ir/fa/",
 "خراسان رضوی":"https://razavi.medu.ir/fa/","خراسان شمالی":"https://khn.medu.ir/fa/",
 "خوزستان":"https://khouz.medu.ir/fa/","زنجان":"https://zanjan.medu.ir/fa/","سمنان":"https://semnan.medu.ir/fa/",
 "سیستان و بلوچستان":"https://sb.medu.ir/fa/","فارس":"https://fars.medu.ir/fa/","قزوین":"https://caspian.medu.ir/fa/",
 "قم":"https://qom.medu.ir/fa/","کردستان":"https://kurd.medu.ir/fa/","کرمان":"https://kerman.medu.ir/fa/",
 "کرمانشاه":"https://kermanshah.medu.ir/fa/","کهگیلویه و بویراحمد":"https://kb.medu.ir/fa/",
 "گلستان":"https://golestan.medu.ir/fa/","گیلان":"https://guilan.medu.ir/fa/","لرستان":"https://lorestan.medu.ir/fa/",
 "مازندران":"https://mazand.medu.ir/fa/","مرکزی":"https://markazi.medu.ir/fa/","هرمزگان":"https://hormozgan.medu.ir/fa/",
 "همدان":"https://hamedan.medu.ir/fa/","یزد":"https://yazd.medu.ir/fa/",
}
# Tehran's separate districts portal is included as well as the city portal.
TEHRAN_EXTRA = "https://teo.medu.ir/fa/"
HEADERS = {"User-Agent":"OfoqShariSchoolNoticeBot/1.0 (+https://github.com/alirezamasoumi2244-tech/Ofoq-shari)",
           "Accept":"text/html,application/xhtml+xml"}
CLOSURE = re.compile(r"(تعطیل|تعطیلی|غیرحضوری|غیر حضوری|مجازی|دورکار).{0,45}(مدرسه|کلاس|آموزش|دانش.?آموز)|(مدرسه|کلاس|آموزش).{0,45}(تعطیل|غیرحضوری|غیر حضوری|مجازی)", re.I)
SCOPE = re.compile(r"(تمام|کلیه|همه|سراسر).{0,35}(مدارس|مدرسه|مراکز آموزشی)|مدارس.{0,30}(استان|شهرستان)", re.I)
DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
DATE_RE = re.compile(r"(?<!\d)(14\d{2})[/-](0?[1-9]|1[0-2])[/-](0?[1-9]|[12]\d|3[01])(?!\d)|(?<!\d)(20\d{2})[/-](0?[1-9]|1[0-2])[/-](0?[1-9]|[12]\d|3[01])(?!\d)")

def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()

def extract_date(text):
    text = text.translate(DIGITS)
    m = DATE_RE.search(text)
    if not m: return None
    a = m.group(1) or m.group(5)
    b = int(m.group(2) or m.group(6)); c = int(m.group(3) or m.group(7))
    try:
        if a.startswith("14"):
            return jdatetime.date(int(a), b, c).togregorian().isoformat()
        return date(int(a), b, c).isoformat()
    except ValueError:
        return None

def host_allowed(url, portal):
    h = (urlparse(url).hostname or "").lower()
    return h == (urlparse(portal).hostname or "").lower() or h.endswith(".medu.ir")

def known_cities(province):
    source = (ROOT / "www/js/cities.js").read_text(encoding="utf-8")
    pattern = re.compile(r"\{\s*id:\s*'[^']+'\s*,\s*name:\s*'([^']+)'\s*,\s*prov:\s*'([^']+)'")
    return [name for name, prov in pattern.findall(source) if prov == province]

def main():
    session = requests.Session(); session.headers.update(HEADERS)
    notices, checked, errors = [], [], []
    portals = dict(PROVINCES); portals["تهران - شهرستان‌ها"] = TEHRAN_EXTRA
    for province, home in portals.items():
        try:
            resp = session.get(home, timeout=18); resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "html.parser")
            candidates = {}
            for a in soup.select("a[href]"):
                title = clean(a.get_text(" ", strip=True))
                href = urljoin(resp.url, a.get("href", ""))
                if len(title) < 5 or not host_allowed(href, home): continue
                if re.search(r"(مدرسه|تعطیل|غیر.?حضوری|آموزش|دانش.?آموز)", title, re.I):
                    candidates[href] = title
            checked.append(province)
            for url, link_title in list(candidates.items())[:12]:
                try:
                    article = session.get(url, timeout=15); article.raise_for_status()
                    page = BeautifulSoup(article.text, "html.parser")
                    for node in page(["script","style","nav","footer","header"]): node.decompose()
                    body = clean(page.get_text(" ", strip=True))
                    combined = link_title + " " + body[:18000]
                    if not CLOSURE.search(combined): continue
                    # Only use a date close to the closure statement, not unrelated footer dates.
                    closure_pos = next((m.start() for m in CLOSURE.finditer(combined)), 0)
                    window = combined[max(0, closure_pos-180):closure_pos+650]
                    start = extract_date(window)
                    if not start: continue
                    if not (date.today().isoformat() <= start <= date.fromordinal(date.today().toordinal()+14).isoformat()):
                        continue
                    province_name = province.replace(" - شهرستان‌ها","")
                    cities = ["*"] if SCOPE.search(window) else [
                        name for name in known_cities(province_name) if name in window
                    ]
                    if not cities: continue
                    title = link_title[:140] or "اطلاعیه وضعیت مدارس"
                    for city in cities:
                        digest = hashlib.sha256((province+"|"+city+"|"+url+"|"+start).encode()).hexdigest()[:16]
                        notices.append({
                          "id":"auto-"+digest,"type":"school_closure","active":True,"verified":True,
                          "province":province_name,"city":city,"grades":["همه مقاطع"],
                          "date":start,"endAt":start,"mode":"غیرحضوری / تعطیلی حضوری",
                          "title":title,"reason":"اطلاعیه از درگاه رسمی آموزش‌وپرورش استان دریافت شده است.",
                          "sourceName":"اداره‌کل آموزش‌وپرورش "+province,
                          "sourceUrl":url
                        })
                    time.sleep(0.25)
                except Exception as exc:
                    errors.append({"province":province,"url":url,"error":str(exc)[:180]})
        except Exception as exc:
            errors.append({"province":province,"url":home,"error":str(exc)[:180]})
    # Deduplicate and retain active/current records; keep old entries as archive.
    old = {}
    if OUT.exists():
        try:
            for item in json.loads(OUT.read_text(encoding="utf-8")).get("notices", []):
                if item.get("id"): old[item["id"]] = item
        except Exception: pass
    for item in notices: old[item["id"]] = item
    payload = {"schemaVersion":2,"updatedAt":date.today().isoformat(),
               "notices":sorted(old.values(),key=lambda x:x.get("date",""),reverse=True),
               "collector":{"checkedPortals":checked,"checkedCount":len(checked),
                            "candidateCount":len(notices),"errorCount":len(errors),
                            "errors":errors[:40]}}
    OUT.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(payload["collector"],ensure_ascii=False))
if __name__ == "__main__": main()
