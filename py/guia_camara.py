"""Mueve una foto como la cámara del ensayo, para guiar a Wan 2.2 I2V (guia-camara.ts). Sólo procesador.

    python -I guia_camara.py ffmpeg foto.png profundidad.png sujeto.png pasos.json guia.mp4 mascara.mp4

La guía es el fondo de la foto movido según su profundidad. En la máscara, negro = sigue la guía y blanco = lo decide
el modelo: el sujeto, lo que tapaba al empezar y lo que la foto no muestra. Imprime qué parte del video quedó atada.
"""
import json
import subprocess
import sys

import cv2
import numpy as np

LARGO = 960  # lado mayor de la guía
MALLA = 4  # el movimiento se calcula cada tantos puntos
FONDO = 12.0  # lo más lejano de la foto, en veces la distancia al sujeto


def leer(ruta, modo):
    img = cv2.imread(ruta, modo)
    if img is None:
        raise SystemExit(f"No pude leer {ruta}")
    return img


def escritor(ffmpeg, ruta, w, h, fps, crf):
    return subprocess.Popen([ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
                             "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p", ruta], stdin=subprocess.PIPE)


def main():
    ffmpeg, foto, profundidad, sujeto, pasos, guia, mascara = sys.argv[1:8]
    with open(pasos, encoding="utf-8") as f:
        plan = json.load(f)
    img = leer(foto, cv2.IMREAD_COLOR)
    e = LARGO / max(img.shape[:2])
    w, h = (int(round(n * e / 2)) * 2 for n in (img.shape[1], img.shape[0]))
    img = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
    alfa = cv2.resize(leer(sujeto, cv2.IMREAD_UNCHANGED)[:, :, 3], (w, h), interpolation=cv2.INTER_AREA)
    cerca = cv2.resize(leer(profundidad, cv2.IMREAD_UNCHANGED), (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 65535
    corto = min(w, h)
    foco = plan["foco"] * corto / 2

    es_sujeto = alfa > 127
    ys, xs = np.nonzero(es_sujeto)
    cx, cy = float(xs.mean()), float(ys.mean())
    # La distancia al sujeto vale 1; la del fondo, FONDO.
    del_sujeto = max(float(np.median(cerca[es_sujeto])), 0.2)
    margen = max(3, corto // 40) | 1
    tapado = cv2.dilate(es_sujeto.astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (margen, margen)))

    # El fondo sin el sujeto, en foto y en distancia: basta aproximado, sólo guía los primeros pasos.
    gw, gh = w // MALLA, h // MALLA
    tapa_chica = cv2.resize(tapado, (gw, gh), interpolation=cv2.INTER_NEAREST)
    relleno = cv2.resize(cv2.inpaint(cv2.resize(img, (gw, gh), interpolation=cv2.INTER_AREA), tapa_chica, 5, cv2.INPAINT_TELEA), (w, h), interpolation=cv2.INTER_CUBIC)
    fondo = np.where(tapado[..., None] > 0, relleno, img)
    d = cv2.inpaint(cv2.resize(cerca, (gw, gh), interpolation=cv2.INTER_AREA), tapa_chica, 5, cv2.INPAINT_TELEA)
    d = cv2.GaussianBlur(d, (0, 0), max(1.0, gw / 80))
    lejos = 1 / FONDO
    distancia = 1 / (lejos + (1 - lejos) * np.clip(d / del_sujeto, 0, 3))

    v, u = np.mgrid[0:gh, 0:gw].astype(np.float32)
    qx, qy = u * w / gw + (MALLA - 1) / 2, v * h / gh + (MALLA - 1) / 2
    inicio = plan["pasos"][0]["sujeto"]
    salida_guia, salida_mascara = escritor(ffmpeg, guia, w, h, plan["fps"], 12), escritor(ffmpeg, mascara, w, h, plan["fps"], 4)
    atado = []
    for n, paso in enumerate(plan["pasos"]):
        g, c = np.array(paso["giro"], np.float32).reshape(3, 3), paso["corre"]
        # Qué punto de la foto se ve en cada punto de este cuadro: se prueba, se mide el error y se corrige.
        px, py = qx.copy(), qy.copy()
        for _ in range(16):
            z = cv2.remap(distancia, px * gw / w, py * gh / h, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            x, y = (px - w / 2) / foco * z, (h / 2 - py) / foco * z
            z2 = np.maximum(g[2, 0] * x + g[2, 1] * y + g[2, 2] * z + c[2], 0.02)
            ex = qx - (w / 2 + foco * (g[0, 0] * x + g[0, 1] * y + g[0, 2] * z + c[0]) / z2)
            ey = qy - (h / 2 - foco * (g[1, 0] * x + g[1, 1] * y + g[1, 2] * z + c[1]) / z2)
            escala = np.clip(z2 / z, 0.2, 4) * 0.8
            px, py = np.clip(px + ex * escala, -w, 2 * w), np.clip(py + ey * escala, -h, 2 * h)
        fuera = (px < 0) | (py < 0) | (px > w - 1) | (py > h - 1) | (np.hypot(ex, ey) > corto / 60)
        mx, my = cv2.resize(px, (w, h), interpolation=cv2.INTER_LINEAR), cv2.resize(py, (w, h), interpolation=cv2.INTER_LINEAR)
        cuadro = cv2.remap(fondo, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        libre = cv2.resize(fuera.astype(np.uint8) * 255, (w, h), interpolation=cv2.INTER_NEAREST)
        libre = np.maximum(libre, cv2.remap(tapado, mx, my, cv2.INTER_LINEAR))
        # El sujeto, donde lo lleva el ensayo.
        s = paso["sujeto"]
        t = float(np.clip(s["t"] / max(inicio["t"], 1e-6), 0.1, 8))
        corre = [(s["x"] - inicio["x"]) * corto / 2, (s["y"] - inicio["y"]) * corto / 2]
        libre = np.maximum(libre, cv2.warpAffine(tapado, np.float32([[t, 0, cx + corre[0] - t * cx], [0, t, cy + corre[1] - t * cy]]), (w, h)))
        for o in paso["otros"]:
            centro = (int(w / 2 + o["x"] * corto / 2), int(h / 2 + o["y"] * corto / 2))
            if max(map(abs, centro)) < 8 * LARGO:
                cv2.circle(libre, centro, int(min(o["t"] * corto / 4 * 1.2, 2 * LARGO)), 255, -1)
        libre = cv2.medianBlur(cv2.threshold(libre, 60, 255, cv2.THRESH_BINARY)[1], 15)
        # El primer cuadro es la foto tal cual.
        if n == 0:
            cuadro, libre = img, np.zeros_like(libre)
        else:
            atado.append(float((libre == 0).mean()))
        salida_guia.stdin.write(cuadro.tobytes())
        salida_mascara.stdin.write(cv2.cvtColor(libre, cv2.COLOR_GRAY2BGR).tobytes())
    for p in (salida_guia, salida_mascara):
        p.stdin.close()
        if p.wait() != 0:
            raise SystemExit("ffmpeg no pudo escribir la guía")
    print(json.dumps({"atado": round(float(np.mean(atado)) if atado else 0, 4)}))


if __name__ == "__main__":
    main()
