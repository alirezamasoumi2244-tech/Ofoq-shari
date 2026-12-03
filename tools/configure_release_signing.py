#!/usr/bin/env python3
"""Configure the generated Capacitor Android project for signed release builds."""
import os
from pathlib import Path

required = (
    "RELEASE_KEYSTORE_PASSWORD",
    "RELEASE_KEY_ALIAS",
    "RELEASE_KEY_PASSWORD",
)
missing = [name for name in required if not os.environ.get(name)]
if missing:
    raise SystemExit("Missing required GitHub Actions secrets: " + ", ".join(missing))

root = Path(__file__).resolve().parents[1]
gradle_file = root / "android" / "app" / "build.gradle"
keystore = root / "android" / "app" / "release.keystore"

if not gradle_file.is_file():
    raise SystemExit("Generated Android app Gradle file not found: " + str(gradle_file))
if not keystore.is_file() or keystore.stat().st_size == 0:
    raise SystemExit("Release keystore is missing or empty: " + str(keystore))

source = gradle_file.read_text(encoding="utf-8")
marker = "// Ofoq Shari release signing configuration"
if marker in source:
    print("Release signing configuration already present.")
else:
    source += """

// Ofoq Shari release signing configuration
android {
    signingConfigs {
        release {
            storeFile file("release.keystore")
            storePassword System.getenv("RELEASE_KEYSTORE_PASSWORD")
            keyAlias System.getenv("RELEASE_KEY_ALIAS")
            keyPassword System.getenv("RELEASE_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
        }
    }
}
"""
    gradle_file.write_text(source, encoding="utf-8")
    print("Configured release signing in android/app/build.gradle.")
