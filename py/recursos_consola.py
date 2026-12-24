"""
Texturas y sonidos de un juego de PS2 propio («Juegos» → «Tus juegos de consola», src/lib/consola.ts).

Usa las herramientas de console-skill copiadas en py/consola/ (MIT): iso.py abre la imagen del disco,
tim2.py pasa texturas TIM2 a PNG y de vuelta, vag.py pasa audio VAG a WAV y de vuelta. Todo en un solo
proceso (un disco tiene miles de archivos) y sólo con la biblioteca estándar.

Recibe un JSON por la entrada estándar con «op»:
  abrir      {imagen, dir}        saca el disco a dir/disco y busca texturas y sonidos (también dentro de
                                  archivos empaquetados); escribe dir/indice.json. Avance en líneas «@@ {json}».
  poner      {dir, id, nuevo}     pone tu PNG o WAV (ya del tamaño o largo justo) en lugar de la pieza id.
  quitar     {dir, id}            vuelve la pieza id a la original.
  empaquetar {dir, salida}        .zip con los archivos cambiados (mod/), con la misma estructura del disco.

El disco extraído (dir/disco) no se modifica nunca: los cambios van en copias dentro de dir/mod.
"""
import contextlib
import hashlib
import io
import json
import os
import shutil
import sys
import zipfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "consola"))

import iso  # noqa: E402
import tim2  # noqa: E402
import vag  # noqa: E402

MAX_PIEZAS = 50000
# Lo que no son datos del juego: el arranque, el programa y los módulos del sistema.
NO_MIRAR = {".IRX", ".ELF", ".CNF"}


class Error(Exception):
    pass


def avisar(**datos):
    print("@@ " + json.dumps(datos, ensure_ascii=False), flush=True)


def herramienta(mod, argv):
    """Corre main(argv) de una herramienta y devuelve (código, lo que imprimió)."""
    salida = io.StringIO()
    with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(salida):
        try:
            codigo = mod.main(argv)
        except SystemExit as e:
            codigo = e.code if isinstance(e.code, int) else 2
    return codigo or 0, salida.getvalue()


def leer_json(texto):
    i = min([p for p in (texto.find("{"), texto.find("[")) if p >= 0], default=-1)
    if i < 0:
        raise Error(texto.strip()[-300:] or "sin respuesta")
    return json.loads(texto[i:])


def escribir_json(ruta, datos):
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(datos, fh, ensure_ascii=False)
    os.replace(tmp, ruta)


def leer_trozo(ruta, offset, n):
    with open(ruta, "rb") as fh:
        fh.seek(offset)
        return fh.read(n)


def relativa(base, ruta):
    return os.path.relpath(ruta, base).replace(os.sep, "/")


def dentro(base, rel):
    """Ruta absoluta de rel dentro de base; rechaza «..» y rutas absolutas."""
    abs_ = os.path.realpath(os.path.join(base, rel))
    if os.path.commonpath([abs_, os.path.realpath(base)]) != os.path.realpath(base):
        raise Error("ruta fuera de la carpeta del juego")
    return abs_


# ---------------------------------------------------------------- abrir


