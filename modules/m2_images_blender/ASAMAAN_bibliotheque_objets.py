# -*- coding: utf-8 -*-
"""
ASAMAAN - Bibliotheque d'objets pour la fusion radar + optique (modules 4, 6 et 7)
==================================================================================

Produit des vues d'objets secondaires de trois classes, a taille connue :

    satellite  le satellite de la scene (1 a 6 m)
    debris     fragment irregulier genere a la volee (0,1 a 1,5 m)
    etage      etage de fusee genere a la volee (4 a 12 m de long)

Chaque OBJET (taille et forme fixes) est vu VUES fois, sous des attitudes, des
eclairages et des distances differents : ce sont des observations de
caracterisation (inspection a distance connue), pas des images de la rencontre.
Toutes les vues d'un objet vont dans la meme partition (train, val ou test).

Sortie : le format du generateur du module 2 (images, labels YOLO, data.yaml) avec
trois classes, et metadata.csv qui decrit chaque vue (objet, classe, taille, distance,
focale, echelle de l'image). La distance est celle d'une camera reelle qui verrait
l'objet a sa taille reelle.

Utilisation (Colab ou poste avec Blender 5.1) :
    blender -b ASAMAAN_Satellite_Simulation.blend -P ASAMAAN_bibliotheque_objets.py -- --out DOSSIER
Options : --objets 240 (par classe)  --vues 3  --negatives 60  --res 640  --samples 32
          --seed 2026  --format jpg  --gpu  --limite N (essai : N premieres images)

Une relance reprend la ou le calcul s'est arrete : les images deja decrites dans
metadata.csv sont sautees (chaque image est reproductible seule).
"""

import argparse
import csv
import math
import os
import random
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ASAMAAN_dataset_generator as gen  # noqa: E402  (fonctions de scene, camera, projection)

CLASSES = ["satellite", "debris", "etage"]          # identifiants YOLO 0, 1, 2
TAILLES = {"satellite": (1.0, 6.0), "debris": (0.1, 1.5), "etage": (4.0, 12.0)}   # m, tirage log-uniforme
LENSES = (35.0, 50.0, 85.0, 135.0)
FRACTION = (0.08, 0.6)          # part du champ occupee par l'objet (tirage log-uniforme)
SPLIT = (0.70, 0.15, 0.15)
DIST_RENDU_MAX = 220.0          # unites de scene, comme dist_max du generateur du module 2
PHASE_MAX_DEG = 100.0           # angle soleil-objet-camera maximal : face eclairee visible
SOLEIL_TERRE = "SUN_Light_Earth"   # second soleil de la scene, qui n'eclaire que la Terre
TIRAGES_MAX = 4                 # tirages de camera et de soleil par vue, au plus
LUM_MIN = 0.2                   # luminosite minimale de l'objet (99e centile, 0 a 1)
MASQUES = ("ORBIT_Path",)       # elements de mise en scene absents de la bibliotheque (trajectoire lumineuse)


