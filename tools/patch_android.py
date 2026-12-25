#!/usr/bin/env python3
"""Overlays AzanGo's Kotlin sources onto the Capacitor-generated android/ project. Safe to run repeatedly."""
import json, os, re, shutil, sys

# ════════════════════════════════════════════════════════════════════════════
# تبلیغات تپسل — فقط بنر بومی (Native Banner)
#
# ✅ شناسه اپلیکیشن (App Key) تپسل از نسخه ۲.۱.۱ وارد شده است؛ دیگر نیازی به
#    کار دستی نیست. اگر روزی خواستید کلید را عوض کنید، همین خط پایین را ویرایش
#    کنید و یک‌بار دیگر اجرا کنید:
#
#        python3 tools/patch_android.py && npx cap sync android
#
#    فضاهای تبلیغاتی (Zone IDs) داخل فایل native/kotlin/AzanAds.kt تنظیم شده‌اند.
# ════════════════════════════════════════════════════════════════════════════
ADIVERY_APP_KEY = "4a24d53f-b4ae-47dc-a3a3-7417ed51894f"
ADIVERY_VERSION = "4.10.0"
MYKET_PUBLIC_KEY = "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCxUxdYJP8Ss7lCr2S7IXYgQ+5Sqmj1wWjzvsuqH7AuARVE/M6SmvnrLRVzVhShnnZWP1b7vFqGI6jF9zGXExHXnP7eJgvkgoQ0psRky/gCEgzVbicuwQf4aKD9XSXdpXTHumtnnN0K/Y0ICsuCq6H+bP+Lz1Pk43tQy5UDuSQwnQIDAQAB"
MYKET_BILLING_VERSION = "2.2"

# Android build toolchain
AGP_VERSION = "8.7.3"
GRADLE_VERSION = "8.9"
COMPILE_SDK = 35

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "android")
if not os.path.isdir(A):
    sys.exit("android/ not found. Run: npx cap add android")

app_id = json.load(open(os.path.join(ROOT, "capacitor.config.json")))["appId"]
pkg_dir = os.path.join(A, "app/src/main/java", *app_id.split("."))
os.makedirs(pkg_dir, exist_ok=True)

# 1) Kotlin sources (replace Java MainActivity)
for f in os.listdir(os.path.join(ROOT, "native/kotlin")):
    if f.endswith(".kt"):
        txt = open(os.path.join(ROOT, "native/kotlin", f), encoding="utf-8").read()
        for old_pkg in ("ir.azango.app", "com.ofoqshari.bz"):
            txt = txt.replace("package " + old_pkg, "package " + app_id).replace(old_pkg + ".", app_id + ".")
        open(os.path.join(pkg_dir, f), "w", encoding="utf-8").write(txt)
# built-in azan audio -> res/raw
raw_src = os.path.join(ROOT, "native/res/raw")
if os.path.isdir(raw_src):
    raw_dst = os.path.join(A, "app/src/main/res/raw")
    os.makedirs(raw_dst, exist_ok=True)
    for f in os.listdir(raw_src):
        shutil.copy2(os.path.join(raw_src, f), os.path.join(raw_dst, f))
# widget layouts + their drawable shapes (wgt_bg, wgt_chip, ...) + provider info
for sub in ("layout", "xml", "drawable", "mipmap-anydpi-v26"):
    src = os.path.join(ROOT, "native/res", sub)
    if not os.path.isdir(src):
        continue
    dst = os.path.join(A, "app/src/main/res", sub)
    os.makedirs(dst, exist_ok=True)
    for f in os.listdir(src):
        if f.endswith(".xml"):
            shutil.copy2(os.path.join(src, f), os.path.join(dst, f))

java_main = os.path.join(pkg_dir, "MainActivity.java")
if os.path.exists(java_main):
    os.remove(java_main)

# 2) AndroidManifest.xml
mp = os.path.join(A, "app/src/main/AndroidManifest.xml")
m = open(mp, encoding="utf-8").read()
if "AzanReceiver" not in m:
    perms = open(os.path.join(ROOT, "native/manifest_permissions.xml"), encoding="utf-8").read()
    comps = open(os.path.join(ROOT, "native/manifest_components.xml"), encoding="utf-8").read().replace("ir.azango.app.", app_id + ".").replace("com.ofoqshari.bz.", app_id + ".")
    m = m.replace("</application>", comps + "    </application>", 1)
    m = m.replace("</manifest>", perms + "</manifest>", 1)
    m = m.replace("<application", '<application android:supportsRtl="true"', 1) if "supportsRtl" not in m else m
    open(mp, "w", encoding="utf-8").write(m)
