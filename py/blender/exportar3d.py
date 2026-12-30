"""Pasa un GLB a otro formato: STL (para imprimir), OBJ (un .zip con sus imágenes) o FBX.

blender -b --python exportar3d.py -- entrada.glb salida.(stl|zip|fbx) carpeta_de_paso
"""
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import bpy

entrada, salida, paso = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(entrada), import_pack_images=True, merge_vertices=True,
                          disable_bone_shape=True)  # Sin la bolita con que dibuja los huesos: saldría en el archivo.
mallas = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not mallas:
    raise ValueError("El modelo no trae ninguna forma")

if salida.suffix == ".stl":
    # Los programas de impresión leen el STL en milímetros: el lado más largo queda en 100 mm.
    puntos = [o.matrix_world @ v.co for o in mallas for v in o.data.vertices]
    mayor = max(max(p[i] for p in puntos) - min(p[i] for p in puntos) for i in range(3)) or 1
    bpy.ops.wm.stl_export(filepath=str(salida), global_scale=100 / mayor)
else:
    # Las imágenes vienen dentro del GLB: se escriben aparte para que el formato nuevo las encuentre.
    carpeta = paso / "modelo"
    carpeta.mkdir()
    for i, img in enumerate(x for x in bpy.data.images if x.has_data or x.packed_file):
        img.file_format = "PNG"
        img.filepath_raw = str(carpeta / f"imagen_{i}.png")
        img.save()
    if salida.suffix == ".fbx":
        bpy.ops.export_scene.fbx(filepath=str(salida), path_mode="COPY", embed_textures=True)
    else:
        bpy.ops.wm.obj_export(filepath=str(carpeta / "modelo.obj"), path_mode="RELATIVE")
        with ZipFile(salida, "w", ZIP_DEFLATED) as z:
            for f in sorted(carpeta.iterdir()):
                z.write(f, f.name)
