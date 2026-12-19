"""Télécharge les sons parasites du banc (voix, bruits, musiques) dans .data/noise, hors du dépôt.

Seule la partie utile est demandée (requêtes partielles) : environ 480 Mo. Bibliothèque standard uniquement.
    python -I scripts/fetch_sounds.py
Licences : AMI CC BY 4.0, FLEURS CC BY 4.0, DEMAND CC BY-SA 3.0 (dossier) / CC BY 4.0 (notice Zenodo),
musiques CC0, CC BY ou domaine public. Les partitions réglage / test ne partagent ni locuteur, ni lieu, ni artiste.
"""
import concurrent.futures as cf, io, pathlib, sys, tarfile, time, urllib.error, urllib.parse, urllib.request, wave, zipfile

sys.stdout.reconfigure(encoding="utf-8")

ROOT = pathlib.Path(".data/noise")
AGENT = {"User-Agent": "audio-benchmark-script/1.0"}
AMI = {
    "dev": ["ES2011a", "IS1008a", "TS3004a", "ES2002a", "IS1000a", "TS3005a"],
    "test": ["ES2004a", "IS1009a", "TS3003a", "EN2002a", "ES2014a", "TS3007a"],
}
DEMAND = {
    "dev": ["DKITCHEN", "OOFFICE", "PRESTO", "STRAFFIC", "TCAR", "SPSQUARE"],
    "test": ["DLIVING", "DWASHING", "PCAFETER", "TBUS", "NPARK", "OHALLWAY"],
}
MUSIC = {
    "dev": ["Loyalty Freak Music - No Cadillac.ogg", "Loyalty Freak Music - 03 - After Party.ogg",
            "Loyalty Freak Music - 04 - Static Shoes.ogg", "Steve Combs - 15 - Hold Music Remix.ogg",
            "Steve Combs - 07 - 158 74 38 Electronic Dance Music.ogg", "Chopin, Nocturne in C-sharp minor, Op. Posth.ogg"],
    "test": ["Kevin MacLeod - Carefree.ogg", "Kevin MacLeod - Calmant.ogg", "Kevin MacLeod - Windswept.ogg",
             "Just As Soon (ISRC USUAN1100185).mp3", "EternalFather USNavyBand acapella.ogg", "Stratosphere, (MacLeod, Kevin).oga"],
}
FLEURS_BYTES = 60_000_000


def get(url, first=None, last=None, tries=4):
    headers = dict(AGENT)
    if first is not None:
        headers["Range"] = f"bytes={first}-{'' if last is None else last}"
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as r:
                return r.read(), r.headers
        except Exception as e:
            if k == tries - 1:
                raise
            # 429 / 503 : le serveur demande de ralentir, on attend le délai qu'il indique.
            asked = e.headers.get("Retry-After", "") if isinstance(e, urllib.error.HTTPError) else ""
            time.sleep(min(120, int(asked)) if asked.isdigit() else 15 * (k + 1))


def save_wav(path, pcm, rate, channels=1):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)


def ami(split, m):
    out = ROOT / "ami" / split / f"{m}.wav"
    if out.exists(): return f"{m} déjà là"
    seconds = 480
    data, _ = get(f"https://groups.inf.ed.ac.uk/ami/AMICorpusMirror/amicorpus/{m}/audio/{m}.Array1-01.wav", 0, 44 + seconds * 32000 + 4096)
    at = data.index(b"data") + 8
    save_wav(out, data[at:at + seconds * 32000], 16000)
    return f"{m} {len(data) / 1e6:.0f} Mo"


class Remote(io.RawIOBase):
    """Fichier distant lu par morceaux : on extrait un seul canal d'une archive de 100 Mo."""
    def __init__(self, url):
        self.url, self.pos, self.got = url, 0, 0
        _, h = get(url, 0, 0)
        self.size = int(h["Content-Range"].split("/")[1])
        self.tail_at = max(0, self.size - 65536)
        self.tail, _ = get(url, self.tail_at)
        self.at, self.buf = 0, b""
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos
    def seek(self, o, w=0):
        self.pos = o if w == 0 else self.pos + o if w == 1 else self.size + o
        return self.pos
    def read(self, n=-1):
        if n < 0: n = self.size - self.pos
        if self.pos >= self.tail_at: out = self.tail[self.pos - self.tail_at:][:n]
        else:
            if not (self.at <= self.pos and self.pos + n <= self.at + len(self.buf)):
                self.at = self.pos
                self.buf, _ = get(self.url, self.pos, min(self.size, self.pos + max(n, 1 << 21)) - 1)
                self.got += len(self.buf)
            out = self.buf[self.pos - self.at:][:n]
        self.pos += len(out)
        return out


def demand(split, name):
    out = ROOT / "demand" / split / f"{name}.wav"
    if out.exists(): return f"{name} déjà là"
    r = Remote(f"https://zenodo.org/api/records/1227121/files/{name}_16k.zip/content")
    z = zipfile.ZipFile(r)
    member = next(n for n in z.namelist() if n.lower().endswith("ch01.wav"))
    with wave.open(io.BytesIO(z.read(member))) as w:
        save_wav(out, w.readframes(w.getnframes()), w.getframerate(), w.getnchannels())
    return f"{name} {r.got / 1e6:.0f} Mo"


def fleurs(split):
    folder = ROOT / "fleurs" / split
    if folder.exists() and any(folder.iterdir()): return f"fleurs {split} déjà là"
    data, _ = get(f"https://huggingface.co/datasets/google/fleurs/resolve/main/data/fr_fr/audio/{split}.tar.gz", 0, FLEURS_BYTES - 1)
    folder.mkdir(parents=True, exist_ok=True)
    n = 0
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as t:
            for m in t:
                if not m.isfile() or not m.name.endswith(".wav"): continue
                body = t.extractfile(m).read()
                (folder / f"{n:04d}.wav").write_bytes(body)  # nom choisi ici, jamais celui de l'archive
                n += 1
    except (EOFError, tarfile.ReadError): pass  # archive volontairement tronquée
    return f"fleurs {split} : {n} phrases"


def music(split, title):
    k = MUSIC[split].index(title)
    out = ROOT / "music-src" / split / f"{k}{pathlib.PurePosixPath(title).suffix}"
    if out.exists(): return f"{title} déjà là"
    data, _ = get("https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(title))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    time.sleep(8)
    return f"{title[:40]} {len(data) / 1e6:.1f} Mo"


jobs = [(demand, s, m) for s in DEMAND for m in DEMAND[s]] + [(fleurs, s) for s in ("dev", "test")]
failed = 0
# AMI et Wikimedia n'acceptent qu'une connexion à la fois par client.
with cf.ThreadPoolExecutor(6) as pool, cf.ThreadPoolExecutor(1) as slow, cf.ThreadPoolExecutor(1) as meetings:
    futures = {pool.submit(*j): j for j in jobs} | {meetings.submit(ami, s, m): (ami, m) for s in AMI for m in AMI[s]} | {slow.submit(music, s, t): ("musique", t) for s in MUSIC for t in MUSIC[s]}
    for f in cf.as_completed(futures):
        try: print(f.result(), flush=True)
        except Exception as e: failed += 1; print("ÉCHEC", futures[f][1:], e, flush=True)
raise SystemExit(1 if failed else 0)
