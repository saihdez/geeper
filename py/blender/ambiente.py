"""Ambiente de la escena (`ambiente`: atardecer, noche, niebla o lluvia): cielo, luz, y lluvia o niebla. Se
aplica después de armar la plantilla. El resplandor y la viñeta los pone ffmpeg (escenas3d.ts).

La niebla son planos translúcidos y no un volumen: el volumen dobla el tiempo de dibujo."""
import math
import random

import bpy

# Cielo (arriba, abajo), fuerza de la luz del HDRI y, por luz de estudio, (color, factor de energía).
AMBIENTES = {
    "atardecer": {"cielo": ("#4f4a86", "#ffab6b"), "mundo": 0.4, "luces": {"Principal": ("#ffb066", 1.0), "Relleno": ("#8f8fd8", 0.7), "Contra": ("#ff7a3c", 1.7)}},
    "noche": {"cielo": ("#070b1f", "#222c55"), "mundo": 0.2, "luces": {"Principal": ("#b9c8ff", 0.45), "Relleno": ("#5a6bb0", 0.4), "Contra": ("#7aa2ff", 1.1)}},
    "niebla": {"cielo": ("#aeb9c0", "#dfe4e6"), "mundo": 0.9, "luces": {"Principal": ("#ffffff", 0.5), "Relleno": ("#e8eef2", 0.7), "Contra": ("#ffffff", 0.4)}},
    "lluvia": {"cielo": ("#3d4a58", "#77848f"), "mundo": 0.4, "luces": {"Principal": ("#cfdcea", 0.65), "Relleno": ("#9fb2c6", 0.6), "Contra": ("#dbe8f5", 1.0)}},
}


def de(pedido):
    return AMBIENTES.get(pedido.get("ambiente") or "")


def translucido(nombre, color, alfa, brillo):
    m = bpy.data.materials.new(nombre)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Emission Color"].default_value = (*color, 1)
    b.inputs["Emission Strength"].default_value = brillo
    b.inputs["Alpha"].default_value = alfa
    return m


def niebla(e, centro, ancho, alto):
    """Cortinas de bruma, más densas abajo: dos detrás del sujeto y una apenas delante. La densidad sale de
    la altura en el mundo y es cero a ras del piso: así no se marca la línea donde la cortina lo cruza."""
    piso = next((o.location.z for o in e.s.collection.all_objects if o.name.startswith("SombraSuelo")), centro.z - alto / 2)
    for i, (y, alfa) in enumerate(((-1.4, 0.16), (1.0, 0.42), (3.0, 0.6))):
        m = translucido(f"Niebla{i}", (0.72, 0.76, 0.79), alfa, 0.9)
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (0, 0, 0, 1)
        geo, sep = nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geo.outputs["Position"], sep.inputs[0])

        def rampa(desde, hasta, de, a):
            r = nt.nodes.new("ShaderNodeMapRange")
            r.interpolation_type = "SMOOTHSTEP"
            r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = desde, hasta
            r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = de, a
            nt.links.new(sep.outputs["Z"], r.inputs["Value"])
            return r.outputs["Result"]

        def por(x, y):
            n = nt.nodes.new("ShaderNodeMath")
            n.operation = "MULTIPLY"
            nt.links.new(x, n.inputs[0])
            if isinstance(y, float):
                n.inputs[1].default_value = y
            else:
                nt.links.new(y, n.inputs[1])
            return n.outputs[0]

        ruido = nt.nodes.new("ShaderNodeTexNoise")
        ruido.inputs["Scale"].default_value = 0.45
        nt.links.new(geo.outputs["Position"], ruido.inputs["Vector"])
        densidad = por(rampa(piso, piso + alto * 0.2, 0.0, 1.0), rampa(piso + alto * 0.2, piso + alto * 0.8, 1.0, 0.0))
        nt.links.new(por(por(densidad, ruido.outputs["Fac"]), alfa * 1.8), b.inputs["Alpha"])
        lejos = (y - e.cam.location.y) / max(1e-6, -e.cam.location.y)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(centro.x + math.sin(i * 2) * 0.3, y, centro.z), rotation=(math.radians(90), 0, 0))
        p = bpy.context.object
        p.name = f"Niebla{i}"
        p.scale = (ancho * lejos * 1.6, alto * lejos * 1.8, 1)
        p.data.materials.append(m)
        p.visible_shadow = False
        # Se corre despacio: la bruma no está quieta.
        e.clave(p, "location", 1, tuple(p.location), "LINEAR")
        e.clave(p, "location", e.total, (p.location.x + (0.5 if i % 2 else -0.5), p.location.y, p.location.z), "LINEAR")


