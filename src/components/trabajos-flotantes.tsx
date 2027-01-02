"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useExplicarError, useNombreTipo } from "@/i18n/textos";
import { OfrecerAviso } from "./avisar-afuera";
import { Aviso, BotonReintentar, Estado, postJson, useSondeo } from "./comun";
import { AvisarFallo } from "./dialogo-opinion";

interface Trabajo {
  id: string;
  tipo: string;
  motor: string;
  usaGpu: boolean;
  /** No se pausa ni se repite (gasta una suscripción): sólo se puede detener. */
  soloAMano: boolean;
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
export interface DatosTareas { webs?: { tarea: string; nombre: string; id?: string; error: boolean }[]; ahora: number; workerVivo: boolean; trabajos: Trabajo[] }

const CLAVE = "geeper.tareas.abierto";
type Accion = "pausar" | "reanudar" | "cancelar" | "relanzar";
const enCurso = (t: Trabajo) => t.estado === "pendiente" || t.estado === "corriendo";
const seCorto = (t: Pick<Trabajo, "estado">) => ["fallido", "interrumpido", "cancelado"].includes(t.estado);

const ORDEN = ["corriendo", "pausado", "pendiente", "fallido", "interrumpido", "cancelado"];
/** Lo que está en marcha siempre arriba; después lo pausado, la fila y lo que se puede volver a intentar. */
export function ordenarTareas<T extends { estado: string }>(lista: readonly T[]): T[] {
  const lugar = (t: T) => (ORDEN.indexOf(t.estado) + ORDEN.length + 1) % (ORDEN.length + 1);
  return [...lista].sort((a, b) => lugar(a) - lugar(b));
}

function transcurrido(desde: string | null, ahora: number): string {
  if (!desde) return "";
  const s = Math.max(0, Math.round((ahora - new Date(desde).getTime()) / 1000));
  if (s >= 48 * 3600) return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

/** Segundos que le faltan, según lo que lleva; null si apenas empieza y no se puede saber. */
export function segundosQueFaltan({ iniciado, progreso }: Pick<Trabajo, "iniciado" | "progreso">, ahora: number): number | null {
  if (!iniciado || progreso < 0.05 || progreso >= 1) return null;
  return Math.max(0, Math.round(((ahora - new Date(iniciado).getTime()) / 1000) * (1 - progreso) / progreso));
}

/** «faltan unos 4 min», o vacío si todavía no se sabe. */
export function useFalta() {
  const tr = useTranslations("flotantes");
  return (t: Pick<Trabajo, "iniciado" | "progreso">, ahora: number) => {
    const s = segundosQueFaltan(t, ahora);
    if (s === null) return "";
    return s < 60 ? tr("faltaPoco") : s < 3600 ? tr("faltaMin", { n: Math.round(s / 60) }) : tr("faltaHoras", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
  };
}

export function BarraTarea({ nombre, progreso }: { nombre: string; progreso: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, progreso)) * 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800" role="progressbar" aria-label={nombre} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full w-full origin-left bg-sky-500 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(pct, 2) / 100})` }} />
    </div>
  );
}

function Botones({ t, hacer, quitar }: { t: Trabajo; hacer: (id: string, accion: Accion) => Promise<void>; quitar: (id: string) => void }) {
  const tr = useTranslations("flotantes");
  const tt = useTranslations("trabajos");
  const [enviando, setEnviando] = useState(false);
  const pedir = async (accion: Accion) => {
    setEnviando(true);
    await hacer(t.id, accion);
    setEnviando(false);
  };
  const clase = "boton px-2.5! py-1! text-xs!";
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {enCurso(t) && !t.soloAMano && (
        <button type="button" className={clase} disabled={enviando} title={tt(t.estado === "corriendo" ? "pausarCorriendo" : "pausarPendiente")} onClick={() => void pedir("pausar")}>{tt("pausar")}</button>
      )}
      {t.estado === "pausado" && <button type="button" className={`${clase} boton-primario`} disabled={enviando} onClick={() => void pedir("reanudar")}>{tt("reanudar")}</button>}
      {(enCurso(t) || t.estado === "pausado") && (
        <button type="button" className={`${clase} boton-peligro`} disabled={enviando} onClick={() => void pedir("cancelar")}>{tt(t.estado === "corriendo" ? "detener" : "quitarDeFila")}</button>
      )}
      {seCorto(t) && !t.soloAMano && <BotonReintentar className={`${clase} boton-primario`} disabled={enviando} onClick={() => void pedir("relanzar")} />}
      {seCorto(t) && <button type="button" className={clase} onClick={() => quitar(t.id)}>{tr("ocultar")}</button>}
      {(t.estado === "fallido" || t.estado === "interrumpido") && <AvisarFallo trabajoId={t.id} className="text-xs text-tenue underline hover:text-white" />}
    </div>
  );
}

