# -*- coding: utf-8 -*-
"""
ASAMAAN - Generateur de jeu de donnees pour la detection optique (module 4, YOLOv8)
===================================================================================

A partir de la scene Blender du satellite (ASAMAAN_Satellite_Simulation.blend,
ou l'ancien fichier SORA_Satellite_Simulation.blend), ce script produit par defaut
500 images. Pour chaque image, il :
  1. place une camera dediee (CAM_Dataset) a un angle, une distance et un cadrage aleatoires ;
  2. tourne le soleil (SUN_Light) dans une direction aleatoire, avec une intensite aleatoire,
     et fait varier l'exposition (luminosite generale) ;
  3. donne au satellite une attitude aleatoire (option) ;
  4. fait le rendu de l'image ;
  5. calcule automatiquement la boite englobante du satellite dans l'image
     et ecrit l'annotation au format YOLO.

Le resultat est un dossier pret pour l'entrainement :

    ASAMAAN_dataset/
      images/train/asamaan_00000.png   images/val/...   images/test/...
      labels/train/asamaan_00000.txt   labels/val/...   labels/test/...
      data.yaml                     (a donner a YOLOv8)
      metadata.csv                  (angles, distance, soleil, boite en pixels : utile pour le rapport)

La scene d'origine n'est pas modifiee : tout ce que le script change (attitude, soleil,
animation, camera active, marqueurs) est remis en place a la fin, et le fichier .blend
n'est jamais enregistre par ce script.

Utilisation
-----------
A) Dans Blender : ouvrir le fichier .blend du satellite, onglet Scripting, ouvrir ce fichier,
   puis "Run Script". Avec les 500 images par defaut, Blender reste fige plusieurs heures :
   pour un premier essai, mettre count = 10 dans CONFIG ci-dessous.

B) En ligne de commande (recommande pour des centaines d'images) :
   blender -b ASAMAAN_Satellite_Simulation.blend -P ASAMAAN_dataset_generator.py -- --out ASAMAAN_dataset

   Options : --count N  --out DOSSIER  --res 640  --samples 32  --seed 2026
             --start N (reprendre apres une interruption)  --negatives 0.05
             --no-attitude (ne pas tourner le satellite)  --frame 97  --format png|jpg

Duree indicative : 640 x 640 pixels, 32 echantillons, processeur portable : 5 a 15 s par image,
soit environ 45 min a 2 h pour 500 images (beaucoup moins avec une carte graphique).
La console affiche le temps restant estime.
"""

import argparse
import csv
import math
import os
import random
import sys
import time

import bpy
from mathutils import Euler, Matrix, Vector

try:
    import numpy as np
except ImportError:  # numpy est fourni avec Blender ; garde-fou
    np = None

# ---------------------------------------------------------------------------
# Reglages par defaut (utilises tels quels quand on lance depuis l'interface)
# ---------------------------------------------------------------------------
CONFIG = dict(
    count=500,               # nombre d'images a produire
    out=None,                # dossier de sortie (defaut : <dossier du .blend>/ASAMAAN_dataset)
    res=640,                 # taille d'image (carree, standard YOLOv8)
    samples=32,              # echantillons Cycles (debruitage actif)
    seed=2026,               # graine : memes reglages = memes images
    start=0,                 # premier index (pour reprendre)
    split=(0.8, 0.1, 0.1),   # train / val / test
    negatives=0.05,          # part d'images SANS satellite (reduit les fausses detections)
    random_attitude=True,    # attitude aleatoire du satellite
    frame=97,                # image de la timeline (97 : trajectoire lumineuse masquee)
    format="png",            # "png" (sans perte) ou "jpg" (environ 4 fois plus leger)

    # Camera : distance au centre du satellite en metres (tirage log-uniforme)
    dist_min=16.0,
    dist_max=220.0,
    lenses=(24.0, 35.0, 50.0, 85.0),   # focales possibles (mm)
    elev_min=-70.0,          # elevation par rapport au plan orbital local (degres)
    elev_max=80.0,
    max_offset=0.32,         # decentrage maximal du satellite dans l'image (fraction du champ)
    min_box_px=10,           # boite plus petite que ce nombre de pixels : tirage refait
    margin=0.01,             # la boite doit rester dans l'image avec cette marge

    # Soleil
    sun_energy=(2.5, 8.0),
    exposure=(-0.6, 0.6),
)

