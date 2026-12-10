"""Plantilla «Por dentro»: de 2 a 5 capas con nombre y color. Es un esquema, no el producto real.

Dos formas: un bloque de discos que se abre en vista separada, o un objeto del catálogo cortado por la mitad
con las capas pintadas en el corte. En las dos, cada capa recibe su rótulo, una por una."""
import math

import bpy

# Ayudas de escena3d.py (las pone antes de usar este módulo).
H = None

ANCHO = 6.0
INCLINACION = 0.2  # la cámara mira un poco desde arriba


def rotulos(e, capas, anclas, zs, partes):
    """Un rótulo a la derecha por capa, con su línea guía. `anclas` es el punto (x, y, z) de la capa que se
    señala y `zs` la altura de cada rótulo; `partes` son los objetos que dan un latido al nombrarse."""
    clave = H.clave
    tinta = H.color_texto(e.fondo)
    izq, util = 0.15, 2.25
    paso = min((abs(a - b) for a, b in zip(zs, zs[1:])), default=1.0)
    em = max(e.letra_minima(), min(0.32, paso / 2.5))
    partir = lambda nombre: H.partir_lineas(nombre, max(8, int(util / (em * 0.45))))
    # Dos renglones como mucho: la letra se achica hasta que entren (si ni así, se recorta).
    while em > max(e.letra_minima(), 0.16) and any(partir(c["nombre"]).count("\n") > 1 for c in capas):
        em -= 0.01
    segundos = e.total / H.FPS
    cada = min(0.55, segundos * 0.5 / len(capas))
    pitch = math.atan(INCLINACION)
    for i, capa in enumerate(capas):
        renglones = partir(capa["nombre"]).split("\n")
        texto = "\n".join(renglones[:2]) + ("…" if len(renglones) > 2 else "")
        c = bpy.data.curves.new(f"Rotulo{i}", "FONT")
        c.body, c.size, c.align_x, c.align_y, c.space_line = texto, em, "LEFT", "CENTER", 1.05
        c.offset = em * 0.014
        fuente = e.p.get("fuente")
        if fuente:
            c.font = bpy.data.fonts.load(fuente, check_existing=True)
        t = bpy.data.objects.new(f"Rotulo{i}", c)
        e.s.collection.objects.link(t)
        c.materials.append(H.material(f"MatTextoRotulo{i}", tinta, "mate"))
        t.location = (izq, 0, zs[i])
        t.rotation_euler = (math.radians(90) - pitch, 0, 0)
        t.visible_shadow = False
        bpy.context.view_layer.update()
        escala = min(1.0, util / t.dimensions.x) if t.dimensions.x else 1.0

        linea = bpy.data.curves.new(f"Guia{i}", "CURVE")
        linea.dimensions = "3D"
        sp = linea.splines.new("POLY")
        sp.points.add(1)
        sp.points[0].co = (*anclas[i], 1)
        sp.points[1].co = (izq - 0.08, 0, zs[i], 1)
        linea.bevel_depth = 0.014
        linea.use_fill_caps = True
        g = bpy.data.objects.new(f"Guia{i}", linea)
        e.s.collection.objects.link(g)
        linea.materials.append(H.material(f"MatGuia{i}", tinta, "mate"))
        g.visible_shadow = False

        f = e.seg(min(segundos * 0.35, 1.3) + cada * i)
        clave(linea, "bevel_factor_end", 1, 0.0, "LINEAR")
        clave(linea, "bevel_factor_end", f, 0.0, "LINEAR")
        clave(linea, "bevel_factor_end", f + 6, 1.0, "LINEAR")
        clave(t, "scale", 1, (0, 0, 0), "LINEAR")
        clave(t, "scale", f + 3, (0, 0, 0), "BACK")
        clave(t, "scale", f + 11, (escala, 1, 1), "BEZIER")
        if partes:
            base = tuple(partes[i].scale)
            clave(partes[i], "scale", f, base)
            clave(partes[i], "scale", f + 5, (base[0] * 1.1, base[1] * 1.1, base[2]))
            clave(partes[i], "scale", f + 11, base)


def encuadrar(e):
    alto = ANCHO * e.ry / e.rx
    d = e.distancia_para(ANCHO, max(alto, 5.6), margen=1.0)
    e.camara((0, -d, d * INCLINACION), objetivo=(0, 0, 0))
    e.luces(escala=max(1.0, d / 10))
    return max(alto, 5.6)


def titulo(e, alto, tope):
    texto = (e.p.get("texto") or "").strip()
    if not texto:
        return
    t = e.texto(H.partir_lineas(texto, 20), H.color_texto(e.fondo), "mate", extrusion=0.04)
    e.ajustar(t, ANCHO * 0.74, alto * 0.09)
    bpy.context.view_layer.update()
    t.location = (0, 0, tope + 0.25 + t.dimensions.y / 2)