else:
    # پروژهٔ از قبل پچ‌شده: مجوزهای لازم تپسل را در صورت نبودن اضافه کن
    extra = ""
    if "com.google.android.gms.permission.AD_ID" not in m:
        extra += '    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />\n'
    if "android.permission.INTERNET" not in m:
        extra += '    <uses-permission android:name="android.permission.INTERNET" />\n'
    if "android.permission.ACCESS_NETWORK_STATE" not in m:
        extra += '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n'
    if extra:
        m = m.replace("</manifest>", extra + "</manifest>", 1)
        open(mp, "w", encoding="utf-8").write(m)

# 2b) Remove Tapsell metadata left by earlier builds; Adivery is configured in MainActivity.
mp = os.path.join(A, "app/src/main/AndroidManifest.xml")
m = open(mp, encoding="utf-8").read()
m = re.sub(r'\s*<meta-data\s+android:name="ir\.tapsell[^"]*"[^>]*/>', '', m, flags=re.S)
open(mp, "w", encoding="utf-8").write(m)

# 3) Gradle: enable Kotlin
rg = os.path.join(A, "build.gradle")
g = open(rg, encoding="utf-8").read()
if "kotlin-gradle-plugin" not in g:
    g, n = re.subn(r"(\n\s*classpath\s+['\"]com\.android\.tools\.build:gradle:[^'\"]+['\"])",
                   r"\1\n        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:2.1.10'", g, count=1)
    if n == 0:
        sys.exit("Could not patch android/build.gradle - add the Kotlin classpath manually (see README).")
    open(rg, "w", encoding="utf-8").write(g)

ag = os.path.join(A, "app/build.gradle")
b = open(ag, encoding="utf-8").read()
if "kotlin-android" not in b:
    b = re.sub(r"(apply plugin:\s*['\"]com\.android\.application['\"])", r"\1\napply plugin: 'kotlin-android'", b, count=1)
    b += "\nandroid {\n    kotlinOptions { jvmTarget = '17' }\n}\n"
    open(ag, "w", encoding="utf-8").write(b)

# 4) App name
sp = os.path.join(A, "app/src/main/res/values/strings.xml")
if os.path.exists(sp):
    s = open(sp, encoding="utf-8").read()
    s = re.sub(r'(<string name="app_name">)[^<]*(</string>)', r"\1افق شرعی\2", s)
    s = re.sub(r'(<string name="title_activity_main">)[^<]*(</string>)', r"\1افق شرعی\2", s)
    open(sp, "w", encoding="utf-8").write(s)

# 5) App icon — generate every launcher density from the supplied square artwork.
from PIL import Image
res_root = os.path.join(A, "app/src/main/res")
# Prefer the known-good PNG. A malformed optional JPG must never break the APK build.
icon_path = os.path.join(ROOT, "native/res/icon.png")
if not os.path.isfile(icon_path):
    uploaded_jpg = os.path.join(ROOT, "icon.jpg")
    if os.path.isfile(uploaded_jpg):
        icon_path = uploaded_jpg
if os.path.isfile(icon_path):
    artwork = Image.open(icon_path).convert("RGBA")
    launcher_sizes = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    foreground_sizes = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    for density, size in launcher_sizes.items():
        folder = os.path.join(res_root, "mipmap-" + density)
        os.makedirs(folder, exist_ok=True)
        resized = artwork.resize((size, size), Image.Resampling.LANCZOS)
        for filename in ("ic_launcher.png", "ic_launcher_round.png"):
            resized.save(os.path.join(folder, filename), format="PNG", optimize=True)
    for density, size in foreground_sizes.items():
        folder = os.path.join(res_root, "mipmap-" + density)
        os.makedirs(folder, exist_ok=True)
        # Keep the complete submitted artwork as the adaptive-icon background.
        # A transparent foreground prevents Android safe-zone crop from zooming the logo.
        artwork.resize((size, size), Image.Resampling.LANCZOS).save(
            os.path.join(folder, "ic_launcher_background.png"), format="PNG", optimize=True
        )
        Image.new("RGBA", (size, size), (0, 0, 0, 0)).save(
            os.path.join(folder, "ic_launcher_foreground.png"), format="PNG", optimize=True
        )
    adaptive_dir = os.path.join(res_root, "mipmap-anydpi-v26")
    os.makedirs(adaptive_dir, exist_ok=True)
    adaptive_xml = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n'
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        with open(os.path.join(adaptive_dir, name), "w", encoding="utf-8") as f:
            f.write(adaptive_xml)
    print("Exact submitted Ofoq Shari artwork applied without cropping or foreground zoom")
