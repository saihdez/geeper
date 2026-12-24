"use client";
/** El paso de «Mi negocio» que falta, para enlazarlo desde otras pantallas. En la web, ninguno. */
import { avanceNegocio, pasoPendiente } from "@/lib/avance-negocio";
import { negocioActivo } from "@/lib/negocios";
import { useMemoria } from "./use-memoria";
import { useNegocios } from "./use-negocios";

export function usePasoNegocio() {
  const { lista } = useNegocios();
  const perfil = lista && negocioActivo(lista);
  const { datos } = useMemoria();
  return perfil && datos?.negocio?.id === perfil.id ? pasoPendiente(perfil.nombre, avanceNegocio(perfil, datos.memoria)) : null;
}
