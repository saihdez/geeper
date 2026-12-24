"""Voz rápida en español de Latinoamérica con Kokoro (procesador). El pedido llega en JSON por la entrada:
{modelo, voces, voz, velocidad, texto, salida}. `hyperframes tts` sólo ofrece «es», que pronuncia como en España."""
import json
import re
import sys

import numpy as np
import soundfile as sf

PAUSA_FRASE = 0.32
PAUSA_PARRAFO = 0.6
MAX_LETRAS = 300


def frases(parrafo: str) -> list[str]:
    """Una por una, para que respiren. Tras una palabra corta con punto («Sra.», «Av.») no se corta."""
    partes = re.split(r"(?:(?<=[!?…])|(?<=\w{5}\.))\s+(?=[A-ZÁÉÍÓÚÑ¿¡\d«\"])", parrafo)
    out = []
    for p in partes:
        # Kokoro falla si un trozo pasa de 510 sonidos: los muy largos se parten en una coma o un espacio.
        while len(p) > MAX_LETRAS:
            corte = max(p.rfind(", ", 80, MAX_LETRAS), p.rfind("; ", 80, MAX_LETRAS)) + 1
            corte = corte or p.rfind(" ", 0, MAX_LETRAS)
            corte = corte if corte > 0 else MAX_LETRAS
            out.append(p[:corte].strip())
            p = p[corte:].strip()
        out.append(p)
    return [p for p in out if re.search(r"\w", p)]


def main() -> None:
    p = json.load(sys.stdin)
    from kokoro_onnx import Kokoro

    kokoro = Kokoro(p["modelo"], p["voces"])
    audio, hz = [], 24000
    for parrafo in re.split(r"\n+", p["texto"].strip()):
        dichas = frases(parrafo.strip())
        for i, frase in enumerate(dichas):
            muestras, hz = kokoro.create(frase, voice=p["voz"], speed=p["velocidad"], lang="es-419")
            pausa = PAUSA_PARRAFO if i == len(dichas) - 1 else PAUSA_FRASE
            audio += [muestras, np.zeros(int(hz * pausa), dtype=np.float32)]
    if not audio:
        raise SystemExit("El texto no tiene nada que decir.")
    sf.write(p["salida"], np.concatenate(audio[:-1]), hz)


if __name__ == "__main__":
    main()
