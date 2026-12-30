"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useNombreEstado } from "@/i18n/textos";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { mensajeHttp, traer } from "@/lib/conexion";
import type { FiltroAviso } from "@/lib/eventos-avisos";
import { canalDeLaPagina } from "@/lib/eventos-cliente";
import { recordar, useRecordado } from "@/lib/recuerdo";
import { crearSondeo, type Sondeo } from "@/lib/sondeo";
import { ESTADOS } from "@/lib/textos";

/** Mantiene montado el editor con sus archivos y su texto mientras se revisa el equipo. */
export function EnlaceDiagnostico({ children }: { children: React.ReactNode }) {
  const t = useTranslations("comun");
  return <Link href="/sistema" target="_blank" rel="noopener" className="underline" title={t("abrirDiagnostico")}>
    {children} <span aria-hidden="true">↗</span><span className="sr-only"> {t("abrirDiagnostico")}</span>
  </Link>;
}

/**
 * A11-08: los pasos (Clips, Avatares) se marcan igual que en Anuncios: el actual en negrita con su número en
 * celeste, los hechos con ✓ en verde. Sin el borde celeste, que es de las opciones elegidas.
 */
export const CLASE_PASO = { actual: "font-semibold text-white", hecho: "text-tenue hover:text-white", pendiente: "text-tenue opacity-60" } as const;
export const CIRCULO_PASO = { actual: "bg-cyan-500 text-black", hecho: "bg-emerald-700 text-white", pendiente: "bg-slate-800 text-slate-400" } as const;

/**
 * GPU-09: lo que se muestra junto al botón mientras se espera a la IA local, que puede estar cargando el
 * modelo. Copia de AVISO_DESPERTANDO de @/servicios/llm-local (ése es del servidor: no se importa aquí).
 */
export const AVISO_DESPERTANDO = "La IA está despertando: puede tardar hasta 3 min.";

/** Pide JSON. Los errores salen en palabras simples: sin conexión, «ya no existe», o el texto del servidor. */
export async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await traer(url, init);
  const d = (await r.json().catch(() => ({}))) as T & { error?: unknown };
  if (!r.ok) throw new Error(mensajeHttp(r.status, d.error));
  return d;
}

export function postJson<T>(url: string, cuerpo: unknown): Promise<T> {
  return pedir<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
}

/**
 * Trae datos y los refresca `ms` después de cada respuesta (o lo que diga `ms(datos)`, para ir más
 * lento en reposo). No pide con la pestaña oculta, no repinta si nada cambió y descarta respuestas
 * viejas (ver lib/sondeo.ts).
 *
 * `avisos` (WEB-13): los cambios que le tocan («trabajos», «proyecto:<id>», «motor»…, ver
 * lib/eventos-avisos.ts). Con ellos, mientras el canal de avisos esté abierto pide sólo cuando llega uno
 * (y un respaldo cada minuto); si el canal se corta, vuelve a pedir cada `ms`. Sólo para datos que salen
 * de la base: lo que se lee de otro lado (una instalación en curso) no avisa.
 */
export function useSondeo<T>(url: string, ms: number | ((datos: T | null) => number) = 3000, avisos?: readonly FiltroAviso[], op?: { recordar?: boolean }) {
  const [datos, setDatos] = useState<T | null>(null);
  // `recordar`: mientras llega la primera respuesta se pinta lo último que respondió esta dirección
  // (lib/recuerdo.ts), para que la página no se arme a saltos.
  const conRecuerdo = op?.recordar === true;
  const previo = useRecordado<T>(conRecuerdo ? url : null);
  const [error, setError] = useState<string | null>(null);
  const intervalo = useRef(ms);
  const sondeo = useRef<Sondeo | null>(null);
  useEffect(() => {
    intervalo.current = ms;
  });
  const claveAvisos = avisos?.join(" ") ?? "";
  useEffect(() => {
    const filtros = claveAvisos ? claveAvisos.split(" ") : [];
    const s = crearSondeo<T>({
      url,
      avisos: filtros.length ? { canal: canalDeLaPagina(), filtros } : null,
      intervalo: (d) => {
        const m = intervalo.current;
        return typeof m === "function" ? m(d) : m;
      },
      alDatos: (d) => {
        setDatos(d);
        if (conRecuerdo) recordar(url, d);
      },
      alError: setError,
    });
    sondeo.current = s;
    s.iniciar();
    return () => {
      s.detener();
      if (sondeo.current === s) sondeo.current = null;
    };
  }, [url, claveAvisos, conRecuerdo]);
  // Si cambia un intervalo fijo (p. ej. un panel que se abre), la próxima consulta se reprograma.
  const fijo = typeof ms === "number" ? ms : null;
  useEffect(() => {
    if (fijo !== null) sondeo.current?.reprogramar();
  }, [fijo]);
  const recargar = useCallback(() => sondeo.current?.recargar() ?? Promise.resolve(), []);
  return { datos: datos ?? previo, error, recargar };
}

