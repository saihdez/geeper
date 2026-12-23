"""Pasa un GLB a un .blend para abrirlo en Blender: el modelo solo, con sus imágenes adentro. Sin render."""
import sys

import bpy

entrada, salida = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=entrada, import_pack_images=True, merge_vertices=True)
if not any(o.type == "MESH" for o in bpy.context.scene.objects):
    raise ValueError("El modelo no trae ninguna forma")
# Sin luz ni cámara no se vería nada al dibujar: una de cada, a la distancia del modelo.
puntos = [o.matrix_world @ v.co for o in bpy.context.scene.objects if o.type == "MESH" for v in o.data.vertices]
lados = [(min(p[i] for p in puntos), max(p[i] for p in puntos)) for i in range(3)]
centro = [(a + b) / 2 for a, b in lados]
tam = max(b - a for a, b in lados) or 1
mira = bpy.data.objects.new("Centro", None)
mira.location = centro
sol = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
sol.data.energy = 3
sol.rotation_euler = (0.8, 0.2, 0.6)
camara = bpy.data.objects.new("Cámara", bpy.data.cameras.new("Cámara"))
camara.location = (centro[0] + tam * 1.2, centro[1] - tam * 1.8, centro[2] + tam * 0.8)
camara.data.clip_end = max(1000, tam * 20)
sigue = camara.constraints.new("TRACK_TO")
sigue.target = mira
for o in (mira, sol, camara):
    bpy.context.scene.collection.objects.link(o)
bpy.context.scene.camera = camara
bpy.ops.wm.save_as_mainfile(filepath=salida, compress=True)