def abrir(imagen, dir_):
    disco = os.path.join(dir_, "disco")
    piezas = os.path.join(dir_, "piezas")
    vista = os.path.join(dir_, "vista")
    for d in (disco, piezas, vista):
        os.makedirs(d, exist_ok=True)

    avisar(etapa="Leyendo el disco", progreso=0.01)
    codigo, texto = herramienta(iso, ["info", imagen, "--json"])
    if codigo == 2:
        raise Error("no parece la imagen de un disco (ISO o BIN): " + texto.strip()[-200:])
    info = leer_json(texto)
    serial = None
    codigo, texto = herramienta(iso, ["boot", imagen, "--json"])
    if codigo == 0:
        serial = leer_json(texto).get("serial")

    avisar(etapa="Copiando los archivos del disco", progreso=0.03)
    codigo, texto = herramienta(iso, ["extract", imagen, "--out", disco, "--json"])
    if codigo == 2:
        raise Error("no pude copiar los archivos del disco: " + texto.strip()[-200:])
    arranque = leer_json(texto).get("boot_elf")

    archivos = []
    for raiz, _, nombres in os.walk(disco):
        for n in nombres:
            ruta = os.path.join(raiz, n)
            ext = os.path.splitext(n)[1].upper()
            if ext in NO_MIRAR or os.path.getsize(ruta) < 64:
                continue
            if arranque and os.path.realpath(ruta) == os.path.realpath(arranque):
                continue  # el programa del juego (SLUS_203.12)
            archivos.append(ruta)
    archivos.sort()
    total = sum(os.path.getsize(a) for a in archivos) or 1

    texturas, sonidos = {}, {}  # huella → pieza
    omitidas = 0
    hecho = 0
    for ruta in archivos:
        rel = relativa(disco, ruta)
        tam = os.path.getsize(ruta)
        avisar(etapa="Buscando texturas y sonidos", progreso=0.05 + 0.9 * hecho / total, archivo=rel)
        hecho += tam
        if len(texturas) + len(sonidos) >= MAX_PIEZAS:
            break
        # Rangos ya tomados en este archivo: una pieza que se superpone con otra (un falso positivo dentro
        # de una textura) se descarta, si no volver una a la original pisaría el cambio de la otra.
        tomados = []
        try:
            encontradas = tim2.find_blobs(ruta)
        except Exception:  # un archivo raro no frena el resto
            encontradas = []
        for off, n, _hdr, pics in encontradas:
            if solapa(tomados, off, n):
                omitidas += 1
                continue
            tomados.append((off, off + n))
            try:
                datos = leer_trozo(ruta, off, n)
                huella = hashlib.sha1(datos).hexdigest()
                if huella in texturas:
                    texturas[huella]["lugares"].append({"archivo": rel, "offset": off})
                    continue
                pid = "t%d" % (len(texturas) + 1)
                blob = os.path.join(piezas, pid + ".tm2")
                with open(blob, "wb") as fh:
                    fh.write(datos)
                codigo, _ = herramienta(tim2, ["topng", blob, "--out", vista, "--rgba"])
                png = primera_png(vista, pid)
                if codigo == 2 or not png:
                    os.remove(blob)
                    omitidas += 1
                    continue
                p = pics[0]
                texturas[huella] = {
                    "id": pid, "ancho": p.width, "alto": p.height, "formato": tim2.TYPES[p.image_type][0],
                    "imagenes": len(pics), "bytes": n, "vista": "vista/" + os.path.basename(png),
                    "lugares": [{"archivo": rel, "offset": off}],
                }
            except Exception:
                omitidas += 1
        try:
            codigo, texto = herramienta(vag, ["scan", ruta, "--json"])
            hits = leer_json(texto) if codigo == 0 else []
        except Exception:
            hits = []
        for h in hits:
            try:
                if not h.get("valid"):
                    continue
                off = int(h["offset"])
                n = 48 + int(h["bytes"])
                if solapa(tomados, off, n):
                    omitidas += 1
                    continue
                tomados.append((off, off + n))
                datos = leer_trozo(ruta, off, n)
                huella = hashlib.sha1(datos).hexdigest()
                if huella in sonidos:
                    sonidos[huella]["lugares"].append({"archivo": rel, "offset": off})
                    continue
                pid = "s%d" % (len(sonidos) + 1)
                blob = os.path.join(piezas, pid + ".vag")
                with open(blob, "wb") as fh:
                    fh.write(datos)
                wav = os.path.join(vista, pid + ".wav")
                codigo, _ = herramienta(vag, ["towav", blob, "--out", wav])
                if codigo == 2 or not os.path.isfile(wav):
                    os.remove(blob)
                    omitidas += 1
                    continue
                sonidos[huella] = {
                    "id": pid, "segundos": float(h.get("seconds") or 0), "frecuencia": int(h.get("rate") or 0),
                    "nombre": h.get("name") or "", "bytes": n, "vista": "vista/" + pid + ".wav",
                    "lugares": [{"archivo": rel, "offset": off}],
                }
            except Exception:
                omitidas += 1

    indice = {
        "volumen": info.get("volume_id") or "",
        "serial": serial,
        "completo": bool(info.get("complete", True)),
        "archivos": len(archivos),
        "texturas": list(texturas.values()),
        "sonidos": list(sonidos.values()),
        "omitidas": omitidas,
        "limite": len(texturas) + len(sonidos) >= MAX_PIEZAS,
    }
    escribir_json(os.path.join(dir_, "indice.json"), indice)
    avisar(etapa="Listo", progreso=1)
    return {"texturas": len(texturas), "sonidos": len(sonidos), "omitidas": omitidas, "serial": serial,
            "volumen": indice["volumen"], "completo": indice["completo"]}


def solapa(tomados, off, n):
    return any(off < fin and ini < off + n for ini, fin in tomados)


def primera_png(vista, pid):
    for nombre in (pid + ".png", pid + "_0.png"):
        if os.path.isfile(os.path.join(vista, nombre)):
            return os.path.join(vista, nombre)
    otras = sorted(n for n in os.listdir(vista) if n.startswith(pid + "_") and n.endswith(".png"))
    return os.path.join(vista, otras[0]) if otras else None


# ---------------------------------------------------------------- poner y quitar


def pieza(dir_, id_):
    with open(os.path.join(dir_, "indice.json"), encoding="utf-8") as fh:
        indice = json.load(fh)
    for tipo in ("texturas", "sonidos"):
        for p in indice[tipo]:
            if p["id"] == id_:
                return tipo, p
    raise Error("no existe la pieza " + id_)


def escribir_en_mod(dir_, lugar, datos):
    """Copia el archivo del disco a mod/ (la primera vez) y escribe datos en su lugar."""
    original = dentro(os.path.join(dir_, "disco"), lugar["archivo"])
    copia = dentro(os.path.join(dir_, "mod"), lugar["archivo"])
    if not os.path.isfile(copia):
        os.makedirs(os.path.dirname(copia), exist_ok=True)
        shutil.copyfile(original, copia + ".tmp")
        os.replace(copia + ".tmp", copia)
    with open(copia, "r+b") as fh:
        fh.seek(lugar["offset"])
        fh.write(datos)
    return original, copia


