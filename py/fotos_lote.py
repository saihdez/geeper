"""Arregla una foto para un lote (src/servicios/fotos-lote.ts): color, fondo y una o varias medidas. Sólo procesador.

    python -I fotos_lote.py pedido.json

El pedido trae la foto, el recorte sin fondo (PNG con transparencia, opcional), si se corrige el color, qué fondo va y la
lista de salidas con su forma. Con el recorte se sabe dónde está lo importante: el corte lo sigue, y si no cabe entero la
foto va completa sobre una copia desenfocada en vez de quedar cortada.
"""
import json
import sys

import cv2
import numpy as np

LADO = 2048
AIRE = 0.08


def color(bgr):
    """Luz y balance de blancos, con mano suave: a mitad de camino entre la foto y su versión corregida."""
    x = bgr.astype(np.float32)
    medias = x.reshape(-1, 3).mean(0)
    x *= np.clip(medias.mean() / np.maximum(medias, 1), 0.85, 1.18) ** 0.5
    lab = cv2.cvtColor(np.clip(x, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB)
    luz = lab[:, :, 0].astype(np.float32)
    bajo, alto = np.percentile(luz, (0.5, 99.5))
    if alto - bajo > 40:
        estirada = np.clip((luz - bajo) * 255 / (alto - bajo), 0, 255)
        lab[:, :, 0] = np.rint(luz * 0.4 + estirada * 0.6).astype(np.uint8)
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def caja(alfa):
    ys, xs = np.where(alfa > 0.35)
    return None if len(xs) < 50 else (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def lienzo(w, h, forma):
    """Las medidas de un lienzo con esa forma donde la foto entra completa."""
    a, b = (int(v) for v in forma.split(":")) if forma else (w, h)
    return (round(max(w, h * a / b)), round(max(h, w * b / a)))


def sin_fondo(bgr, alfa, forma, fondo):
    c = caja(alfa)
    if c is None:
        raise SystemExit("No encontré nada delante del fondo.")
    if forma:
        x0, y0, x1, y1 = c
        bgr, alfa = bgr[y0:y1, x0:x1], alfa[y0:y1, x0:x1]
        h, w = alfa.shape
        W, H = lienzo(round(w * (1 + 2 * AIRE)), round(h * (1 + 2 * AIRE)), forma)
        x, y = (W - w) // 2, (H - h) // 2
        borde = (y, H - h - y, x, W - w - x)
        bgr = cv2.copyMakeBorder(bgr, *borde, cv2.BORDER_REPLICATE)
        alfa = cv2.copyMakeBorder(alfa, *borde, cv2.BORDER_CONSTANT, value=0)
    if fondo == "quitar":
        return np.dstack([bgr, np.rint(alfa * 255).astype(np.uint8)])
    a = alfa[:, :, None]
    return np.rint(bgr * a + 255 * (1 - a)).astype(np.uint8)


def con_fondo(bgr, alfa, forma):
    h, w = bgr.shape[:2]
    if not forma:
        return bgr
    a, b = (int(v) for v in forma.split(":"))
    cw, ch = min(w, round(h * a / b)), min(h, round(w * b / a))
    c = caja(alfa) if alfa is not None else None
    if c and (c[2] - c[0] > cw or c[3] - c[1] > ch):
        W, H = lienzo(w, h, forma)
        f = max(W / w, H / h)
        detras = cv2.resize(bgr, None, fx=f, fy=f, interpolation=cv2.INTER_LINEAR)
        y, x = (detras.shape[0] - H) // 2, (detras.shape[1] - W) // 2
        sigma = max(W, H) / 40
        fondo = np.rint(cv2.GaussianBlur(detras[y : y + H, x : x + W], (0, 0), sigma) * 0.8).astype(np.uint8)
        y, x = (H - h) // 2, (W - w) // 2
        fondo[y : y + h, x : x + w] = bgr
        return fondo
    cx, cy = ((c[0] + c[2]) / 2, (c[1] + c[3]) / 2) if c else (w / 2, h / 2)
    x = int(min(max(0, cx - cw / 2), w - cw))
    y = int(min(max(0, cy - ch / 2), h - ch))
    return bgr[y : y + ch, x : x + cw]


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        p = json.load(f)
    bgr = cv2.imread(p["foto"], cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit("No pude leer la foto.")
    alfa = None
    if p.get("recorte"):
        recorte = cv2.imread(p["recorte"], cv2.IMREAD_UNCHANGED)
        # El recorte sale de la foto sin girar: si no coincide, manda él.
        if recorte.shape[:2] != bgr.shape[:2]:
            bgr = recorte[:, :, :3].copy()
        alfa = recorte[:, :, 3].astype(np.float32) / 255
    if p["color"]:
        bgr = color(bgr)
    for s in p["salidas"]:
        forma = s.get("forma")
        img = con_fondo(bgr, alfa, forma) if p["fondo"] == "dejar" else sin_fondo(bgr, alfa, forma, p["fondo"])
        f = LADO / max(img.shape[:2])
        if f < 1:
            img = cv2.resize(img, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
        if not cv2.imwrite(s["ruta"], img, [cv2.IMWRITE_JPEG_QUALITY, 93]):
            raise SystemExit("No pude guardar la foto.")


main()
