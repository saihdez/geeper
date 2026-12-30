"""Ensayo de Geeper. Recibe datos, nunca código del pedido."""
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector

carpeta = Path(sys.argv[-1])
datos = json.loads((carpeta / "movimiento.json").read_text(encoding="utf8"))
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples = 1
s.cycles.use_denoising = False
s.cycles.max_bounces = 0
s.render.resolution_x, s.render.resolution_y = datos["tamano"]
s.render.resolution_percentage = 100
s.render.fps = 24
s.frame_end = len(datos["cuadros"])
s.render.image_settings.file_format = "PNG"
s.render.filepath = "//previa/"
s.world = bpy.data.worlds.new("Cielo")
s.world.color = (0.32, 0.42, 0.56)
s.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.32, 0.42, 0.56, 1)
bpy.ops.object.light_add(type="SUN", rotation=(0.45, -0.65, 0.3))
bpy.context.object.data.energy = 3
bpy.context.object.data.angle = 0
bpy.ops.object.camera_add()
cam = s.camera = bpy.context.object
cam.data.sensor_fit = "VERTICAL" if s.render.resolution_x > s.render.resolution_y else "HORIZONTAL"
cam.data.sensor_width = cam.data.sensor_height = 36
cam.data.lens = datos["lente"]
cam.data.clip_start = 0.005
cam.data.clip_end = 3000
cam.rotation_mode = "QUATERNION"


def pieza(nombre, tamano, color, lugar=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=lugar)
    obj = bpy.context.object
    obj.name = nombre
    obj.dimensions = tamano
    mat = bpy.data.materials.new(nombre)
    mat.diffuse_color = (*color, 1)
    mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*color, 1)
    obj.data.materials.append(mat)
    return obj


def xyz(p):
    return Vector((p["x"], -p["z"], p["y"]))


m = datos["maqueta"]
pieza("Suelo", (1200, 1200, 0.1), (0.20, 0.25, 0.32), (0, 0, -0.05))
for c in m["cosas"]:
    h = max(0.01, c["alto"])
    color = (0.05, 0.38, 0.7) if c["forma"] == "agua" else (0.58, 0.61, 0.64)
    pieza(c["forma"], (c["ancho"], c["fondo"], h), color, (c["x"], -c["z"], h/2))

actores = []
for i, a in enumerate([m, *m["otros"]]):
    largo = a["largo"]
    alto = largo if a["figura"] == "persona" else largo * 0.45
    ancho = largo * 0.32 if a["figura"] == "persona" else largo
    obj = pieza(a["figura"], (ancho, largo*0.32, alto),
                [(1, 0.12, 0.2), (0.4, 0.16, 0.9), (0.1, 0.75, 0.4)][i])
    actores.append((obj, alto/2))

for n, f in enumerate(datos["cuadros"], 1):
    if f.get("toma"):
        s.timeline_markers.new("Toma " + str(f["toma"]), frame=n)
    cam.location = xyz(f["ojo"])
    q = (xyz(f["mira"]) - cam.location).to_track_quat("-Z", "Y")
    if q.dot(cam.rotation_quaternion) < 0:
        q.negate()
    cam.rotation_quaternion = q
    cam.keyframe_insert("location", frame=n)
    cam.keyframe_insert("rotation_quaternion", frame=n)
    for (obj, offset), pos in zip(actores, f["actores"]):
        obj.location = xyz(pos) + Vector((0, 0, offset))
        obj.keyframe_insert("location", frame=n)

s.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(carpeta / "ensayo.blend"))
bpy.ops.render.render(animation=True)