CLASSES = ["satellite"]       # classe 0 ; ajouter "debris" ici quand des debris seront modelises

# Noms des objets de la scene. Le premier nom trouve est utilise : les scenes
# renommees en ASAMAAN comme les anciennes scenes SORA fonctionnent.
SAT_EMPTY = ("ASAMAAN_Satellite", "SORA_Satellite")         # attitude du satellite
SAT_COLLECTION = ("ASAMAAN_Satellite", "SORA_Satellite")    # tous les maillages du satellite
SUN_NAME = "SUN_Light"
EARTH_EMPTY = ("ASAMAAN_Earth", "SORA_Earth")
EARTH_RADIUS_FALLBACK = 400.0         # unites Blender (voir EARTH_RADIUS dans le generateur de scene)
EARTH_SAFETY = 1.035                  # la camera reste hors de l'atmosphere (rayon x 1,026)
CAMERA_NAME = "CAM_Dataset"

MAX_TRIES = 60


def log(msg):
    print("[ASAMAAN dataset] " + msg, flush=True)


class DatasetError(RuntimeError):
    pass


# ---------------------------------------------------------------------------
# Arguments
# ---------------------------------------------------------------------------
def parse_config():
    cfg = dict(CONFIG)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not argv:
        return cfg
    p = argparse.ArgumentParser(description="Generateur de jeu de donnees ASAMAAN")
    p.add_argument("--count", type=int)
    p.add_argument("--out")
    p.add_argument("--res", type=int)
    p.add_argument("--samples", type=int)
    p.add_argument("--seed", type=int)
    p.add_argument("--start", type=int)
    p.add_argument("--negatives", type=float)
    p.add_argument("--frame", type=int)
    p.add_argument("--format", choices=["png", "jpg"])
    p.add_argument("--no-attitude", action="store_true")
    a = p.parse_args(argv)
    for k in ("count", "out", "res", "samples", "seed", "start", "negatives", "frame", "format"):
        v = getattr(a, k)
        if v is not None:
            cfg[k] = v
    if a.no_attitude:
        cfg["random_attitude"] = False
    return cfg


# ---------------------------------------------------------------------------
# Scene
# ---------------------------------------------------------------------------
def find_first(store, names):
    """Premier element de store (objets ou collections) portant l'un des noms donnes."""
    for n in names:
        item = store.get(n)
        if item is not None:
            return item
    return None


def collection_meshes(names):
    col = find_first(bpy.data.collections, names)
    if col is None:
        raise DatasetError("Collection %s introuvable : ouvrez d'abord le fichier .blend du satellite" % " ou ".join(names))
    objs = [o for o in col.all_objects if o.type == "MESH" and not o.hide_render]
    if not objs:
        raise DatasetError("Aucun maillage visible dans la collection '%s'" % col.name)
    return objs


def earth_sphere():
    earth = find_first(bpy.data.objects, EARTH_EMPTY)
    center = earth.matrix_world.translation.copy() if earth else Vector((0, 0, 0))
    surface = bpy.data.objects.get("EARTH_Surface")
    radius = EARTH_RADIUS_FALLBACK
    if surface is not None:
        radius = max(surface.dimensions) / 2.0 or radius
    return center, radius


def get_camera():
    cam = bpy.data.objects.get(CAMERA_NAME)
    if cam is None:
        data = bpy.data.cameras.new(CAMERA_NAME)
        cam = bpy.data.objects.new(CAMERA_NAME, data)
        bpy.context.scene.collection.objects.link(cam)
    cam.data.sensor_width = 36.0
    cam.data.sensor_fit = "AUTO"
    cam.data.clip_start = 0.1
    cam.data.clip_end = 20000.0
    return cam


