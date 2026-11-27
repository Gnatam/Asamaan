# -*- coding: utf-8 -*-
"""
ASAMAAN - Verification visuelle des annotations YOLO
=================================================
Dessine les boites des fichiers labels/*.txt sur les images, et assemble une planche
de controle. A lancer avec Python (pas dans Blender) :

    pip install pillow
    python ASAMAAN_check_labels.py ASAMAAN_dataset --n 16

Resultat : ASAMAAN_dataset/verification.png (et un resume dans la console).
"""

import argparse
import random
from pathlib import Path

from PIL import Image, ImageDraw


def boxes_for(label_path, w, h):
    out = []
    if label_path.exists():
        for line in label_path.read_text(encoding="utf-8").splitlines():
            parts = line.split()
            if len(parts) != 5:
                continue
            _, cx, cy, bw, bh = parts
            cx, cy, bw, bh = float(cx) * w, float(cy) * h, float(bw) * w, float(bh) * h
            out.append((cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2))
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("dataset")
    p.add_argument("--n", type=int, default=16, help="nombre d'images sur la planche")
    p.add_argument("--tile", type=int, default=320)
    a = p.parse_args()
    root = Path(a.dataset)
    images = sorted([*root.glob("images/*/*.png"), *root.glob("images/*/*.jpg")])
    if not images:
        raise SystemExit("Aucune image trouvee dans %s/images" % root)
    empty = sum(1 for i in images if not (root / "labels" / i.parent.name / (i.stem + ".txt")).read_text().strip())
    print("%d images, dont %d sans satellite" % (len(images), empty))
    for split in ("train", "val", "test"):
        print("  %s : %d" % (split, len(list(root.glob("images/%s/*.*" % split)))))

    pick = random.Random(0).sample(images, min(a.n, len(images)))
    cols = 4
    rows = (len(pick) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * a.tile, rows * a.tile), (8, 12, 30))
    for k, img_path in enumerate(pick):
        im = Image.open(img_path).convert("RGB")
        w, h = im.size
        d = ImageDraw.Draw(im)
        for b in boxes_for(root / "labels" / img_path.parent.name / (img_path.stem + ".txt"), w, h):
            d.rectangle(b, outline=(127, 214, 255), width=max(2, w // 200))
        d.text((6, 4), img_path.stem, fill=(255, 178, 122))
        im = im.resize((a.tile, a.tile))
        sheet.paste(im, ((k % cols) * a.tile, (k // cols) * a.tile))
    out = root / "verification.png"
    sheet.save(out)
    print("Planche de controle : %s" % out)


if __name__ == "__main__":
    main()
