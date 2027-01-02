"use client";
/**
 * «Continuar el video 3D»: un video pedido «Todo en 3D» al que le faltan escenas (se canceló, se pausó o se
 * cortó a mitad) se puede seguir desde aquí. El director salta las escenas listas y retoma la que quedó a
 * medias desde el último cuadro; al terminar se vuelve a crear el video para verlo. Mientras se hace, se
 * puede pausar y reanudar.
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple } from "@/i18n/textos";
import { Aviso, AvisoTarjeta, Barra, BotonReintentar, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "./comun";

interface Datos {
  es3d: boolean;
  pendientes: { numero: number; bloque: string; segundos: number }[];
  minutos: number;
  trabajo: { id: string; estado: string; etapa: string; progreso: number; usaGpu: boolean } | null;
}

/** «unos 40 minutos», «una hora y media» (función pura). */
export function textoDuracion(minutos: number): string {
  if (minutos < 60) return `unos ${Math.max(5, Math.round(minutos / 5) * 5)} minutos`;
  const h = Math.round((minutos / 60) * 2) / 2;
  if (h === 1) return "una hora";
  if (h === 1.5) return "una hora y media";
  return `unas ${String(h).replace(".", ",")} horas`;
}

/** Lo mismo que `textoDuracion`, como datos: la pantalla lo dice con «todo3d.duracion». */
export function datosDuracion(minutos: number): { tipo: "minutos" | "hora" | "media" | "horas"; n: number } {
  if (minutos < 60) return { tipo: "minutos", n: Math.max(5, Math.round(minutos / 5) * 5) };
  const h = Math.round((minutos / 60) * 2) / 2;
  return h === 1 ? { tipo: "hora", n: 1 } : h === 1.5 ? { tipo: "media", n: 1.5 } : { tipo: "horas", n: h };
}

export function PanelTodo3d({ proyectoId, alCambiar }: { proyectoId: string; alCambiar?: () => void }) {
  const tr = useTranslations("paneles.todo3d");
  const etapaSimple = useEtapaSimple();
  // Con un trabajo en marcha se mira seguido; si no, cada minuto (y al volver a la pestaña).
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/todo-3d`, (d) => (d?.trabajo ? 3000 : 60_000), [`trabajos:${proyectoId}`]);
  const tc = useTranslations("paneles.comun");
  const guarde = useGuardeAntes();
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!datos?.es3d) return null;
  const t = datos.trabajo;
  if (!t && !datos.pendientes.length) return null;

  async function hacer(f: () => Promise<unknown>) {
    setFallo(null);
    setEnviando(true);
    try {
      await f();
      await recargar();
      alCambiar?.();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }
  const accion = (a: "pausar" | "reanudar") => hacer(() => postJson(`/api/trabajos/${t!.id}`, { accion: a }));
  const faltan = faltanConGuardar(guarde);
  const n = datos.pendientes.length;

  return (
    <section className="tarjeta space-y-3 border-violet-900 p-4" aria-labelledby="todo3d-titulo">
      <h2 id="todo3d-titulo" className="font-medium">{tr("titulo")}</h2>
      {t?.estado === "corriendo" && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-sm">{tr("haciendo", { etapa: etapaSimple(t.etapa, t.estado) })}</p>
          <Barra valor={t.progreso} etiqueta={tr("avance")} />
          <p className="text-xs text-tenue">{tr("pausaAyuda")}</p>
          <button type="button" className="boton" disabled={enviando} onClick={() => void accion("pausar")}>{tr("pausar")}</button>
        </div>
      )}
      {t?.estado === "pendiente" && (
        <div className="space-y-2">
          <p className="text-sm">{tr("enCola")}</p>
          <button type="button" className="boton" disabled={enviando} onClick={() => void accion("pausar")}>{tr("pausar")}</button>
        </div>
      )}
      {t?.estado === "pausado" && (
        <div className="space-y-2">
          <p className="text-sm">{tr("enPausa", { n })}</p>
          <BotonReintentar usaGpu texto={tr("reanudar")} className="boton boton-primario" disabled={enviando} onClick={() => void accion("reanudar")} />
        </div>
      )}
      {!t && (
        <>
          <p className="text-sm">{tr("faltan", { n, lista: datos.pendientes.map((x) => x.numero).join(", ") })}</p>
          <p className="text-xs text-tenue">{tr("tarda", { duracion: tr("duracion", datosDuracion(datos.minutos)) })}</p>
          <AvisoTarjeta g={guarde} />
          <button type="button" className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined}
            onClick={() => void hacer(() => postJson(`/api/proyectos/${proyectoId}/todo-3d`, {}))}>
            {enviando ? tc("enviando") : tr("continuar")}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </>
      )}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </section>
  );
}
