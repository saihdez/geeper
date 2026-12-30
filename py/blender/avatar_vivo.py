"""Le pone esqueleto y movimientos al modelo 3D de un avatar («Avatar en 3D», src/servicios/avatar3d.ts). Procesador.

Entra el GLB de una persona o un personaje de pie, de frente y con los brazos separados del cuerpo; sale otro GLB con
la misma malla y sus colores, un esqueleto de 19 huesos y seis movimientos que se repiten sin saltos.

Las articulaciones se buscan midiendo la malla por rebanadas de altura (cuello, axilas, entrepierna, manos). Si los
brazos o las piernas no se distinguen, esa parte se queda quieta en vez de deformarse.

blender -b -P avatar_vivo.py -- entrada.glb salida.glb
Escribe «PASO <0–1> <texto>» y, al final, «DATOS {json}».
"""
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

ALTO = 1.7
MAX_CARAS = 300_000
FPS = 30
REBANADAS = 170


def paso(avance, texto):
    print(f"PASO {avance} {texto}", flush=True)


def fallar(texto):
    print(f"AVISO {texto}", flush=True)
    sys.exit(1)


def cargar(ruta):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=ruta, merge_vertices=True)
    mallas = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mallas:
        fallar("El modelo no trae ninguna forma.")
    for o in mallas:
        m = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = m
        o.select_set(True)
    bpy.context.view_layer.objects.active = mallas[0]
    if len(mallas) > 1:
        bpy.ops.object.join()
    cuerpo = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o != cuerpo:
            bpy.data.objects.remove(o)
    cuerpo.name = "Avatar"
    if len(cuerpo.data.polygons) > MAX_CARAS:
        d = cuerpo.modifiers.new("menos", "DECIMATE")
        d.ratio = MAX_CARAS / len(cuerpo.data.polygons)
        bpy.ops.object.modifier_apply(modifier=d.name)
    return cuerpo


def puntos(cuerpo):
    v = np.empty(len(cuerpo.data.vertices) * 3, dtype=np.float32)
    cuerpo.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)


def enderezar(cuerpo):
    """De pie (el modelo sale inclinado como lo vio la cámara), 1,7 m de alto, pies en el piso y centrado."""
    v = puntos(cuerpo)
    alto = np.ptp(v[:, 2])
    z = (v[:, 2] - v[:, 2].min()) / alto
    centro = [v[(z > a) & (z <= a + 0.05)] for a in np.arange(0.1, 0.9, 0.05)]
    # El eje del cuerpo visto de lado: la mitad de cada rebanada, sin que pesen los pies ni el pelo.
    lado = np.array([((s[:, 1].min() + s[:, 1].max()) / 2, s[:, 2].mean()) for s in centro if len(s)])
    angulo = math.atan(np.polyfit(lado[:, 1], lado[:, 0], 1)[0]) if len(lado) > 3 else 0.0
    if abs(angulo) > math.radians(2):
        cuerpo.data.transform(Matrix.Rotation(max(-0.6, min(0.6, angulo)), 4, "X"))
    v = puntos(cuerpo)
    e = ALTO / np.ptp(v[:, 2])
    x = np.median(v[:, 0])
    y = (v[:, 1].min() + v[:, 1].max()) / 2
    cuerpo.data.transform(Matrix.Scale(e, 4) @ Matrix.Translation((-x, -y, -v[:, 2].min())))
    cuerpo.data.update()


def tramos(xs, hueco=0.018):
    """Partes separadas de una rebanada: [(desde, hasta), …] de izquierda a derecha."""
    xs = np.sort(xs)
    cortes = np.flatnonzero(np.diff(xs) > hueco)
    return list(zip(xs[np.r_[0, cortes + 1]], xs[np.r_[cortes, len(xs) - 1]]))


