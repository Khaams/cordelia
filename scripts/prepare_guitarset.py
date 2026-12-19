"""Extrait les solos GuitarSet (micro) et résume leurs annotations de notes en JSON compact."""
import json, pathlib, re, zipfile

root = pathlib.Path(".data/guitarset")
out = root / "solo"
out.mkdir(exist_ok=True)
ann = zipfile.ZipFile(root / "annotation.zip")
mic = zipfile.ZipFile(root / "audio_mono-mic.zip")
wavs = {pathlib.PurePosixPath(n).name: n for n in mic.namelist()}
count = 0
for name in sorted(n for n in ann.namelist() if n.endswith("_solo.jams")):
    jam = json.loads(ann.read(name))
    notes = []
    for a in jam["annotations"]:
        if a["namespace"] != "note_midi":
            continue
        string = int(a["annotation_metadata"]["data_source"])
        for d in a["data"]:
            notes.append([round(d["time"], 4), round(d["duration"], 4), round(d["value"], 2), string])
    notes.sort()
    stem = name[:-5]
    (out / f"{stem}.json").write_text(json.dumps(notes))
    target = out / f"{stem}.wav"
    if not target.exists():
        target.write_bytes(mic.read(wavs[f"{stem}_mic.wav"]))
    count += 1
print(count, "solos")