else:
    print("Warning: native/res/icon.png not found; keeping existing launcher icons")

# Adaptive launcher background stays black to match the submitted artwork.
bg_candidates = [
    os.path.join(res_root, "values", "ic_launcher_background.xml"),
    os.path.join(res_root, "values", "colors.xml"),
]
for bg in bg_candidates:
    if not os.path.isfile(bg):
        continue
    txt = open(bg, encoding="utf-8").read()
    if "ic_launcher_background" in txt:
        txt2 = re.sub(
            r'(<color\s+name="ic_launcher_background">)[^<]*(</color>)',
            r"\1#000000\2",
            txt,
        )
        if txt2 != txt:
            open(bg, "w", encoding="utf-8").write(txt2)
            print("Updated adaptive icon background to black")
        break

# 6) Adivery Android SDK — Native ads only (no banner/interstitial fallback).
ag = os.path.join(A, "app/build.gradle")
b = open(ag, encoding="utf-8").read()
b = re.sub(r'^\s*implementation\s+["\']ir\.tapsell[^"\']*["\']\s*\n', '', b, flags=re.M)
b = re.sub(r'^\s*implementation\s+["\']com\.adivery:sdk:[^"\']+["\']\s*\n', '', b, flags=re.M)
dependency = "implementation 'com.adivery:sdk:" + ADIVERY_VERSION + "'"
if dependency not in b:
    if "dependencies {" in b:
        b = b.replace("dependencies {", "dependencies {\n    " + dependency, 1)
    else:
        b += "\n\ndependencies {\n    " + dependency + "\n}\n"
open(ag, "w", encoding="utf-8").write(b)
print("Adivery SDK applied:", ADIVERY_APP_KEY, "(SDK " + ADIVERY_VERSION + ")")

# 6a) WorkManager is required for GitHub announcement checks.
work_dependency = "implementation 'androidx.work:work-runtime-ktx:2.10.5'"
if work_dependency not in b:
    b = b.replace("dependencies {", "dependencies {\n    " + work_dependency, 1)
    open(ag, "w", encoding="utf-8").write(b)
    print("WorkManager added for GitHub announcements")

# 6b) Myket in-app billing — one-time consumable support purchase.
# The RSA public key is a public verification key, not a private credential.
settings_file = os.path.join(A, "settings.gradle")
if os.path.isfile(settings_file):
    settings = open(settings_file, encoding="utf-8").read()
    # Capacitor root build.gradle declares Google/Maven repositories. Avoid a FAIL_ON_PROJECT_REPOS conflict.
    settings = settings.replace("RepositoriesMode.FAIL_ON_PROJECT_REPOS", "RepositoriesMode.PREFER_PROJECT")
    settings = settings.replace("RepositoriesMode.PREFER_SETTINGS", "RepositoriesMode.PREFER_PROJECT")
    if "https://maven.myket.ir" not in settings:
        start = settings.find("dependencyResolutionManagement")
        if start >= 0:
            repo_pos = settings.find("repositories", start)
            open_pos = settings.find("{", repo_pos)
            if repo_pos < 0 or open_pos < 0:
                raise SystemExit("Could not locate dependency repositories in android/settings.gradle")
            settings = settings[:open_pos + 1] + "\n        maven { url 'https://maven.myket.ir' }" + settings[open_pos + 1:]
        else:
            settings += """

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.PREFER_PROJECT)
    repositories {
        google()
        mavenCentral()
        maven { url 'https://maven.myket.ir' }
    }
}
"""
        open(settings_file, "w", encoding="utf-8").write(settings)

b = open(ag, encoding="utf-8").read()
billing_dep = "implementation 'ir.myket:billing:" + MYKET_BILLING_VERSION + "'"
if billing_dep not in b:
    b = b.replace("dependencies {", "dependencies {\n    " + billing_dep, 1)

if "marketApplicationId" not in b:
    default_config = f'''        manifestPlaceholders["marketApplicationId"] = "ir.mservices.market"
        manifestPlaceholders["marketBindAddress"] = "ir.mservices.market.InAppBillingService.BIND"
        manifestPlaceholders["marketPermission"] = "ir.mservices.market.BILLING"
        buildConfigField "String", "IAB_PUBLIC_KEY", '"{MYKET_PUBLIC_KEY}"'
'''
    b, n = re.subn(r"(defaultConfig\s*\{)", r"\1\n" + default_config, b, count=1)
    if n == 0:
        raise SystemExit("Could not add Myket configuration to android/app/build.gradle")

