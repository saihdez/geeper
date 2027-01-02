"use client";
import { useCallback, useEffect, useState } from "react";
import type { AccionMemoria, Memoria } from "@/lib/memoria";
import { AL_CAMBIAR_NEGOCIOS } from "@/lib/perfil-cliente";
import { ES_WEB } from "@/lib/web";
import { pedir, postJson } from "./comun";

export interface DatosMemoria {
  negocio: { id: string; nombre: string } | null;
  memoria: Memoria;
  roto: boolean;
  /** Letras que trae Geeper y el estilo del negocio. */
  familias?: string[];
  estilo?: string;
}

/** Avisa a las otras partes de la página que los datos cambiaron. */
export const AL_CAMBIAR_MEMORIA = "geeper-memoria";

/**
 * Los datos del negocio en uso. null mientras carga, si no se puede leer o en Geeper en la web (viven en la
 * PC y allí no hay una segunda copia).
 */
export function useMemoria() {
  const [datos, setDatos] = useState<DatosMemoria | null>(null);
  const cargar = useCallback(() => {
    if (ES_WEB) return;
    pedir<DatosMemoria>("/api/memoria", { cache: "no-store" }).then(setDatos, () => setDatos(null));
  }, []);
  useEffect(() => {
    cargar();
    window.addEventListener(AL_CAMBIAR_MEMORIA, cargar);
    window.addEventListener(AL_CAMBIAR_NEGOCIOS, cargar);
    return () => {
      window.removeEventListener(AL_CAMBIAR_MEMORIA, cargar);
      window.removeEventListener(AL_CAMBIAR_NEGOCIOS, cargar);
    };
  }, [cargar]);

  const cambiar = useCallback(async (negocio: string, cambio: AccionMemoria) => {
    await postJson("/api/memoria", { negocio, cambio });
    window.dispatchEvent(new Event(AL_CAMBIAR_MEMORIA));
  }, []);

  return { datos, cambiar };
}
