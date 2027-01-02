"use client";
import { useEffect, useState } from "react";
/**
 * Dónde se abren las apps: «dentro» de Geeper (lo normal) o en su propia ventana, si la persona lo eligió
 * en Configuración → Apps («Abrir las apps»). Se guarda con los demás ajustes de Apps, en este navegador.
 */
export type DondeAbrir = "dentro" | "ventana";

const CLAVE = "geeper:media:ajustes";

/** Opciones de inicio de cada app (menú «…» → Opciones de inicio), por su id. */
export const CLAVE_INICIO = "geeper:media:inicio";
export interface OpcionesInicio { donde?: DondeAbrir; compatible?: boolean }

/** Las opciones de inicio de una app, o vacío si usa las de todas. */
export function inicioDe(app: string): OpcionesInicio {
  try {
    const todas = JSON.parse(localStorage.getItem(CLAVE_INICIO) ?? "{}") as Record<string, OpcionesInicio | undefined>;
    return (Object.hasOwn(todas, app) && todas[app]) || {};
  } catch {
    return {};
  }
}

/** Lo elegido (para `app`, si tiene su propia opción), leído en el momento de abrir. */
export function dondeAbrir(app?: string): DondeAbrir {
  const suya = app ? inicioDe(app).donde : undefined;
  if (suya === "dentro" || suya === "ventana") return suya;
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as { abrirApps?: unknown };
    return a.abrirApps === "ventana" ? "ventana" : "dentro";
  } catch {
    return "dentro";
  }
}

/** Lo que responde el motor al abrir un programa instalado. */
export type Apertura = { donde: "dentro"; puerto: number } | { donde: "ventana"; motivo?: string };

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
/** Si Geeper se está viendo en la misma computadora donde corre: sólo ahí se ven los programas dentro. */
export const enEstaComputadora = () => LOCAL.has(location.hostname);

/** Lo que se espera a que la vista responda antes de mostrarla igual. */
const ESPERA_VISTA_MS = 20_000;

/**
 * El puerto de la vista cuando ya responde (null mientras tanto). Con Geeper en WSL y la ventana en Windows, un
 * puerto recién abierto tarda un instante en llegar: sin esperar, el marco se queda en «rechazó la conexión».
 */
export function useVistaLista(puerto: number | null): number | null {
  const [lista, setLista] = useState<number | null>(null);
  useEffect(() => {
    if (puerto === null) return;
    let vivo = true;
    const hasta = Date.now() + ESPERA_VISTA_MS;
    const probar = async () => {
      while (vivo && Date.now() < hasta) {
        if (await fetch(`http://127.0.0.1:${puerto}/`, { mode: "no-cors", cache: "no-store" }).then(() => true, () => false)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      if (vivo) setLista(puerto);
    };
    void probar();
    return () => { vivo = false; };
  }, [puerto]);
  return puerto !== null && lista === puerto ? puerto : null;
}

/** A pantalla completa: sin la barra de desplazamiento de la página de atrás. */
export function usePantallaCompleta() {
  useEffect(() => {
    const html = document.documentElement.style;
    const { overflow, scrollbarGutter } = html;
    html.overflow = "hidden";
    html.scrollbarGutter = "auto";
    return () => {
      html.overflow = overflow;
      html.scrollbarGutter = scrollbarGutter;
    };
  }, []);
}