if "buildFeatures" not in b:
    b, n = re.subn(r"(android\s*\{)", r"\1\n    buildFeatures { buildConfig true }", b, count=1)
    if n == 0:
        raise SystemExit("Could not enable BuildConfig generation in android/app/build.gradle")

open(ag, "w", encoding="utf-8").write(b)
print("Myket Billing SDK applied:", MYKET_BILLING_VERSION, "(SKU support_ofoq)")


# 7) ارتقای ابزارهای اندروید — برای androidx.work:2.10.5 (وابستگی تپسل) compileSdk 35 لازم است.
#    AGP/Gradle/compileSdk قالب Capacitor به‌طور خودکار بالا می‌بریم (idempotent).
def _ver(s):
    return tuple(int(x) for x in s.split(".") if x.isdigit())

# 7a) Android Gradle Plugin در android/build.gradle
bg = os.path.join(A, "build.gradle")
g = open(bg, encoding="utf-8").read()
mg = re.search(r"com\.android\.tools\.build:gradle:([\d.]+)", g)
if mg:
    cur = mg.group(1).rstrip(".")
    if _ver(cur) < _ver(AGP_VERSION):
        g = g.replace("com.android.tools.build:gradle:" + cur,
                      "com.android.tools.build:gradle:" + AGP_VERSION)
        open(bg, "w", encoding="utf-8").write(g)
        print("AGP upgraded:", cur, "->", AGP_VERSION)
    else:
        print("AGP already", cur)
else:
    print("Warning: AGP classpath not found in android/build.gradle — upgrade manually to", AGP_VERSION)

# Project repositories take precedence in PREFER_PROJECT mode; include Myket here too.
if "https://maven.myket.ir" not in g:
    g2, n = re.subn(
        r"(allprojects\s*\{\s*repositories\s*\{)",
        r"\1\n        maven { url 'https://maven.myket.ir' }",
        g, count=1
    )
    if n:
        g = g2
        open(bg, "w", encoding="utf-8").write(g)
        print("Myket Maven repository added to allprojects")
    else:
        print("Warning: allprojects repositories block not found; Myket repository remains in settings.gradle")

# 7b) Gradle wrapper (gradle-wrapper.properties)
wp = os.path.join(A, "gradle", "wrapper", "gradle-wrapper.properties")
if os.path.isfile(wp):
    w = open(wp, encoding="utf-8").read()
    mw = re.search(r"gradle-([\d.]+)-(bin|all)\.zip", w)
    if mw:
        cur = mw.group(1)
        if _ver(cur) < _ver(GRADLE_VERSION):
            w = w.replace("gradle-" + cur + "-" + mw.group(2) + ".zip",
                          "gradle-" + GRADLE_VERSION + "-" + mw.group(2) + ".zip")
            open(wp, "w", encoding="utf-8").write(w)
            print("Gradle wrapper upgraded:", cur, "->", GRADLE_VERSION)
        else:
            print("Gradle wrapper already", cur)

# 7c) compileSdkVersion در variables.gradle (قالب Capacitor) یا مستقیماً در app/build.gradle
vfile = os.path.join(A, "variables.gradle")
bumped = False
if os.path.isfile(vfile):
    v = open(vfile, encoding="utf-8").read()
    v2 = re.sub(r"(compileSdkVersion\s*:\s*)(\d+)",
                lambda m: m.group(1) + str(COMPILE_SDK) if int(m.group(2)) < COMPILE_SDK else m.group(0),
                v)
    v2 = re.sub(r"(compileSdkVersion\s*=\s*)(\d+)",
                lambda m: m.group(1) + str(COMPILE_SDK) if int(m.group(2)) < COMPILE_SDK else m.group(0),
                v2)
    if v2 != v:
        open(vfile, "w", encoding="utf-8").write(v2)
        print("compileSdkVersion bumped to", COMPILE_SDK, "(variables.gradle)")
        bumped = True
if not bumped:
    b = open(ag, encoding="utf-8").read()
    b2 = re.sub(r"(compileSdk(?:Version)?\s+)(\d+)",
                lambda m: m.group(1) + str(COMPILE_SDK) if int(m.group(2)) < COMPILE_SDK else m.group(0),
                b, count=1)
    if b2 != b:
        open(ag, "w", encoding="utf-8").write(b2)
        print("compileSdk bumped to", COMPILE_SDK, "(app/build.gradle)")

print("Ofoq Shari native overlay applied for", app_id)
