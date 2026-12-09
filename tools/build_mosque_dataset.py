#!/usr/bin/env python3
"""Build a compact, offline mosque index from an OpenStreetMap GeoJSON extract.

OpenStreetMap data is available under the Open Database License (ODbL).
"""
import json
import sys
from pathlib import Path

from shapely.geometry import shape


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: build_mosque_dataset.py input.geojson output.json")
    source, target = map(Path, sys.argv[1:])
    data = json.loads(source.read_text(encoding="utf-8"))
    rows = []
    seen = set()
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        amenity = props.get("amenity")
        religion = props.get("religion")
        if amenity != "mosque" and props.get("building") != "mosque" and not (amenity == "place_of_worship" and religion == "muslim"):
            continue
        geometry = feature.get("geometry")
        if not geometry:
            continue
        try:
            point = shape(geometry).representative_point()
            lat, lon = float(point.y), float(point.x)
        except Exception:
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        name = (props.get("name:fa") or props.get("name") or props.get("name:ar")
                or props.get("name:en") or "مسجد")
        street = props.get("addr:street") or ""
        city = props.get("addr:city") or props.get("addr:town") or ""
        address = "، ".join(x for x in (street, city) if x)
        osm_id = str(props.get("@id") or props.get("id") or props.get("osm_id") or "")
        dedupe = (round(lat, 5), round(lon, 5), name.strip())
        if dedupe in seen:
            continue
        seen.add(dedupe)
        rows.append({
            "id": osm_id,
            "name": str(name).strip()[:160],
            "address": str(address).strip()[:180],
            "lat": round(lat, 6),
            "lon": round(lon, 6),
        })
    rows.sort(key=lambda x: (x["name"], x["id"]))
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": "OpenStreetMap contributors",
        "coverage": "Iran - mapped mosque features in the Geofabrik Iran extract",
        "license": "ODbL-1.0",
        "generatedAt": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
        "count": len(rows),
        "mosques": rows,
    }
    target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Generated {len(rows)} offline mosque records: {target} ({target.stat().st_size} bytes)")
    if len(rows) < 100:
        raise SystemExit("Dataset unexpectedly small; refusing to build an incomplete APK")


if __name__ == "__main__":
    main()
