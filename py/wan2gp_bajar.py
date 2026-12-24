"""
Baja los pesos de modelos de Wan2GP sin cargarlos ni usar la tarjeta de video (src/servicios/bajar-modelos.ts).

Uso (con el Python de Wan2GP y la carpeta de Wan2GP como directorio actual):
    python wan2gp_bajar.py <model_type> [<model_type> ...] [--lora <model_type>=<url> ...]

Corre la misma lógica de descarga que usa wgp.py al generar (load_models → download_models: modelo,
módulos, codificador de texto, VAE y LoRAs propias del modelo) y se detiene justo antes de cargar nada.
La tarjeta queda escondida (CUDA_VISIBLE_DEVICES vacío): sólo se simula su capacidad, que wgp.py lee al
importarse. Imprime una línea «BAJADO <modelo>» o «FALLO <modelo>: <motivo>» por modelo.
"""
import os
import sys

os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ.setdefault("GIT_PYTHON_REFRESH", "quiet")

import torch  # noqa: E402

# wgp.py y sus módulos leen datos de la tarjeta al importarse (no calculan nada con ella): se simulan los de
# una RTX 50 de 16 GB.
class _Props:
    name = "simulada"
    major, minor = 12, 0
    total_memory = 16 * 1024**3
    multi_processor_count = 84


torch.cuda.get_device_capability = lambda *a, **k: (12, 0)
torch.cuda.get_device_properties = lambda *a, **k: _Props()
torch.cuda.current_device = lambda: 0
torch.cuda.device_count = lambda: 1
torch.cuda.get_device_name = lambda *a, **k: _Props.name
torch.cuda.mem_get_info = lambda *a, **k: (_Props.total_memory, _Props.total_memory)

pedidos = [a for a in sys.argv[1:] if not a.startswith("--")]
loras = []
argv = sys.argv[1:]
for i, a in enumerate(argv):
    if a == "--lora" and i + 1 < len(argv):
        tipo, _, url = argv[i + 1].partition("=")
        loras.append((tipo, url))
        if argv[i + 1] in pedidos:
            pedidos.remove(argv[i + 1])

sys.argv = ["wgp.py"]
sys.path.insert(0, os.getcwd())
import wgp  # noqa: E402


class Bajado(Exception):
    pass


def parar(*_a, **_k):
    raise Bajado()


# load_models llama a check_download_cancelled justo después de bajar todo y antes de cargar.
wgp.check_download_cancelled = parar

fallos = 0
for tipo in pedidos:
    try:
        wgp.load_models(tipo)
        print(f"FALLO {tipo}: no se detuvo antes de cargar", flush=True)
        fallos += 1
    except Bajado:
        print(f"BAJADO {tipo}", flush=True)
    except Exception as e:  # sigue con los demás
        print(f"FALLO {tipo}: {str(e).splitlines()[0] if str(e) else type(e).__name__}", flush=True)
        fallos += 1

for tipo, url in loras:
    try:
        destino = wgp.get_lora_local_path(wgp.get_lora_dir(tipo), url)
        if not os.path.isfile(destino):
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            wgp.download_file(url, destino)
        print(f"BAJADO lora {os.path.basename(destino)}", flush=True)
    except Exception as e:
        print(f"FALLO lora {url}: {e}", flush=True)
        fallos += 1

sys.exit(1 if fallos else 0)
