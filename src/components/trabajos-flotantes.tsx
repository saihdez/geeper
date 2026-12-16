"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useExplicarError, useNombreTipo } from "@/i18n/textos";
import { useSondeo } from "./comun";
import { AvisarFallo } from "./dialogo-opinion";

interface Trabajo {
  id: string;
  tipo: string;
  nombre: string;
  estado: string;
  etapa: string;
  progreso: number;
  error: string | null;
  creado: string;
  iniciado: string | null;
  terminado: string | null;
  proyecto: { id: string; nombre: string } | null;
}
interface Datos { ahora: number; workerVivo: boolean; trabajos: Trabajo[] }

const CLAVE = "geeper.tareas.abierto";
const enCurso = (t: Trabajo) => t.estado === "pendiente" || t.estado === "corriendo";

function transcurrido(desde: string | null, ahora: number): string {
  if (!desde) return "";
  const s = Math.max(0, Math.round((ahora - new Date(desde).getTime()) / 1000));
  if (s >= 48 * 3600) return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

function Fila({ t, ahora }: { t: Trabajo; ahora: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, t.progreso)) * 100);
  const fallo = t.estado === "fallido" || t.estado === "interrumpido";
  const hecho = t.estado === "hecho";
  const tr = useTranslations("flotantes");
  const nombre = useNombreTipo()(t.tipo);
  const etapaSimple = useEtapaSimple();
  const explicarError = useExplicarError();
  const texto = t.estado === "pendiente" ? (t.etapa ? etapaSimple(t.etapa) : tr("enFila"))
    : fallo ? (t.error ? explicarError(t.error).simple : tr("fallo"))
    : hecho ? tr("terminado")
    : t.estado === "cancelado" ? tr("cancelado")
    : t.etapa ? etapaSimple(t.etapa) : tr("trabajando");
  return (
    <li className="space-y-1 py-2">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="shrink-0 font-medium">{nombre}</span>
        {t.proyecto && <Link href={`/proyectos/${t.proyecto.id}`} className="min-w-0 truncate text-xs text-tenue underline hover:text-white" title={t.proyecto.nombre}>{t.proyecto.nombre}</Link>}
        <span className="ml-auto shrink-0 text-xs tabular-nums text-tenue">{enCurso(t) ? (t.estado === "corriendo" ? `${pct}%` : "") : ""}</span>
      </div>
      <p className={`line-clamp-2 text-xs ${fallo ? "text-red-300" : hecho ? "text-emerald-300" : "text-tenue"}`}>
        {fallo ? "✗ " : hecho ? "✓ " : ""}{texto}
        {t.estado === "corriendo" && <span className="tabular-nums text-tenue"> · {transcurrido(t.iniciado, ahora)}</span>}
      </p>
      {fallo && <AvisarFallo trabajoId={t.id} className="text-xs text-tenue underline hover:text-white" />}
      {enCurso(t) && (
        <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800" role="progressbar" aria-label={nombre} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          {t.estado === "corriendo"
            ? <div className="h-full w-full origin-left bg-sky-500 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${Math.min(100, Math.max(pct, 2)) / 100})` }} />
            : <div className="h-full w-1/4 animate-pulse bg-slate-600" />}
        </div>
      )}
    </li>
  );
}

/**
 * Panel flotante (abajo a la derecha, en todas las páginas) con las tareas en curso y su avance. Aparece
 * solo cuando hay algo trabajando o que acaba de terminar; se puede achicar a una pastilla. Pide al llegar
 * un aviso de trabajos (WEB-13) y, sin canal, cada 2 s mientras hay tareas y cada 10 s si no.
 */
export function TrabajosFlotantes() {
  const tr = useTranslations("flotantes");
  // WEB-13: pide al llegar un aviso de trabajos; sin canal, cada 2 s con tareas y cada 10 s sin ellas.
  // useSondeo ya no pide con la pestaña oculta y se pone al día al volver.
  const { datos } = useSondeo<Datos>("/api/trabajos/activos", (d) => (d?.trabajos.length ? 2000 : 10_000), ["trabajos"]);
  // Lo que se eligió la última vez (no se dibuja nada hasta que llegan datos: no choca con el servidor).
  const [abierto, setAbierto] = useState(() => {
    try {
      // Sin elección previa: abierto en pantalla grande; en el teléfono, achicado (abierto tapa media pantalla).
      if (typeof window === "undefined") return true;
      const guardado = localStorage.getItem(CLAVE);
      return guardado === null ? window.matchMedia("(min-width: 768px)").matches : guardado !== "0";
    } catch {
      return true;
    }
  });

  const cambiar = (v: boolean) => {
    setAbierto(v);
    try { localStorage.setItem(CLAVE, v ? "1" : "0"); } catch { /* sin almacenamiento */ }
  };

  const lista = datos?.trabajos ?? [];
  if (!lista.length) return null;
  const activos = lista.filter(enCurso);
  const corriendo = activos.filter((t) => t.estado === "corriendo");
  const promedio = corriendo.length ? corriendo.reduce((s, t) => s + Math.min(1, Math.max(0, t.progreso)), 0) / corriendo.length : 0;
  const titulo = activos.length ? tr("titulo", { n: activos.length }) : tr("terminadas");

  return (
    <aside aria-label={tr("aria")} className="trabajos-flotantes fixed bottom-4 right-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-borde bg-panel/90 shadow-2xl backdrop-blur">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" aria-expanded={abierto} onClick={() => cambiar(!abierto)}>
        {activos.length > 0 && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-400" aria-hidden />}
        <span className="font-medium">{titulo}</span>
        {!abierto && corriendo.length > 0 && <span className="text-xs tabular-nums text-tenue">{Math.round(promedio * 100)}%</span>}
        <span className="ml-auto text-xs text-tenue">{abierto ? tr("achicar") : tr("ver")}</span>
      </button>
      {!abierto && corriendo.length > 0 && (
        <div className="mx-3 mb-2 h-1 overflow-hidden rounded bg-slate-800"><div className="h-full w-full origin-left bg-sky-500 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, promedio))})` }} /></div>
      )}
      {abierto && (
        <div className="border-t border-borde px-3">
          {datos && !datos.workerVivo && activos.length > 0 && (
            <p className="pt-2 text-xs text-amber-300">{tr("noResponde")}</p>
          )}
          <ul className="max-h-[50dvh] divide-y divide-borde overflow-y-auto overscroll-contain">
            {lista.map((t) => <Fila key={t.id} t={t} ahora={datos!.ahora} />)}
          </ul>
          <div className="py-2 text-right text-xs"><Link href="/trabajos" className="text-tenue underline hover:text-white">{tr("verTodas")}</Link></div>
        </div>
      )}
    </aside>
  );
}
