"""Quita el fondo de una foto con BiRefNet lite (MIT) en CPU (quitar-fondo.ts).

    python -I quitar_fondo.py modelo.onnx foto salida.png

Escribe un PNG del tamaño de la foto con el fondo transparente. Los bordes quedan suaves (pelo, telas): el
modelo da una máscara de 0 a 1, no un corte duro. Imprime un JSON con el tamaño y qué parte de la foto quedó.
"""
import json
import os
import sys

import cv2
import numpy as np
import onnxruntime as ort

LADO = 1024  # lo que espera el modelo
MEDIA = np.array([0.485, 0.456, 0.406], dtype=np.float32)
DESVIO = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def leer(foto):
    """La foto en BGR o BGRA de 8 bits (también PNG de 16 bits o en grises)."""
    img = cv2.imread(foto, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise SystemExit(f"No pude leer la foto {foto}")
    if img.dtype != np.uint8:
        img = (img / 257).astype(np.uint8) if img.dtype == np.uint16 else np.clip(img, 0, 255).astype(np.uint8)
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    return img


def main():
    modelo, foto, salida = sys.argv[1:4]
    img = leer(foto)
    bgr = img[:, :, :3]
    h, w = bgr.shape[:2]
    x = cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), (LADO, LADO), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
    x = ((x - MEDIA) / DESVIO).transpose(2, 0, 1)[None]
    opciones = ort.SessionOptions()
    # Deja dos núcleos libres: la PC sigue respondiendo mientras tanto.
    opciones.intra_op_num_threads = max(1, (os.cpu_count() or 4) - 2)
    # Sin la reserva de memoria de onnxruntime: el pico baja casi 1 GB (de 7,6 a 6,8 con una foto) y no tarda más.
    opciones.enable_cpu_mem_arena = False
    sesion = ort.InferenceSession(modelo, opciones, providers=["CPUExecutionProvider"])
    logits = sesion.run(None, {sesion.get_inputs()[0].name: x})[0].squeeze().astype(np.float32)
    mascara = 1 / (1 + np.exp(-logits))
    mascara = cv2.resize(mascara, (w, h), interpolation=cv2.INTER_LINEAR)
    alfa = np.clip(mascara * 255 + 0.5, 0, 255).astype(np.uint8)
    # Si la foto ya traía transparencia, lo que era transparente sigue siéndolo.
    if img.shape[2] == 4:
        alfa = np.minimum(alfa, img[:, :, 3])
    bgra = np.dstack([bgr, alfa])
    # Lo del todo transparente va en blanco: así la miniatura (que no tiene transparencia) no muestra el fondo viejo.
    bgra[alfa == 0, :3] = 255
    if not cv2.imwrite(salida, bgra):
        raise SystemExit(f"No pude escribir {salida}")
    print(json.dumps({"ancho": w, "alto": h, "cubre": round(float((alfa > 127).mean()), 4)}))


if __name__ == "__main__":
    main()
