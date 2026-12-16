"use client";
import { useEffect, useState } from "react";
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

/** Cuándo se le recuerda a la vista su tamaño tras abrirla (el programa tarda unos segundos en aparecer). */
const EMPUJES_MS = [1000, 2500, 4500, 8000];

/**
 * Broadway le dice su tamaño al programa sólo cuando el marco cambia de tamaño: sin eso, el programa se queda
 * en 600×600. Devuelve un margen de 0 o 1 px para el marco que cambia unas veces tras abrir la vista
 * (`clave`, el puerto); con eso el programa llena el marco solo, sin tocar su botón de maximizar.
 */
export function useEmpujeTamano(clave: number | null): number {
  const [px, setPx] = useState(0);
  useEffect(() => {
    if (clave === null) return;
    const relojes = EMPUJES_MS.flatMap((ms) => [setTimeout(() => setPx(1), ms), setTimeout(() => setPx(0), ms + 150)]);
    return () => relojes.forEach(clearTimeout);
  }, [clave]);
  return px;
}