def medir(v):
    """Dónde está cada articulación. Devuelve ({nombre: Vector}, hay_brazos, hay_piernas)."""
    dz = ALTO / REBANADAS
    corte = np.clip((v[:, 2] / dz).astype(int), 0, REBANADAS - 1)
    capas = [v[corte == i] for i in range(REBANADAS)]
    partes = [tramos(c[:, 0]) if len(c) > 3 else [] for c in capas]
    ancho = np.array([(p[-1][1] - p[0][0]) if p else 0.0 for p in partes])
    alto = lambda i: (i + 0.5) * dz  # noqa: E731

    # Cuello: bajando desde arriba, lo más angosto entre la cabeza y donde se abren los hombros.
    tope, cuello, menor = 0.0, None, 9.0
    for i in range(REBANADAS - 1, int(REBANADAS * 0.35), -1):
        if tope and alto(i) < ALTO * 0.93 and ancho[i] > max(tope * 1.35, menor * 1.6):
            break
        if ancho[i] >= tope and menor > tope * 0.97:
            tope = ancho[i]
            menor, cuello = 9.0, None
        elif 0 < ancho[i] < menor:
            menor, cuello = ancho[i], i
    zc = alto(cuello) if cuello else ALTO * 0.85
    if not ALTO * 0.4 < zc < ALTO * 0.92:
        zc = ALTO * 0.85

    # Entrepierna: la rebanada más alta de abajo donde el centro está vacío y hay algo a cada lado.
    centro = lambda p: next((t for t in p if t[0] <= 0 <= t[1]), None)  # noqa: E731
    vacias = [i for i in range(int(REBANADAS * 0.06), int(zc / dz * 0.72)) if partes[i] and not centro(partes[i]) and partes[i][0][1] < 0 < partes[i][-1][0]]
    hay_piernas = len(vacias) > REBANADAS * 0.12
    zp = alto(max(vacias)) if hay_piernas else zc * 0.55

    # Axilas: lo más alto donde, a cada lado del torso, hay algo separado (el brazo).
    def brazo(lado):
        filas = []
        for i in range(int(zc / dz) - 1, int(zc / dz * 0.35), -1):
            c = centro(partes[i])
            if not c:
                continue
            fuera = [t for t in partes[i] if (t[0] > c[1] if lado > 0 else t[1] < c[0])]
            if fuera:
                filas.append((i, fuera[-1] if lado > 0 else fuera[0], c))
        return filas

    def media(filtro, defecto):
        s = v[filtro]
        return Vector([float(s[:, 0].mean()), float((s[:, 1].min() + s[:, 1].max()) / 2), float(s[:, 2].mean())]) if len(s) > 3 else Vector(defecto)

    def eje(z, x=0.0, radio=0.09):
        m = media((abs(v[:, 2] - z) < 0.02) & (abs(v[:, 0] - x) < radio), (x, 0, z))
        return Vector((x, m.y, z))

    a = {"cadera": eje(zp + (zc - zp) * 0.12), "cintura": eje(zp + (zc - zp) * 0.36), "pecho": eje(zp + (zc - zp) * 0.64),
         "cuello": eje(zc, radio=0.05), "cabeza": eje(zc + (ALTO - zc) * 0.22, radio=0.06), "coronilla": eje(ALTO * 0.995, radio=0.06)}

    brazos = {n: brazo(s) for n, s in (("L", 1), ("R", -1))}
    hay_brazos = all(len(f) >= 8 for f in brazos.values())
    for n, s in (("L", 1), ("R", -1)):
        if hay_brazos:
            i0, _, torso = brazos[n][0]
            borde = torso[1] if s > 0 else torso[0]
            # Un punto es del brazo si está más afuera que la línea que baja desde la axila.
            fuera = (v[:, 0] * s > abs(borde) + 0.004) & (v[:, 2] < alto(i0) + 0.12)
            xs = v[fuera, 0] * s
            punta = float(np.percentile(xs, 99.7))
            dedos = media(fuera & (v[:, 0] * s > punta - 0.02), (punta * s, 0, zc * 0.6))
            hombro = Vector((borde * 0.94, 0, min(alto(i0) + 0.045, zc - 0.03)))
            hombro.y = media((abs(v[:, 0] - hombro.x) < 0.03) & (abs(v[:, 2] - hombro.z) < 0.05), hombro).y
            largo = dedos - hombro
            def en(f, hombro=hombro, largo=largo, fuera=fuera):
                q = hombro + largo * f
                return media(fuera & (np.linalg.norm(v[:, [0, 2]] - np.array([q.x, q.z]), axis=1) < 0.05), q)
            a.update({f"hombro.{n}": hombro, f"codo.{n}": en(0.43), f"muneca.{n}": en(0.78), f"dedos.{n}": dedos,
                      f"clavicula.{n}": Vector((hombro.x * 0.2, a["cuello"].y, zc - (zc - hombro.z) * 0.6))})
        if hay_piernas:
            x_de = lambda z, s=s: media((abs(v[:, 2] - z) < 0.02) & (v[:, 0] * s > 0.005) & (abs(v[:, 0]) < 0.3), (0.09 * s, 0, z))  # noqa: E731
            tobillo = x_de(ALTO * 0.05)
            pie = v[(v[:, 2] < ALTO * 0.045) & (v[:, 0] * s > 0)]
            muslo = x_de(zp - 0.06)
            a.update({f"muslo.{n}": Vector((muslo.x, muslo.y, zp + 0.03)), f"rodilla.{n}": x_de(ALTO * 0.045 + (zp - ALTO * 0.045) * 0.52),
                      f"tobillo.{n}": tobillo, f"punta.{n}": Vector((tobillo.x, float(pie[:, 1].min()) if len(pie) else tobillo.y - 0.15, 0.015))})
            a[f"rodilla.{n}"].y -= 0.008  # apenas adelante: así dobla para el lado correcto
    return a, hay_brazos, hay_piernas


