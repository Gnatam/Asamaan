"""Exporte le modèle YOLOv8n entraîné (best.pt) au format ONNX pour l'application web.

Le backend exécute le fichier ONNX avec ONNX Runtime : il n'a besoin ni de PyTorch
ni d'Ultralytics. Ce script, lui, en a besoin (une seule fois) :

    python -m venv modules\\m4_detection_yolov8\\.venv
    modules\\m4_detection_yolov8\\.venv\\Scripts\\python.exe -m pip install -r modules\\m4_detection_yolov8\\requirements.txt
    modules\\m4_detection_yolov8\\.venv\\Scripts\\python.exe modules\\m4_detection_yolov8\\export_onnx.py

Il vérifie ensuite que le modèle ONNX donne les mêmes boîtes que le modèle PyTorch
sur quelques images de test du module 2.
"""

from __future__ import annotations

import shutil
from pathlib import Path


HERE = Path(__file__).resolve().parent
WEIGHTS = HERE / "resultats" / "yolov8n" / "weights"
TEST_IMAGES = HERE / "donnees" / "ASAMAAN_dataset" / "images" / "test"


def iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)


def main():
    from ultralytics import YOLO

    model = YOLO(str(WEIGHTS / "best.pt"))
    produced = Path(model.export(format="onnx", imgsz=640, opset=12, simplify=True, dynamic=False))
    target = WEIGHTS / "best.onnx"
    if produced.resolve() != target.resolve():
        shutil.move(str(produced), target)
    print(f"Modèle ONNX : {target} ({target.stat().st_size / 1e6:.1f} Mo)")

    # Contrôle : PyTorch et ONNX doivent donner les mêmes boîtes.
    onnx_model = YOLO(str(target), task="detect")
    images = sorted(TEST_IMAGES.glob("*.jpg"))[:10]
    worst = 1.0
    for img in images:
        a = model.predict(str(img), conf=0.25, verbose=False)[0].boxes
        b = onnx_model.predict(str(img), conf=0.25, verbose=False)[0].boxes
        if len(a) != len(b):
            raise SystemExit(f"{img.name} : {len(a)} boîte(s) PyTorch, {len(b)} ONNX")
        for pa, pb in zip(a.xyxy.cpu().numpy(), b.xyxy.cpu().numpy()):
            worst = min(worst, iou(pa, pb))
    print(f"Contrôle sur {len(images)} images de test : mêmes détections, IoU minimal PyTorch/ONNX {worst:.4f}")
    assert worst > 0.99, "Écart anormal entre PyTorch et ONNX"


if __name__ == "__main__":
    main()