def bloque(e, capas):
    """Discos apilados que se separan."""
    clave = H.clave
    n = len(capas)
    grosor = min(0.55, 2.1 / n)
    hueco = 1.25 if n <= 3 else (1.15 if n == 4 else 1.05)
    x, radio = -1.3, 1.1
    zs = [((n - 1) / 2 - i) * hueco for i in range(n)]
    partes = []
    abre = e.seg(min(e.total / H.FPS * 0.3, 1.2))
    for i, capa in enumerate(capas):
        bpy.ops.mesh.primitive_cylinder_add(radius=radio, depth=grosor * 0.94, location=(0, 0, 0), vertices=e.redondo(72))
        o = bpy.context.object
        o.name = f"Capa{i}"
        bisel = o.modifiers.new("bisel", "BEVEL")
        bisel.width = min(0.07, grosor * 0.25)
        bisel.segments = 3
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        o.data.materials.append(H.material(f"MatCapa{i}", capa["color"], e.estilo))
        junto = ((n - 1) / 2 - i) * grosor
        clave(o, "location", 1, (x, 0, junto))
        clave(o, "location", e.seg(0.35), (x, 0, junto))
        clave(o, "location", abre, (x, 0, zs[i]), "BEZIER")
        partes.append(o)
    alto = encuadrar(e)
    abajo = zs[-1] - grosor / 2
    e.suelo_sombra(abajo - 0.35)
    titulo(e, alto, zs[0] + grosor / 2 + 0.25)
    rotulos(e, capas, [(x + radio * 0.92, -radio * 0.35, z) for z in zs], zs, partes)


def media_malla(origen, nombre, lado, materiales, cortes, por_capas=False):
    """Una mitad del objeto (lado -1: la de adelante, +1: la de atrás) con el corte tapado y, la de atrás,
    pintada por bandas."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(origen)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_inner=lado > 0, clear_outer=lado < 0)
    bordes = [g for g in r["geom_cut"] if isinstance(g, bmesh.types.BMEdge) and g.is_valid]
    bmesh.ops.triangle_fill(bm, edges=bordes, use_beauty=True)
    for z in cortes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
    for f in bm.faces:
        f.smooth = False
        if por_capas:  # toda la mitad, no sólo el corte: un objeto hueco casi no tiene cara de corte
            z = f.calc_center_median().z
            f.material_index = sum(1 for c in cortes if z < c)
        else:
            f.material_index = 0
    m = bpy.data.meshes.new(nombre)
    bm.to_mesh(m)
    bm.free()
    for mat in materiales:
        m.materials.append(mat)
    o = bpy.data.objects.new(nombre, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def cortado(e, capas):
    """Un objeto del catálogo cortado por la mitad: la parte de adelante se va y deja ver las capas."""
    from mathutils import Matrix

    import bmesh

    clave = H.clave
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=e.p["modelo"], merge_vertices=True)
    nuevos = [o for o in bpy.data.objects if o not in antes]
    mallas = [o for o in nuevos if o.type == "MESH" and not o.name.startswith("zona_texto")]
    if not mallas:
        raise H.ErrorEscena("La forma del objeto llegó vacía.")
    bm = bmesh.new()
    bpy.context.view_layer.update()
    for o in mallas:
        copia = o.data.copy()
        copia.transform(o.matrix_world)
        bm.from_mesh(copia)
    lo = [min(v.co[i] for v in bm.verts) for i in range(3)]
    hi = [max(v.co[i] for v in bm.verts) for i in range(3)]
    f = min(3.4 / max(hi[2] - lo[2], 1e-6), 2.2 / max(hi[0] - lo[0], 1e-6))
    bm.transform(Matrix.Scale(f, 4) @ Matrix.Translation([-(a + b) / 2 for a, b in zip(lo, hi)]))
    entera = bpy.data.meshes.new("Entera")
    bm.to_mesh(entera)
    bm.free()
    for o in nuevos:
        bpy.data.objects.remove(o, do_unlink=True)

    n = len(capas)
    alto_obj, ancho_obj = (hi[2] - lo[2]) * f, (hi[0] - lo[0]) * f
    banda = alto_obj / n
    cortes = [alto_obj / 2 - banda * (i + 1) for i in range(n - 1)]
    cascara = [H.material("MatCascara", e.principal, e.estilo)]
    mats = [H.material(f"MatCapa{i}", c["color"], "mate") for i, c in enumerate(capas)]
    x = -1.25
    atras = media_malla(entera, "MitadAtras", 1, mats, cortes, por_capas=True)
    atras.location = (x, 0, 0)
    bpy.context.view_layer.update()
    frente = media_malla(entera, "MitadFrente", -1, cascara, cortes)
    clave(frente, "location", 1, (x, 0, 0))
    clave(frente, "location", e.seg(0.45), (x, 0, 0))
    clave(frente, "location", e.seg(1.2), (x - 5.0, -1.0, 0), "BEZIER")
    alto = encuadrar(e)
    paso = max(banda, 0.85)
    zs = [((n - 1) / 2 - i) * paso for i in range(n)]
    e.suelo_sombra(min(-alto_obj / 2, zs[-1] - 0.5))
    # Cada línea toca el objeto de verdad: el punto más a la derecha que haya a la altura de su banda.
    puntos = [atras.matrix_world @ f.center for f in atras.data.polygons] if atras.data.polygons else []
    anclas = []
    for i in range(n):
        z = alto_obj / 2 - banda * (i + 0.5)
        cerca = [p for p in puntos if abs(p.z - z) < banda / 2]
        p = max(cerca, key=lambda p: p.x) if cerca else None
        anclas.append((p.x - 0.05, -0.02, p.z) if p else (x, -0.02, z))
    titulo(e, alto, max(alto_obj / 2, zs[0] + 0.3))
    rotulos(e, capas, anclas, zs, None)


def plantilla_capas(e):
    capas = [c for c in (e.p.get("capas") or []) if str(c.get("nombre") or "").strip()][:5]
    if len(capas) < 2:
        raise H.ErrorEscena("Faltan las capas: escribe al menos dos.")
    if e.p.get("corte") == "objeto":
        if not e.p.get("modelo"):
            raise H.ErrorEscena("Falta la forma del objeto (no se pudo armar).")
        cortado(e, capas)
    else:
        bloque(e, capas)
