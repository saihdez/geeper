"""Versión liviana de un modelo 3D: pocas caras, con los colores y el relieve del original pasados a imágenes.

blender -b --python liviano.py -- entrada.glb salida.glb caras lado_de_imagen
Hornea con Cycles en el procesador: no usa la tarjeta de video.
"""
import sys

import bpy

entrada, salida, caras, lado = sys.argv[sys.argv.index("--") + 1:]
caras, lado = int(caras), int(lado)


def paso(avance, texto):
    print(f"PASO {avance} {texto}", flush=True)


paso(0.05, "Abriendo el modelo")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=entrada, import_pack_images=True, merge_vertices=True)
escena = bpy.context.scene
if any(o.type == "ARMATURE" for o in escena.objects) or any(o.type == "MESH" and o.data.shape_keys for o in escena.objects):
    raise SystemExit("AVISO Este modelo tiene animación o huesos y al aligerarlo se perderían.")


def solo(*objetos):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objetos:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]


def triangulos(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


# Todo en una sola pieza, con sus medidas y su lugar ya aplicados.
mallas = [o for o in escena.objects if o.type == "MESH" and o.data.polygons]
if not mallas:
    raise SystemExit("AVISO El modelo no trae ninguna forma.")
for o in mallas:
    o.data = o.data.copy()
    o.data.transform(o.matrix_world)
    if o.matrix_world.to_3x3().determinant() < 0:
        o.data.flip_normals()
    o.parent = None
    o.matrix_world.identity()
solo(*mallas)
if len(mallas) > 1:
    bpy.ops.object.join()
alto = bpy.context.view_layer.objects.active
alto.name = "Original"
for o in [o for o in escena.objects if o != alto]:
    bpy.data.objects.remove(o, do_unlink=True)
if triangulos(alto) <= caras:
    raise SystemExit("AVISO Este modelo ya es así de liviano: elige menos detalle.")

paso(0.15, "Quitando caras")
bajo = alto.copy()
bajo.data = alto.data.copy()
bajo.name = "Liviano"
escena.collection.objects.link(bajo)
solo(bajo)
bajo.data.materials.clear()
while bajo.data.uv_layers:
    bajo.data.uv_layers.remove(bajo.data.uv_layers[0])
while bajo.data.color_attributes:
    bajo.data.color_attributes.remove(bajo.data.color_attributes[0])
bpy.ops.mesh.customdata_custom_splitnormals_clear()
diagonal = bajo.dimensions.length or 1
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=diagonal * 1e-6)
bpy.ops.object.mode_set(mode="OBJECT")
# Una pasada puede quedarse corta si hay muchas piezas sueltas.
for _ in range(3):
    n = triangulos(bajo)
    if n <= caras * 1.05:
        break
    mod = bajo.modifiers.new("Reducir", "DECIMATE")
    mod.ratio = caras / n
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
if not bajo.data.polygons:
    raise SystemExit("AVISO No se pudo aligerar este modelo.")
bpy.ops.object.shade_smooth()

paso(0.3, "Desplegando la superficie")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=4 / lado, margin_method="FRACTION")
bpy.ops.object.mode_set(mode="OBJECT")

material = bpy.data.materials.new("Liviano")
material.use_nodes = True
nodos, enlaces = material.node_tree.nodes, material.node_tree.links
principal = next(n for n in nodos if n.type == "BSDF_PRINCIPLED")
bajo.data.materials.append(material)


def imagen(nombre, color):
    img = bpy.data.images.new(nombre, lado, lado, alpha=False)
    img.colorspace_settings.name = "sRGB" if color else "Non-Color"
    nodo = nodos.new("ShaderNodeTexImage")
    nodo.image = img
    return nodo


escena.render.engine = "CYCLES"
escena.cycles.device = "CPU"
escena.render.bake.use_selected_to_active = True
escena.render.bake.cage_extrusion = diagonal * 0.01
escena.render.bake.margin = max(4, lado // 128)


def hornear(nodo, tipo, muestras):
    escena.cycles.samples = muestras
    nodos.active = nodo
    solo(alto, bajo)
    bpy.context.view_layer.objects.active = bajo
    bpy.ops.object.bake(type=tipo)


def emitir(armar):
    """Que cada material del original muestre tal cual un dato suyo (color, brillo…), sin luces."""
    for m in {r.material for r in alto.material_slots if r.material}:
        n, e = m.node_tree.nodes, m.node_tree.links
        p = next((x for x in n if x.type == "BSDF_PRINCIPLED"), None)
        fin = next((x for x in n if x.type == "OUTPUT_MATERIAL"), None)
        if not p or not fin:
            continue
        luz = n.new("ShaderNodeEmission")
        armar(n, e, p, luz.inputs["Color"])
        e.new(luz.outputs[0], fin.inputs["Surface"])


def copiar(e, origen, destino):
    if origen.is_linked:
        e.new(origen.links[0].from_socket, destino)
    elif destino.type == "RGBA" and origen.type != "RGBA":
        destino.default_value = (origen.default_value,) * 3 + (1,)
    else:
        destino.default_value = origen.default_value


if not any(r.material for r in alto.material_slots):
    gris = bpy.data.materials.new("Gris")
    gris.use_nodes = True
    alto.data.materials.clear()
    alto.data.materials.append(gris)

paso(0.4, "Pasando el relieve a una imagen")
relieve = imagen("Relieve", False)
hornear(relieve, "NORMAL", 1)
paso(0.6, "Pasando las sombras a una imagen")
sombras = imagen("Sombras", False)
hornear(sombras, "AO", 16)


def color(n, e, p, destino):
    copiar(e, p.inputs["Base Color"], destino)


def superficie(n, e, p, destino):
    junta = n.new("ShaderNodeCombineColor")
    junta.inputs[0].default_value = 1
    copiar(e, p.inputs["Roughness"], junta.inputs[1])
    copiar(e, p.inputs["Metallic"], junta.inputs[2])
    e.new(junta.outputs[0], destino)


paso(0.75, "Pasando los colores a una imagen")
pintura = imagen("Color", True)
emitir(color)
hornear(pintura, "EMIT", 1)
paso(0.85, "Pasando el brillo a una imagen")
brillo = imagen("Superficie", False)
emitir(superficie)
hornear(brillo, "EMIT", 1)

# El material como lo entiende glTF: verde es aspereza y azul es metal.
enlaces.new(pintura.outputs["Color"], principal.inputs["Base Color"])
separa = nodos.new("ShaderNodeSeparateColor")
enlaces.new(brillo.outputs["Color"], separa.inputs[0])
enlaces.new(separa.outputs[1], principal.inputs["Roughness"])
enlaces.new(separa.outputs[2], principal.inputs["Metallic"])
normal = nodos.new("ShaderNodeNormalMap")
enlaces.new(relieve.outputs["Color"], normal.inputs["Color"])
enlaces.new(normal.outputs["Normal"], principal.inputs["Normal"])
grupo = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
grupo.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
oclusion = nodos.new("ShaderNodeGroup")
oclusion.node_tree = grupo
enlaces.new(sombras.outputs["Color"], oclusion.inputs["Occlusion"])

paso(0.93, "Guardando")
solo(bajo)
bpy.ops.export_scene.gltf(filepath=salida, export_format="GLB", use_selection=True, export_animations=False, export_tangents=True,
                          export_image_format="JPEG", export_image_quality=92)
