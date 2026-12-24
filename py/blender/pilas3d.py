"""Gráfico «Pilas»: cada cifra es una pila de fajos o de monedas. La altura es exacta: la pila mide
cifra / `por_pieza` piezas (la última puede ser una parte). Los billetes son genéricos: un bloque liso con
su faja, sin imitar ninguna moneda real."""
import math
import random

import bpy

# Ayudas de escena3d.py (las pone antes de usar este módulo).
H = None


def piezas(valor, por_pieza):
    """Alturas (en piezas) de abajo hacia arriba; suman exactamente valor / por_pieza."""
    n = max(0.0, valor) / por_pieza
    enteras = int(n + 1e-9)
    resto = n - enteras
    return [1.0] * enteras + ([resto] if resto > 0.02 else [])


def caja(nombre, tam, mat, bisel):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name = nombre
    o.scale = tam
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bisel:
        m = o.modifiers.new("bisel", "BEVEL")
        m.width = bisel
        m.segments = 2
    o.data.materials.append(mat)
    return o


def pila(e, i, tipo, x, base_z, ancho, paso_z, partes, color, ini, entra):
    """Arma la pila y la deja caer pieza por pieza entre los cuadros `ini` y `entra`."""
    rnd = random.Random(100 + i)
    if tipo == "monedas":
        mat = H.material(f"MatPila{i}", color, "metal")
        borde = mat
    else:
        mat = H.material(f"MatPila{i}", color, "mate")
        borde = H.material(f"MatFaja{i}", "#f4efe2", "mate")
    z = base_z
    n = max(1, len(partes))
    for k, parte in enumerate(partes):
        alto = paso_z * parte
        centro = z + alto / 2
        z += alto
        dx, dy = rnd.uniform(-0.03, 0.03) * ancho, rnd.uniform(-0.03, 0.03) * ancho
        if tipo == "monedas":
            bpy.ops.mesh.primitive_cylinder_add(radius=ancho * 0.48, depth=alto * 0.86, vertices=e.redondo(48))
            o = bpy.context.object
            o.name = f"Moneda{i}_{k}"
            o.data.materials.append(mat)
            m = o.modifiers.new("bisel", "BEVEL")
            m.width = min(0.015, alto * 0.2)
            m.segments = 2
            todos = [o]
        else:
            o = caja(f"Fajo{i}_{k}", (ancho, ancho * 0.55, alto * 0.88), mat, min(0.012, alto * 0.15))
            faja = caja(f"Faja{i}_{k}", (ancho * 0.24, ancho * 0.57, alto * 0.9), borde, 0)
            todos = [o, faja]
        giro = rnd.uniform(-0.09, 0.09)
        sale = ini + round((entra - ini) * 0.8 * k / n)
        llega = min(entra, sale + max(3, round((entra - ini) * 0.2)))
        for obj in todos:
            lleno = (1.0, 1.0, 1.0)
            obj.rotation_euler = (0, 0, giro)
            if sale > 1:
                H.clave(obj, "scale", 1, (0.0001,) * 3, "CONSTANT")
            H.clave(obj, "scale", sale, lleno, "CONSTANT")
            H.clave(obj, "location", sale, (x + dx, dy, centro + 0.7), "LINEAR")
            H.clave(obj, "location", llega, (x + dx, dy, centro), "LINEAR")
    return z - base_z
