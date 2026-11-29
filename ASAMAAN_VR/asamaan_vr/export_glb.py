"""Exporte le satellite ASAMAAN en .glb pour la VR (three.js / WebXR).

- applique les modificateurs, convertit la plaque de texte en maillage ;
- cuit les matériaux procéduraux (MLI or/argent, radiateurs, cellules solaires) en textures ;
- exporte uniquement le satellite, centré sur son origine, en Y-up ;
- extrait les textures de la Terre pour la page web.
Lancer : python export_glb.py  (bpy installé)  ou  blender -b fichier.blend -P export_glb.py
"""
import os, sys
import bpy

BLEND = "ASAMAAN_Satellite_Simulation.blend"   # utilisé seulement si aucun fichier n'est ouvert
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
os.makedirs(OUT, exist_ok=True)
if not bpy.data.filepath:
    bpy.ops.wm.open_mainfile(filepath=BLEND)

scene = bpy.context.scene
scene.frame_set(1)
root = bpy.data.objects.get("ASAMAAN_Satellite") or bpy.data.objects["SORA_Satellite"]

# ---------------------------------------------------------------- textures de la Terre
for name, size, out in [("earth_day_bluemarble.jpg", (4096, 2048), "earth_day.jpg"),
                        ("earth_night_lights.jpg", (2048, 1024), "earth_night.jpg"),
                        ("earth_clouds.jpg", (2048, 1024), "earth_clouds.jpg")]:
    img = bpy.data.images[name]
    copy = img.copy()
    copy.scale(*size)
    copy.filepath_raw = os.path.join(OUT, out)
    copy.file_format = "JPEG"
    scene.render.image_settings.quality = 85
    copy.save_render(os.path.join(OUT, out), scene=scene) if False else copy.save(filepath=os.path.join(OUT, out), quality=85)
    print("texture", out)

# ---------------------------------------------------------------- objets du satellite
def descendants(o):
    for c in o.children:
        yield c
        yield from descendants(c)

sat_objs = [o for o in descendants(root) if o.type in ("MESH", "FONT")]
print("objets satellite :", len(sat_objs))

# texte -> maillage
for o in [o for o in sat_objs if o.type == "FONT"]:
    bpy.ops.object.select_all(action="DESELECT")
    o.hide_set(False); o.hide_viewport = False
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
sat_objs = [o for o in descendants(root) if o.type == "MESH"]

# appliquer les modificateurs
for o in sat_objs:
    o.hide_set(False); o.hide_viewport = False
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True); bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e:
            print("modif", o.name, m.name, e)

# ---------------------------------------------------------------- cuisson des matériaux procéduraux
PROC = {"SAT_MLI_Gold", "SAT_MLI_Silver", "SAT_OSR_Radiator", "SAT_Solar_Cells"}
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.render.bake.margin = 6

def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")

to_bake = [o for o in sat_objs if any(s.material and s.material.name in PROC for s in o.material_slots)]
print("à cuire :", [o.name for o in to_bake])
for o in to_bake:
    # matériaux propres à l'objet
    for s in o.material_slots:
        if s.material:
            s.material = s.material.copy()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    res = 1024 if "Panel" in o.name or "Bus_Body" in o.name else 512
    img = bpy.data.images.new(f"bake_{o.name}", res, res)
    restore = []
    for s in o.material_slots:
        mat = s.material
        nt = mat.node_tree
        bsdf = principled(mat)
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
        nt.nodes.active = tex
        bc = bsdf.inputs["Base Color"]
        emit = nt.nodes.new("ShaderNodeEmission")
        if bc.is_linked:
            nt.links.new(bc.links[0].from_socket, emit.inputs["Color"])
        else:
            emit.inputs["Color"].default_value = bc.default_value
        old = out.inputs["Surface"].links[0].from_socket
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        restore.append((mat, bsdf, out, old, tex, emit))
    bpy.ops.object.bake(type="EMIT")
    img.pack()
    for mat, bsdf, out, old, tex, emit in restore:
        nt = mat.node_tree
        nt.links.new(old, out.inputs["Surface"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        for inp in ("Metallic", "Roughness"):
            sock = bsdf.inputs[inp]
            if sock.is_linked:
                for l in list(sock.links):
                    nt.links.remove(l)
                sock.default_value = 0.85 if inp == "Metallic" else 0.35
        if bsdf.inputs.get("Normal") and bsdf.inputs["Normal"].is_linked:
            for l in list(bsdf.inputs["Normal"].links):
                nt.links.remove(l)
        nt.nodes.remove(emit)
    print("cuit", o.name, res)

# ---------------------------------------------------------------- export
# on place temporairement le satellite à l'origine du monde
saved = root.matrix_world.copy()
root.parent = None
root.matrix_world.identity()
bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")
for o in sat_objs:
    o.select_set(True)
glb = os.path.join(OUT, "asamaan_satellite.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_image_format="JPEG", export_jpeg_quality=85,
                          export_animations=False, export_lights=False, export_cameras=False)
print("GLB", glb, os.path.getsize(glb) // 1024, "Ko")
