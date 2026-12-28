"use client";
/** Paso 2 de Clips: los mejores momentos de un video, cada uno en su clip, con una sola confirmación. */
import Link from "next/link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ESTILOS_CLIP as ESTILOS, guardarPermiso, leerPermiso, PERMISOS } from "@/lib/permiso-canal";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import type { Candidato, Fuente } from "./clips";
import { Aviso, postJson } from "./comun";

/** Las cantidades que se ofrecen: 3, 5 y todos (sin repetir). */
export const cantidades = (total: number) => [...new Set([3, 5, total])].filter((n) => n <= total);

export function ClipsDeUnaVez({ f, orden }: { f: Fuente; orden: Candidato[] }) {
  const t = useTranslations("media.clips");
  const idioma = useLocale();
  const opciones = cantidades(orden.length);
  const [cuantos, setCuantos] = useState(opciones[0]!);
  const [estilo, setEstilo] = useState<(typeof ESTILOS)[number]>("react");
  const [recordado] = useState(() => leerPermiso(f.info.canal));
  const propio = f.info.plataforma === "archivo";
  const [tiene, setTiene] = useState(!!recordado || propio);
  const [tipo, setTipo] = useState<(typeof PERMISOS)[number]>(PERMISOS.find((p) => p === recordado?.tipo) ?? (propio ? "propio" : "campania"));
  /** Los momentos que ya tienen su clip: si uno falla a la mitad, no se repiten. */
  const [hechos, setHechos] = useState<number[]>([]);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const elegidos = orden.slice(0, cuantos);
  const faltan = elegidos.filter((c) => !hechos.includes(c.n));

  async function crear() {
    setCreando(true);
    setError(null);
    const detalle = recordado?.tipo === tipo ? recordado.detalle : "";
    const permiso = tiene ? `${t(`permisos.${tipo}`).toLocaleLowerCase(idioma)}${detalle ? ` (${detalle})` : ""}` : undefined;
    guardarPermiso(f.info.canal, tiene ? { tipo, detalle } : null);
    try {
      for (const c of faltan) {
        await postJson("/api/clips", { fuenteId: f.id, inicio: c.inicio, fin: c.fin, encuadre: estilo, formato: "9:16", idioma: f.idioma ?? "es", plantilla: VIDEO_LIBRE, permiso, mejorarVoz: true });
        setHechos((h) => [...h, c.n]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCreando(false);
    }
  }

  const listos = !creando && !error && faltan.length === 0;
  return (
    <details className="tarjeta p-4">
      <summary className="cursor-pointer font-medium">{t("lote.titulo")}</summary>
      <div className="mt-2 space-y-3">
      <p className="text-sm text-tenue">{t("lote.ayuda")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="etiqueta">{t("lote.cuantos")}</span>
          <select className="campo" value={cuantos} disabled={creando} onChange={(e) => setCuantos(Number(e.target.value))}>
            {opciones.map((n) => <option key={n} value={n}>{n === orden.length ? t("lote.todos", { n }) : t("lote.mejores", { n })}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="etiqueta">{t("p3.estilo")}</span>
          <select className="campo" value={estilo} disabled={creando} onChange={(e) => setEstilo(e.target.value as typeof estilo)}>
            {ESTILOS.map((s) => <option key={s} value={s}>{t(`estilos.${s}.nombre`)}</option>)}
          </select>
        </label>
        {tiene && (
          <label className="space-y-1">
            <span className="etiqueta">{t("lote.motivo")}</span>
            <select className="campo" value={tipo} disabled={creando} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
              {PERMISOS.map((p) => <option key={p} value={p}>{t(`permisos.${p}`)}</option>)}
            </select>
          </label>
        )}
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" checked={tiene} disabled={creando} onChange={(e) => setTiene(e.target.checked)} />
        {t("lote.permiso")}
      </label>
      {!tiene && <Aviso tipo="alerta">{t("p3.sinPermiso")}</Aviso>}
      <div role="status">
        {error && <Aviso tipo="error">{t("lote.parcial", { hechos: elegidos.length - faltan.length, n: elegidos.length, error })}</Aviso>}
        {listos && <Aviso tipo="ok">{t("lote.listos", { n: elegidos.length })} <Link href="/trabajos" className="underline">{t("lote.ver")}</Link></Aviso>}
      </div>
      {!listos && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton boton-primario" disabled={creando} onClick={() => void crear()}>
            {creando ? t("lote.creando", { i: Math.min(elegidos.length, elegidos.length - faltan.length + 1), n: elegidos.length }) : error ? t("lote.seguir") : t("lote.crear", { n: faltan.length })}
          </button>
          <span className="text-xs text-tenue">{t("lote.tarda")}</span>
        </div>
      )}
      </div>
    </details>
  );
}
