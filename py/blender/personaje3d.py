"""Personajes 3D de Geeper que hablan (plantilla «personaje» de escena3d.py).

Personajes propios hechos con código (sin modelos bajados): «bolita» (una mascota redonda), «robot» y
«mapache» (con traje).
La boca sigue la voz con las formas de Rhubarb Lip Sync (A–H y X, `boca` en el pedido), y el cuerpo se
mueve con el volumen de la voz (`audio`, WAV): asiente al hablar, respira en los silencios, parpadea y
mueve los brazos en los golpes de voz.

Formas de boca de Rhubarb (https://github.com/DanielSWolf/rhubarb-lip-sync#mouth-shapes):
A cerrada (M, B, P) · B apenas abierta, dientes · C abierta (E) · D bien abierta (A) · E redonda (O)
F fruncida (U, W) · G dientes sobre el labio (F, V) · H lengua arriba (L) · X en reposo.
"""
import math
import os
import random
import wave

import bpy

# Ayudas de escena3d.py (clave, lineal, ErrorEscena, FPS): las pone escena3d antes de usar este módulo.
H = None

# (ancho, alto) de la boca por forma, y si se ven los dientes / la lengua.
FORMAS = {
    "X": (0.26, 0.03, False, False),
    "A": (0.24, 0.035, False, False),
    "B": (0.30, 0.10, True, False),
    "C": (0.32, 0.18, True, False),
    "D": (0.36, 0.30, False, True),
    "E": (0.22, 0.22, False, True),
    "F": (0.14, 0.13, False, False),
    "G": (0.30, 0.09, True, False),
    "H": (0.30, 0.20, False, True),
}

PERSONAJES = ("bolita", "robot", "mapache")


def envolvente(ruta, fps, total):
    """Volumen de la voz por cuadro (0–1, suavizado). Sin audio: todo en 0."""
    import numpy as np

    if not ruta:
        return [0.0] * total
    try:
        with wave.open(ruta, "rb") as w:
            sr, canales, ancho = w.getframerate(), w.getnchannels(), w.getsampwidth()
            crudo = w.readframes(w.getnframes())
    except (OSError, wave.Error):
        return [0.0] * total
    tipo = {1: np.int8, 2: np.int16, 4: np.int32}.get(ancho, np.int16)
    x = np.frombuffer(crudo, dtype=tipo).astype(np.float32)
    if canales > 1:
        x = x.reshape(-1, canales).mean(axis=1)
    x /= float(np.iinfo(tipo).max)
    por = max(1, int(sr / fps))
    rms = []
    for i in range(total):
        tramo = x[i * por:(i + 1) * por]
        rms.append(float(np.sqrt(np.mean(tramo * tramo))) if len(tramo) else 0.0)
    tope = max(np.percentile(rms, 95), 1e-4) if rms else 1.0
    salida, prev = [], 0.0
    for v in rms:
        v = min(1.0, v / tope)
        prev = prev + (v - prev) * (0.55 if v > prev else 0.2)  # sube rápido, baja lento
        salida.append(prev)
    return salida


def mat(nombre, color, rugosidad=0.45, capa=0.0, emision=0.0, sss=0.0):
    lineal = H.lineal
    m = bpy.data.materials.new(nombre)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lineal(color), 1)
    b.inputs["Roughness"].default_value = rugosidad
    if capa:
        b.inputs["Coat Weight"].default_value = capa
        b.inputs["Coat Roughness"].default_value = 0.08
    if emision:
        b.inputs["Emission Color"].default_value = (*lineal(color), 1)
        b.inputs["Emission Strength"].default_value = emision
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.4, 0.2, 0.15)
        b.inputs["Subsurface Scale"].default_value = 0.08
    return m


def esfera(nombre, radio, loc, material, escala=(1, 1, 1), padre=None, suave=True, seg=48):
    seg = H.redondo(seg)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radio, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object
    o.name = nombre
    o.scale = escala
    if suave:
        bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    if padre:
        o.parent = padre
        o.matrix_parent_inverse = padre.matrix_world.inverted()
    return o


