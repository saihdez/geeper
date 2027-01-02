"use client";
import { useEffect, useState } from "react";
import type { ListaNegocios } from "@/lib/negocios";
import { AL_CAMBIAR_NEGOCIOS, cargarNegocios } from "@/lib/perfil-cliente";

// Los selectores y formularios que se montan juntos comparten sólo la lectura en curso.
let pendiente: Promise<ListaNegocios> | undefined;
function lectura() {
  if (!pendiente) {
    const actual = cargarNegocios().finally(() => {
      if (actual === pendiente) pendiente = undefined;
    });
    pendiente = actual;
  }
  return pendiente;
}

/** La lista de negocios, al día aunque la cambie otra parte de la pantalla. null mientras carga. */
export function useNegocios() {
  const [lista, setLista] = useState<ListaNegocios | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let version = 0;
    const leer = async (aviso?: Event) => {
      // Una lectura iniciada antes de elegir otra marca no debe deshacer el cambio.
      const turno = ++version;
      try {
        const cambio = (aviso as CustomEvent<ListaNegocios> | undefined)?.detail;
        if (cambio) pendiente = undefined;
        const nueva = cambio ?? await lectura();
        if (turno !== version) return;
        setLista(nueva);
        setError(null);
      } catch (e) {
        if (turno === version) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void leer();
    window.addEventListener(AL_CAMBIAR_NEGOCIOS, leer);
    return () => {
      version++;
      window.removeEventListener(AL_CAMBIAR_NEGOCIOS, leer);
    };
  }, []);
  return { lista, error };
}
