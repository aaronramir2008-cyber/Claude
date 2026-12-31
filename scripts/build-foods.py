#!/usr/bin/env python3
"""Build src/data/foods.json from the USDA Standard Reference 28 text files.

USDA's nutrient data is public domain. The files (ABBREV.txt, FOOD_DES.txt) are
in the npm package fda-nutrient-database, or on USDA's own site.

    python3 -I scripts/build-foods.py <folder with the .txt files> src/data/foods.json

Each food is [id, name, kcal, protein, carbs, fat, portions], per 100 g, and
portions are [label, grams] for ONE of that label (USDA's own weights).
"""
import json, re, sys
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
# Baby food, and the regional foods group: noise when searching a kitchen.
SKIP_GROUPS = {"0300", "3500"}


def rows(name):
    text = (src / name).read_text(encoding="latin-1")
    for line in text.splitlines():
        if line.strip():
            yield [c.strip("~") for c in line.split("^")]


def num(s):
    return round(float(s), 2) if s else None


def portion(desc, grams):
    """'2 tbsp' weighing 27 g becomes ['tbsp', 13.5]."""
    m = re.match(r"^(\d+(?:\.\d+)?|\.\d+)\s+(.*)$", desc)
    if not m or not grams:
        return None
    count = float(m.group(1))
    if not count:
        return None
    return [m.group(2).strip().lower(), round(float(grams) / count, 2)]


meta = {r[0]: r for r in rows("FOOD_DES.txt")}
foods = []
for r in rows("ABBREV.txt"):
    ndb = r[0].zfill(5)
    d = meta.get(ndb)
    if not d or d[1] in SKIP_GROUPS:
        continue
    kcal, protein, fat, carbs = num(r[3]), num(r[4]), num(r[5]), num(r[7])
    if None in (kcal, protein, fat, carbs):
        continue
    portions = []
    for g, label in ((r[-5], r[-4]), (r[-3], r[-2])):
        p = portion(label, g)
        if p and p[0] not in [x[0] for x in portions]:
            portions.append(p)
    foods.append([ndb, d[2], kcal, protein, carbs, fat, portions])

foods.sort(key=lambda f: f[1])
out.write_text("[\n" + ",\n".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in foods) + "\n]\n", encoding="utf-8")
print(len(foods), "foods,", out.stat().st_size // 1024, "KB")
