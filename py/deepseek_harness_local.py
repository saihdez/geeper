"""One isolated DeepSeek Harness session against Geeper's local model."""
import json
import os
import sys
from importlib.metadata import version
from pathlib import Path


def main():
    # No ambient credentials, proxies, user plugins or persistent session directory.
    root = Path.cwd()
    keep = {k: os.environ[k] for k in ("PATH", "SystemRoot", "WINDIR", "LANG") if k in os.environ}
    os.environ.clear()
    os.environ.update(keep, HOME=str(root), USERPROFILE=str(root), TMPDIR=str(root),
                      TEMP=str(root), TMP=str(root), XDG_CONFIG_HOME=str(root / "config"),
                      XDG_CACHE_HOME=str(root / "cache"), XDG_DATA_HOME=str(root / "data"))
    for package in ("deepseek-harness-sdk", "deepseek-harness-runtime-bin"):
        if version(package) != "0.3.0rc2":
            raise RuntimeError("Unsupported DSH version")

    from deepseek_harness import DeepSeekHarness
    if sys.argv[1:] == ["--check"]:
        from deepseek_harness_runtime import resolve_bundled_launch_args
        resolve_bundled_launch_args()
        print("ok")
        return
    request = json.load(sys.stdin)
    port = int(request["puerto"])
    if not 0 < port < 65536:
        raise ValueError("Invalid port")
    context = int(request["contexto"])
    patch = root / "texto.yml"
    disabled = ("persistent-bash", "persistent-pwsh", "tool-fs", "session-title",
                "llm-retry", "working-directory-context")
    patch.write_text("".join(f"- id: {name}\n  disabled: true\n" for name in disabled), encoding="utf-8")
    with DeepSeekHarness(
        profile="sdk-minimal", cwd=str(root), runtime_cwd=str(root),
        dsh_home=str(root / "home"), patches=(str(patch),),
        api_key=request.get("clave") or "local", base_url=f"http://127.0.0.1:{port}/v1",
        env={"DSH_CONTEXT_WINDOW": str(context), "DSH_SYSTEM_PROMPT": request["sistema"]},
        max_tokens=min(8192, context // 2), initialize_timeout_seconds=10,
    ) as harness:
        # Never let a slash command in user content become a Harness command.
        result = harness.run("Geeper\n\n" + request["texto"])
        if result.finish_reason != "completed" or not result.final_response.strip():
            raise RuntimeError("Incomplete response")
        answer = result.final_response
        if request.get("revisar"):
            try:
                review = harness.run(
                    "Revisa el borrador anterior frente a la petición original. Corrige errores, "
                    "omite afirmaciones sin respaldo y devuelve solo la respuesta final en el idioma solicitado.",
                    session_id=result.session_id,
                )
                if review.finish_reason == "completed" and review.final_response.strip():
                    answer = review.final_response
            except Exception:
                pass  # Keep the completed draft if the optional review fails.
        print(json.dumps(answer, ensure_ascii=False))


if __name__ == "__main__":
    main()