def caja(nombre, tam, loc, material, padre=None, bisel=0.08):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = nombre
    o.scale = tam
    bpy.ops.object.transform_apply(scale=True)
    if bisel:
        b = o.modifiers.new("bisel", "BEVEL")
        b.width = bisel
        b.segments = 6
        bpy.ops.object.shade_smooth()
        o.modifiers.new("normales", "WEIGHTED_NORMAL")
    o.data.materials.append(material)
    if padre:
        o.parent = padre
        o.matrix_parent_inverse = padre.matrix_world.inverted()
    return o


class Personaje:
    """Arma el personaje centrado en x=0, con los pies en z=0, mirando a -Y. Deja referencias a las partes
    que se animan: cuerpo (raíz), cabeza, ojos (para parpadear), pupilas, boca, dientes, lengua, brazos."""

    def __init__(self, e, tipo):
        self.e = e
        self.tipo = tipo if tipo in PERSONAJES else "bolita"
        self.raiz = bpy.data.objects.new("Personaje", None)
        e.s.collection.objects.link(self.raiz)
        self.ojos, self.pupilas, self.brazos = [], [], []
        getattr(self, f"armar_{self.tipo}")()

    # ------------------------------------------------------------ bolita
    def armar_bolita(self):
        e = self.e
        piel = mat("Piel", e.principal, 0.5, capa=0.25, sss=0.15)
        r = 1.0
        self.cabeza = esfera("Cuerpo", r, (0, 0, r * 1.02), piel, escala=(1.0, 0.92, 1.04), padre=self.raiz)
        frente = -r * 0.92
        blanco = mat("Ojo", "#ffffff", 0.2, capa=0.6)
        negro = mat("Pupila", "#101014", 0.15, capa=0.8)
        brillo = mat("Brillo", "#ffffff", emision=4.0)
        for lado in (-1, 1):
            ojo = esfera(f"Ojo{lado}", 0.2, (0.33 * lado, frente * 0.86, r * 1.3), blanco, escala=(1, 0.55, 1.15), padre=self.cabeza)
            pup = esfera(f"Pupila{lado}", 0.11, (0.33 * lado, frente * 0.86 - 0.075, r * 1.27), negro, escala=(1, 0.5, 1.15), padre=ojo)
            esfera(f"Brillo{lado}", 0.032, (0.33 * lado + 0.04, frente * 0.86 - 0.13, r * 1.33), brillo, padre=pup, seg=16)
            self.ojos.append(ojo)
            self.pupilas.append(pup)
            # Cachetes.
            mej = esfera(f"Cachete{lado}", 0.12, (0.55 * lado, frente * 0.8, r * 1.02), mat(f"Cachete{lado}", "#ff7a9a", 0.6, emision=0.15), escala=(1, 0.3, 0.6), padre=self.cabeza, seg=24)
            mej.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.55
            # Brazos (bracitos redondeados a los lados) y pies.
            hombro = bpy.data.objects.new(f"Hombro{lado}", None)
            e.s.collection.objects.link(hombro)
            hombro.location = (0.9 * lado, -0.05, r * 0.9)
            hombro.parent = self.cabeza
            hombro.matrix_parent_inverse = self.cabeza.matrix_world.inverted()
            esfera(f"Brazo{lado}", 0.15, (1.12 * lado, -0.05, r * 0.62), piel, escala=(0.9, 0.9, 1.9), padre=hombro, seg=24)
            self.brazos.append((hombro, lado))
            esfera(f"Pie{lado}", 0.22, (0.4 * lado, -0.12, 0.08), mat(f"Pie{lado}", e.acento if e.acento.lower() not in ("#ffffff", "#000000") else "#333344", 0.5, capa=0.3), escala=(1, 1.3, 0.55), padre=self.raiz, seg=24)
        self.boca_en(frente * 0.97, r * 0.82, 1.0)

    # ------------------------------------------------------------ robot
    def armar_robot(self):
        e = self.e
        chapa = mat("Chapa", e.principal, 0.3, capa=0.5)
        oscuro = mat("Pantalla", "#0b0f14", 0.15, capa=1.0)
        luz = "#4cf2ff" if e.acento.lower() in ("#ffffff", "#000000") else e.acento
        led = mat("Led", luz, emision=2.2)
        self.cabeza = caja("Cabeza", (1.5, 1.1, 1.15), (0, 0, 1.95), chapa, padre=self.raiz, bisel=0.22)
        caja("Pantalla", (1.25, 0.1, 0.85), (0, -0.53, 1.95), oscuro, padre=self.cabeza, bisel=0.12)
        cuerpo = caja("Torso", (1.1, 0.8, 0.9), (0, 0, 0.75), chapa, padre=self.raiz, bisel=0.18)
        caja("Cuello", (0.3, 0.3, 0.3), (0, 0, 1.33), oscuro, padre=cuerpo, bisel=0.05)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=0.4, location=(0, 0, 2.7), vertices=H.redondo(32))
        antena = bpy.context.object
        antena.data.materials.append(oscuro)
        antena.parent = self.cabeza
        antena.matrix_parent_inverse = self.cabeza.matrix_world.inverted()
        esfera("Punta", 0.09, (0, 0, 2.92), led, padre=antena, seg=24)
        for lado in (-1, 1):
            ojo = caja(f"Ojo{lado}", (0.24, 0.05, 0.24), (0.3 * lado, -0.6, 2.08), led, padre=self.cabeza, bisel=0.1)
            self.ojos.append(ojo)
            self.pupilas.append(ojo)
            hombro = bpy.data.objects.new(f"Hombro{lado}", None)
            e.s.collection.objects.link(hombro)
            hombro.location = (0.62 * lado, 0, 1.05)
            hombro.parent = cuerpo
            hombro.matrix_parent_inverse = cuerpo.matrix_world.inverted()
            caja(f"Brazo{lado}", (0.22, 0.22, 0.7), (0.72 * lado, 0, 0.72), chapa, padre=hombro, bisel=0.1)
            esfera(f"Mano{lado}", 0.15, (0.72 * lado, 0, 0.32), oscuro, padre=hombro, seg=24)
            self.brazos.append((hombro, lado))
            caja(f"Pie{lado}", (0.36, 0.5, 0.2), (0.3 * lado, -0.05, 0.1), oscuro, padre=self.raiz, bisel=0.08)
        self.boca_en(-0.6, 1.78, 1.0, led=led)

    # ------------------------------------------------------------ mapache
    def armar_mapache(self):
        """Pelo del color del personaje y traje del color de detalle. La cabeza es la que asiente."""
        e = self.e
        pelo = mat("Pelo", e.principal, 0.75)
        oscuro = mat("Antifaz", "#23232b", 0.7)
        claro = mat("PeloClaro", "#e9e4dc", 0.75)
        traje = mat("Traje", e.acento, 0.65)
        camisa = mat("Camisa", "#fbfbf7", 0.6)
        blanco = mat("Ojo", "#ffffff", 0.2, capa=0.6)
        negro = mat("Pupila", "#101014", 0.15, capa=0.8)
        brillo = mat("Brillo", "#ffffff", emision=4.0)
        torso = esfera("Torso", 0.6, (0, 0, 0.95), traje, escala=(1.0, 0.8, 1.15), padre=self.raiz)
        esfera("Camisa", 0.24, (0, -0.40, 1.24), camisa, escala=(0.95, 0.42, 1.0), padre=torso, seg=24)
        corbata = mat("Corbata", "#c8372d", 0.55)
        esfera("Nudo", 0.065, (0, -0.51, 1.36), corbata, escala=(1.2, 0.8, 0.9), padre=torso, seg=16)
        bpy.ops.mesh.primitive_cone_add(radius1=0.03, radius2=0.1, depth=0.34, location=(0, -0.515, 1.15), vertices=4)
        lazo = bpy.context.object
        lazo.name = "Corbata"
        lazo.scale = (1, 0.35, 1)
        lazo.data.materials.append(corbata)
        lazo.parent = torso
        lazo.matrix_parent_inverse = torso.matrix_world.inverted()
        self.cabeza = esfera("Cabeza", 0.75, (0, 0, 2.05), pelo, escala=(1.12, 0.9, 0.92), padre=self.raiz)
        hocico = esfera("Hocico", 0.3, (0, -0.60, 1.84), claro, escala=(1.15, 0.75, 0.75), padre=self.cabeza, seg=32)
        esfera("Nariz", 0.09, (0, -0.82, 1.97), negro, escala=(1.25, 0.8, 0.85), padre=hocico, seg=24)
        for lado in (-1, 1):
            parche = esfera(f"Antifaz{lado}", 0.28, (0.29 * lado, -0.55, 2.16), oscuro, escala=(1.15, 0.4, 0.75), padre=self.cabeza, seg=32)
            parche.rotation_euler = (0, math.radians(18 * lado), 0)
            ojo = esfera(f"Ojo{lado}", 0.14, (0.27 * lado, -0.64, 2.18), blanco, escala=(1, 0.55, 1.1), padre=self.cabeza, seg=32)
            pup = esfera(f"Pupila{lado}", 0.08, (0.26 * lado, -0.71, 2.17), negro, escala=(1, 0.5, 1.1), padre=ojo, seg=24)
            esfera(f"Brillo{lado}", 0.024, (0.26 * lado + 0.03, -0.755, 2.21), brillo, padre=pup, seg=16)
            self.ojos.append(ojo)
            self.pupilas.append(pup)
            for nombre, r1, alto, y, material in (("Oreja", 0.27, 0.46, 0.0, pelo), ("OrejaDentro", 0.15, 0.28, -0.14, oscuro)):
                bpy.ops.mesh.primitive_cone_add(radius1=r1, depth=alto, location=(0.52 * lado, y, 2.68), vertices=H.redondo(32))
                oreja = bpy.context.object
                oreja.name = f"{nombre}{lado}"
                oreja.rotation_euler = (0, math.radians(24 * lado), 0)
                oreja.data.materials.append(material)
                oreja.parent = self.cabeza
                oreja.matrix_parent_inverse = self.cabeza.matrix_world.inverted()
            hombro = bpy.data.objects.new(f"Hombro{lado}", None)
            e.s.collection.objects.link(hombro)
            hombro.location = (0.52 * lado, -0.02, 1.36)
            hombro.parent = torso
            hombro.matrix_parent_inverse = torso.matrix_world.inverted()
            esfera(f"Brazo{lado}", 0.15, (0.68 * lado, -0.02, 1.08), traje, escala=(0.95, 0.95, 2.3), padre=hombro, seg=24)
            esfera(f"Pata{lado}", 0.13, (0.71 * lado, -0.02, 0.7), oscuro, padre=hombro, seg=24)
            self.brazos.append((hombro, lado))
            esfera(f"Pierna{lado}", 0.19, (0.27 * lado, 0, 0.36), traje, escala=(1, 1, 1.5), padre=self.raiz, seg=24)
            esfera(f"Pie{lado}", 0.2, (0.29 * lado, -0.12, 0.11), oscuro, escala=(1, 1.4, 0.55), padre=self.raiz, seg=24)
        # La cola, a rayas, asomando por un costado.
        for i, (x, z, r) in enumerate(((0.35, 0.5, 0.17), (0.62, 0.5, 0.2), (0.88, 0.62, 0.22), (1.06, 0.84, 0.22), (1.14, 1.1, 0.2), (1.14, 1.35, 0.15))):
            esfera(f"Cola{i}", r, (x, 0.45, z), oscuro if i % 2 else pelo, padre=self.raiz, seg=24)
        self.boca_en(-0.815, 1.775, 0.6)

    # ------------------------------------------------------------ boca
    def boca_en(self, y, z, escala, led=None):
        """Una boca que cambia de ancho y alto (las formas de FORMAS), con dientes arriba y lengua abajo
        colgados de ella (escalan con la boca y se esconden según la forma)."""
        hueco = led or mat("Boca", "#3a0d16", 0.6)
        self.tam_boca = escala
        self.boca = esfera("Boca", 1.0, (0, y, z), hueco, escala=(0.26, 0.05, 0.03), padre=self.cabeza, seg=32)
        if led:
            self.dientes = self.lengua = None
            return
        dientes = esfera("Dientes", 1.0, (0, y - 0.035, z + 0.02), mat("Dientes", "#fbfbf7", 0.3), padre=self.cabeza, seg=24)
        lengua = esfera("Lengua", 1.0, (0, y - 0.03, z - 0.02), mat("Lengua", "#e0566b", 0.5, sss=0.2), padre=self.cabeza, seg=24)
        self.dientes, self.lengua = dientes, lengua
        self.base_boca = (y, z)

    def forma(self, cuadro, letra, interp="LINEAR"):
        clave = H.clave
        w, h, dientes, lengua = FORMAS.get(letra, FORMAS["X"])
        w, h = w * self.tam_boca, h * self.tam_boca
        clave(self.boca, "scale", cuadro, (w, 0.05, h), interp)
        if self.dientes is None:
            return
        y, z = self.base_boca
        # Dientes: una franja arriba; lengua: abajo. Con escala casi 0 cuando no se ven.
        clave(self.dientes, "scale", cuadro, (w * 0.78, 0.03, h * 0.28) if dientes else (0.001, 0.001, 0.001), interp)
        clave(self.dientes, "location", cuadro, (0, y - 0.035, z + h * 0.62), interp)
        clave(self.lengua, "scale", cuadro, (w * 0.55, 0.03, h * 0.38) if lengua else (0.001, 0.001, 0.001), interp)
        clave(self.lengua, "location", cuadro, (0, y - 0.03, z - h * 0.5), interp)


