#!/usr/bin/env python3
"""Configure the generated Capacitor Android project for a signed release build."""
import os
import re
import sys

app_gradle = "android/app/build.gradle"
keystore = "android/app/release.keystore"
if not os.path.isfile(app_gradle):
    sys.exit("android/app/build.gradle not found; run Capacitor Android preparation first.")
if not os.path.isfile(keystore):
    sys.exit("Release keystore not found at android/app/release.keystore.")

text = open(app_gradle, encoding="utf-8").read()

if "signingConfigs {" not in text:
    match = re.search(r"(?m)^(\\s*)buildTypes\\s*\\{", text)
    if not match:
        sys.exit("Could not locate buildTypes block in app/build.gradle.")
    indent = match.group(1)
    signing = (
        indent + "signingConfigs {\\n" +
        indent + "    release {\\n" +
        indent + "        storeFile file('release.keystore')\\n" +
        indent + "        storePassword System.getenv('RELEASE_KEYSTORE_PASSWORD')\\n" +
        indent + "        keyAlias System.getenv('RELEASE_KEY_ALIAS')\\n" +
        indent + "        keyPassword System.getenv('RELEASE_KEY_PASSWORD')\\n" +
        indent + "    }\\n" +
        indent + "}\\n"
    )
    text = text[:match.start()] + signing + text[match.start():]

# Find the buildTypes block, then its release block, respecting nested braces.
bt = re.search(r"buildTypes\\s*\\{", text)
if not bt:
    sys.exit("Could not locate buildTypes block after adding signing config.")
def block_end(source, opening):
    depth = 0
    for i in range(opening, len(source)):
        if source[i] == "{":
            depth += 1
        elif source[i] == "}":
            depth -= 1
            if depth == 0:
                return i
    return -1

bt_open = text.find("{", bt.start())
bt_end = block_end(text, bt_open)
release = re.search(r"\\brelease\\s*\\{", text[bt_open:bt_end])
if not release:
    sys.exit("Could not locate release buildType.")
release_open = bt_open + release.end() - 1
release_end = block_end(text, release_open)
release_body = text[release_open + 1:release_end]
if "signingConfig" not in release_body:
    text = text[:release_open + 1] + "\\n            signingConfig signingConfigs.release" + text[release_open + 1:]

open(app_gradle, "w", encoding="utf-8").write(text)
print("Release signing configuration applied (credentials are read from environment only).")
