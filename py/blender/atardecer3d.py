"""Fondo «Atardecer retro»: un sol a franjas sobre una rejilla en perspectiva que avanza."""
import math

import bpy

# Ayudas de escena3d.py (las pone antes de usar este módulo).
H = None


def luz(nombre, color, fuerza=1.0):
    """Un material que se ve de su color, sin que le afecte la luz."""
    m = bpy.data.materials.new(nombre)
    nt = m.node_tree
    nt.nodes.clear()
    salida = nt.nodes.new("ShaderNodeOutputMaterial")
    brillo = nt.nodes.new("ShaderNodeEmission")
    brillo.inputs["Color"].default_value = (*H.lineal(color), 1)
    brillo.inputs["Strength"].default_value = fuerza
    nt.links.new(brillo.outputs[0], salida.inputs["Surface"])
    return m


def malla(e, nombre, vertices, caras, mat):
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(vertices, [], caras)
    me.materials.append(mat)
    o = bpy.data.objects.new(nombre, me)
    e.s.collection.objects.link(o)
    return o


def mezcla(a, b, t):
    va, vb = (tuple(int(c[i : i + 2], 16) for i in (1, 3, 5)) for c in (a, b))
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(va, vb))


def fondo_atardecer(e):
    lejos, alto_cam = 60.0, 1.6
    e.camara((0, 0, alto_cam), objetivo=(0, 10, alto_cam))
    medio = lejos * 18 / 50  # media vista horizontal a la distancia del sol
    vertical = e.ry > e.rx
    radio = medio * (0.72 if vertical else 0.34)
    centro = alto_cam + radio * 0.55
    # El sol: franjas cuyo hueco crece hacia abajo, del color principal (arriba) al de acento (abajo).
    z, alto_franja, hueco, k = centro + radio, radio * 0.17, 0.0, 0
    while z > centro - radio * 0.72:
        arriba, abajo = z, max(centro - radio, z - alto_franja)
        pasos = 6
        puntos_der, puntos_izq = [], []
        for i in range(pasos + 1):
            h = arriba + (abajo - arriba) * i / pasos
            medio_ancho = math.sqrt(max(0.0, radio * radio - (h - centro) ** 2))
            puntos_der.append((medio_ancho, lejos, h))
            puntos_izq.append((-medio_ancho, lejos, h))
        v = puntos_der + puntos_izq[::-1]
        t = min(1.0, max(0.0, (centro + radio - z) / (radio * 1.6)))
        malla(e, f"Franja{k}", v, [list(range(len(v)))], luz(f"MatSol{k}", mezcla(e.principal, e.acento, t), 1.0))
        if z < centro + radio * 0.2:
            hueco += radio * 0.022
            alto_franja *= 0.86
        z = abajo - hueco
        k += 1
    # El piso tapa lo que queda del sol bajo el horizonte; encima, la rejilla.
    malla(e, "Piso", [(-80, 0.5, -0.02), (80, 0.5, -0.02), (80, lejos + 1, -0.02), (-80, lejos + 1, -0.02)], [[0, 1, 2, 3]], luz("MatPiso", mezcla(e.fondo, "#000000", 0.5)))
    linea = luz("MatRejilla", e.acento, 1.4)
    for i in range(-24, 25):
        x = i * 2.0
        malla(e, f"Fuga{i}", [(x - 0.025, 0.5, 0), (x + 0.025, 0.5, 0), (x + 0.025, lejos, 0), (x - 0.025, lejos, 0)], [[0, 1, 2, 3]], linea)
    paso, velocidad = 2.0, 2.4  # unidades por segundo
    avance = velocidad * e.total / H.FPS
    filas = []
    for i in range(int((lejos + avance) / paso) + 1):
        y = 2.0 + i * paso
        filas.append(malla(e, f"Fila{i}", [(-50, y, 0.001), (50, y, 0.001), (50, y + 0.05, 0.001), (-50, y + 0.05, 0.001)], [[0, 1, 2, 3]], linea))
    for o in filas:
        H.clave(o, "location", 1, (0, 0, 0), "LINEAR")
        H.clave(o, "location", e.total, (0, -avance, 0), "LINEAR")
    horizonte = luz("MatHorizonte", e.acento, 1.6)
    malla(e, "Horizonte", [(-60, lejos - 0.5, -0.05), (60, lejos - 0.5, -0.05), (60, lejos - 0.5, 0.08), (-60, lejos - 0.5, 0.08)], [[0, 1, 2, 3]], horizonte)
