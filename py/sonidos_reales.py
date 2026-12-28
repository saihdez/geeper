"""
Rehace `audio-libre/reales/` y `audio-libre/reales.json` desde la lista escrita a mano `audio-libre/reales.tsv`,
con earshot (github.com/Leonxlnx/earshot, MIT): vuelve a crear por código sonidos aprendidos de grabaciones de
dominio público. Sólo procesador; el mismo pedido da siempre el mismo sonido. Geeper no necesita earshot para usarlos.

Uso: <python con earshot> -I py/sonidos_reales.py [id…]   (sin ids, todos; con ids, sólo comprueba esos en /tmp)
"""
import hashlib
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from importlib.metadata import version
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent / "audio-libre"
SEGUNDOS_FONDO = 12
# Lo que una persona hace varias veces seguidas: un solo paso o una sola tecla no dicen nada.
VECES = {"step": 4, "coins": 3}


def leer_lista():
    for linea in (RAIZ / "reales.tsv").read_text("utf8").splitlines():
        if linea and not linea.startswith("#"):
            campos = linea.split("\t")
            yield (campos + [""])[:6]


def crear(fila, salida):
    import numpy as np
    from earshot.make import make
    import soundfile as sf

    diseno, grupo, nombre, en, palabras, oye = fila
    ident = "r-" + diseno.replace("/", "-").replace("_", "-")
    fondo = grupo == "fondo"
    extra = {"loop": True, "dur": SEGUNDOS_FONDO} if fondo else {"loop": False}
    veces = VECES.get(diseno.split("/")[0])
    if veces:
        extra["events"] = veces
    destino = Path(salida) / f"{ident}.ogg"
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "s.wav"
        r = make(sound=diseno, out=str(wav), seed=0, **extra)
        y, sr = sf.read(wav, always_2d=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus", "-b:a", "80k",
                        "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", str(destino)], check=True)
    # El momento más fuerte (ventanas de 10 ms): es lo que tiene que caer en el corte.
    v = sr // 100
    e = (y[: len(y) // v * v] ** 2).sum(axis=1).reshape(-1, v).sum(axis=1)
    meta = r["takes"][0]
    return {
        "id": ident, "diseno": diseno, "grupo": grupo, "nombre": nombre, "en": en,
        "palabras": palabras.split(), "oye": [p.strip() for p in oye.split(",") if p.strip()],
        "ms": round(len(y) / sr * 1000), "picoMs": int(np.argmax(e)) * 10, "lufs": round(meta["lufs_max"], 1),
        "sha256": hashlib.sha256(destino.read_bytes()).hexdigest(), "archivo": f"reales/{destino.name}",
    }, r["summary"].splitlines()[0]


def main():
    filas = [f for f in leer_lista() if len(sys.argv) < 2 or f[0] in sys.argv[1:]]
    prueba = len(sys.argv) > 1
    salida = tempfile.mkdtemp() if prueba else str(RAIZ / "reales")
    Path(salida).mkdir(exist_ok=True)
    with ProcessPoolExecutor(8) as grupo:
        hechos = list(grupo.map(crear, filas, [salida] * len(filas)))
    for _, resumen in hechos:
        if prueba or "clean" not in resumen:
            print(resumen)
    if prueba:
        return
    sonidos = [h[0] for h in hechos]
    quedan = {Path(s["archivo"]).name for s in sonidos}
    for f in Path(salida).glob("r-*.ogg"):
        if f.name not in quedan:
            f.unlink()
    # Quién grabó cada sonido: es dominio público y no hace falta decirlo, pero queda anotado.
    import re
    import earshot
    usados = {s["diseno"] for s in sonidos}
    creditos = [l for f in ("resyn", "textures") for l in (Path(earshot.__file__).parent / "data" / f / "CREDITS.md").read_text("utf8").splitlines()
                if (m := re.match(r"- `([^`]+)`", l)) and m[1] in usados]
    (RAIZ / "reales" / "CREDITOS.md").write_text(
        "# De qué grabaciones salen\n\nTodas de dominio público (CC0): no hace falta dar crédito.\n\n" + "\n".join(creditos) + "\n", "utf8")
    datos = {"origen": {"repo": "Leonxlnx/earshot", "version": version("earshot")}, "sonidos": sonidos}
    (RAIZ / "reales.json").write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", "utf8")
    print(f"{len(sonidos)} sonidos en {salida}")


if __name__ == "__main__":
    main()
