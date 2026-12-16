"use client";
/** Aviso común «Geeper está en pausa», visible en todas las páginas cuando el motor no corre. */
import { SoloAvanzado } from "./solo-avanzado";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { CLAVE_MOTOR } from "@/lib/panel";
import { canalDeLaPagina } from "@/lib/eventos-cliente";
import { crearSondeo, type Sondeo } from "@/lib/sondeo";

/**
 * Un solo sondeo de /api/sistema/motor para toda la página, lo usen cuantos componentes lo usen: en el
 * editor cada escena montaba el suyo (18 peticiones por minuto en vez de 2). Con el canal de avisos
 * abierto (WEB-13) pregunta sólo cuando el motor se apaga o vuelve, y una vez por minuto de respaldo.
 */
let vivoActual: boolean | null = null;
let compartido: Sondeo | null = null;
const oyentes = new Set<() => void>();

/** Exportada para las pruebas. */
export function suscribirMotor(oyente: () => void): () => void {
  oyentes.add(oyente);
  if (!compartido) {
    compartido = crearSondeo<{ vivo: boolean }>({
      url: "/api/sistema/motor",
      intervalo: () => 30_000,
      avisos: { canal: canalDeLaPagina(), filtros: ["motor"] },
      alDatos: (d) => {
        if (d.vivo === vivoActual) return;
        vivoActual = d.vivo;
        for (const o of oyentes) o();
      },
      alError: () => {},
    });
    compartido.iniciar();
  }
  return () => {
    oyentes.delete(oyente);
    if (oyentes.size === 0) {
      compartido?.detener();
      compartido = null;
      vivoActual = null;
    }
  };
}

/** null mientras no se sabe (al abrir o sin conexión): así no se acusa al motor sin motivo. */
export function useMotorVivo(): boolean | null {
  return useSyncExternalStore(suscribirMotor, () => vivoActual, () => null);
}

/** Qué decir de un trabajo que espera su turno: si el motor está apagado, no culpar a la tarjeta de video. */
export function textoEspera(vivo: boolean | null): string {
  return vivo === false ? "En espera: Geeper está en pausa (mira el aviso de arriba)." : "En espera: la tarjeta de video está ocupada.";
}

/**
 * Siempre está en la página; se ve con html[data-motor="apagado"] (globals.css). Lo marca SCRIPT_MOTOR antes
 * de pintar con el último estado conocido, y aquí se corrige cuando llega el de verdad.
 */
export function AvisoMotor() {
  const t = useTranslations("motor");
  const vivo = useMotorVivo();
  useEffect(() => {
    if (vivo === null) return; // todavía no se sabe: queda lo de la última vez
    const raiz = document.documentElement;
    if (vivo) delete raiz.dataset.motor;
    else raiz.dataset.motor = "apagado";
    try { localStorage.setItem(CLAVE_MOTOR, vivo ? "vivo" : "apagado"); } catch { /* sin almacenamiento */ }
  }, [vivo]);
  return (
    <div role="alert" className="aviso-motor border-b border-amber-700 bg-amber-950/60 px-4 py-2 text-sm">
      <div>
        <p>{t.rich("pausa", { b: (c) => <strong>{c}</strong> })}</p>
        <SoloAvanzado>
        <details className="mt-1 text-xs text-tenue">
          <summary className="cursor-pointer">{t("detalle")}</summary>
          <p className="mt-1">{t.rich("detalleTexto", { code: (c) => <code className="font-mono">{c}</code> })}</p>
        </details>
        </SoloAvanzado>
      </div>
    </div>
  );
}
