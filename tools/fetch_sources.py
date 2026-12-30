"""Downloads the exact Wikipedia page versions the material cards were read from.
Run: python tools/fetch_sources.py <wiki-dir>, then python tools/build_cards.py <wiki-dir> data-sources/materials-project.json"""
import json, pathlib, sys, time, urllib.parse, urllib.request
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
ids = json.load(open("data-sources/wikipedia-revisions.json"))
want = list(ids.values())
for i in range(0, len(want), 12):
    q = urllib.parse.urlencode(dict(action="query", prop="revisions", revids="|".join(map(str, want[i:i + 12])), rvprop="ids|content|timestamp", rvslots="main", format="json", formatversion=2)).encode()
    for attempt in range(6):
        try: pages = json.load(urllib.request.urlopen(urllib.request.Request("https://en.wikipedia.org/w/api.php", q, {"User-Agent": "materials-card-check/0.1 (generic script)"})))["query"]["pages"]; break
        except Exception as e: print("waiting:", e); time.sleep(8)
    else: sys.exit("Wikipedia didn't answer")
    for p in pages:
        r = p["revisions"][0]
        (out / (p["title"].replace("/", "_") + ".json")).write_text(json.dumps(dict(title=p["title"], revid=r["revid"], ts=r["timestamp"], text=r["slots"]["main"]["content"])), encoding="utf8"); print(p["title"], r["revid"])
    time.sleep(1)