def igual(a, b):
    if os.path.getsize(a) != os.path.getsize(b):
        return False
    with open(a, "rb") as fa, open(b, "rb") as fb:
        while True:
            x, y = fa.read(1 << 20), fb.read(1 << 20)
            if x != y:
                return False
            if not x:
                return True


def poner(dir_, id_, nuevo):
    tipo, p = pieza(dir_, id_)
    ext = ".tm2" if tipo == "texturas" else ".vag"
    blob = os.path.join(dir_, "piezas", id_ + ext)
    cambios = os.path.join(dir_, "cambios")
    os.makedirs(cambios, exist_ok=True)
    salida = os.path.join(cambios, id_ + ext)
    if tipo == "texturas":
        codigo, texto = herramienta(tim2, ["frompng", blob, nuevo, "--out", salida, "--quantize", "--force"])
    else:
        if os.path.exists(salida):
            os.remove(salida)
        codigo, texto = herramienta(vag, ["fromwav", nuevo, "--like", blob, "--out", salida])
    if codigo != 0 or not os.path.isfile(salida):
        raise Error(texto.strip()[-300:] or "no se pudo convertir")
    with open(salida, "rb") as fh:
        datos = fh.read()
    largo = p["bytes"]
    if len(datos) > largo:
        raise Error("queda más grande que la original")
    datos += b"\0" * (largo - len(datos))  # un sonido más corto deja el resto de su lugar en silencio
    for lugar in p["lugares"]:
        escribir_en_mod(dir_, lugar, datos)
    # La vista de lo que quedó de verdad en el juego (con la paleta reducida o el audio recodificado).
    if tipo == "texturas":
        for n in os.listdir(cambios):
            if n.startswith(id_ + "_") or n == id_ + ".png":
                os.remove(os.path.join(cambios, n))
        herramienta(tim2, ["topng", salida, "--out", cambios, "--rgba"])
        vista = primera_png(cambios, id_)
    else:
        vista = os.path.join(cambios, id_ + ".wav")
        herramienta(vag, ["towav", salida, "--out", vista])
    return {"id": id_, "vista": relativa(dir_, vista) if vista and os.path.isfile(vista) else None}


def quitar(dir_, id_):
    tipo, p = pieza(dir_, id_)
    ext = ".tm2" if tipo == "texturas" else ".vag"
    with open(os.path.join(dir_, "piezas", id_ + ext), "rb") as fh:
        datos = fh.read()
    for lugar in p["lugares"]:
        copia = dentro(os.path.join(dir_, "mod"), lugar["archivo"])
        if not os.path.isfile(copia):
            continue
        original, copia = escribir_en_mod(dir_, lugar, datos)
        if igual(original, copia):
            os.remove(copia)
    cambios = os.path.join(dir_, "cambios")
    if os.path.isdir(cambios):
        for n in os.listdir(cambios):
            if os.path.splitext(n)[0] == id_ or n.startswith(id_ + "_"):
                os.remove(os.path.join(cambios, n))
    # Carpetas vacías que quedaron en mod/.
    mod = os.path.join(dir_, "mod")
    for raiz, dirs, nombres in os.walk(mod, topdown=False):
        if raiz != mod and not dirs and not nombres:
            os.rmdir(raiz)
    return {"id": id_}


LEEME = """Tus cambios a {nombre}

Estos son sólo los archivos del disco que cambiaste en Geeper, con la misma estructura de carpetas.
Para jugar con ellos, cópialos encima de una copia de los archivos de tu disco (la que usa tu port de
PS2Recomp, o la que vuelvas a armar como imagen). No traen nada más del juego.
"""


def empaquetar(dir_, salida, nombre):
    mod = os.path.join(dir_, "mod")
    n = 0
    tmp = salida + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("LEEME.txt", LEEME.format(nombre=nombre or "tu juego"))
        for raiz, _, nombres in os.walk(mod):
            for x in sorted(nombres):
                ruta = os.path.join(raiz, x)
                z.write(ruta, relativa(mod, ruta))
                n += 1
    os.replace(tmp, salida)
    return {"archivos": n}


def main():
    pedido = json.loads(sys.stdin.read() or "{}")
    op = pedido.get("op")
    try:
        if op == "abrir":
            r = abrir(pedido["imagen"], pedido["dir"])
        elif op == "poner":
            r = poner(pedido["dir"], pedido["id"], pedido["nuevo"])
        elif op == "quitar":
            r = quitar(pedido["dir"], pedido["id"])
        elif op == "empaquetar":
            r = empaquetar(pedido["dir"], pedido["salida"], pedido.get("nombre", ""))
        else:
            raise Error("op desconocida: %r" % op)
    except (Error, KeyError, OSError, ValueError) as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False))
        return 1
    print(json.dumps({"ok": True, **r}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