const COLORES: Record<string, string> = {
  pendiente: "bg-slate-700 text-slate-100",
  corriendo: "bg-sky-800 text-sky-100",
  pausado: "bg-violet-900 text-violet-100",
  hecho: "bg-emerald-800 text-emerald-100",
  fallido: "bg-red-900 text-red-100",
  interrumpido: "bg-amber-800 text-amber-100",
  cancelado: "bg-zinc-700 text-zinc-200",
  borrador: "bg-slate-700 text-slate-100",
  generando: "bg-sky-800 text-sky-100",
  ensamblado: "bg-indigo-800 text-indigo-100",
  qc: "bg-amber-800 text-amber-100",
  entregado: "bg-emerald-800 text-emerald-100",
  aprobado: "bg-emerald-800 text-emerald-100",
  rechazado: "bg-red-900 text-red-100",
  subiendo: "bg-sky-800 text-sky-100",
  procesando: "bg-indigo-800 text-indigo-100",
  publicada: "bg-emerald-800 text-emerald-100",
  fallida: "bg-red-900 text-red-100",
  cancelada: "bg-zinc-700 text-zinc-200",
  conectada: "bg-emerald-800 text-emerald-100",
  reconectar: "bg-amber-800 text-amber-100",
  desconectada: "bg-zinc-700 text-zinc-200",
  "en-revision": "bg-amber-800 text-amber-100",
  lista: "bg-emerald-800 text-emerald-100",
  activa: "bg-sky-800 text-sky-100",
  archivada: "bg-zinc-700 text-zinc-200",
};

/** Nombres en palabras simples (sin «QC», «render» ni «ensamblado»): ver lib/textos.ts (UX-15). */
export const NOMBRES = ESTADOS;

export function Estado({ valor }: { valor: string }) {
  const nombre = useNombreEstado();
  return (
    <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COLORES[valor] ?? "bg-slate-700"}`}>
      {nombre(valor)}
    </span>
  );
}

/** Inicial para el círculo de una cuenta o persona: salta la @ y los espacios, y no parte un emoji ni una letra con acento. */
export function inicial(texto: string): string {
  const limpio = texto.trim().replace(/^@+/, "").trim();
  const primera = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(limpio)][0]?.segment ?? "";
  return primera.toLocaleUpperCase() || "?";
}

/** Barra de avance. `etiqueta` dice de qué es («Avance: instalando PhotoCraft») para el lector de pantalla. */
export function Barra({ valor, etiqueta }: { valor: number; etiqueta?: string }) {
  const t = useTranslations("comun");
  return (
    <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800" role="progressbar" aria-label={etiqueta ?? t("avance")} aria-valuenow={Math.round(Math.min(1, Math.max(0, valor)) * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full w-full origin-left bg-sky-500 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${Math.min(1, Math.max(0, valor))})` }} />
    </div>
  );
}

/** Duraciones, números y fechas: una sola forma en toda la app (A11-11, ver lib/formato.ts). */
export { fecha, haceCuanto, hora, numero, segundos } from "@/lib/formato";

