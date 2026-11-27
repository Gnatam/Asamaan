"""
ASAMAAN - Video de demonstration (10 s, Full HD 1080p, 24 images/s)
====================================================================

Ce script part de la scene ASAMAAN_Satellite_Simulation.blend et produit :

    ASAMAAN_demo/
        frames/ASAMAAN_demo_0001.png ... 0240.png   (les 240 images)
        ASAMAAN_demo_10s_1080p.mp4                  (la video, H.264)

Montage (240 images = 10 s) :
    0,0 - 3,0 s   Plan large : la Terre, l'orbite et le satellite (camera CAM_Orbital_Wide)
    3,0 - 8,0 s   Tour autour du satellite (camera CAM_Orbit_360, acceleree x1,1)
    8,0 - 10,0 s  Travelling avant qui finit sur la plaque "ASAMAAN"

Le script utilise automatiquement la carte graphique :
Metal (Mac M1/M2/M3/M4), OptiX ou CUDA (NVIDIA), HIP (AMD), oneAPI (Intel Arc).
Sinon il rend avec le processeur.

Il reprend la ou il s'est arrete : si tu le relances, les images deja rendues
sont gardees. Le fichier .blend n'est jamais modifie.

LANCEMENT (dans un terminal, depuis le dossier qui contient le .blend)
---------------------------------------------------------------------
Mac :
    /Applications/Blender.app/Contents/MacOS/Blender -b ASAMAAN_Satellite_Simulation.blend -P ASAMAAN_demo_video.py

Windows (PowerShell) :
    & "C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe" -b ASAMAAN_Satellite_Simulation.blend -P ASAMAAN_demo_video.py

Options (a mettre apres "--") :
    --apercu          rend 1 image sur 6 en 960x540 avec peu d'echantillons (verification rapide, ~5 min)
    --samples 64      echantillons Cycles par pixel (defaut 32 ; 16 = plus rapide, 64 = plus propre)
    --out DOSSIER     dossier de sortie (defaut : ASAMAAN_demo a cote du .blend)
    --cpu             force le rendu processeur
    --sans-video      rend les images sans assembler le MP4

Exemple :
    Blender -b ASAMAAN_Satellite_Simulation.blend -P ASAMAAN_demo_video.py -- --samples 32
"""

import os
import sys
import time

import bpy
from mathutils import Vector

FPS = 24
TOTAL = 240  # 10 s

# Montage : (premiere image de sortie, nombre d'images, camera, image source de debut, vitesse)
# "image source" = image de l'animation d'origine du .blend (1 a 336).
SHOTS = [
    (1, 72, "CAM_Orbital_Wide", 1.0, 1.0),
    (73, 120, "CAM_Orbit_360", 97.0, 1.1),
    (193, 48, "CAM_Demo_Plaque", 232.0, 1.0),
]


# --------------------------------------------------------------------------- outils

