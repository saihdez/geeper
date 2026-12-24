"""Plantilla «Tu pantalla en un aparato»: un teléfono, un reloj o un portátil con la captura o el video de
la persona en la pantalla. Los aparatos son genéricos (sin marcas)."""
import math
import os

import bmesh
import bpy

# Ayudas de escena3d.py (las pone antes de usar este módulo).
H = None

VIDEOS = (".mp4", ".webm", ".mov")
# Tamaño de la pantalla (ancho, alto) de cada aparato.
PANTALLAS = {"telefono": (1.5, 3.05), "reloj": (1.35, 1.62), "portatil": (3.6, 2.25)}
# Hasta cuánta diferencia de proporción se recorta para llenar la pantalla; con más, se ve entera con bandas.
MAX_RECORTE = 1.3


def contorno(w, h, r, pasos):
    """Puntos (x, z) de un rectángulo de esquinas redondas, en sentido antihorario visto desde el frente."""
    r = max(0.001, min(r, w / 2 - 0.001, h / 2 - 0.001))
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(pasos + 1):
            a = math.radians(a0 + 90 * k / pasos)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def losa(e, nombre, w, h, r, grosor, mat, y=0.0, bisel=0.02, uv=None):
    """Una placa de pie (en XZ, de cara a -Y) de esquinas redondas; con `grosor` 0 es una lámina."""
    pts = contorno(w, h, r, max(2, e.redondo(32) // 4))
    bm = bmesh.new()
    cara = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in pts])
    capa = bm.loops.layers.uv.new("UVMap")
    for loop in cara.loops:
        x, z = loop.vert.co.x, loop.vert.co.z
        u, v = x / w + 0.5, z / h + 0.5
        loop[capa].uv = uv(u, v) if uv else (u, v)
    bm.normal_update()
    if cara.normal.y > 0:
        cara.normal_flip()
    if grosor:
        salida = bmesh.ops.extrude_face_region(bm, geom=[cara])
        bmesh.ops.translate(bm, verts=[v for v in salida["geom"] if isinstance(v, bmesh.types.BMVert)], vec=(0, grosor, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(nombre, me)
    o.location = (0, y - grosor / 2, 0)
    e.s.collection.objects.link(o)
    me.materials.append(mat)
    if grosor and bisel:
        m = o.modifiers.new("bisel", "BEVEL")
        m.width = bisel
        m.segments = 3
        m.limit_method = "ANGLE"
    return o


def cargar(ruta):
    img = bpy.data.images.load(ruta, check_existing=True)
    video = ruta.lower().endswith(VIDEOS)
    if video:
        img.source = "MOVIE"
    w, h = img.size
    if not w or not h:
        raise H.ErrorEscena("No pude leer tu captura o video (¿está dañado?).")
    return img, video


def material_pantalla(e, img, video):
    """La imagen tal cual se ve (emisión): los colores de la captura no cambian con la luz."""
    m = bpy.data.materials.new("MatPantalla")
    nt = m.node_tree
    n = nt.nodes
    n.clear()
    salida = n.new("ShaderNodeOutputMaterial")
    tex = n.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = "CLIP"  # fuera de la imagen (bandas) se ve negro
    if video:
        u = tex.image_user
        u.frame_duration = max(1, img.frame_duration)
        u.frame_start = 1
        u.use_cyclic = True
        u.use_auto_refresh = True
    brillo = n.new("ShaderNodeEmission")
    nt.links.new(tex.outputs["Color"], brillo.inputs["Color"])
    nt.links.new(brillo.outputs[0], salida.inputs["Surface"])
    return m


def pantalla(e, img, video, w, h, r, y):
    iw, ih = img.size
    marco, foto = w / h, iw / ih
    if max(marco / foto, foto / marco) <= MAX_RECORTE:  # llena la pantalla recortando un poco
        sx, sy = (marco / foto, 1.0) if foto > marco else (1.0, foto / marco)
    else:  # entera, con bandas negras
        sx, sy = (1.0, foto / marco) if foto > marco else (marco / foto, 1.0)
    uv = lambda u, v: (0.5 + (u - 0.5) * sx, 0.5 + (v - 0.5) * sy)
    return losa(e, "Pantalla", w, h, r, 0, material_pantalla(e, img, video), y=y, uv=uv)


def colgar(padre, hijos):
    for o in hijos:
        o.parent = padre


def plantilla_pantalla(e):
    ruta = e.p.get("imagen")
    if not ruta or not os.path.exists(ruta):
        raise H.ErrorEscena("Falta tu captura o video.")
    aparato = e.p.get("aparato") if e.p.get("aparato") in PANTALLAS else "telefono"
    w, h = PANTALLAS[aparato]
    img, video = cargar(ruta)
    cuerpo = H.material("MatCuerpo", e.principal, e.estilo)
    negro = H.material("MatBorde", "#08090b", "brillante")
    todo = H.vacio("Aparato")
    partes = []
    clave = H.clave
    fin = e.total
    frente = -0.001

    if aparato == "telefono":
        partes.append(losa(e, "Telefono", w + 0.16, h + 0.16, 0.26, 0.18, cuerpo, y=0.09))
        partes.append(losa(e, "Marco", w + 0.07, h + 0.07, 0.22, 0, negro, y=frente))
        partes.append(pantalla(e, img, video, w, h, 0.19, y=frente * 3))
        partes.append(losa(e, "Camara", 0.36, 0.1, 0.05, 0, negro, y=frente * 5))
        partes[-1].location.z = h / 2 - 0.12
        partes.append(losa(e, "Boton", 0.05, 0.5, 0.02, 0.07, cuerpo, y=0.09, bisel=0.01))
        partes[-1].location.x, partes[-1].location.z = w / 2 + 0.1, 0.5
        alto_ap, ancho_ap = h + 0.16, w + 0.16
    elif aparato == "reloj":
        correa = H.material("MatCorrea", "#1c1d22", "mate")
        for signo in (1, -1):
            s = losa(e, "Correa", w * 0.74, 0.9, 0.14, 0.12, correa, y=0.18, bisel=0.04)
            s.location.z = signo * (h / 2 + 0.42)
            partes.append(s)
        partes.append(losa(e, "Reloj", w + 0.22, h + 0.22, 0.52, 0.34, cuerpo, y=0.17, bisel=0.09))
        partes.append(losa(e, "Marco", w + 0.1, h + 0.1, 0.46, 0, negro, y=frente))
        partes.append(pantalla(e, img, video, w, h, 0.4, y=frente * 3))
        bpy.ops.mesh.primitive_cylinder_add(radius=0.13, depth=0.12, location=(w / 2 + 0.16, 0.17, 0.3), rotation=(0, math.radians(90), 0), vertices=e.redondo(32))
        corona = bpy.context.object
        corona.name = "Corona"
        corona.data.materials.append(H.material("MatCorona", e.acento, "metal"))
        partes.append(corona)
        alto_ap, ancho_ap = h + 1.7, w + 0.5
    else:  # portátil: la tapa se abre y la base queda hacia la cámara
        tapa = H.vacio("Tapa", (0, 0, -h / 2 - 0.08))
        hojas = [
            losa(e, "Pantalla_tapa", w + 0.16, h + 0.16, 0.12, 0.09, cuerpo, y=0.05),
            losa(e, "Marco", w + 0.08, h + 0.08, 0.08, 0, negro, y=frente),
            pantalla(e, img, video, w, h, 0.03, y=frente * 3),
        ]
        for o in hojas:
            o.parent = tapa
            o.location.z = h / 2 + 0.08
        partes.append(tapa)
        fondo_base = h * 0.82
        base = losa(e, "Base", w + 0.16, fondo_base, 0.12, 0.12, cuerpo, y=0.0)
        base.rotation_euler = (math.radians(90), 0, 0)
        base.location = (0, -fondo_base / 2 + 0.04, -h / 2 - 0.08 - 0.12)
        partes.append(base)
        tecla = H.material("MatTecla", "#141519", "mate")
        arriba = base.location.z + 0.12  # encima de la base
        for fila in range(5):
            for col in range(12):
                k = losa(e, f"Tecla{fila}_{col}", 0.23, 0.17, 0.03, 0.025, tecla, y=0.0, bisel=0)
                k.rotation_euler = (math.radians(90), 0, 0)
                k.location = ((col - 5.5) * 0.27, -0.2 - fila * 0.21, arriba)
                partes.append(k)
        pad = losa(e, "Pad", 1.1, 0.55, 0.06, 0.01, tecla, y=0.0, bisel=0)
        pad.rotation_euler = (math.radians(90), 0, 0)
        pad.location = (0, -1.5, arriba - 0.006)
        partes.append(pad)
        clave(tapa, "rotation_euler", 1, (math.radians(70), 0, 0), "BEZIER")
        clave(tapa, "rotation_euler", e.seg(1.2), (math.radians(-8), 0, 0))
        alto_ap, ancho_ap = h + 1.7, w + 0.5  # la base viene hacia la cámara: se ve más abajo

    colgar(todo, partes)
    texto = (e.p.get("texto") or "").strip()
    alto_total, centro_z = alto_ap, 0.0
    if texto:
        tinta = e.acento if abs(H.luminancia(e.acento) - H.luminancia(e.fondo)) > 0.08 else H.color_texto(e.fondo)
        t = e.texto(H.partir_lineas(texto, 18), tinta, "brillante", extrusion=0.05)
        e.ajustar(t, max(2.6, ancho_ap) * 1.05, alto_ap * 0.16)
        bpy.context.view_layer.update()
        t.location = (0, 0, alto_ap / 2 + 0.22 + t.dimensions.y / 2)
        esc = tuple(t.scale)
        clave(t, "scale", 1, (0.0001,) * 3, "CONSTANT")
        clave(t, "scale", e.seg(0.5), tuple(v * 0.6 for v in esc), "BACK")
        clave(t, "scale", e.seg(1.1), esc)
        alto_total += t.dimensions.y + 0.3
        centro_z = (t.dimensions.y + 0.3) / 2

    # En vertical el portátil es ancho: se ajusta por el ancho.
    d = e.distancia_para(ancho_ap * 1.08, alto_total * 1.08, margen=1.12)
    sube = d * (0.32 if aparato == "portatil" else 0.02)
    baja = 0.45 if aparato == "portatil" else 0.0
    e.camara((0, -d, centro_z + sube), objetivo=(0, 0, centro_z - baja))
    e.luces(escala=max(1.0, d / 10))
    e.pared_sombra(1.2)

    # Entra girando y queda casi de frente, para que la pantalla se lea.
    amplitud = 10 if aparato == "portatil" else 15
    clave(todo, "rotation_euler", 1, (0, 0, math.radians(-38)))
    clave(todo, "rotation_euler", e.seg(1.2), (0, 0, math.radians(amplitud)))
    clave(todo, "rotation_euler", fin, (0, 0, math.radians(-amplitud * 0.5)))
    clave(todo, "location", 1, (0, 0, -1.2))
    clave(todo, "location", e.seg(1.0), (0, 0, 0))
    e.acercar(0.95)