/** En Windows el servidor arma rutas con «\» (path.relative): se parten igual, si no el navegador vería
 *  un solo segmento y los archivos relativos de la página (p. ej. la vista previa) apuntarían a otra carpeta. */
export function archivo(rutaRelativaADatos: string, descargar = false) {
  return `/api/archivos/${rutaRelativaADatos.split(/[\\/]/).map(encodeURIComponent).join("/")}${descargar ? "?descargar" : ""}`;
}

export function Aviso({ tipo = "info", children }: { tipo?: "info" | "error" | "ok" | "alerta"; children: React.ReactNode }) {
  const c = { info: "border-sky-800 bg-sky-950/50", error: "border-red-800 bg-red-950/50", ok: "border-emerald-800 bg-emerald-950/50", alerta: "border-amber-700 bg-amber-950/50" }[tipo];
  return <div className={`rounded-lg border px-3 py-2 text-sm ${c}`} role={tipo === "error" ? "alert" : "status"}>{children}</div>;
}

/**
 * El motor (worker) no da señales. En la app de escritorio basta con cerrarla y abrirla; en desarrollo,
 * `pnpm run dev:up` enciende la web y el motor juntos (UX-15).
 */
export function MotorApagado({ escritorio }: { escritorio?: boolean }) {
  const t = useTranslations("comun");
  return (
    <Aviso tipo="alerta">
      <p className="font-medium">{t("motorApagado")}</p>
      {escritorio
        ? <p className="mt-1">{t("motorEscritorio")}</p>
        : <p className="mt-1">{t.rich("motorDev", { code: (c) => <code>{c}</code> })}</p>}
    </Aviso>
  );
}

/** «Cargando…» igual en todas las pantallas, y anunciado al lector de pantalla. */
export function Cargando({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("comun");
  return <p className="text-sm text-tenue" role="status">{children ?? t("cargando")}</p>;
}

/**
 * Lo que una acción de tarjeta de video dice antes de su botón (cuánto tarda, qué hace). El aviso de
 * «guarda antes» y su casilla se quitaron a pedido del dueño (docs/DECISIONES.md §63): ninguna acción
 * espera a que se marque nada.
 */
export interface GuardeAntes {
  /** Siempre true: nada que marcar antes de usar la tarjeta. */
  guardado: true;
  /** id del texto que va antes del botón. */
  idAviso: string;
  /** id de la línea «Falta: …» (la nombra el botón con aria-describedby). */
  idFalta: string;
}

export function useGuardeAntes(): GuardeAntes {
  const base = useId();
  return { guardado: true, idAviso: `${base}-aviso-tarjeta`, idFalta: `${base}-falta` };
}

/** El texto de la acción, si trae uno. Va encima del botón. */
export function AvisoTarjeta({ g, children }: { g: GuardeAntes; children?: React.ReactNode }) {
  if (!children) return null;
  return <div id={g.idAviso} className="text-sm text-tenue">{children}</div>;
}

/** «Volver a intentar» de un trabajo. */
export function BotonReintentar({ onClick, disabled, className = "boton", texto }: { usaGpu?: boolean; onClick: () => void; disabled?: boolean; className?: string; texto?: string }) {
  const t = useTranslations("comun");
  return <button type="button" className={className} disabled={disabled} onClick={onClick}>{texto ?? t("volverAIntentar")}</button>;
}

/** «Falta: …» junto al botón apagado (UX-31): una sola forma de decirlo en toda la app. */
export function LineaFalta({ id, faltan }: { id: string; faltan: readonly string[] }) {
  const t = useTranslations("comun");
  const idioma = useLocale();
  if (!faltan.length) return null;
  // «a, b y c» / «a, b, and c», según el idioma.
  const lista = new Intl.ListFormat(idioma, { type: "conjunction" }).format(faltan);
  return <p id={id} className="text-xs text-amber-300" role="status">{t("falta", { lista })}</p>;
}

/** Lo que falta para la acción. */
export function faltanConGuardar(_g: GuardeAntes, otros: readonly string[] = []): string[] {
  return [...otros];
}