def log(msg):
    print(f"[ASAMAAN demo] {msg}", flush=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    cfg = {"apercu": False, "samples": 32, "out": None, "cpu": False, "video": True}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--apercu":
            cfg["apercu"] = True
        elif a == "--samples":
            cfg["samples"] = int(argv[i + 1]); i += 1
        elif a == "--out":
            cfg["out"] = argv[i + 1]; i += 1
        elif a == "--cpu":
            cfg["cpu"] = True
        elif a == "--sans-video":
            cfg["video"] = False
        else:
            log(f"option inconnue ignoree : {a}")
        i += 1
    return cfg


def find_object(*names):
    for n in names:
        if n in bpy.data.objects:
            return bpy.data.objects[n]
    raise RuntimeError(f"Objet introuvable dans la scene : {names}")


def fmt_duree(s):
    s = int(s)
    h, r = divmod(s, 3600)
    m, s = divmod(r, 60)
    return f"{h} h {m:02d} min" if h else f"{m} min {s:02d} s"


# --------------------------------------------------------------------------- carte graphique

def setup_device(scene, force_cpu):
    scene.render.engine = "CYCLES"
    if force_cpu:
        scene.cycles.device = "CPU"
        log("Rendu : processeur (option --cpu)")
        return "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
    except KeyError:
        scene.cycles.device = "CPU"
        log("Rendu : processeur (module Cycles introuvable dans les preferences)")
        return "CPU"
    for backend in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue  # backend absent de cette version de Blender
        try:
            prefs.refresh_devices()
        except AttributeError:
            prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if not gpus:
            continue
        for d in prefs.devices:
            d.use = d.type == backend  # GPU seul : le CPU ralentit souvent le rendu GPU
        scene.cycles.device = "GPU"
        log(f"Rendu : carte graphique {backend} -> " + ", ".join(d.name for d in gpus))
        return backend
    scene.cycles.device = "CPU"
    log("Rendu : processeur (aucune carte graphique compatible trouvee)")
    return "CPU"


# --------------------------------------------------------------------------- camera finale

def build_plaque_camera(scene):
    """Camera qui avance vers la plaque ASAMAAN, attachee au satellite pour le suivre."""
    sat = find_object("ASAMAAN_Satellite", "SORA_Satellite")
    plaque = find_object("SAT_Name_Text")

    # Cible au centre de la plaque, orientee comme le satellite (son axe Z sert de "haut")
    cible = bpy.data.objects.new("CAM_Demo_Cible", None)
    scene.collection.objects.link(cible)
    cible.parent = sat
    cible.location = plaque.location.copy()

    cam_data = bpy.data.cameras.new("CAM_Demo_Plaque")
    cam_data.lens = 40
    cam_data.clip_start = 0.05
    cam_data.clip_end = 3200
    cam = bpy.data.objects.new("CAM_Demo_Plaque", cam_data)
    scene.collection.objects.link(cam)
    cam.parent = sat

    c = cam.constraints.new("TRACK_TO")
    c.target = cible
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    c.use_target_z = True

    # La plaque regarde vers +X du satellite. Trajet en 3/4 -> face a la plaque.
    p = plaque.location
    debut = p + Vector((13.0, 8.0, 4.5))
    fin = p + Vector((2.9, 0.15, 0.12))
    _, n, _, src0, vitesse = SHOTS[2]
    f0, f1 = src0, src0 + (n - 1) * vitesse
    cam.location = debut
    cam.keyframe_insert("location", frame=f0)
    cam.location = fin
    cam.keyframe_insert("location", frame=f1)
    return cam


# --------------------------------------------------------------------------- rendu

def configure(scene, cfg):
    r = scene.render
    r.fps = FPS
    r.fps_base = 1.0
    if cfg["apercu"]:
        r.resolution_x, r.resolution_y = 960, 540
        scene.cycles.samples = 12
    else:
        r.resolution_x, r.resolution_y = 1920, 1080
        scene.cycles.samples = cfg["samples"]
    r.resolution_percentage = 100
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    r.use_motion_blur = False
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "8"
    r.use_persistent_data = True  # garde la scene en memoire entre deux images : plus rapide


def plan_frames(cfg):
    """Liste (numero de sortie, camera, temps source)."""
    plan = []
    for start, n, cam, src0, vitesse in SHOTS:
        for k in range(n):
            plan.append((start + k, cam, src0 + k * vitesse))
    if cfg["apercu"]:
        plan = plan[::6]
    return plan


def assemble_video(frames_dir, mp4_path, n_frames):
    """Assemble les PNG en MP4 H.264 avec le montage video de Blender (pas besoin de ffmpeg)."""
    vse = bpy.data.scenes.new("ASAMAAN_Montage")
    vse.render.resolution_x, vse.render.resolution_y = 1920, 1080
    vse.render.resolution_percentage = 100
    vse.render.fps = FPS
    vse.frame_start, vse.frame_end = 1, n_frames
    seq = vse.sequence_editor_create()
    files = [f"ASAMAAN_demo_{i:04d}.png" for i in range(1, n_frames + 1)]
    strips = seq.strips if hasattr(seq, "strips") else seq.sequences
    strip = strips.new_image("images", os.path.join(frames_dir, files[0]), channel=1, frame_start=1)
    for f in files[1:]:
        strip.elements.append(f)
    vse.view_settings.view_transform = "Standard"  # les PNG sont deja etalonnes
    r = vse.render
    r.use_sequencer = True
    if hasattr(r.image_settings, "media_type"):  # Blender 4.5 / 5.x
        r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format = "MPEG4"
    r.ffmpeg.codec = "H264"
    r.ffmpeg.constant_rate_factor = "HIGH"
    r.ffmpeg.ffmpeg_preset = "GOOD"
    r.ffmpeg.audio_codec = "NONE"
    r.filepath = mp4_path
    bpy.ops.render.render(animation=True, scene=vse.name)
    # Blender ajoute parfois la plage d'images au nom : on remet le nom attendu
    base, _ = os.path.splitext(mp4_path)
    for cand in (mp4_path, f"{base}0001-{n_frames:04d}.mp4", f"{mp4_path}0001-{n_frames:04d}.mp4"):
        if os.path.exists(cand):
            if cand != mp4_path:
                os.replace(cand, mp4_path)
            return mp4_path
    return None


def main():
    cfg = parse_args()
    scene = bpy.context.scene
    blend_dir = os.path.dirname(bpy.data.filepath) or os.getcwd()
    out = os.path.abspath(cfg["out"] or os.path.join(blend_dir, "ASAMAAN_demo" + ("_apercu" if cfg["apercu"] else "")))
    frames_dir = os.path.join(out, "frames")
    os.makedirs(frames_dir, exist_ok=True)

    # Les marqueurs de la timeline changent de camera tout seuls : on les neutralise
    for m in scene.timeline_markers:
        m.camera = None

    setup_device(scene, cfg["cpu"])
    configure(scene, cfg)
    cameras = {name: find_object(name) for _, _, name, _, _ in SHOTS if name != "CAM_Demo_Plaque"}
    cameras["CAM_Demo_Plaque"] = build_plaque_camera(scene)

    plan = plan_frames(cfg)
    todo = [p for p in plan if not os.path.exists(os.path.join(frames_dir, f"ASAMAAN_demo_{p[0]:04d}.png"))]
    log(f"{len(plan)} images au total, {len(plan) - len(todo)} deja faites, {len(todo)} a rendre")
    log(f"Resolution {scene.render.resolution_x}x{scene.render.resolution_y}, {scene.cycles.samples} echantillons")
    log(f"Sortie : {out}")

    t0 = time.time()
    for i, (num, cam_name, src) in enumerate(todo, 1):
        frame = int(src)
        scene.frame_set(frame, subframe=src - frame)
        scene.camera = cameras[cam_name]
        scene.render.filepath = os.path.join(frames_dir, f"ASAMAAN_demo_{num:04d}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        dt = time.time() - t
        moy = (time.time() - t0) / i
        log(f"Image {num:4d}/{TOTAL} ({cam_name}) en {dt:.1f} s - reste environ {fmt_duree(moy * (len(todo) - i))}")

    log(f"Rendu termine en {fmt_duree(time.time() - t0)}")

    if cfg["apercu"]:
        log("Mode apercu : pas de video. Regarde les images dans " + frames_dir)
        return
    if cfg["video"]:
        mp4 = os.path.join(out, "ASAMAAN_demo_10s_1080p.mp4")
        res = assemble_video(frames_dir, mp4, TOTAL)
        if res:
            log(f"Video prete : {res}")
        else:
            log("Les images sont pretes mais la video n'a pas pu etre assemblee. "
                "Commande de secours : ffmpeg -framerate 24 -i frames/ASAMAAN_demo_%04d.png "
                "-c:v libx264 -pix_fmt yuv420p -crf 18 ASAMAAN_demo_10s_1080p.mp4")


main()
