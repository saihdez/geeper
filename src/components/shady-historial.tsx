"use client";
/**
 * La barra izquierda de ShadyAI (como Codex y Claude): conversación nueva, buscar, plugins, fijados,
 * proyectos (las tareas de cada repo) y recientes, con «…» para fijar, renombrar y borrar. Y la vista de
 * Plugins: las skills y los conectores que pueden usar Claude Code y Codex.
 */
import { sinLecturasDeCache } from "@/servicios/shady/tokens";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Conector } from "@/servicios/shady/complementos";
import { BorrarCarpeta, type Borrable } from "./shady-borrar-carpeta";
import { CategoriaPlugin, ConPista } from "./shady-categoria";
import { ListaConectores } from "./shady-conectores";
import { PanelHarness } from "./shady-harness";
import { PesoSkills } from "./shady-reposo";
import type { Reposo } from "@/servicios/shady/reposo";
import { CATEGORIAS } from "@/servicios/shady/categorias";
import { pedir, postJson } from "./comun";
import type { Tokens } from "@/servicios/shady/tokens";
import type { ResumenProyecto } from "./shady-proyectos";

const patch = (url: string, cuerpo: unknown) => pedir(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

export interface ResumenCharla { id: string; titulo: string; creada: string; actualizada: string; fijada: boolean; motor: string; mensajes: number; proyecto?: string }
export interface Marca { fijada?: boolean; titulo?: string }
export interface TareaLista { pr?: { numero: number; cerradoEnGithub?: boolean }; urlPr?: string; tokens?: Tokens; id: string; repo: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; creada?: string; ayudantes?: number }
/** Las secciones de «Más» (como las de ChatGPT): cada una tiene su vista en src/components/shady-<sección>.tsx. */
export const SECCIONES = ["imagenes", "sites", "programadas", "proyectos", "mapas", "seguridad", "aprendido", "entregas"] as const;
export type Seccion = (typeof SECCIONES)[number];
export type Vista = { tipo: "nueva" } | { tipo: "charla"; id: string } | { tipo: "tarea"; id: string } | { tipo: "plugins" } | { tipo: "packs" } | { tipo: Exclude<Seccion, "mapas">; id?: string } | { tipo: "mapas"; id?: string; visor?: import("./shady-visor").VisorMapa };

interface Elemento { tokens?: Tokens; tipo: "charla" | "tarea"; id: string; titulo: string; cuando: string; fijada: boolean; repo?: string; estado?: TareaLista["estado"] }

export const PUNTO: Record<TareaLista["estado"], string> = {
  trabajando: "bg-sky-400 animate-pulse motion-reduce:animate-none",
  lista: "bg-emerald-400",
  error: "bg-red-400",
  integrada: "bg-white/25",
  descartada: "bg-white/15",
};
/** Hoy, ayer, esta semana, antes (pura): el id de «historial.<id>». */
export function grupoFecha(iso: string, ahora = new Date()): "hoy" | "ayer" | "semana" | "antes" {
  const d = new Date(iso);
  const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const t = d.getTime();
  if (t >= inicio) return "hoy";
  if (t >= inicio - 86_400_000) return "ayer";
  if (t >= inicio - 6 * 86_400_000) return "semana";
  return "antes";
}

/** Todo el historial en una lista: charlas y tareas, con sus marcas (pura). */
export function elementosHistorial(charlas: ResumenCharla[], tareas: TareaLista[], marcas: Record<string, Marca>, sinNombre = "Cambio sin nombre"): Elemento[] {
  const deCharlas = charlas.map((c): Elemento => ({ tipo: "charla", id: c.id, titulo: c.titulo, cuando: c.actualizada, fijada: c.fijada }));
  const deTareas = tareas.map((t): Elemento => ({
    tipo: "tarea", id: t.id, titulo: marcas[t.id]?.titulo ?? (t.pedido.replace(/\s+/g, " ").trim().slice(0, 60) || sinNombre),
    cuando: t.creada ?? "", fijada: !!marcas[t.id]?.fijada, repo: t.repo, estado: t.estado, ...(t.tokens ? { tokens: t.tokens } : {}),
  }));
  return [...deCharlas, ...deTareas].sort((a, b) => b.cuando.localeCompare(a.cuando));
}

interface Publicacion {
  repo: string; destino: string; base: string; rama: string; inicio: string;
  commit: string; cantidad: number; trabajos?: number; url?: string;
}

export function useHistorial() {
  const [publicaciones, setPublicaciones] = useState<Publicacion[]>([]);
  const [charlas, setCharlas] = useState<ResumenCharla[]>([]);
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [tareas, setTareas] = useState<TareaLista[]>([]);
  const recargar = useCallback(async () => {
    await Promise.all([
      pedir<{ charlas: ResumenCharla[]; marcas: Record<string, Marca> }>("/api/shady/charlas").then((r) => { setCharlas(r.charlas); setMarcas(r.marcas); }, () => {}),
      pedir<Publicacion[]>("/api/shady/repos/publicar").then(setPublicaciones, () => setPublicaciones([])),
      pedir<{ tareas: TareaLista[] }>("/api/shady/tareas").then((r) => setTareas(r.tareas), () => {}),
    ]);
  }, []);
  useEffect(() => {
    const primera = setTimeout(() => void recargar(), 0);
    // Las tareas cambian de estado solas: se mira cada 10 s.
    const reloj = setInterval(() => void recargar(), 10_000);
    return () => { clearTimeout(primera); clearInterval(reloj); };
  }, [recargar]);
  return { charlas, tareas, marcas, recargar, publicaciones };
}

function Icono({ d, className = "size-4" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true"><path d={d} /></svg>;
}
const D = {
  publicar: "M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  nueva: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  buscar: "M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z",
  packs: "M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  plugins: "M9 3v4M15 3v4M7 7h10v5a5 5 0 0 1-10 0Zm5 10v4",
  carpeta: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  flecha: "M9 6l6 6-6 6",
  puntos: "M5 12h.01M12 12h.01M19 12h.01",
  mas: "M5 5h5v5H5ZM14 5h5v5h-5ZM5 14h5v5H5ZM14 14h5v5h-5Z",
  imagenes: "M4 5h16v14H4ZM4 15l4-4 4 4 3-3 5 5M15 9h.01",
  sites: "M3 5h18v14H3ZM3 9h18M7 7h.01M10 7h.01",
  programadas: "M5 5h14v15H5ZM5 9h14M9 3v4M15 3v4M9 14l2 2 4-4",
  proyectos: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 11v5M9.5 13.5h5",
  entregas: "M3 4h18v16H3ZM9 4v16M15 4v16M5 8h2M11 11h2M17 15h2",
  mapas: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14",
  seguridad: "M12 3 4 6v6c0 4.5 3.2 7.7 8 9 4.8-1.3 8-4.5 8-9V6ZM9 12l2 2 4-4",
  aprendido: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.5 1 2.5h6c0-1 .3-1.9 1-2.5A6 6 0 0 0 12 3Z",
};

export const FILA = "group flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.06] aria-[current=true]:bg-white/[.09]";

function EnlacePr({ url }: { url: string }) {
  const t = useTranslations("shady.historial");
  const rutaPr = url?.match(/^https:\/\/github\.com(\/[\w.-]+\/[\w.-]+\/pull\/\d+)$/)?.[1];
  if (!rutaPr) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{t("verPr")}</a>
      <a className="text-zinc-400 hover:underline" href={`https://github.com/login?return_to=${encodeURIComponent(rutaPr)}`}
        target="_blank" rel="noopener noreferrer">{t("accesoPr")}</a>
    </div>
  );
}

type ResultadoPublicacion = { repo: string; url?: string; error?: string };

function usePublicacion(historial: ReturnType<typeof useHistorial>) {
  const t = useTranslations("shady.historial");
  const ventana = useRef<HTMLDialogElement>(null);
  const [repo, setRepo] = useState<string>();
  const titulo = repo ? t("publicarRepo", { repo }) : t("tituloLote");
  const [planes, setPlanes] = useState<Publicacion[]>([]);
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<"revisando" | "publicando" | null>(null);
  const [error, setError] = useState("");
  const [resultados, setResultados] = useState<ResultadoPublicacion[]>([]);
  const lote = planes.filter(p => !excluidos.includes(p.repo));
  const sinIntegrar = historial.tareas.filter(tarea => lote.some(p => p.repo === tarea.repo) &&
    ["trabajando", "lista", "error"].includes(tarea.estado)).length;

  async function revisar(destino?: string) {
    setRepo(destino);
    ventana.current?.showModal();
    setOcupado("revisando");
    setError("");
    setResultados([]);
    setPlanes([]);
    setExcluidos([]);
    try {
      const filtro = destino ? `&repo=${encodeURIComponent(destino)}` : "";
      const actuales = await pedir<Publicacion[]>(`/api/shady/repos/publicar?revisar=1${filtro}`);
      // Versiones anteriores devuelven todos los repos aunque se envíe el filtro.
      setPlanes(actuales.filter(p => p.commit && (!destino || p.repo === destino)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  async function subir() {
    if (ocupado || !lote.length) return;
    setOcupado("publicando");
    setError("");
    try {
      const ruta = "/api/shady/repos/publicar";
      if (lote.every(p => p.trabajos !== undefined)) {
        setResultados(await postJson<ResultadoPublicacion[]>(ruta, { lote }));
      } else {
        // El servicio anterior sigue activo hasta que terminen las tareas en curso.
        const actuales = await pedir<Publicacion[]>(ruta);
        const coincide = (p: Publicacion) => actuales.some(a => a.repo === p.repo && a.destino === p.destino &&
          a.inicio === p.inicio && a.commit === p.commit && a.base === p.base && a.rama === p.rama);
        if (!lote.every(coincide)) throw new Error(t("cambioLote"));
        setResultados(await Promise.all(lote.map(async p => {
          try {
            const { url } = await postJson<{ url: string }>(ruta, p);
            return { repo: p.repo, url };
          } catch (e) {
            return { repo: p.repo, error: e instanceof Error ? e.message : String(e) };
          }
        })));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
      void historial.recargar();
    }
  }

  const dialogo = (
      <dialog ref={ventana} aria-label={titulo} onCancel={e => { if (ocupado) e.preventDefault(); }}
        className="m-auto max-h-[85dvh] w-[min(32rem,92vw)] overflow-auto rounded-2xl border border-borde bg-fondo p-5 text-inherit shadow-xl backdrop:bg-black/60">
        <h2 className="font-semibold">{titulo}</h2>
        <div className="mt-3 space-y-3 text-sm [overflow-wrap:anywhere]" aria-live="polite">
          {ocupado && <p>{t(ocupado)}</p>}
          {error && <p role="alert">{error}</p>}
          {resultados.map(r => (
            <div key={r.repo}>
              <strong>{r.repo}</strong>
              {r.url ? <EnlacePr url={r.url} /> : <p role="alert">{r.error}</p>}
            </div>
          ))}
          {!ocupado && !error && !resultados.length && (planes.length ? <>
            <p className="text-tenue">{t("explicarLote")}</p>
            {planes.map(p => (
              <label key={p.repo} className="flex items-start gap-3 rounded-xl border border-borde p-3 has-[input]:cursor-pointer">
                {!repo && <input type="checkbox" className="mt-1" checked={!excluidos.includes(p.repo)}
                  onChange={e => setExcluidos(e.target.checked ? excluidos.filter(r => r !== p.repo) : [...excluidos, p.repo])} />}
                <span>
                  <strong>{p.destino}</strong>
                  <span className="block">{p.trabajos === undefined ? t("commitsLote", { n: p.cantidad }) : t("totalLote", { trabajos: p.trabajos, commits: p.cantidad })}</span>
                  <span className="block text-xs text-tenue">{p.rama} · {p.commit.slice(0, 8)} → {p.base}</span>
                </span>
              </label>
            ))}
            {!!sinIntegrar && <p className="text-tenue">{t("fueraLote", { n: sinIntegrar })}</p>}
          </> : <p>{t("sinPendientes")}</p>)}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="boton" disabled={!!ocupado} onClick={() => ventana.current?.close()}>
            {t(resultados.length || error || !planes.length ? "cerrarLote" : "cancelarPublicacion")}
          </button>
          {!ocupado && (error || resultados.some(r => r.error) ?
            <button type="button" className="boton boton-primario" onClick={() => void revisar(repo)}>{t("revisarLote")}</button> :
            !resultados.length && !!planes.length && <button type="button" className="boton boton-primario" disabled={!lote.length} onClick={() => void subir()}>{repo ? t("subir") : t("subirLote", { n: lote.length })}</button>)}
        </div>
      </dialog>
  );
  return { dialogo, revisar, ocupado };
}

interface RevisionPendiente {
  rama: string; revision: string; trabajos: number; diff: string; recortado: boolean;
}

function CambiosPendientes({ repo, recargar, publicar }: {
  repo: string; recargar: () => Promise<void>; publicar: () => void;
}) {
  const t = useTranslations("shady.historial");
  const ventana = useRef<HTMLDialogElement>(null);
  const [datos, setDatos] = useState<RevisionPendiente>();
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ruta = `/api/shady/repos/pendientes?repo=${encodeURIComponent(repo)}`;

  async function abrir() {
    setConfirmar(false);
    setDatos(undefined);
    setError("");
    setOcupado(true);
    ventana.current?.showModal();
    try {
      setDatos(await pedir<RevisionPendiente>(ruta));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function descartar() {
    if (!datos || !confirmar || ocupado) return;
    setOcupado(true);
    try {
      await postJson(ruta, { accion: "revertir", revision: datos.revision });
      ventana.current?.close();
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConfirmar(false);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <button type="button" className="ml-5 px-2 py-1 text-xs text-tenue hover:underline" aria-haspopup="dialog"
        aria-label={t("verPendientesRepo", { repo })} onClick={() => void abrir()}>{t("verPendientes")}</button>
      <dialog ref={ventana} aria-label={t("verPendientesRepo", { repo })} onCancel={e => { if (ocupado) e.preventDefault(); }}
        className="m-auto max-h-[88dvh] w-[min(54rem,92vw)] overflow-auto rounded-2xl border border-borde bg-fondo p-5 text-inherit shadow-xl backdrop:bg-black/60">
        <h2 className="font-semibold">{t("verPendientesRepo", { repo })}</h2>
        {datos && <>
          <p className="my-2 text-sm text-tenue">{t("detallePendiente", { n: datos.trabajos, rama: datos.rama })}</p>
          <pre dir="ltr" className="max-h-[50dvh] overflow-auto rounded-lg border border-borde p-3 text-xs">{datos.diff}</pre>
          {datos.recortado && <p className="text-sm">{t("diffParcial")}</p>}
          {confirmar && <p className="mt-3 text-sm" role="alert">{t("confirmarReversion", { repo, rama: datos.rama })}</p>}
        </>}
        {ocupado && <p role="status">{t(confirmar ? "revirtiendo" : "revisando")}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="boton" disabled={ocupado} onClick={() => confirmar ? setConfirmar(false) : ventana.current?.close()}>
            {t(confirmar ? "cancelarPublicacion" : "cerrarLote")}
          </button>
          {datos && !error && <>
            <button type="button" className="boton boton-peligro" disabled={ocupado}
              onClick={() => confirmar ? void descartar() : setConfirmar(true)}>{t(confirmar ? "siRevertir" : "descartarPendientes")}</button>
            {!confirmar && <button type="button" className="boton boton-primario" disabled={ocupado}
              onClick={() => { ventana.current?.close(); publicar(); }}>{t("publicarRepo", { repo })}</button>}
          </>}
        </div>
      </dialog>
    </>
  );
}

/**
 * «Cambios por repo»: las tareas sin fijar de cada repo (con los repos activos y los que tienen algo por publicar),
 * sin las carpetas vacías de repos sin tareas, y el enlace al PR de cada uno (el publicado o el de una tarea).
 */
export function cambiosPorRepo(elementos: Elemento[], repos: string[], lista: Publicacion[], tareas: TareaLista[]) {
  // Los PR terminados siguen en Buscar y Fijados, fuera de la lista de trabajo.
  const cerrados = new Set(tareas.filter(t => t.pr && (t.estado === "integrada" || t.estado === "descartada" || t.pr.cerradoEnGithub)).map(t => t.id));
  const publicaciones = new Map(lista.map(p => [p.repo, p]));
  // El historial conserva la carpeta aunque el repo ya no admita cambios.
  const porRepo = new Map<string, Elemento[]>();
  for (const r of [...repos, ...publicaciones.keys()]) porRepo.set(r, []);
  for (const e of elementos) {
    if (e.tipo !== "tarea" || e.fijada || !e.repo || cerrados.has(e.id)) continue;
    if (!porRepo.has(e.repo)) porRepo.set(e.repo, []);
    porRepo.get(e.repo)!.push(e);
  }
  for (const [r, deRepo] of porRepo) if (!deRepo.length && !publicaciones.get(r)?.commit && !tareas.some(t => t.repo === r && !cerrados.has(t.id))) porRepo.delete(r);
  const enlaces = new Map<string, string>();
  for (const p of publicaciones.values()) if (p.url) enlaces.set(p.repo, p.url);
  for (const tarea of tareas) {
    if (!cerrados.has(tarea.id) && tarea.urlPr && !enlaces.has(tarea.repo)) enlaces.set(tarea.repo, tarea.urlPr);
  }
  return { publicaciones, porRepo, enlaces };
}

export function BarraShady({ vista, ir, repos, historial, proyectos = [], porConfirmar = 0 }: {
  vista: Vista;
  ir: (v: Vista) => void;
  repos: string[];
  historial: ReturnType<typeof useHistorial>;
  /** Los proyectos (carpetas de conversaciones con sus instrucciones): src/components/shady-proyectos.tsx. */
  proyectos?: ResumenProyecto[];
  /** Reglas de «Lo aprendido» que esperan el «sí». */
  porConfirmar?: number;
}) {
  const t = useTranslations("shady.historial");
  const [buscando, setBuscando] = useState(false);
  const [mas, setMas] = useState(false);
  const abiertoMas = mas || vista.tipo === "plugins" || vista.tipo === "packs" || SECCIONES.some((x) => x === vista.tipo);
  const [busqueda, setBusqueda] = useState("");
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({ proyectos: false });
  const [error, setError] = useState<string | null>(null);
  const elementos = useMemo(() => elementosHistorial(historial.charlas, historial.tareas, historial.marcas, t("sinNombre")), [historial.charlas, historial.tareas, historial.marcas, t]);
  const q = busqueda.trim().toLowerCase();
  const encontrados = q ? elementos.filter((e) => `${e.titulo} ${e.repo ?? ""}`.toLowerCase().includes(q)) : [];
  const fijados = elementos.filter((e) => e.fijada);
  // Las de un proyecto se ven dentro de su proyecto, no repetidas por fecha.
  const enProyecto = new Set(proyectos.flatMap((p) => p.charlas.map((c) => c.id)));
  const charlas = elementos.filter((e) => e.tipo === "charla" && !e.fijada && !enProyecto.has(e.id));
  const { dialogo, revisar, ocupado } = usePublicacion(historial);
  const { publicaciones, porRepo, enlaces } = cambiosPorRepo(elementos, repos, historial.publicaciones, historial.tareas);
  const grupos = new Map<ReturnType<typeof grupoFecha>, Elemento[]>();
  for (const c of charlas) { const g = grupoFecha(c.cuando); grupos.set(g, [...(grupos.get(g) ?? []), c]); }

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    await historial.recargar();
  };
  const borrarUna = async (e: Borrable) => {
    if (e.tipo === "charla") return pedir(`/api/shady/charlas/${e.id}`, { method: "DELETE" });
    await postJson(`/api/shady/tareas/${e.id}/borrar`, {});
    await pedir(`/api/shady/marcas/${e.id}`, { method: "DELETE" });
  };
  const alBorrarCarpeta = async (borradas: Borrable[]) => {
    if (borradas.some(actual)) ir({ tipo: "nueva" });
    await historial.recargar();
  };
  const actual = (e: Borrable) => vista.tipo === e.tipo && "id" in vista && vista.id === e.id;
  const fila = (e: Elemento) => (
    <FilaHistorial key={`${e.tipo}:${e.id}`} e={e} actual={actual(e)} abrir={() => ir({ tipo: e.tipo, id: e.id })}
      fijar={() => accion(() => patch(e.tipo === "charla" ? `/api/shady/charlas/${e.id}` : `/api/shady/marcas/${e.id}`, { fijada: !e.fijada }))}
      renombrar={(titulo) => accion(() => patch(e.tipo === "charla" ? `/api/shady/charlas/${e.id}` : `/api/shady/marcas/${e.id}`, { titulo }))}
      borrar={() => accion(async () => {
        await borrarUna(e);
        if (actual(e)) ir({ tipo: "nueva" });
      })} />
  );
  const seccion = (clave: string, titulo: string, contenido: React.ReactNode) => (
    <div key={clave} className="pt-3">
      <button type="button" className="flex w-full items-center gap-1 px-2.5 pb-1 text-xs font-medium text-tenue" aria-expanded={!cerrados[clave]}
        onClick={() => setCerrados((c) => ({ ...c, [clave]: !c[clave] }))}>
        {titulo}
        <Icono d={D.flecha} className={`size-3 transition-transform duration-150 ${cerrados[clave] ? "" : "rotate-90"}`} />
      </button>
      {!cerrados[clave] && contenido}
    </div>
  );

  const cuenta = porConfirmar > 0 && <span className="ml-auto rounded-full bg-white/10 px-2 text-xs tabular-nums"><span aria-hidden="true">{porConfirmar}</span><span className="sr-only">{t("porConfirmar", { n: porConfirmar })}</span></span>;

  function barraBusqueda() {
    return (
      <div className="space-y-0.5">
        <button type="button" className={FILA} aria-current={vista.tipo === "nueva"} onClick={() => ir({ tipo: "nueva" })}><Icono d={D.nueva} />{t("nueva")}</button>
        <button type="button" className={FILA} aria-expanded={buscando} onClick={() => { setBuscando((b) => !b); setBusqueda(""); }}><Icono d={D.buscar} />{t("buscar")}</button>
        {buscando && (
          <div className="px-1 pb-1">
            <label className="sr-only" htmlFor="buscar-historial">{t("buscarEtiqueta")}</label>
            <input id="buscar-historial" autoFocus className="campo w-full py-1.5 text-base sm:text-sm" placeholder={t("buscarPlaceholder")} value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setBuscando(false); setBusqueda(""); } }} />
          </div>
        )}
        <button type="button" className={FILA} aria-expanded={abiertoMas} onClick={() => setMas((m) => !m)}><Icono d={D.mas} />{t("mas")}{!abiertoMas && cuenta}</button>
        {abiertoMas && (
          <div className="ml-3 space-y-0.5 border-l border-white/[.08] pl-1.5">
            <button type="button" className={FILA} aria-current={vista.tipo === "plugins"} onClick={() => ir({ tipo: "plugins" })}><Icono d={D.plugins} />{t("plugins")}</button>
            <button type="button" className={FILA} aria-current={vista.tipo === "packs"} onClick={() => ir({ tipo: "packs" })}><Icono d={D.packs} />{t("packs")}</button>
            {SECCIONES.map((x) => (
              <button key={x} type="button" className={FILA} aria-current={vista.tipo === x} onClick={() => ir({ tipo: x })}><Icono d={D[x]} />{t(`secciones.${x}`)}{x === "aprendido" && cuenta}</button>
            ))}
          </div>
        )}
      </div>
    );
  }

  function resultadosHistorial() {
    return (
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {q ? (
          <div className="pt-3">
            <p className="px-2.5 pb-1 text-xs font-medium text-tenue">{encontrados.length ? t("resultados", { n: encontrados.length }) : t("nada")}</p>
            {encontrados.map(fila)}
          </div>
        ) : (
          <>
            {fijados.length > 0 && seccion("fijados", t("fijados"), fijados.map(fila))}
            {seccion("misProyectos", t("proyectos"), (
              <>
                {proyectos.map((p) => (
                  <div key={p.id}>
                    <div className="flex items-center">
                      <button type="button" className={`${FILA} flex-1`} aria-current={vista.tipo === "proyectos" && vista.id === p.id} onClick={() => ir({ tipo: "proyectos", id: p.id })}>
                        <Icono d={D.carpeta} /><span className="truncate">{p.nombre}</span>{p.charlas.length > 0 && <span className="ml-auto text-xs text-tenue">{p.charlas.length}</span>}
                      </button>
                      <BorrarCarpeta carpeta={p.nombre} lista={p.charlas.map((c) => ({ id: c.id, tipo: "charla" as const }))} borrarUna={borrarUna} alTerminar={alBorrarCarpeta} />
                    </div>
                    {p.charlas.length > 0 && (
                      <div className="pl-3">
                        {p.charlas.slice(0, 5).map((c) => (
                          <button key={c.id} type="button" className={`${FILA} text-tenue`} aria-current={vista.tipo === "charla" && vista.id === c.id} onClick={() => ir({ tipo: "charla", id: c.id })}>
                            <span className="truncate">{c.titulo || t("sinNombre")}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <button type="button" className={`${FILA} text-tenue`} onClick={() => ir({ tipo: "proyectos" })}><Icono d={D.proyectos} />{t("nuevoProyecto")}</button>
              </>
            ))}
            {porRepo.size > 0 && seccion("proyectos", t("cambiosPorRepo"), <>
              {historial.publicaciones.some(p => p.commit) && (
                <button type="button" className="boton mx-2 my-1 text-xs" disabled={!!ocupado} onClick={() => void revisar()}>{t("publicar")}</button>
              )}
              {[...porRepo].map(([r, lista]) => (
                <div key={r}>
                  <div className="flex items-center">
                    <button type="button" className={`${FILA} flex-1 text-tenue`} aria-expanded={!cerrados[`repo:${r}`]} onClick={() => setCerrados((c) => ({ ...c, [`repo:${r}`]: !c[`repo:${r}`] }))}>
                      <Icono d={D.carpeta} /><span className="truncate">{r}</span>{lista.length > 0 && <span className="ml-auto text-xs">{lista.length}</span>}
                    </button>
                    {publicaciones.get(r)?.commit && (
                      <button type="button" className="boton-redondo shrink-0 text-tenue" disabled={!!ocupado}
                        aria-label={t("publicarRepo", { repo: r })} title={t("publicarRepo", { repo: r })}
                        aria-haspopup="dialog" onClick={() => void revisar(r)}>
                        <Icono d={D.publicar} className="size-3.5" />
                      </button>
                    )}
                    <BorrarCarpeta carpeta={r} lista={lista} borrarUna={borrarUna} alTerminar={alBorrarCarpeta} />
                  </div>
                  {!cerrados[`repo:${r}`] && publicaciones.get(r)?.commit && (
                    <CambiosPendientes repo={r} recargar={historial.recargar} publicar={() => void revisar(r)} />
                  )}
                  {enlaces.has(r) && <div className="ml-3 px-2 py-1 text-xs"><EnlacePr url={enlaces.get(r)!} /></div>}
                  {!cerrados[`repo:${r}`] && <div className="pl-3">{lista.map(fila)}</div>}
                </div>
              ))}
            </>)}
            {dialogo}
            {[...grupos].map(([g, lista]) => seccion(g, t(g), lista.map(fila)))}
            {!elementos.length && <p className="px-2.5 pt-4 text-xs text-tenue">{t("vacio")}</p>}
          </>
        )}
        {error && <p className="px-2.5 pt-2 text-xs text-naranja">{error}</p>}
      </div>
    );
  }

  return (
    <nav aria-label={t("nav")} className="flex h-full min-h-0 flex-col">
      {barraBusqueda()}
      {resultadosHistorial()}
    </nav>
  );
}

function FilaHistorial({ e, actual, abrir, fijar, renombrar, borrar }: {
  e: Elemento; actual: boolean; abrir: () => void; fijar: () => void; renombrar: (t: string) => void; borrar: () => void;
}) {
  const t = useTranslations("shady.historial");
  const consumo = useTranslations("shady.estado");
  const [menu, setMenu] = useState(false);
  const [editando, setEditando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [titulo, setTitulo] = useState(e.titulo);
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fuera = (ev: PointerEvent) => { if (!caja.current?.contains(ev.target as Node)) { setMenu(false); setConfirmar(false); } };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") { setMenu(false); setConfirmar(false); } };
    window.addEventListener("pointerdown", fuera);
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("pointerdown", fuera); window.removeEventListener("keydown", tecla); };
  }, [menu]);

  if (editando) {
    return (
      <form className="px-1 py-0.5" onSubmit={(ev) => { ev.preventDefault(); setEditando(false); if (titulo.trim() && titulo.trim() !== e.titulo) renombrar(titulo.trim()); }}>
        <label className="sr-only" htmlFor={`${id}-t`}>{t("nuevoNombre")}</label>
        <input id={`${id}-t`} autoFocus className="campo w-full py-1 text-base sm:text-sm" value={titulo} maxLength={120} onChange={(ev) => setTitulo(ev.target.value)}
          onBlur={() => { setEditando(false); setTitulo(e.titulo); }} onKeyDown={(ev) => { if (ev.key === "Escape") { setEditando(false); setTitulo(e.titulo); } }} />
      </form>
    );
  }
  const vivo = e.estado === "trabajando" || e.estado === "lista";
  return (
    <div ref={caja} className="relative">
      <button type="button" className={`${FILA} pr-8`} aria-current={actual} onClick={abrir}
        title={e.estado ? `${e.titulo} · ${t(`estado.${e.estado}`)}` : e.titulo}>
        {e.estado && <span className={`size-1.5 shrink-0 rounded-full ${PUNTO[e.estado]}`} aria-label={t(`estado.${e.estado}`)} />}
        <span className="min-w-0">
          <span className={`block truncate ${e.estado && !vivo ? "text-tenue" : ""}`}>{e.titulo}</span>
          {e.tokens && <span className="block text-[11px] tabular-nums text-tenue"
            title={consumo("tokensDetalle", { total: e.tokens.entrada + e.tokens.salida, entrada: e.tokens.entrada - e.tokens.cache, cache: e.tokens.cache, salida: e.tokens.salida })}>{consumo(e.tokens.parcial ? "tokensParciales" : "tokensTotal", { n: sinLecturasDeCache(e.tokens) })}</span>}
        </span>
      </button>
      <button type="button" aria-label={t("opciones", { titulo: e.titulo })} aria-expanded={menu} aria-controls={id}
        className={`absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-tenue hover:bg-white/10 hover:text-white ${menu || actual ? "opacity-100" : "opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:focus-visible:opacity-100"}`}
        onClick={() => { setMenu((m) => !m); setConfirmar(false); }}>
        <Icono d={D.puntos} className="size-4" />
      </button>
      {menu && (
        <div id={id} role="menu" className="aviso-entra absolute right-0 top-full z-40 mt-1 w-52 origin-top-right overflow-hidden rounded-xl border border-white/10 bg-panel p-1 text-sm shadow-2xl">
          {confirmar ? (
            <div className="space-y-2 p-2">
              <p className="text-xs">{e.tipo === "tarea" && e.estado !== "integrada" && e.estado !== "descartada" ? t("borrarTarea") : t("borrarHistorial")}</p>
              <div className="flex gap-1.5">
                <button type="button" role="menuitem" className="boton boton-peligro px-2 py-1 text-xs" onClick={() => { setMenu(false); borrar(); }}>{t("siBorrar")}</button>
                <button type="button" role="menuitem" className="boton px-2 py-1 text-xs" onClick={() => setConfirmar(false)}>{t("no")}</button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[.06]" onClick={() => { setMenu(false); fijar(); }}>{e.fijada ? t("quitarFijado") : t("fijar")}</button>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[.06]" onClick={() => { setMenu(false); setTitulo(e.titulo); setEditando(true); }}>{t("renombrar")}</button>
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left text-red-300 hover:bg-white/[.06]" onClick={() => setConfirmar(true)}>{t("borrar")}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

type Categoria = (typeof CATEGORIAS)[number];
interface Skill { nombre: string; descripcion: string; de: string[]; resumen: string | null; categoria: Categoria; manual: boolean }
interface Grupo { id: string; skills: string[]; mejor: string; sobran: string[] }
interface Limpieza { fecha: string; nombres: string[] }
interface Datos { skills: Skill[]; conectores: Conector[]; parecidas: Grupo[]; limpieza: Limpieza | null; reposo: Reposo }

const inicial = (n: string) => n.replace(/^[^a-z0-9]+/i, "").charAt(0).toUpperCase() || "·";
const FILA_PLUGIN = "flex items-start gap-3 border-b border-white/[.06] py-2.5";
const ICONO_PLUGIN = "grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.06] text-sm font-semibold";

/** Plugins: las skills y los conectores que ShadyAI puede usar al cambiar un repo, por categoría. */
export function VistaPlugins() {
  const tPacks = useTranslations("shady.packs");
  const t = useTranslations("shady.plugins");
  const idioma = useLocale();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todo" | "conectores" | "skills">("todo");
  const [q, setQ] = useState("");
  const [uso, setUso] = useState<"todas" | "solas" | "manuales">("todas");
  useEffect(() => { void pedir<Datos>("/api/shady/complementos").then(setDatos, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); }, []);
  const buscado = q.trim().toLowerCase();
  const texto = (s: Skill) => (idioma.startsWith("es") && s.resumen) || s.descripcion;
  const pistaSkill = (s: Skill) => {
    const frase = (texto(s) || t("sinDescripcion")).split(/[.!?]\s/)[0]!;
    const palabras = frase.split(/\s+/);
    return palabras.length > 10 ? palabras.slice(0, 10).join(" ") + "…" : frase;
  };
  const skills = (datos?.skills ?? []).filter((s) => !buscado || `${s.nombre} ${s.descripcion} ${s.resumen ?? ""}`.toLowerCase().includes(buscado));
  const sobran = new Set((datos?.parecidas ?? []).flatMap((g) => g.sobran));
  const manuales = skills.filter((s) => s.manual).length;
  const deEsteUso = skills.filter((s) => uso === "todas" || (uso === "manuales") === s.manual);
  const porCategoria = CATEGORIAS.map((c) => ({ c, lista: deEsteUso.filter((s) => s.categoria === c) })).filter((x) => x.lista.length > 0);

  function listaSkills() {
    return (
      datos && filtro !== "conectores" && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("skills")} <span className="font-normal text-tenue">· {skills.length}</span></h3>
          {skills.length > 0 && (
            <div className="space-y-1.5">
              <div role="radiogroup" aria-label={t("uso.etiqueta")} className="segmentado w-fit max-w-full text-xs">
                {([["todas", t("uso.todas", { n: skills.length })], ["solas", t("uso.solas", { n: skills.length - manuales })], ["manuales", t("uso.manuales", { n: manuales })]] as const).map(([v, txt]) => (
                  <button key={v} type="button" role="radio" aria-checked={uso === v} className="segmento" onClick={() => setUso(v)}>{txt}</button>
                ))}
              </div>
              <p className="text-xs text-tenue">{t(`uso.ayuda.${uso}`)}</p>
            </div>
          )}
          {skills.length === 0 ? <p className="text-sm text-tenue">{buscado ? t("sinSkillsTexto") : t("sinSkills")}</p> : (
            <div className="divide-y divide-white/[.06] border-y border-white/[.06]">
              {porCategoria.map(({ c, lista }) => (
                <CategoriaPlugin key={c + ":" + buscado} abierta={Boolean(buscado)}
                  titulo={t(`categorias.${c}`)} cantidad={lista.length} pista={t(`pistas.${c}`)}>
                  <ul className="grid gap-x-6 pb-2 sm:grid-cols-2">
                    {lista.map((s) => (
                      <li key={s.nombre} className={FILA_PLUGIN}>
                        <ConPista texto={pistaSkill(s)}>
                          <span className={ICONO_PLUGIN}>{inicial(s.nombre)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{s.nombre}</span>
                            <span className="line-clamp-2 text-xs text-tenue">{texto(s) || t("sinDescripcion")}</span>
                            <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-tenue">
                              {t("skill", { de: s.de.join(" · ") })}
                              {s.manual && <span className="italic" title={t("manualAyuda")}>{t("comoUsar", { nombre: s.nombre })}</span>}
                              {sobran.has(s.nombre) && <span className="text-naranja">{t("sobra")}</span>}
                            </span>
                          </span>
                        </ConPista>
                      </li>
                    ))}
                  </ul>
                </CategoriaPlugin>
              ))}
            </div>
          )}
        </section>
      )
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 py-2">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
        <button type="button" className="py-2 text-sm text-cyan-300 hover:underline" onClick={() => window.dispatchEvent(new CustomEvent("shady:ir", { detail: { tipo: "packs" } }))}>{tPacks("abrir")} →</button>
      </div>
      <PanelHarness />
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="buscar-plugins">{t("buscarEtiqueta")}</label>
        <input id="buscar-plugins" className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" placeholder={t("buscar")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="radiogroup" aria-label={t("filtro")} className="segmentado shrink-0">
          {([["todo", t("todo")], ["conectores", t("conectores")], ["skills", t("skills")]] as const).map(([v, txt]) => (
            <button key={v} type="button" role="radio" aria-checked={filtro === v} className="segmento" onClick={() => setFiltro(v)}>{txt}</button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-naranja">{error}</p>}
      {!datos && !error && <p className="text-sm text-tenue">{t("revisando")}</p>}
      {datos && filtro !== "skills" && <ListaConectores datos={datos.conectores} buscar={buscado}
        alCambiar={conectores => setDatos(d => d && { ...d, conectores })} />}
      {datos && filtro !== "conectores" && !buscado && <PesoSkills<Datos> reposo={datos.reposo} alCambiar={setDatos} />}
      {datos && filtro !== "conectores" && !buscado && <SeRepiten grupos={datos.parecidas ?? []} alCambiar={setDatos} />}
      {listaSkills()}
      {datos?.limpieza && <AvisoLimpieza limpieza={datos.limpieza} alCambiar={setDatos} />}
    </div>
  );
}

/** Pide a Geeper limpiar, dejar sólo la mejor o deshacer, y devuelve los datos nuevos de Plugins. */
function useAccionPlugins(alCambiar: (d: Datos) => void) {
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pedirAccion = (accion: "limpiar" | "consolidar" | "deshacer", alTerminar?: () => void) => {
    setTrabajando(true); setError(null);
    postJson<Datos>("/api/shady/complementos/limpiar", { accion })
      .then((d) => { alCambiar(d); alTerminar?.(); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setTrabajando(false));
  };
  return { trabajando, error, pedirAccion };
}

/** Al final de Plugins: la última limpieza, con «Deshacer». */
function AvisoLimpieza({ limpieza, alCambiar }: { limpieza: Limpieza; alCambiar: (d: Datos) => void }) {
  const t = useTranslations("shady.plugins");
  const idioma = useLocale();
  const { trabajando, error, pedirAccion } = useAccionPlugins(alCambiar);
  const fecha = new Date(limpieza.fecha).toLocaleDateString(idioma, { day: "numeric", month: "long" });
  return (
    <section className="space-y-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-white/[.04] px-3 py-2 text-sm" role="status">
        <span className="min-w-0 flex-1">{t("limpieza.hecha", { n: limpieza.nombres.length, fecha })}</span>
        <button type="button" className="boton min-h-9 text-sm" disabled={trabajando} onClick={() => pedirAccion("deshacer")}>{t("limpieza.deshacer")}</button>
      </p>
      {error && <p className="text-sm text-naranja" role="alert">{error}</p>}
    </section>
  );
}

/**
 * Los grupos de skills que hacen casi lo mismo, con la mejor de cada uno, y dos botones: «Limpiar» quita las
 * repetidas claras y «Dejar sólo la mejor» quita todo lo demás. Las dos piden confirmación y se pueden deshacer.
 */
function SeRepiten({ grupos, alCambiar }: { grupos: Grupo[]; alCambiar: (d: Datos) => void }) {
  const t = useTranslations("shady.plugins");
  const [confirmar, setConfirmar] = useState<"limpiar" | "consolidar" | null>(null);
  const { trabajando, error, pedirAccion } = useAccionPlugins(alCambiar);
  const sobran = new Set(grupos.flatMap((g) => g.sobran));
  const sinLaMejor = new Set(grupos.flatMap((g) => g.skills.filter((s) => s !== g.mejor)));
  if (grupos.length === 0) return null;
  const cuantas = confirmar === "limpiar" ? sobran.size : sinLaMejor.size;
  return (
    <section className="space-y-2">
      <details className="group rounded-lg border border-white/[.08] px-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="text-tenue transition-transform duration-150 ease-[var(--ease-out)] group-open:rotate-90">›</span>
          {t("repiten.titulo")}
          <span className="font-normal text-tenue">· {sobran.size > 0 ? t("repiten.cuantas", { n: sobran.size }) : t("repiten.grupos", { n: grupos.length })}</span>
        </summary>
        <p className="pb-2 text-xs text-tenue">{t("repiten.intro")}</p>
        <ul className="space-y-3 pb-3">
          {grupos.map((g) => (
            <li key={g.id} className="space-y-1">
              <p className="text-sm font-medium">{t(`parecidas.${g.id as "tdd"}.titulo`)}</p>
              <p className="text-xs text-tenue">{t(`parecidas.${g.id as "tdd"}.motivo`)}</p>
              <p className="flex flex-wrap gap-1.5 text-xs">
                {g.skills.map((s) => {
                  const estado = s === g.mejor ? "mejor" : g.sobran.includes(s) ? "sobra" : "otra";
                  const estilo = estado === "mejor" ? "bg-verde/10 text-verde" : estado === "sobra" ? "bg-naranja/10 text-naranja line-through" : "bg-white/[.06] text-tenue";
                  return (
                    <span key={s} className={`rounded-md px-1.5 py-0.5 ${estilo}`}>
                      {estado === "mejor" && <span aria-hidden>★ </span>}{s}
                      <span className="sr-only"> — {t(estado)}</span>
                    </span>
                  );
                })}
              </p>
            </li>
          ))}
        </ul>
        <p className="pb-3 text-xs text-tenue">{t("repiten.leyenda")}</p>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        {!confirmar ? (
          <>
            {sobran.size > 0 && <button type="button" className="boton min-h-9 text-sm" onClick={() => setConfirmar("limpiar")}>{t("limpieza.limpiar", { n: sobran.size })}</button>}
            {sinLaMejor.size > 0 && <button type="button" className="boton min-h-9 text-sm" onClick={() => setConfirmar("consolidar")}>{t("limpieza.consolidar", { n: sinLaMejor.size })}</button>}
          </>
        ) : (
          <>
            <span className="w-full text-sm sm:w-auto">{t(confirmar === "limpiar" ? "limpieza.confirmar" : "limpieza.confirmarConsolidar", { n: cuantas })}</span>
            <button type="button" className="boton boton-primario min-h-9 text-sm" disabled={trabajando} onClick={() => pedirAccion(confirmar, () => setConfirmar(null))}>{trabajando ? t("limpieza.limpiando") : t("limpieza.si")}</button>
            <button type="button" className="boton min-h-9 text-sm" disabled={trabajando} onClick={() => setConfirmar(null)}>{t("limpieza.cancelar")}</button>
          </>
        )}
      </div>
      {error && <p className="text-sm text-naranja" role="alert">{error}</p>}
    </section>
  );
}
