"""Escenas con física: dominó, torre que se cae y frasco que se llena.

La simulación se hace una vez, al armar la escena (cuerpos rígidos de Blender con pasos fijos), y se pasa a
fotogramas clave: así dos corridas dan lo mismo, se puede retomar un render y el .blend se abre sin simular.
El mensaje y las cifras no los decide la física: son textos puestos aparte, que siempre se leen al final."""
import json
import math
import random

import bpy

# Ayudas de escena3d.py (las pone antes de usar este módulo).
H = None

# Topes: piezas y segundos que se simulan.
MAX_LETRAS = 22
MAX_BOLITAS = 100
MAX_SEGUNDOS = 15


def activar(o):
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def cuerpo(o, tipo="ACTIVE", forma="BOX", masa=1.0, friccion=0.6, rebote=0.0):
    activar(o)
    bpy.ops.rigidbody.object_add(type=tipo)
    r = o.rigid_body
    r.collision_shape = forma
    r.mass = masa
    r.friction = friccion
    r.restitution = rebote
    r.use_margin = True
    r.collision_margin = 0.004
    return r


def mundo_fisico(e, ritmo=1.0):
    if not e.s.rigidbody_world:
        bpy.ops.rigidbody.world_add()
    w = e.s.rigidbody_world
    w.substeps_per_frame = 12
    w.solver_iterations = 20
    w.time_scale = ritmo
    w.point_cache.frame_start = 1
    w.point_cache.frame_end = min(e.total, MAX_SEGUNDOS * H.FPS)
    return w


def hornear(e, objetos):
    """Corre la simulación cuadro a cuadro, la deja en fotogramas clave y quita la física."""
    fin = e.s.rigidbody_world.point_cache.frame_end
    pasos = []
    for f in range(1, fin + 1):
        e.s.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        pasos.append([o.evaluated_get(dg).matrix_world.copy() for o in objetos])
    bpy.ops.rigidbody.world_remove()
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    finales = []
    for i, o in enumerate(objetos):
        o.animation_data_clear()
        o.rotation_mode = "QUATERNION"
        antes = None
        quieto = None
        for f, cuadro in enumerate(pasos, start=1):
            lugar, giro, _ = cuadro[i].decompose()
            actual = tuple(round(v, 4) for v in (*lugar, *giro))
            if actual == antes:
                quieto = f
                continue
            if quieto:  # estuvo quieto: sin la clave del final de la pausa se movería antes de tiempo
                o.keyframe_insert("location", frame=quieto)
                o.keyframe_insert("rotation_quaternion", frame=quieto)
                quieto = None
            o.location = lugar
            o.rotation_quaternion = giro
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_quaternion", frame=f)
            antes = actual
        finales.append([round(v, 3) for v in pasos[-1][i].translation])
    e.s.frame_set(1)
    print("GEEPER_FINAL " + json.dumps(finales), flush=True)
    return finales


