"use client";
import { useEffect, useRef, useState } from "react";

const ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * La vista previa de una invitación corre aislada (sandbox sin allow-same-origin) y ahí YouTube no carga.
 * La invitación avisa al cargar y al abrir el sobre (postMessage `{ geeperMusica, yt }`) y esta página toca la canción con
 * un reproductor oculto. Sólo se aceptan mensajes de los iframes de esta misma página.
 */
export function MusicaVistaPrevia() {
  const [id, setId] = useState<string | null>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const actual = useRef<string | null>(null);
  const listo = useRef(false);
  const pendiente = useRef<string | null>(null);

  function alCargar() {
    listo.current = true;
    const f = pendiente.current;
    pendiente.current = null;
    if (f) marco.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: f, args: [] }), "*");
  }

  useEffect(() => {
    function alRecibir(e: MessageEvent) {
      const d = e.data as { geeperMusica?: unknown; yt?: unknown } | null;
      if (!d || (d.geeperMusica !== "cargar" && d.geeperMusica !== "play" && d.geeperMusica !== "pause") || typeof d.yt !== "string" || !ID.test(d.yt)) return;
      if (!Array.from(document.querySelectorAll("iframe")).some((f) => f.contentWindow === e.source)) return;
      // «cargar» llega al abrir la vista previa: el reproductor queda listo para sonar al tocar el sobre.
      if (actual.current !== d.yt) {
        actual.current = d.yt;
        setId(d.yt);
        listo.current = false;
        pendiente.current = d.geeperMusica === "play" ? "playVideo" : null;
        return;
      }
      if (d.geeperMusica === "cargar") return;
      const func = d.geeperMusica === "play" ? "playVideo" : "pauseVideo";
      if (!listo.current) {
        pendiente.current = func;
        return;
      }
      marco.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "*");
    }
    addEventListener("message", alRecibir);
    return () => removeEventListener("message", alRecibir);
  }, []);

  if (!id) return null;
  return (
    <iframe
      ref={marco}
      key={id}
      title="Música de la vista previa"
      aria-hidden
      tabIndex={-1}
      onLoad={() => setTimeout(alCargar, 800)}
      src={`https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&controls=0&loop=1&playlist=${id}&playsinline=1&rel=0`}
      allow="autoplay; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
      className="pointer-events-none fixed bottom-0 left-0 h-px w-px border-0 opacity-0"
    />
  );
}