function Fila({ t, ahora, espera, children }: { t: Trabajo; ahora: number; espera?: Trabajo; children: React.ReactNode }) {
  const pct = Math.round(Math.min(1, Math.max(0, t.progreso)) * 100);
  const fallo = t.estado === "fallido" || t.estado === "interrumpido";
  const hecho = t.estado === "hecho";
  const tr = useTranslations("flotantes");
  const nombreTipo = useNombreTipo();
  const nombre = nombreTipo(t.tipo);
  const etapaSimple = useEtapaSimple();
  const explicarError = useExplicarError();
  const falta = useFalta();
  const texto = t.estado === "pendiente" ? (espera ? tr("esperaA", { nombre: nombreTipo(espera.tipo) }) : t.etapa ? etapaSimple(t.etapa) : tr("enFila"))
    : t.estado === "pausado" ? tr("enPausa")
    : fallo ? (t.error ? explicarError(t.error).simple : tr("fallo"))
    : hecho ? tr("terminado")
    : t.estado === "cancelado" ? tr("cancelado")
    : t.etapa ? etapaSimple(t.etapa) : tr("trabajando");
  return (
    <li className="space-y-1 py-2">
      <div className="flex items-center gap-2 text-sm">
        <Estado valor={t.estado} />
        <span className="min-w-0 truncate font-medium" title={nombre}>{nombre}</span>
        {t.estado === "corriendo" && <span className="ml-auto shrink-0 text-xs font-medium tabular-nums">{pct}%</span>}
      </div>
      {t.proyecto && <Link href={`/proyectos/${t.proyecto.id}`} className="block truncate text-xs text-tenue underline hover:text-white" title={t.proyecto.nombre}>{t.proyecto.nombre}</Link>}
      <p className={`line-clamp-2 text-xs ${fallo ? "text-red-300" : hecho ? "text-emerald-300" : "text-tenue"}`}>
        {fallo ? "✗ " : hecho ? "✓ " : ""}{texto}
        {t.estado === "corriendo" && <span className="tabular-nums text-tenue"> · {[transcurrido(t.iniciado, ahora), falta(t, ahora)].filter(Boolean).join(" · ")}</span>}
      </p>
      {/* Sólo lo que está en marcha lleva barra: en la fila todavía no hay avance que mostrar. */}
      {t.estado === "corriendo" && <BarraTarea nombre={nombre} progreso={t.progreso} />}
      {children}
    </li>
  );
}

/**
 * Panel flotante (abajo a la derecha, en todas las páginas) con las tareas en curso y su avance. Aparece
 * solo cuando hay algo trabajando o que acaba de terminar; se puede achicar a una pastilla. Pide al llegar
 * un aviso de trabajos (WEB-13) y, sin canal, cada 2 s mientras hay tareas y cada 10 s si no.
 */
export function TrabajosFlotantes() {
  const ruta = usePathname();
  return ruta === "/trabajos" ? null : <PanelFlotante />;
}

/** Si está abierto. Lo que se eligió la última vez (no se dibuja nada hasta que llegan datos: no choca con el servidor). */
function usePanelAbierto(): [boolean, (v: boolean) => void] {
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
  return [abierto, cambiar];
}

type WebEnMarcha = NonNullable<DatosTareas["webs"]>[number];

/** Qué dice la cabecera según lo que hay en la lista. */
function useTituloPanel() {
  const tr = useTranslations("flotantes");
  const sites = useTranslations("shadySites");
  const deWebs = (webs: WebEnMarcha[]) => sites(webs.some((x) => !x.id && !x.error) ? "fondo.titulo" : webs.some((x) => x.error) ? "revisarWebs" : "fondo.lista");
  return (lista: Trabajo[], webs: WebEnMarcha[]) => {
    const activos = lista.filter(enCurso).length;
    const corriendo = lista.filter((t) => t.estado === "corriendo").length;
    if (activos) return tr("resumen", { n: corriendo, espera: activos - corriendo });
    if (webs.length) return deWebs(webs);
    const pausadas = lista.filter((t) => t.estado === "pausado").length;
    if (pausadas) return tr("pausadas", { n: pausadas });
    return tr(lista.some(seCorto) ? "porReintentar" : "terminadas");
  };
}

function EnlaceWeb({ x }: { x: WebEnMarcha }) {
  const tr = useTranslations("flotantes");
  const sites = useTranslations("shadySites");
  return (
    <Link className="flex min-h-9 items-center gap-2 px-3 pb-2 text-xs text-enlace" href={x.id ? "/webs/" + encodeURIComponent(x.id) : "/trabajos"}>
      <span className="truncate">{x.nombre}</span>
      <span className="ml-auto shrink-0">{x.id ? sites("fondo.abrir") : x.error ? sites("revisarWebs") : tr("ver")}</span>
    </Link>
  );
}