def bloque(nombre, tam, pos, mat, bisel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    o = bpy.context.object
    o.name = nombre
    o.scale = tam
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bisel:
        m = o.modifiers.new("bisel", "BEVEL")
        m.width = bisel
        m.segments = 2
    if mat:
        o.data.materials.append(mat)
    return o


def suelo(e):
    """El piso de la física (no se ve) y el que atrapa las sombras."""
    piso = bloque("PisoFisico", (60, 60, 1), (0, 0, -0.5), None, 0)
    cuerpo(piso, "PASSIVE", friccion=0.8)
    piso.hide_render = True  # se esconde después: Blender no deja darle física a algo escondido
    piso.hide_viewport = True
    e.suelo_sombra(0.0)


def aparece(e, texto, segundo, z, ancho, alto, color, y=0.0, extrusion=0.08):
    """Un texto que no está hasta `segundo` y entra creciendo. Devuelve el objeto."""
    t = e.texto(texto, color, "brillante", extrusion=extrusion)
    e.ajustar(t, ancho, alto)
    bpy.context.view_layer.update()
    t.location = (0, y, z)
    esc = tuple(t.scale)
    ini = min(e.total - 10, e.seg(segundo))
    H.clave(t, "scale", 1, (0.0001,) * 3, "CONSTANT")
    H.clave(t, "scale", max(2, ini), tuple(v * 0.3 for v in esc), "BACK")
    H.clave(t, "scale", ini + 14, esc)
    return t


def tinta(e):
    return e.acento if abs(H.luminancia(e.acento) - H.luminancia(e.fondo)) > 0.12 else H.color_texto(e.fondo)


def plantilla_domino(e):
    mensaje = (e.p.get("texto") or "").strip()
    if not mensaje:
        raise H.ErrorEscena("Escribe el mensaje del dominó.")
    letras = list(mensaje.upper()[:MAX_LETRAS])
    letras = [" "] * max(0, 9 - len(letras)) + letras  # con pocas letras, unas fichas lisas antes
    n = len(letras)
    vertical = e.ry > e.rx
    angulo = math.radians(52 if vertical else 24)  # la fila se aleja de la cámara: se ven las caras
    dx, dy = math.cos(angulo), math.sin(angulo)
    alto, ancho, grueso, paso = 1.25, 0.72, 0.2, 0.68
    suelo(e)
    mundo_fisico(e, ritmo=1.15)
    fichas = []
    mats = [H.material("MatFichaA", e.principal, e.estilo), H.material("MatFichaB", e.acento, e.estilo)]
    for i, letra in enumerate(letras):
        s = (i - (n - 1) / 2) * paso
        o = bloque(f"Ficha{i}", (grueso, ancho, alto), (s * dx, s * dy, alto / 2 + 0.002), mats[i % 2], 0.025)
        giro = 0.0
        if i == 0:  # la primera empieza inclinada, justo pasado el equilibrio
            giro = math.radians(15)
            o.location.z = alto / 2 * math.cos(giro) + grueso / 2 * math.sin(giro) + 0.004
        o.rotation_euler = (0, giro, angulo)
        cuerpo(o, masa=1.0, friccion=0.5)
        fichas.append(o)
        if letra.strip():
            color = H.color_texto(e.principal if i % 2 == 0 else e.acento)
            t = e.texto(letra, color, "mate", extrusion=0.005, tam=0.5)
            t.rotation_euler = (math.radians(90), 0, math.radians(-90))
            t.location = (-grueso / 2 - 0.012, 0, 0.12)
            t.parent = o
    hornear(e, fichas)

    largo = n * paso
    ancho_vista = largo * dx + 1.5
    alto_vista = largo * dy * 0.5 + 4.2
    d = e.distancia_para(ancho_vista, alto_vista, margen=1.04)
    e.camara((-d * 0.12, -d * 0.93, d * 0.36), objetivo=(0, 0, 1.55))
    e.luces(escala=max(1.0, d / 10))
    ancho_texto = min(ancho_vista * 0.8, e.cam.location.length * 36 / 50 * 0.8)
    partido = H.partir_lineas(mensaje, 14 if vertical else 24)
    aparece(e, partido, min(MAX_SEGUNDOS - 1, 0.5 + n * 0.17), 2.55 + largo * dy * 0.1, ancho_texto, 1.4, tinta(e))
    e.acercar(0.95)


def plantilla_torre(e):
    mensaje = (e.p.get("texto") or "").strip()
    if not mensaje:
        raise H.ErrorEscena("Escribe tu mensaje.")
    vertical = e.ry > e.rx
    suelo(e)
    mundo_fisico(e, ritmo=1.0)
    lado = 0.62
    colores = [e.principal, e.acento, e.principal]
    mats = [H.material(f"MatBloque{i}", c, e.estilo) for i, c in enumerate(colores)]
    rnd = random.Random(int(e.p.get("semilla") or 11))
    piezas = []
    for piso in range(8):
        for col in range(3):
            for fondo in range(2):
                o = bloque(f"Bloque{piso}_{col}_{fondo}", (lado, lado, lado), ((col - 1) * (lado + 0.004), (fondo - 0.5) * (lado + 0.004), lado / 2 + piso * (lado + 0.001)), mats[(piso + col + fondo) % 3], 0.04)
                o.rotation_euler.z = rnd.uniform(-0.015, 0.015)
                cuerpo(o, masa=0.6, friccion=0.5)
                piezas.append(o)
    # La bola entra de lado y atraviesa la torre: la mueve la animación, no la física.
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.62, location=(-5.5, 0, 1.5), segments=e.redondo(48), ring_count=e.redondo(24))
    bola = bpy.context.object
    bola.name = "Bola"
    bpy.ops.object.shade_smooth()
    bola.data.materials.append(H.material("MatBola", tinta(e), "metal"))
    r = cuerpo(bola, forma="SPHERE", masa=30)
    r.kinematic = True
    golpe = e.seg(1.1)
    recorrido = ((1, (-5.5, 0, 1.5)), (golpe - 18, (-5.5, 0, 1.5)), (golpe + 12, (0.6, 0, 1.2)), (golpe + 70, (11, 0, 0.7)))
    for f, v in recorrido:
        H.clave(bola, "location", f, v, "LINEAR")
    hornear(e, piezas)  # la bola sigue su animación mientras corre la física
    for f, v in recorrido:
        H.clave(bola, "location", f, v, "LINEAR")

    ancho_vista = 7.0
    alto_vista = 8.0 if vertical else 6.6
    d = e.distancia_para(ancho_vista, alto_vista, margen=1.0)
    e.camara((0, -d * 0.96, d * 0.26), objetivo=(0, 0, 2.3))
    e.luces(escala=max(1.0, d / 10))
    partido = H.partir_lineas(mensaje, 12 if vertical else 20)
    aparece(e, partido, 2.4, 3.2, ancho_vista * 0.78, 2.2, tinta(e), y=-1.6, extrusion=0.14)
    e.acercar(0.94)