def cartel(e, puntos, x, z, ancho, alto):
    """Un cartel con los puntos, centrado en (x, z). Devuelve el resaltado y la altura de cada punto."""
    letra_min = max(0.13, e.letra_minima(ancho / 0.8))
    util = ancho - 0.36
    em = max(letra_min, min(0.42, alto / (len(puntos) * 1.7)))
    while True:
        por_linea = max(6, int(util / (em * 0.45)))
        textos = [H.partir_lineas(f"{i + 1}. {t}", por_linea) for i, t in enumerate(puntos)]
        lineas = sum(t.count("\n") + 1 for t in textos)
        necesario = (lineas * 1.1 + len(puntos) * 0.55) * em
        if necesario <= alto - 0.2:
            break
        if em <= letra_min + 1e-6:
            # Ni con la letra más chica entra: un renglón por punto, recortado.
            textos = [t if "\n" not in t else t.split("\n")[0].rstrip() + "…" for t in textos]
            necesario = len(puntos) * 1.65 * em
            break
        em = max(letra_min, em - 0.01)
    alto_real = min(alto, necesario + 0.3)
    z_centro = z + (alto - alto_real) / 2
    caja("Cartel", (ancho, 0.08, alto_real), (x, 0.06, z_centro), mat("Cartel", "#ffffff", 0.9, emision=0.35), bisel=0.08)
    # Se crea en el origen y se mueve después: caja() deja la posición dentro de la malla.
    resalte = caja("Resalte", (ancho - 0.16, 0.02, 1.0), (0, 0, 0), mat("Resalte", "#ffd166", 0.9, emision=0.35), bisel=0)
    resalte.location = (x, 0.0, z_centro)
    tinta = mat("MatTextoCartel", "#1c1c28", 0.9)
    arriba = z_centro + necesario / 2
    filas = []
    for i, t in enumerate(textos):
        alto_t = (t.count("\n") + 1) * 1.1 * em
        centro = arriba - alto_t / 2 - 0.275 * em
        arriba -= alto_t + 0.55 * em
        c = bpy.data.curves.new(f"Punto{i}", "FONT")
        c.body, c.size, c.align_x, c.align_y, c.space_line = t, em, "LEFT", "CENTER", 1.1
        c.offset = em * 0.012  # un poco más gruesa: a 270 px las líneas finas se pierden
        fuente = e.p.get("fuente")
        if fuente and os.path.exists(fuente):
            c.font = bpy.data.fonts.load(fuente, check_existing=True)
        o = bpy.data.objects.new(f"Punto{i}", c)
        e.s.collection.objects.link(o)
        c.materials.append(tinta)
        o.location = (x - util / 2, -0.05, centro)
        o.rotation_euler = (math.radians(90), 0, 0)
        o.visible_shadow = False
        bpy.context.view_layer.update()
        if o.dimensions.x > util:
            o.scale = (util / o.dimensions.x, 1, 1)
        filas.append((centro, alto_t + 0.35 * em))
    resalte.visible_shadow = False
    return resalte, filas


