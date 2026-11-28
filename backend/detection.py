"""Détection optique en direct : modèle YOLOv8n du module 4 sur les images du module 2.

Le modèle entraîné (`best.pt`) est exporté une fois au format ONNX par
`modules/m4_detection_yolov8/export_onnx.py`. L'API l'exécute avec ONNX Runtime sur le
processeur : ni PyTorch ni Ultralytics ne sont nécessaires au backend.

Les images viennent du jeu produit par le module 2 (Blender), avec leurs annotations
(vérité terrain) et leurs paramètres de prise de vue (`metadata.csv`). Une image
importée par l'utilisateur peut aussi être analysée.
"""

from __future__ import annotations

import base64
import csv
import io
import time
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

ROOT = Path(__file__).resolve().parent.parent
M4 = ROOT / "modules" / "m4_detection_yolov8"
MODEL_PATH = M4 / "resultats" / "yolov8n" / "weights" / "best.onnx"
DATASET = M4 / "donnees" / "ASAMAAN_dataset"
SPLITS = ("test", "val", "train")
CLASSES = ("satellite",)
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_SIDE_PX = 4096


class DetectionUnavailable(RuntimeError):
    """Le modèle ou ses dépendances sont absents."""


@dataclass
class _Model:
    session: object
    input_name: str
    size: int


_model: _Model | None = None
_lock = Lock()


def _load() -> _Model:
    global _model
    with _lock:
        if _model is None:
            try:
                import onnxruntime as ort
            except ImportError as exc:  # dépendance optionnelle
                raise DetectionUnavailable("ONNX Runtime n'est pas installé (pip install -r backend/requirements.txt).") from exc
            if not MODEL_PATH.exists():
                raise DetectionUnavailable(
                    "Modèle ONNX absent : lancer modules/m4_detection_yolov8/export_onnx.py.")
            options = ort.SessionOptions()
            options.log_severity_level = 3
            session = ort.InferenceSession(str(MODEL_PATH), options, providers=["CPUExecutionProvider"])
            inp = session.get_inputs()[0]
            size = inp.shape[2] if isinstance(inp.shape[2], int) else 640
            _model = _Model(session, inp.name, size)
        return _model


def status() -> dict:
    try:
        model = _load()
        return {"available": True, "model": "YOLOv8n (module 4), ONNX Runtime sur processeur",
                "input_size": model.size, "reason": None, "dataset": DATASET.exists()}
    except DetectionUnavailable as exc:
        return {"available": False, "model": "YOLOv8n (module 4)", "input_size": None,
                "reason": str(exc), "dataset": DATASET.exists()}


# --------------------------------------------------------------------------- jeu d'images du module 2
def _metadata() -> dict[str, dict]:
    path = DATASET / "metadata.csv"
    if not path.exists():
        return {}
    with open(path, newline="", encoding="utf-8") as fh:
        return {row["image"]: row for row in csv.DictReader(fh)}


_META: dict[str, dict] | None = None


def metadata() -> dict[str, dict]:
    global _META
    if _META is None:
        _META = _metadata()
    return _META


def _shot(row: dict | None) -> dict | None:
    """Paramètres de prise de vue utiles à l'opérateur."""
    if not row:
        return None
    return {"distance_m": float(row["distance_m"]), "lens_mm": float(row["lens_mm"]),
            "azimuth_deg": float(row["azimuth_deg"]), "elevation_deg": float(row["elevation_deg"]),
            "sun_energy": float(row["sun_energy"]), "exposure": float(row["exposure"])}


def list_images(split: str) -> list[dict]:
    if split not in SPLITS:
        raise ValueError("Partition inconnue")
    folder = DATASET / "images" / split
    meta = metadata()
    result = []
    for f in sorted(folder.glob("*.jpg")):
        row = meta.get(f.stem)
        result.append({"name": f.stem, "split": split,
                       "has_satellite": bool(int(row["has_satellite"])) if row else None,
                       "shot": _shot(row)})
    return result


def _image_path(split: str, name: str) -> Path:
    if split not in SPLITS or not name.replace("_", "").isalnum():
        raise ValueError("Image inconnue")
    path = DATASET / "images" / split / f"{name}.jpg"
    if not path.exists():
        raise ValueError("Image inconnue")
    return path


def _ground_truth(split: str, name: str, width: int, height: int) -> list[list[float]]:
    path = DATASET / "labels" / split / f"{name}.txt"
    if not path.exists():
        return []
    boxes = []
    for line in path.read_text(encoding="utf-8").split("\n"):
        parts = line.split()
        if len(parts) == 5:
            _, cx, cy, w, h = map(float, parts)
            boxes.append([(cx - w / 2) * width, (cy - h / 2) * height, (cx + w / 2) * width, (cy + h / 2) * height])
    return boxes


