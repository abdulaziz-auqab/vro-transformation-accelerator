#!/usr/bin/env python3
"""Synchronizes data/vro_portfolio.json into js/data.js so the app works over both file:// and http://."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "vro_portfolio.json"
DST = ROOT / "js" / "data.js"


def main() -> None:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    DST.parent.mkdir(parents=True, exist_ok=True)
    DST.write_text(
        "// Auto-generated from data/vro_portfolio.json via scripts/sync_data.py\n"
        f"window.VRO_DATA = {payload};\n",
        encoding="utf-8",
    )
    print(f"Synced {SRC.name} -> {DST.relative_to(ROOT)} ({len(data['initiatives'])} initiatives, {len(data['regions'])} regions)")


if __name__ == "__main__":
    main()
