"""Aspecto «Juego antiguo» (`acabado: "retro"`): pocos polígonos, texturas chicas sin suavizar, un cuarto de
la resolución y un temblor de vértices como el de las consolas de los 90. Se aplica DESPUÉS de armar la
plantilla, sobre lo que haya en la escena; los pocos colores con tramado y la ampliación los pone ffmpeg
(escenas3d.ts)."""
import random
import zlib

import bpy

# El video chico mide esto por ciento del final (1080×1920 → 270×480).
ESCALA = 25
TEXTURA = 64
FOTO = 128
# Rejilla del temblor, en píxeles del cuadro chico.
REJILLA_PX = 1.4

# Sin textura pintada: letras, la cara del personaje y las luces (tienen que leerse).
LISOS = ("Niebla", "Gota", "PisoMojado", "MatTexto", "MatLogo", "Ojo", "Pupila", "Brillo", "Boca", "Dientes", "Lengua", "Led", "Cachete")
# Sin temblor: piezas diminutas que se aplastarían.
QUIETOS = ("Ojo", "Pupila", "Brillo", "Boca", "Dientes", "Lengua", "Antifaz", "Hocico", "Cartel", "Resalte", "Guia", "Niebla", "Gota", "SombraSuelo", "SombraPared")


def srgb(c):
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def pintar(color):
    """Una textura de 64×64 del color dado (lineal), en bloques de 4×4 un poco más claros u oscuros."""
    import numpy as np

    base = [srgb(max(0.0, min(1.0, c))) for c in color[:3]]
    nombre = "retro-%02x%02x%02x" % tuple(round(c * 255) for c in base)
    ya = bpy.data.images.get(nombre)
    if ya:
        return ya
    rnd = random.Random(zlib.crc32(nombre.encode()))
    bloques = np.array([[rnd.choice((0.86, 0.94, 1.0, 1.0, 1.06)) for _ in range(TEXTURA // 4)] for _ in range(TEXTURA // 4)], dtype=np.float32)
    k = np.kron(bloques, np.ones((4, 4), dtype=np.float32))
    px = np.ones((TEXTURA, TEXTURA, 4), dtype=np.float32)
    for i in range(3):
        px[:, :, i] = np.clip(base[i] * k, 0, 1)
    img = bpy.data.images.new(nombre, TEXTURA, TEXTURA, alpha=False)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def textura(m):
    """Le pone la textura pintada a un material de color liso."""
    nt = m.node_tree
    b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not b or b.inputs["Base Color"].is_linked or m.name.startswith(LISOS):
        return
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapa = nt.nodes.new("ShaderNodeMapping")
    mapa.inputs["Scale"].default_value = (0.5, 0.5, 0.5)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = pintar(b.inputs["Base Color"].default_value)
    tex.interpolation = "Closest"
    tex.projection = "BOX"
    nt.links.new(coord.outputs["Object"], mapa.inputs["Vector"])
    nt.links.new(mapa.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])


def achicar_imagenes(m):
    """Fotos, logos y texturas de Poly Haven: pocos píxeles y sin suavizar."""
    for n in m.node_tree.nodes:
        if n.type != "TEX_IMAGE" or not n.image:
            continue
        n.interpolation = "Closest"
        img = n.image
        tope = FOTO if n.extension == "CLIP" else TEXTURA
        w, h = img.size
        if max(w, h) <= tope:
            continue
        f = tope / max(w, h)
        img.scale(max(1, round(w * f)), max(1, round(h * f)))
        img.pack()


def arbol_temblor(rejilla):
    """Nodos que ajustan los vértices a una rejilla del MUNDO (así tiembla también lo que sólo se mueve)."""
    t = bpy.data.node_groups.new("Temblor", "GeometryNodeTree")
    t.interface.new_socket("Geometría", in_out="INPUT", socket_type="NodeSocketGeometry")
    t.interface.new_socket("Geometría", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n, unir = t.nodes, t.links.new
    entra, sale = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    yo, info = n.new("GeometryNodeSelfObject"), n.new("GeometryNodeObjectInfo")
    unir(yo.outputs[0], info.inputs[0])
    pos = n.new("GeometryNodeInputPosition")
    al_mundo = n.new("FunctionNodeTransformPoint")
    unir(pos.outputs[0], al_mundo.inputs[0])
    unir(info.outputs["Transform"], al_mundo.inputs[1])
    ajuste = n.new("ShaderNodeVectorMath")
    ajuste.operation = "SNAP"
    unir(al_mundo.outputs[0], ajuste.inputs[0])
    ajuste.inputs[1].default_value = (rejilla,) * 3
    inversa = n.new("FunctionNodeInvertMatrix")
    unir(info.outputs["Transform"], inversa.inputs[0])
    de_vuelta = n.new("FunctionNodeTransformPoint")
    unir(ajuste.outputs[0], de_vuelta.inputs[0])
    unir(inversa.outputs[0], de_vuelta.inputs[1])
    poner = n.new("GeometryNodeSetPosition")
    unir(entra.outputs[0], poner.inputs["Geometry"])
    unir(de_vuelta.outputs[0], poner.inputs["Position"])
    unir(poner.outputs[0], sale.inputs[0])
    return t


def aplicar(e):
    s = e.s
    r = s.render
    r.resolution_percentage = min(ESCALA, r.resolution_percentage)
    r.filter_size = 0.01
    # Cuánto mide un píxel del cuadro chico donde está lo que se mira.
    distancia = (s.camera.location - e.objetivo.location).length
    pixel = distancia * 0.72 / (e.rx * ESCALA / 100)  # 0,72 = ancho visible por unidad de distancia (36 mm / 50 mm)
    temblor = arbol_temblor(pixel * REJILLA_PX)
    for o in list(s.collection.all_objects):
        if o.type == "CURVE" and o.data.bevel_depth:
            o.data.bevel_resolution = min(o.data.bevel_resolution, 1)
        if o.type == "FONT":
            o.data.resolution_u = 2
            o.data.bevel_resolution = 0
        for mod in list(o.modifiers):
            if mod.type == "BEVEL":
                mod.segments = 1
            elif mod.type == "WEIGHTED_NORMAL":
                o.modifiers.remove(mod)
        if o.type != "MESH":
            continue
        for p in o.data.polygons:
            p.use_smooth = False
        if not o.is_shadow_catcher and not o.name.startswith(QUIETOS):
            o.modifiers.new("temblor", "NODES").node_group = temblor
    for m in list(bpy.data.materials):
        if not m.users or not m.node_tree:
            continue
        achicar_imagenes(m)
        textura(m)
        if m.name.startswith("MatTexto"):
            # Las letras, con algo de luz propia: a este tamaño las sombras se las comen.
            b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if b:
                b.inputs["Emission Color"].default_value = b.inputs["Base Color"].default_value
                b.inputs["Emission Strength"].default_value = 0.45
