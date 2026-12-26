"use client";
/**
 * Cuando el modelo elegido usa la tarjeta y está ocupada: el mensaje espera su turno, se ve qué se está haciendo y
 * cuánto le falta, y con un toque responde ya un modelo por internet. Lo usan el panel y la página de ShadyAI.
 */
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useNombreTipo } from "@/i18n/textos";
import { alLiberarGpu } from "@/lib/estado-imagenes-chat";
import { useSondeo } from "./comun";
import { BarraTarea, useFalta, type DatosTareas } from "./trabajos-flotantes";

const SIN_TARJETA = "nemotron-lightning";

export function useEsperaTarjeta() {
  const [aviso, setAviso] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const saltar = useRef<() => void>(() => {});

  /** Pide la respuesta con `motor`; si la tarjeta está ocupada, vuelve a probar cada 5 s o cambia de modelo al pulsar. */
  async function atender<T>(motor: string, signal: AbortSignal, pedir: (motor: string) => Promise<T>): Promise<T> {
    let usar = motor;
    let seguir = () => {};
    saltar.current = () => { usar = SIN_TARJETA; setCambiando(true); seguir(); };
    try {
      return await alLiberarGpu(() => pedir(usar), (motivo) => new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        setAviso(motivo);
        if (usar !== motor) { resolve(); return; }
        const reloj = setTimeout(() => seguir(), 5000);
        const cancelar = () => { clearTimeout(reloj); reject(signal.reason); };
        seguir = () => { clearTimeout(reloj); signal.removeEventListener("abort", cancelar); resolve(); };
        signal.addEventListener("abort", cancelar, { once: true });
      }));
    } finally {
      saltar.current = () => {};
      setAviso("");
      setCambiando(false);
    }
  }
  return { atender, aviso, cambiando, responderYa: () => saltar.current() };
}

/** `nube`: hay un modelo por internet que puede con este mensaje. */
export function EsperaTarjeta({ espera, nube, cancelar }: { espera: ReturnType<typeof useEsperaTarjeta>; nube: boolean; cancelar?: () => void }) {
  const t = useTranslations("shady.tarjeta");
  const tCharla = useTranslations("shady.charla");
  const nombreTipo = useNombreTipo();
  const etapaSimple = useEtapaSimple();
  const textoFalta = useFalta();
  const { datos } = useSondeo<DatosTareas>("/api/trabajos/activos", 2000, ["trabajos"]);
  const tarea = datos?.trabajos.find((x) => x.estado === "corriendo" && x.usaGpu);
  const deCodigo = espera.aviso.startsWith("La tarea de código");
  return (
    <div className="space-y-2 rounded-xl border border-borde p-3 text-sm">
      <p role="status" className="font-medium">{t("titulo")}</p>
      {tarea && !deCodigo ? (
        <div className="space-y-1">
          <p className="flex gap-2">
            <span className="min-w-0 truncate">{nombreTipo(tarea.tipo)}{tarea.proyecto && ` · ${tarea.proyecto.nombre}`}</span>
            <span className="ml-auto shrink-0 tabular-nums">{Math.round(tarea.progreso * 100)}%</span>
          </p>
          <BarraTarea nombre={nombreTipo(tarea.tipo)} progreso={tarea.progreso} />
          <p className="text-xs tabular-nums text-tenue">{[tarea.etapa && etapaSimple(tarea.etapa), textoFalta(tarea, datos!.ahora)].filter(Boolean).join(" · ")}</p>
        </div>
      ) : <p className="text-xs text-tenue">{deCodigo ? espera.aviso : t("otro")}</p>}
      <p className="text-xs text-tenue">{t(nube ? "nota" : "notaSola")}</p>
      <div className="flex flex-wrap gap-2">
        {nube && <button type="button" className="boton boton-primario" disabled={espera.cambiando} onClick={espera.responderYa}>{t(espera.cambiando ? "cambiando" : "ya")}</button>}
        {cancelar && <button type="button" className="boton" onClick={cancelar}>{tCharla("cancelarEspera")}</button>}
      </div>
    </div>
  );
}