def segment_hits_sphere(p0, p1, center, radius):
    """Vrai si le segment [p0, p1] traverse la sphere (la Terre)."""
    d = p1 - p0
    f = p0 - center
    a = d.dot(d)
    b = 2 * f.dot(d)
    c = f.dot(f) - radius * radius
    disc = b * b - 4 * a * c
    if disc < 0:
        return False
    s = math.sqrt(disc)
    t1, t2 = (-b - s) / (2 * a), (-b + s) / (2 * a)
    return (0 < t1 < 1) or (0 < t2 < 1)


def ray_hits_sphere(origin, direction, center, radius):
    """Vrai si la demi-droite partant de origin dans direction touche la sphere."""
    f = origin - center
    b = f.dot(direction)
    c = f.dot(f) - radius * radius
    disc = b * b - c
    return disc >= 0 and (-b - math.sqrt(disc)) > 0


def random_unit(rng):
    z = rng.uniform(-1.0, 1.0)
    t = rng.uniform(0.0, 2 * math.pi)
    r = math.sqrt(1 - z * z)
    return Vector((r * math.cos(t), r * math.sin(t), z))


def look_rotation(forward, roll_rad):
    """Rotation d'une camera Blender (vise -Z, haut +Y) orientee selon forward puis roulee."""
    quat = forward.to_track_quat("-Z", "Y")
    return (quat @ Euler((0, 0, roll_rad)).to_quaternion()).to_euler()


# ---------------------------------------------------------------------------
# Projection et boite englobante
# ---------------------------------------------------------------------------
def gather_vertices(objs, depsgraph):
    """Sommets du satellite en coordonnees monde (maillages evalues : modificateurs inclus)."""
    chunks = []
    for ob in objs:
        ev = ob.evaluated_get(depsgraph)
        me = ev.to_mesh()
        try:
            n = len(me.vertices)
            if n == 0:
                continue
            mw = ev.matrix_world
            if np is not None:
                co = np.empty(n * 3, dtype=np.float64)
                me.vertices.foreach_get("co", co)
                co = co.reshape(n, 3)
                m = np.array(mw)
                chunks.append(co @ m[:3, :3].T + m[:3, 3])
            else:
                chunks.append([tuple(mw @ v.co) for v in me.vertices])
        finally:
            ev.to_mesh_clear()
    if np is not None:
        return np.concatenate(chunks, axis=0)
    return [p for c in chunks for p in c]


def project_box(scene, cam, pts):
    """Boite englobante normalisee (xmin, ymin, xmax, ymax), origine en haut a gauche.

    Reprend exactement la formule de bpy_extras.object_utils.world_to_camera_view,
    vectorisee avec numpy. Renvoie None si un point est derriere la camera.
    """
    inv = cam.matrix_world.normalized().inverted()
    frame = [v.copy() for v in cam.data.view_frame(scene=scene)[:3]]
    z0 = frame[0].z
    if np is not None:
        m = np.array(inv)
        loc = pts @ m[:3, :3].T + m[:3, 3]
        z = -loc[:, 2]
        if (z <= 1e-6).any():
            return None
        s = z / -z0                       # facteur d'echelle du cadre a la profondeur du point
        min_x, max_x = frame[2].x * s, frame[1].x * s
        min_y, max_y = frame[1].y * s, frame[0].y * s
        x = (loc[:, 0] - min_x) / (max_x - min_x)
        y = (loc[:, 1] - min_y) / (max_y - min_y)
        xmin, xmax, ymin, ymax = x.min(), x.max(), y.min(), y.max()
    else:
        from bpy_extras.object_utils import world_to_camera_view
        xs, ys = [], []
        for p in pts:
            v = world_to_camera_view(scene, cam, Vector(p))
            if v.z <= 0:
                return None
            xs.append(v.x)
            ys.append(v.y)
        xmin, xmax, ymin, ymax = min(xs), max(xs), min(ys), max(ys)
    # Blender : y vers le haut ; YOLO : y vers le bas
    return float(xmin), float(1 - ymax), float(xmax), float(1 - ymin)


