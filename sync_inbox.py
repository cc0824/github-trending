"""Process pending HTTP submissions in a disposable GitHub Actions checkout."""
import json
import subprocess
import sys
from datetime import datetime

from trending import ROOT, SHANGHAI


def process(path):
    payload = json.loads(path.read_bytes())
    stamp = datetime.fromisoformat(payload["captured_at"].replace("Z", "+00:00"))
    if stamp.tzinfo is None or path.stem != stamp.astimezone(SHANGHAI).date().isoformat():
        raise ValueError("Filename must match the Shanghai capture date")
    if payload.get("complete") is not True or payload.get("scope") != "daily/all-languages":
        raise ValueError("Expected an explicitly complete daily all-language snapshot")
    if any(row.get("images") for row in payload["projects"]):
        raise ValueError("HTTP submissions must use an empty images map")
    previous = ROOT / "data" / "daily" / path.name
    if previous.exists():
        recorded = datetime.fromisoformat(json.loads(previous.read_bytes())["captured_at"])
        if stamp < recorded:
            raise ValueError("A newer snapshot for this day is already archived")
    subprocess.run([sys.executable, str(ROOT / "trending.py"), "import", str(path)], check=True)
    path.unlink()


def main():
    failed = False
    for path in sorted((ROOT / "inbox").glob("*.json")):
        try:
            process(path)
        except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.CalledProcessError) as error:
            print(f"{path.name}: {error}", file=sys.stderr)
            failed = True
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
