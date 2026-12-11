"use client";
import { useSyncExternalStore } from "react";

const CLAVE = "geeper.modo";
const AVISO = "geeper-modo";

function suscribir(avisar: () => void) {
  window.addEventListener(AVISO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(AVISO, avisar);
    window.removeEventListener("storage", avisar);
  };
}
const leer = () => {
  try {
    return window.localStorage.getItem(CLAVE) === "avanzado";
  } catch {
    return false;
  }
};

/** «Modo avanzado»: muestra lo técnico (trabajos, imágenes con IA, programas, sistema). Simple por defecto. */
export function useModoAvanzado(): [boolean, (v: boolean) => void] {
  const avanzado = useSyncExternalStore(suscribir, leer, () => false);
  const poner = (v: boolean) => {
    try {
      window.localStorage.setItem(CLAVE, v ? "avanzado" : "simple");
    } catch {
      // Sin almacenamiento: vale para esta visita.
    }
    window.dispatchEvent(new Event(AVISO));
    // El perfil lo recuerda también (sin esperar la respuesta ni molestar si falla).
    void fetch("/api/perfil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo: v ? "avanzado" : "simple" }) }).catch(() => undefined);
  };
  return [avanzado, poner];
}
