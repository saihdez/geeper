"""Rellenar una zona de una foto sin tocar el resto (src/lib/zona.ts). Sólo procesador.

    python -I zona.py preparar foto carpeta mascara.png
    python -I zona.py preparar foto carpeta 9:16
    python -I zona.py pegar carpeta resultado salida.png

`preparar` deja en la carpeta el recorte que ve el modelo (`recorte.png`), qué parte rellenar (`mascara.png`, blanco) y
el lienzo entero. El recorte rodea la zona, para que una zona chica de una foto grande salga con detalle. `pegar` pone
lo rellenado sólo dentro de la zona, con el borde suavizado: fuera de ella los píxeles son los de la foto.
"""
import json
import os
import sys

import cv2
import numpy as np

MAX_LADO = 4096
LADO_MODELO = 1280
MULTIPLO = 16


def leer(ruta, modo=cv2.IMREAD_COLOR):
    img = cv2.imread(ruta, modo)
    if img is None:
        raise SystemExit(f"No pude leer la imagen {ruta}")
    return img


def ampliar(foto, forma):
    """La foto en el centro de un lienzo con la forma pedida, y la máscara de los bordes."""
    a, b = (int(x) for x in forma.split(":"))
    h, w = foto.shape[:2]
    W, H = max(w, round(h * a / b)), max(h, round(w * b / a))
    if (W - w) + (H - h) < 0.02 * (w + h):
        raise SystemExit("La foto ya tiene esa forma.")
    x, y = (W - w) // 2, (H - h) // 2
    lienzo = cv2.copyMakeBorder(foto, y, H - h - y, x, W - w - x, cv2.BORDER_REPLICATE)
    mascara = np.full((H, W), 255, np.uint8)
    # Un poco hacia adentro de la foto, para que la unión no se note (sólo por donde se amplía).
    m = max(4, round(min(w, h) * 0.012))
    mx, my = (m if W > w else 0), (m if H > h else 0)
    mascara[y + my : y + h - my, x + mx : x + w - mx] = 0
    return lienzo, mascara


def caja(mascara):
    """El rectángulo alrededor de la zona, con aire para que el modelo entienda la foto."""
    H, W = mascara.shape
    ys, xs = np.where(mascara > 127)
    if len(xs) < 16:
        raise SystemExit("Pinta la parte de la foto que quieres cambiar.")
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    lado = max(x1 - x0, y1 - y0)
    lado = max(round(lado * 2.2), 768)

    def tramo(a, b, tope):
        n = min(tope, max(lado, b - a))
        ini = min(max(0, (a + b) // 2 - n // 2), tope - n)
        return int(ini), int(ini + n)

    return (*tramo(x0, x1, W), *tramo(y0, y1, H))


def preparar(foto, carpeta, zona):
    img = leer(foto)
    escala = MAX_LADO / max(img.shape[:2])
    if escala < 1:
        img = cv2.resize(img, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
    if ":" in zona and not os.path.exists(zona):
        img, mascara = ampliar(img, zona)
        x0, y0, x1, y1 = 0, 0, img.shape[1], img.shape[0]
    else:
        mascara = cv2.resize(leer(zona, cv2.IMREAD_GRAYSCALE), (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR)
        mascara = np.where(mascara > 127, 255, 0).astype(np.uint8)
        # Crece un poco: el borde y la sombra de lo que se quita suelen quedar fuera del trazo.
        n = max(3, round(max(img.shape[:2]) * 0.008)) | 1
        mascara = cv2.dilate(mascara, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)))
        x0, x1, y0, y1 = caja(mascara)
    recorte, zona_recorte = img[y0:y1, x0:x1], mascara[y0:y1, x0:x1]
    alto, ancho = recorte.shape[:2]
    f = (LADO_MODELO * LADO_MODELO / (ancho * alto)) ** 0.5
    w, h = (max(MULTIPLO, round(v * f / MULTIPLO) * MULTIPLO) for v in (ancho, alto))
    cv2.imwrite(os.path.join(carpeta, "lienzo.png"), img)
    cv2.imwrite(os.path.join(carpeta, "zona.png"), mascara)
    cv2.imwrite(os.path.join(carpeta, "recorte.png"), cv2.resize(recorte, (w, h), interpolation=cv2.INTER_AREA if f < 1 else cv2.INTER_CUBIC))
    cv2.imwrite(os.path.join(carpeta, "mascara.png"), cv2.resize(zona_recorte, (w, h), interpolation=cv2.INTER_NEAREST))
    datos = {"ancho": w, "alto": h, "caja": [x0, y0, x1, y1]}
    with open(os.path.join(carpeta, "zona.json"), "w") as f_:
        json.dump(datos, f_)
    print(json.dumps(datos))


def pegar(carpeta, resultado, salida):
    with open(os.path.join(carpeta, "zona.json")) as f:
        x0, y0, x1, y1 = json.load(f)["caja"]
    img = leer(os.path.join(carpeta, "lienzo.png")).astype(np.float32)
    mascara = leer(os.path.join(carpeta, "zona.png"), cv2.IMREAD_GRAYSCALE)
    nuevo = cv2.resize(leer(resultado), (x1 - x0, y1 - y0), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    radio = max(2, round(max(img.shape[:2]) * 0.003))
    # El suavizado queda hacia adentro de la zona: afuera el peso es exactamente cero.
    peso = np.clip(cv2.distanceTransform(cv2.copyMakeBorder((mascara > 127).astype(np.uint8), 1, 1, 1, 1, cv2.BORDER_REPLICATE), cv2.DIST_L2, 5)[1:-1, 1:-1] / radio, 0, 1)
    p = peso[y0:y1, x0:x1, None]
    img[y0:y1, x0:x1] = nuevo * p + img[y0:y1, x0:x1] * (1 - p)
    if not cv2.imwrite(salida, np.clip(np.rint(img), 0, 255).astype(np.uint8)):
        raise SystemExit("No pude guardar la imagen.")


if __name__ == "__main__":
    {"preparar": preparar, "pegar": pegar}[sys.argv[1]](*sys.argv[2:])