def lluvia(e, centro, ancho, alto):
    """Gotas que caen en bucle: cada una da vueltas enteras en la duración, así el video se repite sin salto."""
    rnd = random.Random(int(e.p.get("semilla") or 13))
    gota = bpy.data.meshes.new("Gota")
    w, h = 0.006, 0.16
    gota.from_pydata([(-w, 0, -h), (w, 0, -h), (w, 0, h), (-w, 0, h)], [], [(0, 1, 2, 3)])
    gota.materials.append(translucido("Gota", (0.75, 0.82, 0.9), 0.45, 0.9))
    periodo = e.total / max(1, round(e.total / 22))  # unos 0,7 s de arriba abajo
    caida = alto * 1.5
    arriba = centro.z + caida / 2
    for i in range(260):
        o = bpy.data.objects.new(f"Gota{i}", gota)
        e.s.collection.objects.link(o)
        o.visible_shadow = False
        x, y = centro.x + rnd.uniform(-ancho * 0.7, ancho * 0.7), rnd.uniform(-3.0, 4.0)
        fase = rnd.random()
        z = lambda f: arriba - caida * ((fase + (f - 1) / periodo) % 1.0)
        e.clave(o, "location", 1, (x, y, z(1)), "LINEAR")
        k = 1 - fase
        while True:
            f = 1 + math.ceil(k * periodo)  # primer cuadro de la vuelta siguiente
            if f > e.total:
                break
            e.clave(o, "location", max(1, f - 1), (x, y, z(max(1, f - 1))), "LINEAR")
            e.clave(o, "location", f, (x, y, z(f)), "LINEAR")
            k += 1
        e.clave(o, "location", e.total, (x, y, z(e.total)), "LINEAR")


def suelo_mojado(e, config):
    """El suelo que sólo atrapaba la sombra pasa a ser un piso oscuro que refleja; el pasto, a brillar."""
    pasto = bpy.data.materials.get("Pasto")
    if pasto:
        pasto.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.25
        return
    for o in e.s.collection.all_objects:
        if o.name.startswith("SombraSuelo"):
            m = bpy.data.materials.new("PisoMojado")
            b = m.node_tree.nodes["Principled BSDF"]
            b.inputs["Base Color"].default_value = (0.07, 0.09, 0.12, 1)
            b.inputs["Roughness"].default_value = 0.07
            o.is_shadow_catcher = False
            o.data.materials.clear()
            o.data.materials.append(m)


def aplicar(e):
    config = de(e.p)
    if not config:
        return
    for o in e.s.collection.all_objects:
        if o.type == "LIGHT" and o.name in config["luces"]:
            color, factor = config["luces"][o.name]
            o.data.color = e.lineal(color)
            o.data.energy *= factor
    ambiente = e.p["ambiente"]
    if ambiente in ("noche", "lluvia", "atardecer"):
        # Las letras, con algo de luz propia: se tienen que leer igual que de día.
        for m in bpy.data.materials:
            if m.name.startswith(("MatTexto", "MatLogo")) and m.name != "MatTextoCartel":
                b = m.node_tree.nodes.get("Principled BSDF")
                if b:
                    color = list(b.inputs["Base Color"].default_value)
                    if 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2] < 0.2:
                        color = [c * 0.5 + 0.5 for c in color[:3]] + [1]  # un color oscuro brilla aclarado
                    b.inputs["Emission Color"].default_value = color
                    b.inputs["Emission Strength"].default_value = 0.7
    transparente = bool(e.p.get("transparente"))
    if transparente or ambiente not in ("niebla", "lluvia"):
        return
    # Lo que mide el cuadro donde está el sujeto.
    from mathutils import Vector

    centro = Vector(e.objetivo.location)
    distancia = (e.cam.location - centro).length
    ancho = distancia * 0.72
    alto = ancho * e.ry / e.rx
    if ambiente == "niebla":
        niebla(e, centro, ancho, alto)
        # Lo que sólo atrapa la sombra taparía la bruma de atrás con una línea recta (y en la bruma casi no hay sombra).
        for o in e.s.collection.all_objects:
            if o.type == "MESH" and o.is_shadow_catcher:
                o.hide_render = True
    else:
        suelo_mojado(e, config)
        lluvia(e, centro, ancho, alto)
