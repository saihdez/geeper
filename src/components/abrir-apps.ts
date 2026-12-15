"use client";
/**
 * Dónde se abren las apps: «dentro» de Geeper (lo normal) o en su propia ventana, si la persona lo eligió
 * en Configuración → Apps («Abrir las apps»). Se guarda con los demás ajustes de Apps, en este navegador.
 */
export type DondeAbrir = "dentro" | "ventana";

const CLAVE = "geeper:media:ajustes";

/** Lo elegido, leído en el momento de abrir. */
export function dondeAbrir(): DondeAbrir {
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
