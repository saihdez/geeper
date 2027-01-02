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
# Las guías miden un metro de fábrica y taparían un modelo chico.
mira.empty_display_size = camara.data.display_size = tam * 0.1
for o in (mira, sol, camara):
    bpy.context.scene.collection.objects.link(o)
bpy.context.scene.camera = camara
# Que al abrirlo se vea el modelo de cerca y con sus colores, no un punto gris en el centro.
for pantalla in bpy.data.screens:
    for espacio in (a.spaces.active for a in pantalla.areas if a.type == "VIEW_3D"):
        espacio.shading.color_type = "TEXTURE"
        espacio.region_3d.view_location = centro
        espacio.region_3d.view_distance = tam * 2.2
        espacio.clip_start = min(espacio.clip_start, tam / 1000)
        espacio.clip_end = max(espacio.clip_end, tam * 20)
bpy.ops.wm.save_as_mainfile(filepath=salida, compress=True)
