"""Objeto estático. Sin render ni horneado. Cada nivel parte del original."""
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from modelo_gta import exportar_gta

raiz = Path(sys.argv[-2])
meta, lado = {"ligero": (1500, 512), "medio": (5000, 1024), "detalle": (12000, 2048)}[sys.argv[-1]]
entrada = raiz / "entrada.glb"
nombre = "gp_" + hashlib.sha256(entrada.read_bytes()).hexdigest()[:10]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(entrada), import_pack_images=True, merge_vertices=True)
escena = bpy.context.scene
originales = [o for o in escena.objects if o.type == "MESH" and o.data.polygons]


def contar(objetos):
    return sum(len(o.data.loop_triangles) for o in objetos)


total = contar(originales)
if not total:
    raise ValueError("Sin caras")

for imagen in bpy.data.images:
    w, h = imagen.size
    if max(w, h) > lado:
        escala = lado / max(w, h)
        imagen.scale(max(1, round(w * escala)), max(1, round(h * escala)))
        imagen.pack()


def reducir(objeto, proporcion):
    copia = objeto.copy()
    escena.collection.objects.link(copia)
    if proporcion < 1 and len(objeto.data.polygons) > 4:
        mod = copia.modifiers.new("Reducir", "DECIMATE")
        # Conservar las piezas pequeñas, aunque el objetivo global sea aproximado.
        mod.ratio = max(proporcion, 4 / len(objeto.data.loop_triangles))
        mod.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    malla = bpy.data.meshes.new_from_object(copia.evaluated_get(deps), depsgraph=deps)
    if not malla.polygons:
        malla = objeto.data.copy()
    malla.transform(objeto.matrix_world)
    if objeto.matrix_world.to_3x3().determinant() < 0:
        malla.flip_normals()
    bpy.data.objects.remove(copia, do_unlink=True)
    nuevo = bpy.data.objects.new(objeto.name, malla)
    escena.collection.objects.link(nuevo)
    return nuevo


def guardar(objetos, archivo):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objetos:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(raiz / archivo), use_selection=True,
                              export_format="GLB", export_animations=False, export_all_vertex_colors=True)


niveles = []
for i, factor in enumerate((1, .45, .15)):
    proporcion = min(1, meta / total) * factor
    objetos = [reducir(o, proporcion) for o in originales]
    guardar(objetos, f"nivel_{i}.glb")
    niveles.append(objetos)

puntos = [o.matrix_world @ Vector(p) for o in originales for p in o.bound_box]
minimo = Vector(list(map(min, zip(*puntos))))
maximo = Vector(list(map(max, zip(*puntos))))
centro = (maximo + minimo) / 2
radio = Vector([max(.005, x / 2) for x in maximo - minimo])
bpy.ops.mesh.primitive_cube_add(size=2, location=centro)
caja = bpy.context.object
caja.scale = radio
guardar([caja], "colision.glb")
informe = dict(original=total, objetivo=meta, niveles=list(map(contar, niveles)), textura_max=lado, nombre=nombre)
(raiz / "informe.json").write_text(json.dumps(informe, indent=2))
exportar_gta(raiz, nombre, niveles, centro, radio)
with ZipFile(raiz / "modelo.zip", "w", ZIP_DEFLATED) as salida:
    for archivo in ["nivel_0.glb", "nivel_1.glb", "nivel_2.glb", "colision.glb", "informe.json"]:
        salida.write(raiz / archivo, archivo)
    for carpeta in [raiz / "CodeWalker", raiz / nombre]:
        for ruta in carpeta.rglob("*"):
            if ruta.is_file():
                salida.write(ruta, ruta.relative_to(raiz))
