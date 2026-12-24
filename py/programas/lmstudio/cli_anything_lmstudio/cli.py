"""cli-anything-lmstudio: maneja LM Studio con su comando `lms` (modelos, servidor y preguntas).

Busca `lms` en LMS_PATH, en ~/.lmstudio/bin, en el PATH y, desde WSL, en el LM Studio de Windows.
Con --json cada orden escribe un único objeto JSON en la salida estándar.
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import subprocess
import sys

import click

ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def buscar_lms() -> str | None:
    propio = os.environ.get("LMS_PATH")
    if propio and os.path.isfile(propio):
        return propio
    nombre = "lms.exe" if os.name == "nt" else "lms"
    casa = os.path.join(os.path.expanduser("~"), ".lmstudio", "bin", nombre)
    if os.path.isfile(casa):
        return casa
    en_path = shutil.which("lms")
    if en_path:
        return en_path
    # WSL: LM Studio vive en Windows y su lms.exe se puede llamar desde Linux.
    for ruta in sorted(glob.glob("/mnt/c/Users/*/.lmstudio/bin/lms.exe")):
        return ruta
    return None


def correr(args: list[str], timeout: int = 600) -> tuple[int, str, str]:
    lms = buscar_lms()
    if not lms:
        raise click.ClickException(
            "No encontré LM Studio en esta computadora. Instálalo desde https://lmstudio.ai y ábrelo una vez."
        )
    try:
        r = subprocess.run(
            [lms, *args], capture_output=True, timeout=timeout, stdin=subprocess.DEVNULL,
        )
    except subprocess.TimeoutExpired:
        raise click.ClickException(f"LM Studio no respondió en {timeout} s (lms {' '.join(args[:2])}).")
    salida = ANSI.sub("", r.stdout.decode("utf-8", "replace")).strip()
    errores = ANSI.sub("", r.stderr.decode("utf-8", "replace")).strip()
    return r.returncode, salida, errores


def json_de(texto: str):
    """El JSON que escribe lms (a veces precedido de líneas como «Starting local model service...»)."""
    for i, c in enumerate(texto):
        if c in "[{":
            try:
                return json.loads(texto[i:])
            except json.JSONDecodeError:
                continue
    return None


def emitir(ctx: click.Context, datos: dict, texto: str) -> None:
    if ctx.obj["json"]:
        click.echo(json.dumps(datos, ensure_ascii=False))
    else:
        click.echo(texto)


def exigir(codigo: int, salida: str, errores: str, que: str) -> None:
    if codigo != 0:
        detalle = (errores or salida).splitlines()[-6:]
        raise click.ClickException(f"{que} (código {codigo}).\n" + "\n".join(detalle))


def gb(n) -> str:
    return f"{n / 1e9:.1f} GB" if isinstance(n, (int, float)) else "?"


@click.group()
@click.option("--json", "como_json", is_flag=True, help="Emit JSON (one object per command).")
@click.pass_context
def cli(ctx: click.Context, como_json: bool) -> None:
    """LM Studio for agents: list, load, unload and download local models, run the server, ask a model."""
    ctx.obj = {"json": como_json}


@cli.command()
@click.pass_context
def status(ctx: click.Context) -> None:
    """Show whether the LM Studio server is on and which models are loaded."""
    codigo, salida, errores = correr(["server", "status", "--json"], timeout=60)
    servidor = json_de(salida) if codigo == 0 else None
    _, ps, _ = correr(["ps", "--json"], timeout=60)
    cargados = json_de(ps) or []
    emitir(
        ctx,
        {"ok": True, "server": servidor, "loaded": cargados},
        f"Servidor: {'encendido' if servidor and servidor.get('running') else 'apagado'}\n"
        + (f"Cargados: {', '.join(m.get('identifier') or m.get('modelKey', '?') for m in cargados)}" if cargados else "Ningún modelo cargado."),
    )


@cli.command()
@click.option("--llm", "solo_llm", is_flag=True, help="Only text models (LLMs).")
@click.option("--embedding", "solo_embedding", is_flag=True, help="Only embedding models.")
@click.pass_context
def models(ctx: click.Context, solo_llm: bool, solo_embedding: bool) -> None:
    """List the models downloaded to this computer (model key, size, quantization, context)."""
    args = ["ls", "--json"] + (["--llm"] if solo_llm else []) + (["--embedding"] if solo_embedding else [])
    codigo, salida, errores = correr(args, timeout=120)
    exigir(codigo, salida, errores, "No pude listar los modelos")
    lista = [
        {
            "model": m.get("modelKey"),
            "name": m.get("displayName"),
            "type": m.get("type"),
            "size": gb(m.get("sizeBytes")),
            "quantization": (m.get("quantization") or {}).get("name"),
            "max_context": m.get("maxContextLength"),
            "vision": m.get("vision"),
        }
        for m in (json_de(salida) or [])
    ]
    emitir(ctx, {"ok": True, "models": lista}, "\n".join(f"{m['model']}  ({m['size']})" for m in lista) or "No hay modelos.")


@cli.command()
@click.pass_context
def loaded(ctx: click.Context) -> None:
    """List the models loaded in memory right now."""
    codigo, salida, errores = correr(["ps", "--json"], timeout=60)
    exigir(codigo, salida, errores, "No pude ver los modelos cargados")
    lista = json_de(salida) or []
    emitir(ctx, {"ok": True, "loaded": lista}, "\n".join(m.get("identifier") or m.get("modelKey", "?") for m in lista) or "Ningún modelo cargado.")


@cli.command()
@click.argument("model")
@click.option("--context-length", "-c", type=click.IntRange(256, 1_048_576), help="Context length in tokens.")
@click.option("--gpu", help='GPU offload: "off", "max" or a number between 0 and 1.')
@click.option("--ttl", type=click.IntRange(1, 7 * 24 * 3600), help="Unload after this many idle seconds.")
@click.option("--identifier", help="Name to give the loaded model in the API.")
@click.option("--estimate-only", is_flag=True, help="Only estimate the memory it needs; do not load.")
@click.pass_context
def load(ctx, model, context_length, gpu, ttl, identifier, estimate_only) -> None:
    """Load a downloaded model (MODEL is its model key, see `models`)."""
    if gpu is not None and not re.fullmatch(r"off|max|0(\.\d+)?|1(\.0+)?", gpu):
        raise click.BadParameter('usa "off", "max" o un número entre 0 y 1', param_hint="--gpu")
    args = ["load", model, "-y"]
    if context_length:
        args += ["--context-length", str(context_length)]
    if gpu is not None:
        args += ["--gpu", gpu]
    if ttl:
        args += ["--ttl", str(ttl)]
    if identifier:
        args += ["--identifier", identifier]
    if estimate_only:
        args.append("--estimate-only")
    codigo, salida, errores = correr(args, timeout=900)
    exigir(codigo, salida, errores, f"No pude cargar {model}")
    emitir(ctx, {"ok": True, "model": model, "estimate_only": estimate_only, "output": salida}, salida or f"{model} cargado.")


@cli.command()
@click.argument("identifier", required=False)
@click.option("--all", "todos", is_flag=True, help="Unload every loaded model.")
@click.pass_context
def unload(ctx, identifier, todos) -> None:
    """Unload a model from memory (or all of them with --all)."""
    if not identifier and not todos:
        raise click.UsageError("Di qué modelo sacar de la memoria, o usa --all.")
    codigo, salida, errores = correr(["unload", "--all"] if todos else ["unload", identifier], timeout=120)
    exigir(codigo, salida, errores, "No pude sacar el modelo de la memoria")
    emitir(ctx, {"ok": True, "unloaded": "all" if todos else identifier, "output": salida}, salida or "Listo.")


@cli.command()
@click.argument("accion", type=click.Choice(["start", "stop"]))
@click.option("--port", type=click.IntRange(1024, 65535), help="Port for the server (start only).")
@click.pass_context
def server(ctx, accion, port) -> None:
    """Start or stop LM Studio's local server (the API other apps use)."""
    args = ["server", accion] + (["--port", str(port)] if port and accion == "start" else [])
    codigo, salida, errores = correr(args, timeout=120)
    exigir(codigo, salida, errores, f"No pude {'encender' if accion == 'start' else 'apagar'} el servidor")
    emitir(ctx, {"ok": True, "server": accion, "output": salida}, salida or "Listo.")


