"use client";
import { useEffect, useSyncExternalStore } from "react";
import { CLAVE_TEMA, leerTema, temaVisible, type Tema } from "@/lib/tema";

const AL_CAMBIAR = "geeper-tema";
const CLARO = "(prefers-color-scheme: light)";

function suscribir(avisar: () => void) {
  window.addEventListener(AL_CAMBIAR, avisar);
  window.addEventListener("storage", avisar);
  return () => { window.removeEventListener(AL_CAMBIAR, avisar); window.removeEventListener("storage", avisar); };
}
const elegido = (): Tema => {
  try { return leerTema(localStorage.getItem(CLAVE_TEMA)); } catch { return "oscuro"; }
};

/** Pone el modo en <html> (lo que lee tema-claro.css). */
function aplicar(t: Tema) {
  const html = document.documentElement;
  if (temaVisible(t, matchMedia(CLARO).matches) === "claro") html.dataset.tema = "claro";
  else delete html.dataset.tema;
}

export function elegirTema(t: Tema) {
  try { localStorage.setItem(CLAVE_TEMA, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  aplicar(t);
  window.dispatchEvent(new Event(AL_CAMBIAR));
}

/** El modo elegido y el que se ve; sigue los cambios del sistema en «automático» y de otras ventanas. */
export function useTema(): { tema: Tema; visible: "oscuro" | "claro"; elegir: (t: Tema) => void } {
  const tema = useSyncExternalStore(suscribir, elegido, () => "oscuro" as Tema);
  const visible = useSyncExternalStore(suscribir, () => (document.documentElement.dataset.tema === "claro" ? "claro" : "oscuro"), () => "oscuro" as const);
  useEffect(() => {
    aplicar(tema);
    if (tema !== "automatico") return;
    const m = matchMedia(CLARO);
    const cambio = () => { aplicar("automatico"); window.dispatchEvent(new Event(AL_CAMBIAR)); };
    m.addEventListener("change", cambio);
    return () => m.removeEventListener("change", cambio);
  }, [tema]);
  return { tema, visible, elegir: elegirTema };
}
