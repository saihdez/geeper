#!/usr/bin/env python3
"""Últimas publicaciones de un perfil público de Instagram, para «Mira qué le funciona a otros» (Anuncios).

Uso: <python de clips> -I py/espia_instagram.py   con JSON por stdin; responde JSON por stdout.
  {"usuario": "natgeo", "max": 50}
  -> {"ok": true, "publicaciones": [{"url", "fecha", "video", "vistas", "megusta", "comentarios", "texto"}]}
  -> {"ok": false, "error": "privado" | "no-existe" | "limite" | "otro", "detalle": "..."}

Sin iniciar sesión (instaloader, MIT): Instagram no da las vistas de los reels a quien no entró con una
cuenta, así que la medida es «me gusta». No baja nada: sólo lee los datos de cada publicación.
"""
import itertools
import json
import sys

import instaloader


def main():
    pedido = json.loads(sys.stdin.read() or "{}")
    usuario = str(pedido.get("usuario", "")).strip().lstrip("@")
    maximo = max(1, min(80, int(pedido.get("max", 50))))
    if not usuario:
        print(json.dumps({"ok": False, "error": "otro", "detalle": "falta el usuario"}))
        return
    L = instaloader.Instaloader(
        download_pictures=False, download_videos=False, download_video_thumbnails=False,
        download_geotags=False, download_comments=False, save_metadata=False, compress_json=False,
        quiet=True, max_connection_attempts=1,
    )
    try:
        perfil = instaloader.Profile.from_username(L.context, usuario)
        if perfil.is_private:
            print(json.dumps({"ok": False, "error": "privado", "detalle": usuario}))
            return
        out = []
        for p in itertools.islice(perfil.get_posts(), maximo):
            out.append({
                "url": f"https://www.instagram.com/{'reel' if p.is_video else 'p'}/{p.shortcode}/",
                "fecha": int(p.date_utc.timestamp()),
                "video": bool(p.is_video),
                "vistas": p.video_view_count if p.is_video else None,
                "megusta": p.likes,
                "comentarios": p.comments,
                "texto": (p.caption or "")[:600],
            })
        print(json.dumps({"ok": True, "publicaciones": out}, ensure_ascii=False))
    except instaloader.exceptions.ProfileNotExistsException as e:
        print(json.dumps({"ok": False, "error": "no-existe", "detalle": str(e)[:300]}))
    except (instaloader.exceptions.TooManyRequestsException, instaloader.exceptions.LoginRequiredException,
            instaloader.exceptions.ConnectionException) as e:
        print(json.dumps({"ok": False, "error": "limite", "detalle": str(e)[:300]}))
    except Exception as e:  # noqa: BLE001 — cualquier otro fallo se explica en palabras simples en TS
        print(json.dumps({"ok": False, "error": "otro", "detalle": f"{type(e).__name__}: {str(e)[:300]}"}))


if __name__ == "__main__":
    main()