def plantilla_frasco(e):
    valor = max(0, min(MAX_BOLITAS, int(round(float(e.p.get("porcentaje") or 0)))))
    leyenda = (e.p.get("texto") or "").strip()
    radio, alto, r = 0.86, 2.3, 0.168
    suelo(e)
    mundo_fisico(e, ritmo=1.0)
    caras = 24
    muro_alto = 9.0  # las paredes de la física suben hasta donde caen las bolitas
    for k in range(caras):
        a = 2 * math.pi * k / caras
        muro = bloque(f"Muro{k}", (0.2, 2 * math.pi * (radio + 0.1) / caras * 1.08, muro_alto), ((radio + 0.1) * math.cos(a), (radio + 0.1) * math.sin(a), muro_alto / 2), None, 0)
        muro.rotation_euler.z = a
        cuerpo(muro, "PASSIVE", friccion=0.35)
        muro.hide_render = True
        muro.hide_viewport = True
    rnd = random.Random(int(e.p.get("semilla") or 5))
    mats = [H.material(f"MatBolita{i}", c, "brillante") for i, c in enumerate((e.principal, e.acento))]
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=e.redondo(32), ring_count=e.redondo(16))
    molde = bpy.context.object
    bpy.ops.object.shade_smooth()
    malla = molde.data
    bpy.data.objects.remove(molde)
    malla.materials.append(mats[0])
    # Siete por capa (una en el centro y seis alrededor), apiladas arriba del frasco: caen como un chorro.
    sitios = [(0.0, 0.0)] + [((radio - r - 0.08) * math.cos(k * math.pi / 3), (radio - r - 0.08) * math.sin(k * math.pi / 3)) for k in range(6)]
    bolitas = []
    for i in range(valor):
        capa, k = divmod(i, len(sitios))
        o = bpy.data.objects.new(f"Bolita{i}", malla)
        o.location = (sitios[k][0] + rnd.uniform(-0.02, 0.02), sitios[k][1] + rnd.uniform(-0.02, 0.02), alto + 0.7 + capa * (2 * r + 0.05))
        e.s.collection.objects.link(o)
        if i % 4 == 3:
            o.material_slots[0].link = "OBJECT"
            o.material_slots[0].material = mats[1]
        cuerpo(o, forma="SPHERE", masa=0.2, friccion=0.35, rebote=0.15)
        bolitas.append(o)
    if bolitas:
        hornear(e, bolitas)
    else:
        bpy.ops.rigidbody.world_remove()

    # El frasco: un vidrio fino (sólo se ve; la física usa las paredes escondidas).
    vidrio = bpy.data.materials.new("MatVidrio")
    b = vidrio.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.8, 0.9, 0.95, 1)
    b.inputs["Roughness"].default_value = 0.05
    b.inputs["Alpha"].default_value = 0.16
    bpy.ops.mesh.primitive_cylinder_add(radius=radio + 0.03, depth=alto, location=(0, 0, alto / 2), vertices=e.redondo(64), end_fill_type="NOTHING")
    frasco = bpy.context.object
    frasco.name = "Frasco"
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    frasco.data.materials.append(vidrio)
    metal = H.material("MatBordeFrasco", tinta(e), "metal")
    for z in (0.03, alto):
        bpy.ops.mesh.primitive_torus_add(major_radius=radio + 0.04, minor_radius=0.045, location=(0, 0, z), major_segments=e.redondo(64), minor_segments=e.redondo(12))
        bpy.context.object.data.materials.append(metal)

    vertical = e.ry > e.rx
    entra = min(e.total, e.seg(2.6))
    num = e.texto(f"{valor}%", tinta(e), e.estilo, extrusion=0.12)
    e.ajustar(num, 2.6, 1.0)
    pie = alto + 0.25
    if leyenda:  # entre el frasco y el número: debajo del frasco la taparía el piso
        t = e.texto(H.partir_lineas(leyenda, 18 if vertical else 28), tinta(e), "brillante", extrusion=0.05)
        e.ajustar(t, 3.2, 0.7)
        bpy.context.view_layer.update()
        t.location = (0, -radio - 0.3, pie + t.dimensions.y / 2)
        pie += t.dimensions.y + 0.15
    num.location = (0, -radio - 0.3, pie + 0.55)  # delante: las bolitas caen por detrás
    H.contadores(e, [(num.data, lambda f: f"{round(valor * H.facil_salida((f - 1) / max(1, entra - 1)))}%")])
    arriba = pie + 1.25
    d = e.distancia_para(3.6, arriba + 0.5, margen=1.08)
    centro = arriba / 2
    e.camara((0, -d * 0.97, centro + d * 0.2), objetivo=(0, 0, centro))
    e.luces(centro=(0, 0, 1), escala=max(1.0, d / 10))
    e.acercar(0.96)