# --------------------------------------------------------------------------- inférence
def _letterbox(image, size: int):
    """Redimensionne sans déformer et complète en gris (114), comme Ultralytics."""
    from PIL import Image
    import numpy as np

    w, h = image.size
    r = min(size / w, size / h)
    nw, nh = round(w * r), round(h * r)
    canvas = Image.new("RGB", (size, size), (114, 114, 114))
    px, py = (size - nw) // 2, (size - nh) // 2
    canvas.paste(image.resize((nw, nh), Image.BILINEAR) if (nw, nh) != (w, h) else image, (px, py))
    arr = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    return arr, r, px, py


def _iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def _nms(boxes, scores, iou_threshold: float) -> list[int]:
    order = sorted(range(len(scores)), key=lambda i: -scores[i])
    keep: list[int] = []
    for i in order:
        if all(_iou(boxes[i], boxes[j]) < iou_threshold for j in keep):
            keep.append(i)
    return keep


def _infer(image, conf: float, iou_threshold: float) -> tuple[list[dict], float]:
    import numpy as np

    model = _load()
    tensor, r, px, py = _letterbox(image, model.size)
    start = time.perf_counter()
    output = model.session.run(None, {model.input_name: tensor})[0]   # (1, 4 + classes, ancres)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    pred = output[0].T
    scores_all = pred[:, 4:]
    cls = scores_all.argmax(axis=1)
    scores = scores_all[np.arange(len(cls)), cls]
    mask = scores >= conf
    pred, cls, scores = pred[mask], cls[mask], scores[mask]
    w, h = image.size
    boxes = []
    for cx, cy, bw, bh in pred[:, :4]:
        x1 = (cx - bw / 2 - px) / r
        y1 = (cy - bh / 2 - py) / r
        x2 = (cx + bw / 2 - px) / r
        y2 = (cy + bh / 2 - py) / r
        boxes.append([float(min(max(x1, 0), w)), float(min(max(y1, 0), h)),
                      float(min(max(x2, 0), w)), float(min(max(y2, 0), h))])
    keep = _nms(boxes, scores.tolist(), iou_threshold)
    detections = [{"box_px": [round(v, 1) for v in boxes[i]], "confidence": round(float(scores[i]), 4),
                   "label": CLASSES[int(cls[i])] if int(cls[i]) < len(CLASSES) else str(int(cls[i]))}
                  for i in keep]
    return detections, elapsed_ms


def _encode(image) -> str:
    buf = io.BytesIO()
    image.save(buf, format="JPEG", quality=88)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def detect(split: str | None = None, name: str | None = None, image_base64: str | None = None,
           conf: float = 0.25, iou_threshold: float = 0.7) -> dict:
    """Analyse une image du module 2 (split + name) ou une image importée (base64)."""
    from PIL import Image, UnidentifiedImageError

    if image_base64:
        try:
            raw = base64.b64decode(image_base64.split(",")[-1], validate=True)
        except ValueError as exc:
            raise ValueError("Image illisible") from exc
        if len(raw) > MAX_UPLOAD_BYTES:
            raise ValueError("Image trop volumineuse (8 Mo au plus)")
        try:
            image = Image.open(io.BytesIO(raw))
            image.load()
        except (UnidentifiedImageError, OSError) as exc:
            raise ValueError("Format d'image non reconnu") from exc
        if max(image.size) > MAX_SIDE_PX:
            raise ValueError(f"Image trop grande ({MAX_SIDE_PX} px au plus par côté)")
        image = image.convert("RGB")
        source, truth, shot, has_sat = "import", [], None, None
        encoded = _encode(image)
    elif split and name:
        path = _image_path(split, name)
        image = Image.open(path).convert("RGB")
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        truth = _ground_truth(split, name, *image.size)
        row = metadata().get(name)
        source, shot = "module2", _shot(row)
        has_sat = bool(int(row["has_satellite"])) if row else bool(truth)
    else:
        raise ValueError("Préciser une image du module 2 ou importer une image")

    detections, elapsed_ms = _infer(image, conf, iou_threshold)
    best_iou = None
    if truth and detections:
        best_iou = round(max(_iou(d["box_px"], t) for d in detections for t in truth), 3)
    if truth or has_sat is not None:
        if truth:
            verdict = "found" if best_iou is not None and best_iou >= 0.5 else "missed"
        else:
            verdict = "false_alarm" if detections else "correct_empty"
    else:
        verdict = None
    return {
        "source": source, "split": split if source == "module2" else None, "name": name if source == "module2" else None,
        "width": image.size[0], "height": image.size[1],
        "image_base64": encoded,
        "detections": detections,
        "ground_truth": [[round(v, 1) for v in b] for b in truth],
        "best_iou": best_iou, "verdict": verdict,
        "shot": shot,
        "inference_ms": round(elapsed_ms, 1),
        "conf_threshold": conf, "iou_threshold": iou_threshold,
        "model": "YOLOv8n (module 4), ONNX Runtime sur processeur",
    }