def resaltar(e, resalte, filas, frases):
    """El resaltado salta de renglón: cada cambio guarda antes lo anterior, para que no se deslice."""
    clave = H.clave
    ancho, fondo = resalte.scale.x, resalte.scale.y
    x, y, z = resalte.location
    antes = ((x, y, z), (0, 0, 0))
    clave(resalte, "scale", 1, antes[1], "LINEAR")
    clave(resalte, "location", 1, antes[0], "LINEAR")
    for fr in frases:
        i = int(fr.get("punto", -1))
        if not 0 <= i < len(filas):
            continue
        f = max(2, min(e.total, e.seg(float(fr["inicio"]))))
        centro, alto = filas[i]
        ahora = ((x, y, centro), (ancho, fondo, alto))
        for cuadro, (loc, esc) in ((f - 1, antes), (f, ahora)):
            clave(resalte, "location", cuadro, loc, "LINEAR")
            clave(resalte, "scale", cuadro, esc, "LINEAR")
        antes = ahora


POSES = ("senalar", "abiertos", "menton", "celebrar")


def posar(e, p, frases, cartel_al_lado):
    """Una pose por frase (nunca la misma dos veces seguidas), volviendo suave a reposo entre una y otra.
    Ángulos por brazo: (hacia adelante, hacia afuera), en grados."""
    clave = H.clave
    senala = -1 if cartel_al_lado else 1
    for hombro, _ in p.brazos:
        clave(hombro, "rotation_euler", 1, (0, 0, 0))
    for j, fr in enumerate(frases):
        pose = POSES[j % len(POSES)]
        ini = max(1, min(e.total, e.seg(float(fr["inicio"]))))
        tope = e.total if j + 1 >= len(frases) else e.seg(float(frases[j + 1]["inicio"]))
        fin = max(ini + 4, min(tope, e.seg(float(fr["fin"])) + 3))
        sube = min(8, (fin - ini) // 2)
        for hombro, lado in p.brazos:
            adelante, afuera = {
                "senalar": (15, 100 if cartel_al_lado else 150) if lado == senala else (0, 8),
                "abiertos": (25, 65),
                "menton": (140, -25) if lado == 1 else (0, 5),
                "celebrar": (0, 140),
            }[pose]
            rot = (math.radians(-adelante), math.radians(-afuera * lado), 0)
            clave(hombro, "rotation_euler", ini, (0, 0, 0), "BEZIER")
            clave(hombro, "rotation_euler", ini + sube, rot, "BEZIER")
            clave(hombro, "rotation_euler", max(ini + sube, fin - sube), rot, "BEZIER")
            clave(hombro, "rotation_euler", fin, (0, 0, 0), "BEZIER")


def animar(e, p, boca, audio, poses=False):
    """Boca con las formas de Rhubarb, cuerpo con el volumen, parpadeo y miradas."""
    FPS, clave = H.FPS, H.clave
    total = e.total
    rnd = random.Random(int(e.p.get("semilla") or 5))
    # 1. Boca: cada forma entra en 2 cuadros desde la anterior.
    p.forma(1, "X")
    for c in boca:
        f = 1 + round(float(c.get("start", 0)) * FPS)
        if f > total:
            break
        letra = str(c.get("value", "X"))
        p.forma(max(1, f - 1), letra)
    # 2. Volumen → asentir, estirarse y respirar.
    env = envolvente(audio, FPS, total)
    cab = p.cabeza
    base_rot = tuple(cab.rotation_euler)
    base_esc = tuple(cab.scale)
    for f in range(1, total + 1, 2):
        v = env[f - 1]
        t = f / FPS
        respira = 0.012 * math.sin(2 * math.pi * t / 3.2)
        clave(cab, "rotation_euler", f, (base_rot[0] + math.radians(5) * v * math.sin(2 * math.pi * t * 1.7), base_rot[1] + math.radians(2.5) * math.sin(2 * math.pi * t / 4.1), base_rot[2] + math.radians(6) * math.sin(2 * math.pi * t / 5.3)), "LINEAR")
        clave(cab, "scale", f, (base_esc[0] * (1 - 0.02 * v), base_esc[1], base_esc[2] * (1 + respira + 0.035 * v)), "LINEAR")
    # 3. Brazos: suben en los golpes de voz (picos), si no, cuelgan con un vaivén suave.
    picos = [i for i in range(3, total - 3) if env[i] > 0.75 and env[i] >= max(env[i - 3:i + 4])]
    usados = []
    for i in picos:
        if usados and i - usados[-1] < FPS * 1.2:
            continue
        usados.append(i)
    for hombro, lado in [] if poses else p.brazos:
        clave(hombro, "rotation_euler", 1, (0, 0, 0))
        for i in usados:
            if rnd.random() < 0.5 and lado == 1 or rnd.random() < 0.35:
                sube = math.radians(rnd.uniform(35, 70)) * lado
                clave(hombro, "rotation_euler", max(1, i - 4), (0, 0, 0), "BEZIER")
                clave(hombro, "rotation_euler", i + 3, (0, sube * 0.15, sube), "BEZIER")
                clave(hombro, "rotation_euler", min(total, i + 16), (0, 0, 0), "BEZIER")
    # 4. Parpadeo cada 2–4,5 s y miradas cortas.
    f = round(FPS * rnd.uniform(0.6, 1.6))
    while f < total - 6:
        for ojo in p.ojos:
            s = tuple(ojo.scale)
            clave(ojo, "scale", f - 1, s, "LINEAR")
            clave(ojo, "scale", f + 1, (s[0], s[1], s[2] * 0.08), "LINEAR")
            clave(ojo, "scale", f + 4, s, "LINEAR")
        f += round(FPS * rnd.uniform(2.0, 4.5))
    if p.tipo != "robot":
        f = round(FPS * rnd.uniform(1.0, 2.5))
        while f < total - 10:
            dx, dz = rnd.uniform(-0.04, 0.04), rnd.uniform(-0.025, 0.025)
            for pup in p.pupilas:
                loc = pup.location.copy()
                clave(pup, "location", f, loc, "BEZIER")
                clave(pup, "location", f + 4, (loc.x + dx, loc.y, loc.z + dz), "BEZIER")
                clave(pup, "location", min(total, f + round(FPS * 1.2)), (loc.x + dx, loc.y, loc.z + dz), "BEZIER")
                clave(pup, "location", min(total, f + round(FPS * 1.2) + 5), loc, "BEZIER")
            f += round(FPS * rnd.uniform(2.5, 5.0))


def patio(e):
    """Un patio hecho con código: pasto con matas y una cerca de madera (el cielo es el fondo del mundo)."""
    rnd = random.Random(int(e.p.get("semilla") or 5) + 1)
    pasto = mat("Pasto", "#5f9e46", 0.9)
    mata = mat("Mata", "#4c8a38", 0.9)
    madera = mat("Madera", "#b07a45", 0.8)
    madera2 = mat("Madera2", "#9a6838", 0.8)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    suelo = bpy.context.object
    suelo.name = "SombraSuelo"  # sin temblor (retro.py): se le abrirían huecos contra los pies
    suelo.data.materials.append(pasto)
    for i in range(160):
        x, y = rnd.uniform(-6, 6), rnd.uniform(-3.5, 1.7)
        if abs(x) < 0.9 and abs(y) < 0.6:
            continue  # donde está parado
        bpy.ops.mesh.primitive_cone_add(radius1=rnd.uniform(0.03, 0.06), depth=rnd.uniform(0.1, 0.24), location=(x, y, 0.07), vertices=5)
        m = bpy.context.object
        m.name = f"Mata{i}"
        m.rotation_euler = (rnd.uniform(-0.25, 0.25), rnd.uniform(-0.25, 0.25), 0)
        m.data.materials.append(mata)
    for i in range(-15, 16):
        alto = rnd.uniform(1.45, 1.6)
        caja(f"Tabla{i}", (0.36, 0.08, alto), (i * 0.42, 2.0, alto / 2), madera if i % 2 else madera2, bisel=0)
        bpy.ops.mesh.primitive_cone_add(radius1=0.255, depth=0.2, location=(i * 0.42, 2.0, alto + 0.1), vertices=4, rotation=(0, 0, math.radians(45)))
        punta = bpy.context.object
        punta.name = f"Punta{i}"
        punta.scale = (1, 0.22, 1)
        punta.data.materials.append(madera if i % 2 else madera2)
    for z in (0.45, 1.15):
        caja(f"Travesano{z}", (13.0, 0.06, 0.12), (0, 1.93, z), madera2, bisel=0)


def plantilla_personaje(e):
    p = Personaje(e, e.p.get("personaje") or "bolita")
    bpy.context.view_layer.update()
    alto = {"bolita": 2.25, "robot": 3.05, "mapache": 2.95}[p.tipo]
    puntos = [str(t).strip() for t in (e.p.get("puntos") or []) if str(t).strip()][:6]
    vertical = e.ry > e.rx
    x = 0.0
    resalte = filas = None
    if puntos and e.rx <= e.ry:
        # Cartel arriba y personaje abajo, lejos de los bordes que tapan los botones de las redes.
        cartel_arriba, cartel_abajo, pies, parte = (0.11, 0.43, 0.80, 0.34) if vertical else (0.05, 0.43, 0.95, 0.47)
        alto_vis = alto / parte
        ancho_vis = alto_vis * e.rx / e.ry
        centro_z = alto_vis * (pies - 0.5)
        d = e.distancia_para(ancho_vis, alto_vis, margen=1.0)
        e.camara((0, -d, centro_z), objetivo=(0, 0, centro_z))
        z = centro_z + (0.5 - (cartel_arriba + cartel_abajo) / 2) * alto_vis
        resalte, filas = cartel(e, puntos, 0.0, z, ancho_vis * 0.8, (cartel_abajo - cartel_arriba) * alto_vis)
    elif puntos:
        alto_vis = alto / 0.68
        ancho_vis = alto_vis * e.rx / e.ry
        centro_z = alto * 0.56
        d = e.distancia_para(ancho_vis, alto_vis, margen=1.0)
        e.camara((0, -d, centro_z), objetivo=(0, 0, centro_z))
        x = ancho_vis * 0.23
        resalte, filas = cartel(e, puntos, -ancho_vis * 0.2, centro_z, ancho_vis * 0.5, alto_vis * 0.76)
    else:
        # Encuadre: plano medio-largo; en vertical el personaje queda en la mitad de abajo y deja aire arriba.
        ancho_vis = alto * ({"bolita": 1.4, "robot": 1.0, "mapache": 1.15}[p.tipo] if vertical else 2.4)
        alto_vis = ancho_vis * e.ry / e.rx
        centro_z = alto * 0.5 + (alto_vis * 0.12 if vertical else alto * 0.05)
        d = e.distancia_para(ancho_vis, alto_vis, margen=1.0)
        e.camara((0, -d, centro_z + d * 0.06), objetivo=(0, 0, centro_z))
    e.luces(centro=(0, 0, alto * 0.6), escala=max(1.0, d / 10))
    if e.p.get("escenario") == "patio":
        patio(e)
    else:
        e.suelo_sombra(0.0)
    boca = e.p.get("boca") or []
    audio = e.p.get("audio")
    if not boca and not audio:
        raise H.ErrorEscena("Falta la voz del personaje.")
    frases = e.p.get("frases") or []
    posando = bool(puntos and frases)
    animar(e, p, boca, audio, poses=posando)
    if posando:
        resaltar(e, resalte, filas, frases)
        posar(e, p, frases, cartel_al_lado=e.rx > e.ry)
    # Entra con un saltito.
    clave = H.clave
    clave(p.raiz, "location", 1, (x, 0, -0.4), "BACK")
    clave(p.raiz, "location", e.seg(0.45), (x, 0, 0))