function UltimaTarea({ t }: { t: Trabajo }) {
  const nombreTipo = useNombreTipo();
  return (
    <Link href={t.proyecto ? `/proyectos/${t.proyecto.id}` : "/trabajos"} className={`flex min-h-9 items-center gap-1.5 px-3 pb-2 text-xs ${t.estado === "hecho" ? "text-emerald-300" : "text-red-300"}`}>
      <span aria-hidden>{t.estado === "hecho" ? "✓" : "✗"}</span>
      <span className="min-w-0 truncate underline">{t.proyecto?.nombre ?? nombreTipo(t.tipo)}</span>
    </Link>
  );
}

function Detalle({ datos, lista, error, children }: { datos: DatosTareas; lista: Trabajo[]; error: string | null; children: (t: Trabajo) => React.ReactNode }) {
  const tr = useTranslations("flotantes");
  const activos = lista.filter(enCurso);
  const corriendo = lista.filter((t) => t.estado === "corriendo");
  return (
    <div className="border-t border-borde px-3">
      {activos.length > 0 && <OfrecerAviso />}
      {!datos.workerVivo && activos.length > 0 && (
        <p className="pt-2 text-xs text-amber-300">{tr("noResponde")}</p>
      )}
      {error && <div className="pt-2"><Aviso tipo="error">{error}</Aviso></div>}
      <ul className="max-h-[50dvh] divide-y divide-borde overflow-y-auto overscroll-contain">
        {lista.map((t) => (
          <Fila key={t.id} t={t} ahora={datos.ahora} espera={corriendo.find((c) => c.motor === t.motor)}>
              {children(t)}
          </Fila>
        ))}
      </ul>
      <div className="py-2 text-right text-xs"><Link href="/trabajos" className="text-tenue underline hover:text-white">{tr("verTodas")}</Link></div>
    </div>
  );
}

function PanelFlotante() {
  const tr = useTranslations("flotantes");
  const titulo = useTituloPanel();
  // WEB-13: pide al llegar un aviso de trabajos; sin canal, cada 2 s con tareas y cada 10 s sin ellas.
  // useSondeo ya no pide con la pestaña oculta y se pone al día al volver.
  const { datos, recargar } = useSondeo<DatosTareas>("/api/trabajos/activos", (d) => (d?.trabajos.length || d?.webs?.length ? 2000 : 10_000), ["trabajos"]);
  const [abierto, cambiar] = usePanelAbierto();
  const nombreTipo = useNombreTipo();
  const [error, setError] = useState<string | null>(null);
  const [ocultas, setOcultas] = useState<string[]>([]);
  async function hacer(id: string, accion: Accion) {
    setError(null);
    try {
      await postJson(`/api/trabajos/${id}`, { accion });
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  // Una oculta vuelve si se intenta otra vez: ya no es la misma noticia.
  const lista = ordenarTareas((datos?.trabajos ?? []).filter((t) => !(seCorto(t) && ocultas.includes(t.id))));
  const webs = datos?.webs ?? [];
  if (!lista.length && !webs.length) return null;
  const activos = lista.filter(enCurso);
  const corriendo = lista.filter((t) => t.estado === "corriendo");
  // Achicado y sin nada en marcha, dice qué acaba de pasar en vez de sólo «Tareas terminadas».
  const ultima = abierto || activos.length ? undefined : lista.findLast((t) => t.estado === "hecho" || (seCorto(t) && t.estado !== "cancelado"));
  return (
    <aside aria-label={tr("aria")} className="trabajos-flotantes fixed bottom-2 right-4 z-40 w-[min(22rem,calc(100vw-2rem))] md:bottom-4 rounded-xl border border-borde bg-panel/90 shadow-2xl backdrop-blur">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" aria-expanded={abierto} onClick={() => cambiar(!abierto)}>
        {activos.length > 0 && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-400" aria-hidden />}
        <span className="font-medium">{titulo(lista, webs)}</span>
        {!abierto && corriendo[0] && <span className="text-xs tabular-nums text-tenue md:hidden">{Math.round(corriendo[0].progreso * 100)}%</span>}
        <span className="ml-auto text-xs text-tenue">{abierto ? tr("achicar") : tr("ver")}</span>
      </button>
      {/* Achicado también dice qué se está haciendo. En el teléfono es una sola línea: tapa lo menos posible. */}
      {!abierto && corriendo[0] && (
        <p className="flex gap-2 px-3 pb-2 text-xs text-tenue max-md:hidden">
          <span className="min-w-0 truncate">{nombreTipo(corriendo[0].tipo)}</span>
          <span className="ml-auto tabular-nums">{Math.round(corriendo[0].progreso * 100)}%</span>
        </p>
      )}
      {webs.slice(0, abierto ? 3 : 1).map(x => <EnlaceWeb key={x.tarea} x={x} />)}
      {ultima && <UltimaTarea t={ultima} />}
      {abierto && datos && (
        <Detalle datos={datos} lista={lista} error={error}>
          {(t) => <Botones t={t} hacer={hacer} quitar={(id) => setOcultas((o) => [...o, id])} />}
        </Detalle>
      )}
    </aside>
  );
}