def log(msg):
    print("[ASAMAAN bibliotheque] " + msg, flush=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--objets", type=int, default=240)
    p.add_argument("--vues", type=int, default=3)
    p.add_argument("--negatives", type=int, default=60)
    p.add_argument("--res", type=int, default=640)
    p.add_argument("--samples", type=int, default=32)
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--format", choices=["png", "jpg"], default="jpg")
    p.add_argument("--gpu", action="store_true")
    p.add_argument("--limite", type=int, default=0, help="essai : nombre maximal d'images a rendre")
    return p.parse_args(argv)


# ---------------------------------------------------------------------------
# Materiaux et objets proceduraux
# ---------------------------------------------------------------------------
def materiau(nom, couleur, metal, rugosite):
    mat = bpy.data.materials.get(nom) or bpy.data.materials.new(nom)
    try:
        mat.use_nodes = True            # deprecie dans Blender 5, encore accepte
    except (AttributeError, TypeError):
        pass
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        sortie = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], sortie.inputs[0])
    bsdf.inputs["Base Color"].default_value = (*couleur, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rugosite
    return mat


def materiaux():
    return [
        materiau("ASAMAAN_MLI_or", (0.80, 0.58, 0.18), 1.0, 0.35),
        materiau("ASAMAAN_aluminium", (0.80, 0.80, 0.82), 1.0, 0.25),
        materiau("ASAMAAN_composite", (0.18, 0.18, 0.19), 0.0, 0.6),   # assez clair pour rester visible sur fond noir
        materiau("ASAMAAN_peinture_blanche", (0.82, 0.82, 0.80), 0.0, 0.5),
    ]


def objet_vide(nom):
    ob = bpy.data.objects.get(nom)
    if ob is None:
        ob = bpy.data.objects.new(nom, bpy.data.meshes.new(nom))
        bpy.context.scene.collection.objects.link(ob)
    return ob


def remplir(ob, bm, mat):
    """Remplace le maillage de ob, centre et taille maximale ramenee a 1."""
    bm.normal_update()
    pts = [v.co.copy() for v in bm.verts]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre, etendue = (lo + hi) / 2, max(hi - lo)
    for v in bm.verts:
        v.co = (v.co - centre) / etendue
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for poly in ob.data.polygons:
        poly.use_smooth = False


def forme_debris(ob, rng, mats):
    """Fragment : icosphere deformee puis aplatie (eclat de structure)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.5)
    for v in bm.verts:
        v.co *= rng.uniform(0.55, 1.45)
    aplat = (1.0, rng.uniform(0.3, 1.0), rng.uniform(0.08, 0.5))
    for v in bm.verts:
        v.co = Vector((v.co.x * aplat[0], v.co.y * aplat[1], v.co.z * aplat[2]))
    remplir(ob, bm, rng.choice(mats))


def forme_etage(ob, rng, mats):
    """Etage de fusee : corps cylindrique, jupe et tuyere."""
    finesse = rng.uniform(2.5, 5.0)               # longueur / diametre
    bm = bmesh.new()
    corps = 2.0 * finesse
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=32, radius1=1.0, radius2=1.0, depth=corps)
    jupe = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=32, radius1=0.95, radius2=0.7, depth=0.6)
    bmesh.ops.translate(bm, verts=jupe["verts"], vec=(0, 0, -corps / 2 - 0.3))
    tuyere = bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=24, radius1=0.65, radius2=0.25, depth=0.9)
    bmesh.ops.translate(bm, verts=tuyere["verts"], vec=(0, 0, -corps / 2 - 1.05))
    remplir(ob, bm, mats[3] if rng.random() < 0.7 else mats[1])


def orientation_soleil(sun, to_sun):
    """Oriente la lampe dans le repere MONDE (parent eventuel compris) :
    une lampe soleil eclaire selon son axe -Z local, donc +Z vise le soleil."""
    m = to_sun.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m.translation = sun.matrix_world.translation
    sun.matrix_world = m


def direction_lumiere(sun):
    """Direction de propagation de la lumiere, lue sur la scene evaluee (apres animation et contraintes)."""
    ev = sun.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return (ev.matrix_world.to_3x3() @ Vector((0.0, 0.0, -1.0))).normalized()


def degager_soleil(scene, centre, to_sun, depart, coupees):
    """Lance un rayon de l'objet vers le soleil. Un objet touche (autre que la Terre)
    ferait de l'ombre a tout : son ombre est desactivee, et son nom est affiche."""
    for _ in range(8):
        dg = bpy.context.evaluated_depsgraph_get()
        touche, _, _, _, ob, _ = scene.ray_cast(dg, centre + to_sun * depart, to_sun)
        if not touche or ob is None:
            return
        orig = ob.original if hasattr(ob, "original") else ob
        if orig.name.startswith("EARTH") or orig.name in coupees:
            return
        log("Objet entre l'objet et le soleil : %s (ombre desactivee)" % orig.name)
        orig.visible_shadow = False
        coupees.add(orig.name)
        bpy.context.view_layer.update()


def luminosite_boite(chemin, box, res):
    """99e centile de la luminance (0 a 1) dans la boite : un objet invisible donne une valeur proche de 0."""
    import numpy as np

    img = bpy.data.images.load(chemin, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)[::-1]                    # Blender : premiere ligne en bas
        x0, y0, x1, y1 = (int(round(v * res)) for v in box)
        zone = px[y0:y1, x0:x1, :3]
        lum = 0.2126 * zone[..., 0] + 0.7152 * zone[..., 1] + 0.0722 * zone[..., 2]
        return round(float(np.percentile(lum, 99)), 4) if lum.size else 0.0
    finally:
        bpy.data.images.remove(img)


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------
def activer_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            devices = [d for d in prefs.devices if d.type == kind]
            if devices:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                log("Rendu sur GPU (%s) : %s" % (kind, ", ".join(d.name for d in devices)))
                return
        except TypeError:
            continue
    log("Aucun GPU utilisable : rendu sur processeur")


def plan_des_images(a):
    """Liste ordonnee et reproductible des images a produire."""
    plan = []
    for c in CLASSES:
        for o in range(a.objets):
            u = random.Random("%d|split|%s|%d" % (a.seed, c, o)).random()   # reproductible d'un lancement a l'autre
            split = "train" if u < SPLIT[0] else "val" if u < SPLIT[0] + SPLIT[1] else "test"
            for v in range(a.vues):
                plan.append(dict(image="%s_%03d_v%d" % (c, o, v), objet="%s_%03d" % (c, o), classe=c,
                                 indice=o, vue=v, split=split))
    for n in range(a.negatives):
        u = random.Random("%d|split|vide|%d" % (a.seed, n)).random()
        split = "train" if u < SPLIT[0] else "val" if u < SPLIT[0] + SPLIT[1] else "test"
        plan.append(dict(image="vide_%03d" % n, objet="", classe="", indice=n, vue=0, split=split))
    return plan


def main():
    a = parse_args()
    if a.limite:                                   # essai : un peu de chaque classe
        a.objets = max(1, min(a.objets, math.ceil(a.limite / (3 * a.vues))))
    scene = bpy.context.scene
    sat = gen.find_first(bpy.data.objects, gen.SAT_EMPTY)
    sat_col = gen.find_first(bpy.data.collections, gen.SAT_COLLECTION)
    sun = bpy.data.objects.get(gen.SUN_NAME)
    if sat is None or sat_col is None or sun is None:
        raise gen.DatasetError("Ouvrez ASAMAAN_Satellite_Simulation.blend (satellite, collection et soleil requis)")
    sat_meshes = gen.collection_meshes(gen.SAT_COLLECTION)
    cam = gen.get_camera()
    earth_c, earth_r = gen.earth_sphere()

    out = os.path.abspath(a.out)
    for s in ("train", "val", "test"):
        os.makedirs(os.path.join(out, "images", s), exist_ok=True)
        os.makedirs(os.path.join(out, "labels", s), exist_ok=True)

    # Preparation de la scene (le fichier .blend n'est jamais enregistre)
    for m in scene.timeline_markers:
        m.camera = None
    scene.frame_set(gen.CONFIG["frame"])
    if sat.animation_data:
        sat.animation_data.action = None
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = scene.render.resolution_y = a.res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "JPEG" if a.format == "jpg" else "PNG"
    if a.format == "jpg":
        scene.render.image_settings.quality = 92
    scene.render.image_settings.color_mode = "RGB"
    scene.cycles.samples = a.samples
    scene.cycles.use_denoising = True
    if a.gpu:
        activer_gpu(scene)

    # Soleil : la scene est animee. Sans cela, Blender reapplique au rendu l'animation,
    # les pilotes ou les contraintes du soleil, et la direction choisie est ignoree.
    log("Soleil : parent %s, contraintes %d, animation %s"
        % (sun.parent.name if sun.parent else "aucun", len(sun.constraints),
           "oui" if sun.animation_data and (sun.animation_data.action or sun.animation_data.drivers) else "non"))
    if sun.animation_data:
        sun.animation_data.action = None
        for drv in list(sun.animation_data.drivers):
            sun.driver_remove(drv.data_path, drv.array_index)
    for con in sun.constraints:
        con.mute = True
    # Liaison de lumiere de la scene : SUN_Light n'eclaire que la collection du satellite,
    # SUN_Light_Earth n'eclaire que la Terre. Les objets ajoutes par ce script doivent etre
    # ajoutes aux receveurs de SUN_Light, sinon ils restent dans le noir.
    soleil_terre = bpy.data.objects.get(SOLEIL_TERRE)
    if soleil_terre is not None:
        for con in soleil_terre.constraints:
            con.mute = True
        if soleil_terre.animation_data:
            soleil_terre.animation_data.action = None

    centre = sat.matrix_world.translation.copy()
    axes = sat.parent.matrix_world.to_3x3() if sat.parent else Euler().to_matrix()
    frame_axes = (axes.col[2].normalized(), axes.col[0].normalized(), axes.col[1].normalized())

    for nom in MASQUES:
        if bpy.data.objects.get(nom) is not None:
            bpy.data.objects[nom].hide_render = True
    mats = materiaux()
    proc = {"debris": objet_vide("ASAMAAN_Debris"), "etage": objet_vide("ASAMAAN_Etage")}
    for ob in proc.values():
        ob.location = centre

    lien = sun.light_linking
    if lien.receiver_collection is not None:
        eclaires = bpy.data.collections.new("ASAMAAN_Eclaires_Bibliotheque")
        eclaires.children.link(lien.receiver_collection)
        for ob in proc.values():
            eclaires.objects.link(ob)
        log("Soleil : eclaire %s, et desormais les objets de la bibliotheque" % lien.receiver_collection.name)
        lien.receiver_collection = eclaires

    # Etendue du satellite a l'echelle 1 : sert a convertir distance de rendu et distance reelle
    sat.rotation_euler = Euler((0, 0, 0))
    bpy.context.view_layer.update()
    pts0 = gen.gather_vertices(sat_meshes, bpy.context.evaluated_depsgraph_get())
    etendue_sat = max(float(pts0[:, k].max() - pts0[:, k].min()) for k in range(3))
    log("Etendue du satellite dans la scene : %.2f unites" % etendue_sat)

    meta_path = os.path.join(out, "metadata.csv")
    faites = set()
    if os.path.exists(meta_path):
        with open(meta_path, encoding="utf-8") as fh:
            faites = {r["image"] for r in csv.DictReader(fh)}
    meta = open(meta_path, "a", newline="", encoding="utf-8")
    w = csv.writer(meta)
    if not faites:
        w.writerow(["image", "split", "objet", "classe", "taille_m", "vue", "lens_mm", "distance_m",
                    "echelle_m", "azimuth_deg", "elevation_deg", "phase_deg", "sun_x", "sun_y", "sun_z", "sun_energy",
                    "exposure", "box_x_px", "box_y_px", "box_w_px", "box_h_px", "luminosite_p99"])

    plan = plan_des_images(a)
    if a.limite:                                   # essai : autant d'images de chaque classe
        par_classe = math.ceil(a.limite / len(CLASSES))
        plan = [p for c in CLASSES for p in [q for q in plan if q["classe"] == c][:par_classe]][: a.limite]
    a_faire = [p for p in plan if p["image"] not in faites]
    log("%d images prevues, %d deja faites, %d a rendre -> %s" % (len(plan), len(plan) - len(a_faire), len(a_faire), out))

    t0, n_ok, controle = time.time(), 0, False
    ombres_coupees = set()
    for k, p in enumerate(a_faire, start=1):
        c = p["classe"]
        rng_obj = random.Random("%d|%s|%d" % (a.seed, c, p["indice"]))      # meme objet pour toutes ses vues
        rng = random.Random("%d|%s" % (a.seed, p["image"]))                  # propre a la vue

        taille = math.exp(rng_obj.uniform(*map(math.log, TAILLES[c]))) if c else 1.0
        sat_col.hide_render = c != "satellite"
        for nom, ob in proc.items():
            ob.hide_render = nom != c
        if c in proc:
            (forme_debris if c == "debris" else forme_etage)(proc[c], rng_obj, mats)
            proc[c].scale = (taille, taille, taille)
            cible, echelle_rendu = proc[c], 1.0           # objet construit a sa taille reelle
        else:
            cible = sat
            echelle_rendu = etendue_sat / taille            # unites de scene par metre reel

        cible.rotation_euler = Euler((rng.uniform(-math.pi, math.pi), rng.uniform(-math.pi / 2, math.pi / 2),
                                      rng.uniform(-math.pi, math.pi)))
        bpy.context.view_layer.update()
        meshes = sat_meshes if c == "satellite" else [proc[c]] if c else sat_meshes
        pts = gen.gather_vertices(meshes, bpy.context.evaluated_depsgraph_get())

        # Jusqu'a TIRAGES_MAX tirages (camera + soleil) : une vue ou l'objet reste trop sombre
        # pour etre vu (luminosite < LUM_MIN) est refaite.
        for tirage in range(TIRAGES_MAX):
            box = None
            for _ in range(gen.MAX_TRIES):
                lens = rng.choice(LENSES)
                frac = math.exp(rng.uniform(*map(math.log, FRACTION)))
                dist_reelle = taille * lens / (36.0 * frac)     # distance a laquelle l'objet occupe frac du champ
                dist_rendu = dist_reelle * echelle_rendu
                if dist_rendu > DIST_RENDU_MAX:               # trop loin : la camera risquerait de passer derriere la Terre
                    continue
                az = rng.uniform(0, 2 * math.pi)
                el = math.radians(rng.uniform(gen.CONFIG["elev_min"], gen.CONFIG["elev_max"]))
                zen, fwd, side = frame_axes
                d = ((fwd * math.cos(az) + side * math.sin(az)) * math.cos(el) + zen * math.sin(el)).normalized()
                pos = centre + d * dist_rendu
                if (pos - earth_c).length < earth_r * gen.EARTH_SAFETY or gen.segment_hits_sphere(pos, centre, earth_c, earth_r):
                    continue
                cam.data.lens = lens
                cam.data.clip_start = max(0.01, dist_rendu * 0.01)
                forward = (centre - pos).normalized()
                if not c:
                    forward = (forward + gen.random_unit(rng) * 1.6).normalized()
                else:
                    right = forward.orthogonal().normalized()
                    up = forward.cross(right).normalized()
                    forward = (forward + (right * rng.uniform(-1, 1) + up * rng.uniform(-1, 1)) * (18.0 / lens) * 0.25).normalized()
                cam.location = pos
                cam.rotation_euler = gen.look_rotation(forward, rng.uniform(-math.pi, math.pi))
                bpy.context.view_layer.update()
                if c and not controle:
                    gen.self_check(scene, cam, pts)
                    controle = True
                b = gen.project_box(scene, cam, pts)
                if not c:
                    if b is None or b[2] < 0 or b[0] > 1 or b[3] < 0 or b[1] > 1:
                        box = ()
                        break
                    continue
                if b is None:
                    continue
                inside = b[0] >= 0.01 and b[1] >= 0.01 and b[2] <= 0.99 and b[3] <= 0.99
                if inside and min(b[2] - b[0], b[3] - b[1]) * a.res >= 12:
                    box = b
                    break
            if box is None:
                break

            # Soleil : un objet n'est observable que s'il est eclaire du cote de la camera.
            # Angle de phase (soleil, objet, camera) limite a PHASE_MAX_DEG.
            vers_cam = (cam.location - centre).normalized()
            for _ in range(gen.MAX_TRIES):
                to_sun = gen.sample_sun(rng, centre, earth_c, earth_r)
                if not c or math.degrees(to_sun.angle(vers_cam)) <= PHASE_MAX_DEG:
                    break
            phase = math.degrees(to_sun.angle(vers_cam))
            orientation_soleil(sun, to_sun)
            if soleil_terre is not None:                   # la Terre en arriere-plan, eclairee du meme cote
                orientation_soleil(soleil_terre, to_sun)
            sun.data.energy = rng.uniform(*gen.CONFIG["sun_energy"])
            scene.view_settings.exposure = rng.uniform(*gen.CONFIG["exposure"])
            bpy.context.view_layer.update()
            ecart = math.degrees(direction_lumiere(sun).angle(-to_sun))
            if ecart > 1.0:
                raise gen.DatasetError("La lumiere du soleil ne suit pas la direction demandee (ecart %.1f deg)" % ecart)
            if c:
                degager_soleil(scene, centre, to_sun, max(etendue_sat, taille) * 1.5 + 1.0, ombres_coupees)

            img = os.path.join(out, "images", p["split"], p["image"] + "." + a.format)
            scene.render.filepath = img
            bpy.ops.render.render(write_still=True)
            lum = luminosite_boite(img, box, a.res) if box else ""
            if not box or lum >= LUM_MIN:
                break
            log("%s : objet trop sombre (luminosite %.2f), nouveau tirage" % (p["image"], lum))
        if box is None:
            log("%s : aucun cadrage valide, image sautee" % p["image"])
            continue
        with open(os.path.join(out, "labels", p["split"], p["image"] + ".txt"), "w", encoding="utf-8") as fh:
            if box:
                fh.write("%d %.6f %.6f %.6f %.6f\n" % (CLASSES.index(c), (box[0] + box[2]) / 2, (box[1] + box[3]) / 2,
                                                      box[2] - box[0], box[3] - box[1]))
        px = [round(v * a.res) for v in box] if box else ["", "", "", ""]
        w.writerow([p["image"], p["split"], p["objet"], c, round(taille, 4) if c else "", p["vue"], lens,
                    round(dist_reelle, 3) if c else "", round(36.0 / lens * dist_reelle, 4) if c else "",
                    round(math.degrees(az), 2), round(math.degrees(el), 2), round(phase, 1), round(to_sun.x, 4), round(to_sun.y, 4),
                    round(to_sun.z, 4), round(sun.data.energy, 2), round(scene.view_settings.exposure, 2),
                    px[0], px[1], (px[2] - px[0]) if box else "", (px[3] - px[1]) if box else "", lum])
        meta.flush()
        n_ok += 1
        reste = (time.time() - t0) / k * (len(a_faire) - k)
        log("%d/%d %s (%s), reste environ %d min" % (k, len(a_faire), p["image"], p["split"], round(reste / 60)))
    meta.close()

    with open(os.path.join(out, "data.yaml"), "w", encoding="utf-8") as fh:
        fh.write("# Bibliotheque d'objets ASAMAAN (ASAMAAN_bibliotheque_objets.py)\n")
        fh.write("train: images/train\nval: images/val\ntest: images/test\nnames:\n")
        for k, n in enumerate(CLASSES):
            fh.write("  %d: %s\n" % (k, n))
    log("Termine : %d images rendues en %d min" % (n_ok, round((time.time() - t0) / 60)))


if __name__ == "__main__":
    try:
        main()
    except gen.DatasetError as e:
        log("ERREUR : %s" % e)
        raise