@cli.command()
@click.argument("model")
@click.argument("prompt")
@click.option("--system", "sistema", help="System prompt.")
@click.option("--ttl", type=click.IntRange(1, 24 * 3600), default=600, show_default=True, help="Keep the model loaded this many seconds after answering.")
@click.pass_context
def ask(ctx, model, prompt, sistema, ttl) -> None:
    """Ask a model one question and print its answer (loads it if needed)."""
    args = ["chat", model, "-p", prompt, "-y", "--ttl", str(ttl)] + (["-s", sistema] if sistema else [])
    codigo, salida, errores = correr(args, timeout=1800)
    exigir(codigo, salida, errores, f"{model} no pudo responder")
    emitir(ctx, {"ok": True, "model": model, "answer": salida}, salida)


@cli.command()
@click.argument("name")
@click.option("--gguf", is_flag=True, help="Only GGUF downloads.")
@click.pass_context
def download(ctx, name, gguf) -> None:
    """Download a model (owner/model, or owner/model@quantization like qwen/qwen3.5-9b@q8_0)."""
    codigo, salida, errores = correr(["get", name, "-y"] + (["--gguf"] if gguf else []), timeout=6 * 3600)
    exigir(codigo, salida, errores, f"No pude bajar {name}")
    emitir(ctx, {"ok": True, "downloaded": name, "output": salida[-2000:]}, salida[-2000:] or "Listo.")


def main() -> None:
    cli(prog_name="cli-anything-lmstudio")


if __name__ == "__main__":
    sys.exit(main())
