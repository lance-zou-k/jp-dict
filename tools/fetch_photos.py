"""Download freely licensed photos from Wikimedia Commons for the game.

python tools/fetch_photos.py  -> game/img/photo/<id>.webp + game/data/credits.json
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "JpDictStudyBot/0.1 (personal non-commercial study app; low volume)"}
PHOTOS = {
    "kaminarimon": "File:Kaminarimon Gate of Sensoji Temple.JPG",
    "nakamise": "File:Nakamise-Dōri, Asakusa (9409495501).jpg",
    "nakamise_rain": "File:Nakamise-Dōri, Asakusa on a rainy evening (9409049063).jpg",
    "nakamise_1895": "File:Nakamise-dori in Asakusa (1895).jpg",
    "hozomon": "File:Hozomon and pagoda, Sensoji Temple, Asakusa, Tokyo.jpg",
    "pagoda": "File:Five-storied Pagoda, Sensoji 2019.jpg",
    "hondo": "File:Main Hall, Sensoji 20241019.jpg",
    "omikuji": "File:Sensoji support Omikudji kyo.jpg",
    "jinja": "File:Asakusa Shrine 2024.jpg",
    "sanja": "File:Sanja Matsuri 20230520a.jpg",
    "hanayashiki": "File:Asakusa Hanayashiki -01.jpg",
    "kappabashi": "File:Kappabashi-dori streetcorner (Kitchen town - southern end) a sunny morning in Tokyo Japan.jpg",
    "sample": "File:Plastic food for restaurant displays - Kappabashi Kitchen Town in Taito Ward (50119191636).jpg",
    "kappa_gold": "File:Golden Kappa statue @ Kappabashi Dori @ Asakusa (13824508243).jpg",
    "kappadera": "File:Kappa-dera Temple.jpg",
    "azuma": "File:Asahi Breweries headquarters building with the Asahi Flame and Skytree at blue hour with full moon, Sumida-ku, Tokyo, Japan.jpg",
    "imado": "File:Imado Shrine, Tokyo - Sep 29, 2013.jpg",
    "ryounkaku": "File:Ryounkaku-beforedestruction-pond.jpg",
    "hagoita": "File:Hagoita-onsale-asakusa-dec2014.jpg",
    "hozuki": "File:Houzuki-ichi-at-Sensoji.jpg",
    "hiroshige_kinryuzan": 'File:名所江戸百景 浅草金龍山-Kinryūsan Temple at Asakusa, from the series "One Hundred Famous Views of Edo" MET DP121552.jpg',
    "kiyochika_toshinoichi": "File:Kobayashi Kiyochika (1881) Year-end Market at Sensōji temple.jpg",
    "rickshaw": "File:Rickshaw at Twilight, Asakusa, Tokyo (19819248453).jpg",
}

def get(url, tries=4):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except Exception as e:
            print("  retry", e, file=sys.stderr); time.sleep(15 * (i + 1))
    raise SystemExit("failed " + url)

def strip(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html or "")).strip()

def main():
    out = os.path.join(ROOT, "game", "img", "photo")
    cpath = os.path.join(ROOT, "game", "data", "credits.json")
    os.makedirs(out, exist_ok=True); os.makedirs(os.path.dirname(cpath), exist_ok=True)
    credits = json.load(open(cpath, encoding="utf-8")) if os.path.exists(cpath) else {}
    for pid, title in PHOTOS.items():
        dst = os.path.join(out, pid + ".webp")
        if os.path.exists(dst) and pid in credits:
            continue
        q = urllib.parse.urlencode({"action": "query", "titles": title, "prop": "imageinfo", "format": "json",
                                    "iiprop": "url|extmetadata", "iiurlwidth": 1280,
                                    "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl"})
        page = next(iter(json.loads(get("https://commons.wikimedia.org/w/api.php?" + q))["query"]["pages"].values()))
        ii = page["imageinfo"][0]; md = ii.get("extmetadata", {})
        im = Image.open(io.BytesIO(get(re.sub(r"^https://thumb\.wikimedia\.org/", "https://upload.wikimedia.org/", (ii.get("thumburl") or ii["url"]).split("?")[0])))).convert("RGB")
        if im.width > 1280:
            im = im.resize((1280, round(im.height * 1280 / im.width)))
        im.save(dst, "WEBP", quality=78)
        credits[pid] = {"title": title[5:], "author": (strip(md.get("Artist", {}).get("value")) or "unknown")[:60],
                        "license": md.get("LicenseShortName", {}).get("value", "?"),
                        "licenseUrl": md.get("LicenseUrl", {}).get("value", ""),
                        "source": ii["descriptionurl"]}
        print(pid, im.size, credits[pid]["license"], "|", credits[pid]["author"][:50], flush=True)
        json.dump(credits, open(cpath, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        time.sleep(4)

if __name__ == "__main__":
    main()
