import urllib.request
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sources = json.loads((root / "iptv_sources.json").read_text())["sources"]
target = root / "mbox_free.m3u"
entries = {}
def merge(body):
    if not body.lstrip("\ufeff").startswith("#EXTM3U"):
        raise ValueError("Invalid M3U")
    pending = []
    for line in body.splitlines():
        line = line.strip()
        if line.startswith("#EXTINF:"):
            pending = [line]
        elif pending and line.startswith("#"):
            pending.append(line)
        elif pending and line.startswith(("https://", "http://")):
            entries.setdefault(line, "\n".join(pending + [line]))
            pending = []
merge(target.read_text(encoding="utf-8"))
for url in sources:
    with urllib.request.urlopen(url, timeout=60) as response:
        merge(response.read().decode("utf-8-sig"))
target.write_text("#EXTM3U\n" + "\n".join(entries.values()) + "\n", encoding="utf-8")
print(f"{len(entries)} unique stream URLs")
