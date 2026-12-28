"""
Rehace `audio-libre/notas/`: las doce notas de piano de fieltro del cierre de un video, hechas con earshot
(github.com/Leonxlnx/earshot, MIT; lo que genera es libre). Sólo procesador; el mismo pedido da siempre lo mismo.

Uso: <python con earshot> -I py/notas_cierre.py
"""
import subprocess
import tempfile
from pathlib import Path

from earshot.make import make

SALIDA = Path(__file__).resolve().parent.parent / "audio-libre" / "notas"
# De fa#3 a fa4: el centro del piano, ni grave ni chillón.
NOTAS = ["F#3", "G3", "G#3", "A3", "A#3", "B3", "C4", "C#4", "D4", "D#4", "E4", "F4"]

for nota in NOTAS:
    with tempfile.TemporaryDirectory() as tmp:
        wav = str(Path(tmp) / "n.wav")
        r = make(sound="notify/single", voice="felt_piano", pitch=nota, out=wav, seed=0, lufs=-20, loop=False)
        destino = SALIDA / f"{nota[:-1].replace('#', 's').lower()}.ogg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-c:a", "libopus", "-b:a", "64k", "-map_metadata", "-1",
                        "-fflags", "+bitexact", "-flags:a", "+bitexact", str(destino)], check=True)
        print(destino.name, r["takes"][0]["lufs_max"], r["summary"].splitlines()[0][:100])
