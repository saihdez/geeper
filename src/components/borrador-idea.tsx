"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { negocioActivo } from "@/lib/negocios";
import { useNegocios } from "./use-negocios";

const evento = "geeper:borrador-idea";
function suscribir(avisar: () => void) {
  window.addEventListener(evento, avisar);
  return () => window.removeEventListener(evento, avisar);
}

/** Sólo texto de esta pestaña. Nunca reemplaza una idea que llegó por enlace. */
export function useBorradorIdea(tipo: "video" | "clip" | "sites", texto: string, recuperar: (s: string) => void) {
  const t = useTranslations("comun");
  const { lista, error } = useNegocios();
  // La pestaña puede cambiar de negocio justo antes de recargarse. El texto pertenece al de entrada.
  const [inicio] = useState(texto);
  const [propietario, fijar] = useState<string>();
  const activo = lista && !error ? negocioActivo(lista)?.id ?? "libre" : undefined;
  if (activo && !propietario) fijar(activo);
  const clave = propietario && !inicio ? `geeper.idea.${propietario}.${tipo}` : null;
  const anterior = useSyncExternalStore(suscribir, () => {
    try { return clave ? sessionStorage.getItem(clave) : null; } catch { return null; }
  }, () => null);
  useEffect(() => {
    if (!texto.trim() || texto === inicio) return;
    const proteger = (e: Event) => e.preventDefault();
    window.addEventListener("geeper:antes-de-cambiar-negocio", proteger);
    return () => window.removeEventListener("geeper:antes-de-cambiar-negocio", proteger);
  }, [texto, inicio]);
  function quitar() {
    if (!clave) return;
    try { sessionStorage.removeItem(clave); } catch { return; }
    window.dispatchEvent(new Event(evento));
  }
  useEffect(() => {
    if (!clave || !texto) return;
    try {
      if (texto.trim() && texto.length <= 16000 && !/^(?:https?:|www\.)/i.test(texto.trim())) {
        sessionStorage.setItem(clave, texto);
      } else sessionStorage.removeItem(clave);
      window.dispatchEvent(new Event(evento));
    } catch { /* El navegador puede tener el almacenamiento bloqueado. */ }
  }, [clave, texto]);
  const aviso = !texto && anterior && propietario === activo ? (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" className="boton" onClick={() => recuperar(anterior)}>{t("recuperarIdea")}</button>
      <button type="button" className="boton" onClick={quitar}>{t("descartarIdea")}</button>
    </div>
  ) : null;
  return { aviso, quitar };
}