def self_check(scene, cam, pts):
    """Compare la projection vectorisee a la fonction officielle de Blender sur quelques points."""
    if np is None:
        return
    from bpy_extras.object_utils import world_to_camera_view
    sample = pts[:: max(1, len(pts) // 25)]
    box = project_box(scene, cam, sample)
    if box is None:
        return
    vs = [world_to_camera_view(scene, cam, Vector(p)) for p in sample]
    ref = (min(v.x for v in vs), 1 - max(v.y for v in vs), max(v.x for v in vs), 1 - min(v.y for v in vs))
    if max(abs(a - b) for a, b in zip(box, ref)) > 1e-4:
        raise DatasetError("Controle de projection echoue : %s contre %s" % (box, ref))
    log("Controle de projection : OK")


# ---------------------------------------------------------------------------
# Tirage d'une configuration
# ---------------------------------------------------------------------------
def sample_view(rng, cfg, sat_center, frame_axes, earth_c, earth_r):
    """Position et orientation de camera ne traversant pas la Terre."""
    zen, fwd, side = frame_axes
    for _ in range(MAX_TRIES):
        az = rng.uniform(0, 2 * math.pi)
        el = math.radians(rng.uniform(cfg["elev_min"], cfg["elev_max"]))
        dist = math.exp(rng.uniform(math.log(cfg["dist_min"]), math.log(cfg["dist_max"])))
        d = (fwd * math.cos(az) + side * math.sin(az)) * math.cos(el) + zen * math.sin(el)
        pos = sat_center + d.normalized() * dist
        if (pos - earth_c).length < earth_r * EARTH_SAFETY:
            continue
        if segment_hits_sphere(pos, sat_center, earth_c, earth_r * 1.0):
            continue
        return dict(az=math.degrees(az), el=math.degrees(el), dist=dist, pos=pos)
    raise DatasetError("Impossible de placer la camera hors de la Terre (verifiez les distances)")


def sample_sun(rng, sat_center, earth_c, earth_r):
    """Direction du soleil qui eclaire le satellite (pas d'eclipse derriere la Terre)."""
    for _ in range(MAX_TRIES):
        to_sun = random_unit(rng)
        if not ray_hits_sphere(sat_center, to_sun, earth_c, earth_r * 1.03):
            return to_sun
    return Vector((0, 0, 1))


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------
def main():
    cfg = parse_config()
    scene = bpy.context.scene
    sat = find_first(bpy.data.objects, SAT_EMPTY)
    if sat is None:
        raise DatasetError("Objet %s introuvable : ouvrez d'abord le fichier .blend du satellite" % " ou ".join(SAT_EMPTY))

    base = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.getcwd()
    out = os.path.abspath(cfg["out"] or os.path.join(base, "ASAMAAN_dataset"))
    for split in ("train", "val", "test"):
        os.makedirs(os.path.join(out, "images", split), exist_ok=True)
        os.makedirs(os.path.join(out, "labels", split), exist_ok=True)
    log("Sortie : %s" % out)

    log("Satellite : %s" % sat.name)
    sun = bpy.data.objects.get(SUN_NAME)
    if sun is None:
        raise DatasetError("Lumiere '%s' introuvable" % SUN_NAME)
    sat_meshes = collection_meshes(SAT_COLLECTION)
    cam = get_camera()
    earth_c, earth_r = earth_sphere()

    # --- etat a restaurer ---------------------------------------------------
    saved = dict(
        frame=scene.frame_current, camera=scene.camera,
        markers=[(m, m.camera) for m in scene.timeline_markers],
        sat_action=sat.animation_data.action if sat.animation_data else None,
        sat_rot=sat.rotation_euler.copy(), sun_rot=sun.rotation_euler.copy(),
        sun_energy=sun.data.energy, exposure=scene.view_settings.exposure,
        res=(scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage),
        samples=scene.cycles.samples if scene.render.engine == "CYCLES" else None,
        filepath=scene.render.filepath,
        file_format=scene.render.image_settings.file_format,
    )

    try:
        for m in scene.timeline_markers:
            m.camera = None                     # sinon les marqueurs imposent leur camera
        scene.frame_set(cfg["frame"])
        if sat.animation_data:
            sat.animation_data.action = None    # sinon l'animation ecrase l'attitude aleatoire
        scene.camera = cam
        scene.render.resolution_x = scene.render.resolution_y = cfg["res"]
        scene.render.resolution_percentage = 100
        if cfg["format"] == "jpg":
            scene.render.image_settings.file_format = "JPEG"
            scene.render.image_settings.quality = 95
        else:
            scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        if scene.render.engine == "CYCLES":
            scene.cycles.samples = cfg["samples"]

        sat_center = sat.matrix_world.translation.copy()
        axes = sat.parent.matrix_world.to_3x3() if sat.parent else Matrix.Identity(3)
        frame_axes = (axes.col[2].normalized(), axes.col[0].normalized(), axes.col[1].normalized())

        meta_path = os.path.join(out, "metadata.csv")
        new_meta = not os.path.exists(meta_path) or cfg["start"] == 0
        meta = open(meta_path, "w" if new_meta else "a", newline="", encoding="utf-8")
        writer = csv.writer(meta)
        if new_meta:
            writer.writerow(["image", "split", "has_satellite", "azimuth_deg", "elevation_deg", "distance_m",
                             "lens_mm", "roll_deg", "sun_x", "sun_y", "sun_z", "sun_energy", "exposure",
                             "box_x_px", "box_y_px", "box_w_px", "box_h_px"])

        tr, va = cfg["split"][0], cfg["split"][0] + cfg["split"][1]
        checked = False
        end = cfg["start"] + cfg["count"]
        t_start = time.time()
        written = 0
        for i in range(cfg["start"], end):
            rng = random.Random(cfg["seed"] * 100003 + i)   # chaque image est reproductible seule
            u = random.Random(cfg["seed"] * 7 + i).random()        # repartition stable par image
            split = "train" if u < tr else "val" if u < va else "test"
            negative = rng.random() < cfg["negatives"]

            # attitude du satellite
            if cfg["random_attitude"]:
                sat.rotation_euler = Euler((rng.uniform(-math.pi, math.pi), rng.uniform(-math.pi / 2, math.pi / 2),
                                            rng.uniform(-math.pi, math.pi)))
            else:
                sat.rotation_euler = saved["sat_rot"]

            # soleil
            to_sun = sample_sun(rng, sat_center, earth_c, earth_r)
            sun.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()   # la lumiere arrive depuis +Z local
            sun.data.energy = rng.uniform(*cfg["sun_energy"])
            scene.view_settings.exposure = rng.uniform(*cfg["exposure"])

            bpy.context.view_layer.update()
            pts = gather_vertices(sat_meshes, bpy.context.evaluated_depsgraph_get())

            # camera : on retire jusqu'a obtenir un cadrage valide
            box = None
            for _ in range(MAX_TRIES):
                view = sample_view(rng, cfg, sat_center, frame_axes, earth_c, earth_r)
                cam.data.lens = rng.choice(cfg["lenses"])
                roll = rng.uniform(-math.pi, math.pi)
                forward = (sat_center - view["pos"]).normalized()
                if negative:
                    # on vise ailleurs : le satellite doit etre hors champ
                    forward = (forward + random_unit(rng) * 1.6).normalized()
                else:
                    # decentrage : le satellite n'est pas toujours au milieu de l'image
                    right = forward.orthogonal().normalized()
                    up = forward.cross(right).normalized()
                    half = 18.0 / cam.data.lens                     # tan(demi-champ), capteur 36 mm
                    shift = (right * rng.uniform(-1, 1) + up * rng.uniform(-1, 1)) * half * cfg["max_offset"]
                    forward = (forward + shift).normalized()
                cam.location = view["pos"]
                cam.rotation_euler = look_rotation(forward, roll)
                bpy.context.view_layer.update()
                if not checked and not negative:
                    self_check(scene, cam, pts)
                    checked = True
                b = project_box(scene, cam, pts)
                if negative:
                    outside = b is None or b[2] < 0 or b[0] > 1 or b[3] < 0 or b[1] > 1
                    if outside:
                        box = ()
                        break
                    continue
                if b is None:
                    continue
                mg = cfg["margin"]
                inside = b[0] >= mg and b[1] >= mg and b[2] <= 1 - mg and b[3] <= 1 - mg
                big = min(b[2] - b[0], b[3] - b[1]) * cfg["res"] >= cfg["min_box_px"]
                if inside and big:
                    box = b
                    break
            if box is None:
                log("Image %05d : aucun cadrage valide, ignoree" % i)
                continue

            name = "asamaan_%05d" % i
            img_path = os.path.join(out, "images", split, name + "." + cfg["format"])
            scene.render.filepath = img_path
            bpy.ops.render.render(write_still=True)

            with open(os.path.join(out, "labels", split, name + ".txt"), "w", encoding="utf-8") as fh:
                if box:
                    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
                    w, h = box[2] - box[0], box[3] - box[1]
                    fh.write("0 %.6f %.6f %.6f %.6f\n" % (cx, cy, w, h))
            px = [round(v * cfg["res"]) for v in box] if box else ["", "", "", ""]
            writer.writerow([name, split, int(bool(box)), round(view["az"], 2), round(view["el"], 2),
                             round(view["dist"], 2), cam.data.lens, round(math.degrees(roll), 1),
                             round(to_sun.x, 4), round(to_sun.y, 4), round(to_sun.z, 4),
                             round(sun.data.energy, 2), round(scene.view_settings.exposure, 2),
                             px[0], px[1], (px[2] - px[0]) if box else "", (px[3] - px[1]) if box else ""])
            meta.flush()
            written += 1
            done = i - cfg["start"] + 1
            remaining = (time.time() - t_start) / done * (cfg["count"] - done)
            log("Image %d/%d ecrite (%s%s), reste environ %d min" % (done, cfg["count"], split,
                ", sans satellite" if not box else "", round(remaining / 60)))
        meta.close()

        with open(os.path.join(out, "data.yaml"), "w", encoding="utf-8") as fh:
            fh.write("# Jeu de donnees ASAMAAN pour YOLOv8 (genere par ASAMAAN_dataset_generator.py)\n")
            fh.write("path: %s\n" % out.replace("\\", "/"))
            fh.write("train: images/train\nval: images/val\ntest: images/test\n")
            fh.write("names:\n")
            for k, n in enumerate(CLASSES):
                fh.write("  %d: %s\n" % (k, n))
        log("Termine : %d images en %d min. Fichier YOLOv8 : %s"
            % (written, round((time.time() - t_start) / 60), os.path.join(out, "data.yaml")))
    finally:
        # --- restauration de la scene ---------------------------------------
        for m, c in saved["markers"]:
            m.camera = c
        if sat.animation_data is not None:
            sat.animation_data.action = saved["sat_action"]
        sat.rotation_euler = saved["sat_rot"]
        sun.rotation_euler = saved["sun_rot"]
        sun.data.energy = saved["sun_energy"]
        scene.view_settings.exposure = saved["exposure"]
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = saved["res"]
        if saved["samples"] is not None:
            scene.cycles.samples = saved["samples"]
        scene.render.filepath = saved["filepath"]
        scene.render.image_settings.file_format = saved["file_format"]
        scene.camera = saved["camera"]
        scene.frame_set(saved["frame"])


if __name__ == "__main__":
    try:
        main()
    except DatasetError as e:
        log("ERREUR : %s" % e)
        raise