HUESOS = [("Hips", "cadera", "cintura", None), ("Spine", "cintura", "pecho", "Hips"), ("Chest", "pecho", "cuello", "Spine"),
          ("Neck", "cuello", "cabeza", "Chest"), ("Head", "cabeza", "coronilla", "Neck")]
DE_LADO = [("Shoulder", "clavicula", "hombro", "Chest"), ("UpperArm", "hombro", "codo", "Shoulder"), ("LowerArm", "codo", "muneca", "UpperArm"),
           ("Hand", "muneca", "dedos", "LowerArm"), ("UpperLeg", "muslo", "rodilla", "Hips"), ("LowerLeg", "rodilla", "tobillo", "UpperLeg"),
           ("Foot", "tobillo", "punta", "LowerLeg")]


def armar_esqueleto(a):
    arm = bpy.data.objects.new("Esqueleto", bpy.data.armatures.new("Esqueleto"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    de_lado = [(f"{h}.{n}", f"{d}.{n}", f"{f}.{n}", p if p in ("Chest", "Hips") else f"{p}.{n}") for n in "LR" for h, d, f, p in DE_LADO]
    for nombre, desde, hasta, padre in HUESOS + de_lado:
        if desde not in a or hasta not in a:
            continue
        b = arm.data.edit_bones.new(nombre)
        b.head, b.tail = a[desde], a[hasta]
        if b.length < 0.01:
            b.tail = b.head + Vector((0, 0, 0.03))
        b.parent = arm.data.edit_bones[padre] if padre else None
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def pegar(cuerpo, arm):
    """Cuánto sigue cada punto a cada hueso. Se calcula en una copia cerrada: la malla de la IA trae huecos."""
    copia = cuerpo.copy()
    copia.data = cuerpo.data.copy()
    bpy.context.scene.collection.objects.link(copia)
    copia.data.materials.clear()
    bpy.ops.object.select_all(action="DESELECT")
    copia.select_set(True)
    bpy.context.view_layer.objects.active = copia
    copia.data.remesh_voxel_size = ALTO / 190
    bpy.ops.object.voxel_remesh()
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    if not any(g.weight > 0.01 for p in copia.data.vertices for g in p.groups):
        fallar("No pude ponerle esqueleto a este modelo. Hazlo otra vez: sale una figura distinta.")
    bpy.ops.object.select_all(action="DESELECT")
    cuerpo.select_set(True)
    bpy.context.view_layer.objects.active = cuerpo
    m = cuerpo.modifiers.new("pesos", "DATA_TRANSFER")
    m.object = copia
    m.use_vert_data = True
    m.data_types_verts = {"VGROUP_WEIGHTS"}
    m.vert_mapping = "POLYINTERP_NEAREST"
    m.layers_vgroup_select_src = "ALL"
    m.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.datalayout_transfer(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(copia)
    cuerpo.parent = arm
    cuerpo.modifiers.new("Esqueleto", "ARMATURE").object = arm
    bpy.ops.object.vertex_group_clean(group_select_mode="ALL", limit=0.01)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    # Lo que no quedó pegado a nada (un mechón suelto) sigue a la cabeza o a la cadera, en vez de quedarse atrás.
    for v in cuerpo.data.vertices:
        if not v.groups:
            cuerpo.vertex_groups["Head" if v.co.z > arm.data.bones["Neck"].head_local.z else "Hips"].add([v.index], 1.0, "REPLACE")


ADELANTE = Vector((0, -1, 0))
giro = lambda eje, grados: Quaternion(eje, math.radians(grados))  # noqa: E731
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
onda = lambda f, vueltas=1, desfase=0.0: math.sin(2 * math.pi * (f * vueltas + desfase))  # noqa: E731


class Pose:
    """Giros pensados con el avatar de pie mirando al frente, sin importar cómo quedó cada hueso."""

    def __init__(self, arm):
        self.arm = arm
        self.q, self.sube = {}, Vector((0, 0, 0))

    def girar(self, hueso, q):
        if hueso in self.arm.data.bones:
            self.q[hueso] = q @ self.q.get(hueso, Quaternion())

    def brazo(self, n, abajo, frente=0.0, codo=8.0, hacia=ADELANTE):
        """`abajo`: grados bajo la horizontal (80 = colgando, −60 = en alto). `frente`: hacia adelante. `codo`: cuánto dobla."""
        b = self.arm.data.bones.get(f"UpperArm.{n}")
        if not b:
            return
        s = 1 if n == "L" else -1
        d = b.tail_local - b.head_local
        ahora = math.degrees(math.atan2(-d.z, d.x * s))
        self.girar(b.name, giro(X, -frente) @ giro(Y, s * (abajo - ahora)))
        ante = self.arm.data.bones[f"LowerArm.{n}"]
        eje = (ante.tail_local - ante.head_local).normalized().cross(hacia)
        if eje.length > 0.1:
            self.girar(ante.name, giro(eje.normalized(), codo))

    def pierna(self, n, frente, rodilla=4.0, abre=0.0):
        s = 1 if n == "L" else -1
        self.girar(f"UpperLeg.{n}", giro(X, -frente) @ giro(Y, -s * abre))
        self.girar(f"LowerLeg.{n}", giro(X, rodilla))
        self.girar(f"Foot.{n}", giro(X, frente - rodilla))

    def poner(self, cuadro):
        for pb in self.arm.pose.bones:
            r = pb.bone.matrix_local.to_quaternion()
            pb.rotation_mode = "QUATERNION"
            q = r.inverted() @ self.q.get(pb.name, Quaternion()) @ r
            if pb.rotation_quaternion.dot(q) < 0:
                q.negate()
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=cuadro)
            if pb.name == "Hips":
                pb.location = r.inverted() @ self.sube
                pb.keyframe_insert("location", frame=cuadro)


def respirar(p, f, veces=1):
    p.girar("Chest", giro(X, -1.4 * onda(f, veces)))
    p.girar("Head", giro(X, 0.9 * onda(f, veces, -0.1)))


def quieto(p, f):
    respirar(p, f, 2)
    p.girar("Spine", giro(Y, 1.0 * onda(f)))
    p.girar("Head", giro(Z, 6 * onda(f)))
    for n in "LR":
        p.brazo(n, 76 + 1.2 * onda(f, 2), codo=14)


def saludar(p, f):
    fuerza = min(1.0, f / 0.18, (1 - f) / 0.18)
    fuerza = fuerza * fuerza * (3 - 2 * fuerza)
    respirar(p, f)
    p.brazo("L", 76, codo=14)
    p.brazo("R", 76 + (-12 - 76) * fuerza, codo=14 + 66 * fuerza + 20 * fuerza * onda(f, 5), hacia=ADELANTE.lerp(Z, fuerza))
    p.girar("Head", giro(Y, -6 * fuerza))
    p.girar("Spine", giro(Y, 2.5 * fuerza))


def caminar(p, f):
    for n, d in (("L", 0.0), ("R", 0.5)):
        s = onda(f, 1, d)
        p.pierna(n, 24 * s, rodilla=6 + 46 * max(0.0, onda(f, 1, d + 0.22)) ** 1.5)
        p.brazo(n, 78, frente=-22 * s, codo=20 - 8 * s)
    p.girar("Hips", giro(Z, 5 * onda(f)) @ giro(Y, 2 * onda(f, 1, 0.25)))
    p.girar("Spine", giro(Z, -8 * onda(f)) @ giro(X, 3))
    p.girar("Neck", giro(Z, 3 * onda(f)))
    p.sube = Vector((0, 0, -0.018 + 0.016 * onda(f, 2, 0.05)))


def hablar(p, f):
    respirar(p, f, 2)
    for n, d in (("L", 0.0), ("R", 0.35)):
        g = 0.5 + 0.5 * onda(f, 2, d)
        p.brazo(n, 72 - 8 * g, frente=10 + 8 * g, codo=62 + 28 * onda(f, 3, d))
    p.girar("Head", giro(X, 4 * onda(f, 4)) @ giro(Z, 8 * onda(f, 1, 0.1)) @ giro(Y, 3 * onda(f, 2)))
    p.girar("Spine", giro(Z, 3 * onda(f)))


def celebrar(p, f):
    salto = max(0.0, onda(f, 2)) ** 1.0
    baja = max(0.0, -onda(f, 2)) ** 1.5
    for n in "LR":
        p.brazo(n, -52 + 14 * baja + 6 * onda(f, 4), codo=22 + 22 * baja, hacia=Z)
        p.pierna(n, 24 * baja, rodilla=6 + 46 * baja + 14 * salto, abre=3)
    p.sube = Vector((0, 0, 0.13 * salto - 0.055 * baja))
    p.girar("Spine", giro(X, 6 * baja))
    p.girar("Head", giro(X, -8))


def bailar(p, f):
    lado = onda(f, 2)
    p.girar("Hips", giro(Y, 5 * lado) @ giro(Z, 8 * onda(f, 1)))
    p.girar("Spine", giro(Y, -7 * lado))
    p.girar("Chest", giro(Z, -8 * onda(f, 1)))
    p.girar("Head", giro(Y, 5 * lado) @ giro(X, 4 * onda(f, 4)))
    for n, s in (("L", 1), ("R", -1)):
        p.brazo(n, 46 - 26 * s * lado, frente=16, codo=78 + 16 * onda(f, 4))
        p.pierna(n, 5 + 5 * s * lado, rodilla=12 + 12 * s * lado)
    p.sube = Vector((0.03 * lado, 0, -0.022 + 0.014 * onda(f, 4)))


MOVIMIENTOS = {"quieto": (quieto, 6.0), "saludar": (saludar, 3.0), "caminar": (caminar, 1.1), "hablar": (hablar, 5.0), "celebrar": (celebrar, 1.6), "bailar": (bailar, 2.4)}


def animar(arm, nombre, hacer, segundos):
    arm.animation_data_create()
    accion = bpy.data.actions.new(nombre)
    arm.animation_data.action = accion
    total = round(segundos * FPS)
    for c in range(0, total + 1, 2 if total > 60 else 1):
        p = Pose(arm)
        hacer(p, c / total)
        p.poner(c)
    pista = arm.animation_data.nla_tracks.new()
    pista.name = nombre
    pista.strips.new(nombre, 0, accion)
    pista.mute = True
    arm.animation_data.action = None


def main():
    entrada, salida = sys.argv[sys.argv.index("--") + 1:][:2]
    paso(0.05, "Enderezando el modelo")
    cuerpo = cargar(entrada)
    enderezar(cuerpo)
    paso(0.25, "Buscando sus articulaciones")
    a, brazos, piernas = medir(puntos(cuerpo))
    arm = armar_esqueleto(a)
    paso(0.4, "Poniéndole el esqueleto")
    pegar(cuerpo, arm)
    paso(0.75, "Dándole movimiento")
    bpy.context.scene.render.fps = FPS
    # Sin brazos o sin piernas sueltas, los gestos que dependen de ellos no se verían bien.
    sirven = [m for m in MOVIMIENTOS if (brazos or m == "quieto") and (piernas or m not in ("caminar", "celebrar"))]
    for m in sirven:
        animar(arm, m, *MOVIMIENTOS[m])
    paso(0.9, "Guardando tu avatar en 3D")
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.export_scene.gltf(filepath=salida, export_format="GLB", export_animation_mode="NLA_TRACKS", export_image_format="AUTO", export_skins=True, export_optimize_animation_size=True)
    print("DATOS " + json.dumps({"movimientos": sirven, "brazos": brazos, "piernas": piernas, "huesos": len(arm.data.bones), "caras": len(cuerpo.data.polygons),
                                 "puntos": {k: [round(c, 3) for c in p] for k, p in a.items()}}), flush=True)


if __name__ == "__main__":
    main()
