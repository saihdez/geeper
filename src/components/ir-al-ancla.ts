"use client";
import { useEffect, useRef } from "react";

/**
 * Para los enlaces de la Biblioteca («/avatares#avatar-…»): la lista llega después de la página, así que
 * el navegador no encuentra el ancla al abrirla. Cuando `listo`, baja hasta ese elemento y lo resalta
 * un momento. Una sola vez por visita.
 */
export function useIrAlAncla(listo: boolean) {
  const hecho = useRef(false);
  useEffect(() => {
    if (!listo || hecho.current) return;
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    hecho.current = true;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "center" });
    el.classList.add("ring-2", "ring-sky-400");
    window.setTimeout(() => el.classList.remove("ring-2", "ring-sky-400"), 2400);
  }, [listo]);
}
