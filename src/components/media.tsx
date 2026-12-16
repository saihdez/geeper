"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AppCraft } from "@/lib/craft-web";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, pedir, useGuardeAntes, useSondeo } from "./comun";
import { ruta } from "@/lib/web";
import { AJUSTES_INICIALES, ANCHO_TARJETA, Campana, ESPERA_REVISAR, Interruptor, TAM_ICONO, type AjustesMedia, type AvisoMedia } from "./media-ajustes";
import { PestanaFuentes, TEXTO_PRUEBA, type AjustesFuentes } from "./media-fuentes";
import { HojaApp } from "./media-ficha";

interface EstadoInstalacion {
  fase: "inactiva" | "descargando" | "verificando" | "descomprimiendo" | "lista" | "error";
  progreso: number;
  detalle: string;
}
interface Lanzamiento { version: string; fecha: string; url: string; notas: string }
export type FilaApp = AppCraft & {
  release: string; instalada: string | null; versiones: string[]; ultima: Lanzamiento | null; instalacion: EstadoInstalacion | null; escritorio?: boolean;
  /** owner/repo en GitHub (null si no está en GitHub). */
  repo?: string | null;
  /** Quién la hace («ArtCraft», «Tangency Labs»…). */
  editor?: string;
  /** Color de la app en el catálogo del ArtCraft Launcher, [r, g, b]. */
  color?: [number, number, number] | null;
  /** SHA-256 de su ícono oficial (se sirve en /api/media/<app>/icono), o null si no tiene. */
  icono?: string | null;
  /** Cuándo salió su última versión (ISO). */
  actualizada?: string | null;
  /** Cuándo se revisó el catálogo (ISO). */
  comprobado?: string | null;
  /** Falta un paso en la computadora para que abra (el comando que hay que correr). */
  falta?: string | null;
  /** Se puede abrir el programa de escritorio con un asistente al lado (Linux). */
  asistente?: boolean;
  /** Cuánto pesa la descarga del programa. */
  peso?: string;
  /** Un paso opcional para que funcione mejor, con el comando que hay que correr. */
  sugerencia?: { texto: string; comando: string } | null;
  /** Lo que se crea con este programa usa toda la tarjeta de video: abrirlo pide el aviso de siempre. */
  usaTarjeta?: boolean;
};

/** «0.25.0» > «0.24.1». */
const masNueva = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
};

const instalando = (e: EstadoInstalacion | null) => !!e && ["descargando", "verificando", "descomprimiendo"].includes(e.fase);
/** 1,5 s mientras alguna app se instala; 30 s en reposo. */
export const intervaloMedia = (filas: { instalacion: EstadoInstalacion | null }[] | null, enReposo = 30_000) =>
  filas?.some((a) => instalando(a.instalacion)) ? 1500 : enReposo;

type Tono = "libre" | "lista" | "nueva" | "curso" | "falta" | "descarga";
/** Lo que dice la insignia de una tarjeta (función pura). */
export function estadoDeApp(a: Pick<FilaApp, "soloEscritorio" | "escritorio" | "instalada" | "instalacion" | "falta" | "ultima">): { texto: string; tono: Tono } {
  if (instalando(a.instalacion)) return { texto: "Instalando", tono: "curso" };
  if (a.soloEscritorio && !a.escritorio) return { texto: "Sólo se descarga", tono: "descarga" };
  if (a.instalada && a.falta) return { texto: "Falta un paso", tono: "falta" };
  if (a.instalada && !a.soloEscritorio && a.ultima && masNueva(a.ultima.version, a.instalada)) return { texto: "Hay una versión nueva", tono: "nueva" };
  if (a.instalada) return { texto: "Instalada", tono: "lista" };
  return { texto: "Disponible para instalar", tono: "libre" };
}

export type Orden = "nombre" | "nombre-desc" | "recientes" | "instaladas" | "tarea";
const ORDENES: { valor: Orden; texto: string }[] = [
  { valor: "nombre", texto: "Nombre (A–Z)" },
  { valor: "nombre-desc", texto: "Nombre (Z–A)" },
  { valor: "recientes", texto: "Actualizadas hace poco" },
  { valor: "instaladas", texto: "Instaladas primero" },
  { valor: "tarea", texto: "Por tipo de tarea" },
];
const GRUPOS = ["Imagen y diseño", "Video y sonido", "Documentos", "3D y técnico"];

/** Las apps que coinciden con lo buscado, en el orden elegido; las fijadas, siempre primero (función pura). */
export function ordenarApps<T extends Pick<FilaApp, "app" | "nombre" | "accion" | "que" | "comoA" | "grupo" | "instalada" | "editor" | "actualizada">>(filas: T[], orden: Orden, buscar: string, fijadas: ReadonlySet<string>): T[] {
  const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = sinAcentos(buscar.trim());
  const elegidas = q ? filas.filter((a) => sinAcentos([a.nombre, a.accion, a.que, a.comoA, a.editor ?? ""].join(" ")).includes(q)) : filas;
  const porNombre = (a: T, b: T) => a.nombre.localeCompare(b.nombre, "es");
  const criterio: Record<Orden, (a: T, b: T) => number> = {
    nombre: porNombre,
    "nombre-desc": (a, b) => -porNombre(a, b),
    recientes: (a, b) => (b.actualizada ?? "").localeCompare(a.actualizada ?? "") || porNombre(a, b),
    instaladas: (a, b) => Number(!!b.instalada) - Number(!!a.instalada) || porNombre(a, b),
    tarea: (a, b) => GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo) || porNombre(a, b),
  };
  return [...elegidas].sort((a, b) => Number(fijadas.has(b.app)) - Number(fijadas.has(a.app)) || criterio[orden](a, b));
}

/** «hace 5 min», «ahora mismo»… (función pura). */
export function haceCuanto(iso: string | null | undefined, ahora = Date.now()): string {
  if (!iso) return "sin revisar todavía";
  const min = Math.round((ahora - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min)) return "sin revisar todavía";
  if (min < 1) return "ahora mismo";
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `el ${fechaCorta(iso)}`;
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });

/** Lo que se recuerda en este navegador: la vista, el orden y las apps fijadas arriba. */
export const AVISO_RECORDADO = "geeper-media-recordado";
function suscribirRecordado(avisar: () => void) {
  window.addEventListener(AVISO_RECORDADO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(AVISO_RECORDADO, avisar);
    window.removeEventListener("storage", avisar);
  };
}
export function useRecordar<T>(clave: string, inicial: T): [T, (v: T) => void] {
  // El texto guardado (estable entre lecturas); se interpreta aparte.
  const crudo = useSyncExternalStore(suscribirRecordado, () => {
    try {
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  }, () => null);
  const valor = useMemo(() => {
    if (crudo === null) return inicial;
    try {
      return JSON.parse(crudo) as T;
    } catch {
      return inicial;
    }
    // `inicial` es un valor fijo de quien llama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crudo]);
  const poner = (nuevo: T) => {
    try {
      localStorage.setItem(clave, JSON.stringify(nuevo));
    } catch {
      /* sin almacenamiento: vale para esta visita */
    }
    window.dispatchEvent(new Event(AVISO_RECORDADO));
  };
  return [valor, poner];
}

// ---- Íconos (trazos simples, del tamaño del texto) ----
const Icono = ({ d, className = "size-4" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={d} /></svg>
);
const I = {
  refrescar: "M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6",
  cuadricula: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  lista: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  fijar: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
  mas: "M5 12h.01M12 12h.01M19 12h.01",
  buscar: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
  afuera: "M7 17L17 7M7 7h10v10",
  engranaje: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
};

/** El nombre sin «Craft» («PhotoCraft» → «Photo», «Craft Anything» → «Anything»), como pidió el dueño. */
export const sinCraft = (nombre: string) => nombre.replace(/^Craft\s+(?=\S)/, "").replace(/(?<=\S)Craft$/, "") || nombre;

function NombreApp({ nombre }: { nombre: string }) {
  return <>{nombre}</>;
}

/** El cuadro de la app: su ícono oficial (como en el Launcher) o, si no tiene o no carga, su inicial sobre su color. */
function Inicial({ a, chica = false }: { a: Pick<FilaApp, "app" | "nombre" | "color" | "icono">; chica?: boolean }) {
  const [fallo, setFallo] = useState(false);
  const tam = chica ? "size-9 text-base" : "size-[var(--icono-app,3.5rem)] text-2xl";
  if (a.icono && !fallo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={ruta(`/api/media/${a.app}/icono?v=${a.icono.slice(0, 12)}`)} alt="" aria-hidden="true" width={chica ? 36 : 56} height={chica ? 36 : 56}
        loading="lazy" decoding="async" draggable={false} onError={() => setFallo(true)}
        className={`${tam} shrink-0 select-none rounded-md object-contain`} />
    );
  }
  const [r, g, b] = a.color ?? [125, 211, 252];
  return (
    <span aria-hidden="true" className={`${tam} grid shrink-0 place-items-center rounded-md border font-semibold`}
      style={{ background: `rgb(${r} ${g} ${b} / .16)`, borderColor: `rgb(${r} ${g} ${b} / .45)`, color: `rgb(${Math.min(255, r + 70)} ${Math.min(255, g + 70)} ${Math.min(255, b + 70)})` }}>
      {a.nombre.charAt(0)}
    </span>
  );
}

const TONOS: Record<Tono, string> = {
  libre: "bg-[#0a84ff]/15 text-[#64b5ff]",
  lista: "bg-[#30d158]/15 text-[#5fe08a]",
  nueva: "bg-[#ff9f0a]/15 text-[#ffb340]",
  curso: "bg-[#0a84ff]/15 text-[#64b5ff]",
  falta: "bg-[#ff9f0a]/15 text-[#ffb340]",
  descarga: "bg-white/[.06] text-tenue",
};
const Insignia = ({ e }: { e: { texto: string; tono: Tono } }) => (
  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONOS[e.tono]}`}>{e.texto}</span>
);

/** El botón principal de la tarjeta: azul, redondeado, en minúsculas normales. */
const GRANDE = "inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-[#0a84ff] px-4 text-sm font-semibold text-white transition-[transform,background-color] duration-150 [transition-timing-function:var(--ease-out)] active:scale-[.97] active:bg-[#0071e3] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#1a8cff]";
const CHICO = "grid size-10 shrink-0 place-items-center rounded-full bg-white/[.06] text-tenue transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white aria-pressed:text-[#0a84ff]";

/** Un menú chico («…»): se cierra al tocar afuera o con Escape. */
function Menu({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);
  return (
    <div ref={caja} className="relative">
      <button type="button" className={CHICO} aria-label={etiqueta} aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}><Icono d={I.mas} /></button>
      {abierto && (
        <div id={id} role="menu" onClick={() => setAbierto(false)}
          className="absolute bottom-full right-0 z-20 mb-1 flex min-w-56 origin-bottom-right flex-col rounded-md border border-borde bg-panel p-1 text-sm shadow-xl shadow-black/40 [&>*]:rounded [&>*]:px-3 [&>*]:py-2 [&>*]:text-left [@media(hover:hover)_and_(pointer:fine)]:[&>*:hover]:bg-white/5">
          {children}
        </div>
      )}
    </div>
  );
}

interface Acciones {
  enviar: (a: FilaApp, cuerpo?: { version?: string; usar?: string }) => Promise<void>;
  escritorio: (a: FilaApp, accion: "instalar" | "abrir", donde?: "dentro" | "ventana") => Promise<void>;
  recargar: () => Promise<void>;
  fijada: boolean;
  alternarFijada: () => void;
  guarde: ReturnType<typeof useGuardeAntes>;
  faltan: string[];
  /** Dónde se abren las apps (Apps → Ajustes): dentro de Geeper o en su propia ventana. */
  abrirApps: AjustesMedia["abrirApps"];
  /** Abre la ficha de la app (resumen, capturas, novedades y administrar). */
  abrirFicha: () => void;
}

/** El menú «…» de una app: lo que no es el botón grande. */
function MenuApp({ a, x }: { a: FilaApp; x: Acciones }) {
  const anteriores = a.versiones.filter((v) => v !== a.instalada).slice(0, 2);
  return (
    <Menu etiqueta={`Más opciones de ${a.nombre}`}>
      <button type="button" role="menuitem" onClick={x.abrirFicha}>Ver la ficha de la app</button>
      {a.asistente && (x.abrirApps === "ventana"
        ? <button type="button" role="menuitem" onClick={() => window.open(ruta(`/programa-chat?app=${a.app}`), `chat-${a.app}`, "width=480,height=760")}>Abrir con asistente</button>
        : <Link role="menuitem" href={`/programa-chat?app=${a.app}`}>Abrir con asistente</Link>)}
      {a.soloEscritorio && a.instalada && x.abrirApps === "dentro" && <button type="button" role="menuitem" onClick={() => void x.escritorio(a, "abrir", "ventana")}>Abrir en su propia ventana</button>}
      {!a.soloEscritorio && a.instalada && <a role="menuitem" href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>}
      {a.ultima && a.instalada && !a.soloEscritorio && masNueva(a.ultima.version, a.instalada) && <a role="menuitem" href={a.ultima.url} target="_blank" rel="noreferrer">Qué cambió en la {a.ultima.version}</a>}
      {anteriores.map((v) => <button key={v} type="button" role="menuitem" onClick={() => void x.enviar(a, { usar: v })}>Volver a la {v} (si algo no anda)</button>)}
      {a.soloEscritorio && <a role="menuitem" href={a.release} target="_blank" rel="noreferrer">Página de descarga</a>}
      {a.repo && <a role="menuitem" href={`https://github.com/${a.repo}`} target="_blank" rel="noreferrer">Ver en GitHub</a>}
    </Menu>
  );
}

/** El botón grande y lo que va con él, según en qué está la app. */
function AccionPrincipal({ a, x }: { a: FilaApp; x: Acciones }) {
  if (instalando(a.instalacion)) {
    return (
      <div className="min-w-0 flex-1 space-y-1">
        <Barra valor={a.instalacion!.progreso} etiqueta={`Avance: instalando ${a.nombre}`} />
        <p className="truncate text-xs text-tenue" role="status">{a.instalacion!.detalle}</p>
      </div>
    );
  }
  if (a.soloEscritorio && !a.escritorio) return <a className={GRANDE} href={a.release} target="_blank" rel="noreferrer">Descargar</a>;
  if (a.instalada && a.falta) return <button type="button" className={GRANDE} onClick={() => void x.recargar()}>Ya lo hice, revisar</button>;
  if (a.soloEscritorio && a.instalada) {
    const frenada = !!a.usaTarjeta && x.faltan.length > 0;
    if (x.abrirApps === "dentro" && !frenada) return <Link href={`/media/${a.app}`} className={GRANDE}>Abrir</Link>;
    return <button type="button" className={GRANDE} disabled={frenada} aria-describedby={frenada ? x.guarde.idFalta : undefined} onClick={() => void x.escritorio(a, "abrir", "ventana")}>Abrir</button>;
  }
  if (a.soloEscritorio) return <button type="button" className={GRANDE} onClick={() => void x.escritorio(a, "instalar")}>Instalar</button>;
  if (a.instalada && x.abrirApps === "ventana") return <a href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer" className={GRANDE}>Abrir</a>;
  if (a.instalada) return <Link href={`/media/${a.app}`} className={GRANDE}>Abrir</Link>;
  return <button type="button" className={GRANDE} onClick={() => void x.enviar(a)}>Instalar</button>;
}

/** Lo que va debajo de la descripción: pasos que faltan, avisos de la tarjeta y la versión nueva. */
function Detalles({ a, x }: { a: FilaApp; x: Acciones }) {
  const nueva = a.instalada && !a.soloEscritorio && a.ultima && masNueva(a.ultima.version, a.instalada) ? a.ultima : null;
  return (
    <>
      {a.instalada && a.falta && (
        <div className="space-y-1 text-xs">
          <p className="text-amber-300">Ya está instalada, pero a esta computadora le falta una pieza para abrirla. Pídele a quien administra el equipo que corra esto una vez en una terminal:</p>
          <code className="block select-all rounded bg-black/40 px-2 py-1">{a.falta}</code>
        </div>
      )}
      {a.soloEscritorio && a.instalada && !a.falta && a.sugerencia && (
        <div className="space-y-1 text-xs">
          <p className="text-tenue">{a.sugerencia.texto}</p>
          <code className="block select-all rounded bg-black/40 px-2 py-1">{a.sugerencia.comando}</code>
        </div>
      )}
      {a.usaTarjeta && a.soloEscritorio && a.instalada && !a.falta && (
        <>
          <AvisoTarjeta g={x.guarde} />
          <LineaFalta id={x.guarde.idFalta} faltan={x.faltan} />
        </>
      )}
      {nueva && !instalando(a.instalacion) && (
        <button type="button" className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-amber-800/70 bg-amber-950/30 px-3 py-2 text-left text-xs transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-amber-950/50"
          onClick={() => void x.enviar(a, { version: nueva.version })}>
          <span>Actualizar a la <strong>{nueva.version}</strong>{nueva.fecha && <span className="text-tenue"> ({fechaCorta(nueva.fecha)})</span>}</span>
          <Icono d={I.refrescar} className="size-3.5 shrink-0" />
        </button>
      )}
      {a.instalacion?.fase === "error" && <p className="text-xs text-red-300" role="alert">{a.instalada ? "No se actualizó" : "No se instaló"}: {a.instalacion.detalle}</p>}
    </>
  );
}

const versionVisible = (a: FilaApp) => (a.instalada && /^\d+\.\d+\.\d+$/.test(a.instalada) ? a.instalada : (a.ultima?.version ?? a.version));

/** La pestaña «Administrar» de la ficha: versión, actualizar, volver atrás y cómo abrirla. */
function Administrar({ a, x }: { a: FilaApp; x: Acciones }) {
  const nueva = a.instalada && !a.soloEscritorio && a.ultima && masNueva(a.ultima.version, a.instalada) ? a.ultima : null;
  const anteriores = a.versiones.filter((v) => v !== a.instalada);
  const fila = "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3";
  const boton = "inline-flex h-9 items-center rounded-full bg-white/[.06] px-4 text-sm transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10";
  return (
    <div className="max-w-2xl space-y-5">
      <div className="divide-y divide-white/[.06] overflow-hidden rounded-[14px] bg-white/[.04]">
        <div className={fila}><span>Estado</span><Insignia e={estadoDeApp(a)} /></div>
        <div className={fila}><span>Versión instalada</span><span className="text-tenue tabular-nums">{a.instalada ?? "Ninguna"}</span></div>
        <div className={fila}><span>Última versión</span><span className="text-tenue tabular-nums">{a.ultima?.version ?? a.version}{a.actualizada ? ` · ${fechaCorta(a.actualizada)}` : ""}</span></div>
        {!a.instalada && <div className={fila}><span>Descarga</span><span className="text-tenue">{a.peso ?? "entre 15 y 100 MB"}</span></div>}
        <div className={fila}>
          <span>Fijarla arriba en Apps</span>
          <Interruptor activo={x.fijada} cambiar={x.alternarFijada} etiqueta="Fijarla arriba en Apps" />
        </div>
      </div>
      <Detalles a={a} x={x} />
      {(nueva || anteriores.length > 0 || a.instalada) && (
        <div className="flex flex-wrap gap-2">
          {nueva && !instalando(a.instalacion) && <button type="button" className={GRANDE} onClick={() => void x.enviar(a, { version: nueva.version })}>Actualizar a la {nueva.version}</button>}
          {a.soloEscritorio && a.instalada && <button type="button" className={boton} onClick={() => void x.escritorio(a, "abrir", "ventana")}>Abrir en su propia ventana</button>}
          {!a.soloEscritorio && a.instalada && <a className={boton} href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>}
          {anteriores.map((v) => <button key={v} type="button" className={boton} onClick={() => void x.enviar(a, { usar: v })}>Volver a la {v}</button>)}
        </div>
      )}
      {anteriores.length > 0 && <p className="text-xs text-tenue">«Volver» usa una versión que ya está en esta computadora: sirve si la nueva te da problemas.</p>}
    </div>
  );
}

function Tarjeta({ a, x }: { a: FilaApp; x: Acciones }) {
  const estado = estadoDeApp(a);
  return (
    <li className="flex flex-col rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel">
      <div className="tarjeta-app flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <button type="button" onClick={x.abrirFicha} aria-label={`Ver la ficha de ${a.nombre}`} className="shrink-0 rounded-md transition-transform active:scale-95"><Inicial a={a} /></button>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold leading-tight tracking-[-.01em]">
              <button type="button" onClick={x.abrirFicha} className="text-left underline-offset-2 [@media(hover:hover)_and_(pointer:fine)]:hover:underline"><NombreApp nombre={a.nombre} /></button>
            </h3>
            <p className="mt-0.5 text-sm text-tenue">{a.accion}</p>
            <p className="mt-0.5 text-xs text-tenue">
              {a.editor ? `De ${a.editor} · ` : ""}v{versionVisible(a)}
              {a.repo && <> · <a href={`https://github.com/${a.repo}`} target="_blank" rel="noreferrer" className="underline-offset-2 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white [@media(hover:hover)_and_(pointer:fine)]:hover:underline">GitHub<span className="sr-only"> de {a.nombre}</span></a></>}
            </p>
          </div>
          <Insignia e={estado} />
        </div>
        <p className="text-sm">{a.que}</p>
        {a.paraGeeper && <p className="text-xs text-tenue">En Geeper: {a.paraGeeper}</p>}
        <p className="text-xs text-tenue">
          {a.actualizada ? <>Última actualización: {fechaCorta(a.actualizada)}</> : a.instalada ? <>Instalada: {a.instalada}</> : null}
          {!a.instalada && <>{a.actualizada ? " · " : ""}Descarga: {a.peso ?? "entre 15 y 100 MB"}</>}
        </p>
        <Detalles a={a} x={x} />
        <div className="mt-auto flex items-center gap-2 pt-2">
          <AccionPrincipal a={a} x={x} />
          <button type="button" className={CHICO} aria-pressed={x.fijada} aria-label={x.fijada ? `Dejar de fijar ${a.nombre}` : `Fijar ${a.nombre} arriba`} title={x.fijada ? "Fijada arriba" : "Fijar arriba"} onClick={x.alternarFijada}>
            <Icono d={I.fijar} className={`size-4 ${x.fijada ? "fill-current" : ""}`} />
          </button>
          <MenuApp a={a} x={x} />
        </div>
      </div>
    </li>
  );
}

function Fila({ a, x }: { a: FilaApp; x: Acciones }) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(14rem,1.2fr)_2fr_8rem_6rem_auto]">
      <button type="button" onClick={x.abrirFicha} className="flex min-w-0 items-center gap-3 text-left">
        <Inicial a={a} chica />
        <div className="min-w-0">
          <p className="truncate font-semibold underline-offset-2 [@media(hover:hover)_and_(pointer:fine)]:hover:underline"><NombreApp nombre={a.nombre} /></p>
          <p className="truncate text-xs text-tenue">{a.accion}</p>
        </div>
      </button>
      <div className="col-span-2 min-w-0 space-y-1 text-sm md:col-span-1">
        <p className="text-tenue">{a.que}</p>
        <Insignia e={estadoDeApp(a)} />
        <Detalles a={a} x={x} />
      </div>
      <p className="hidden text-xs font-medium text-tenue md:block">{a.editor ?? "—"}</p>
      <p className="hidden text-xs text-tenue tabular-nums md:block">v{versionVisible(a)}</p>
      <div className="col-start-2 row-start-1 flex items-center gap-2 md:col-start-auto md:row-start-auto md:w-60">
        <AccionPrincipal a={a} x={x} />
        <MenuApp a={a} x={x} />
      </div>
    </li>
  );
}

/** Media: las apps de la Craft App Suite y las letras de Google Fonts, como en el ArtCraft Launcher. */
export function Media() {
  const [ajustesGuardados] = useRecordar<Partial<AjustesMedia>>("geeper:media:ajustes", {});
  const ajustes: AjustesMedia = { ...AJUSTES_INICIALES, ...ajustesGuardados };
  const [fuentesGuardadas, setFuentes] = useRecordar<Partial<AjustesFuentes>>("geeper:media:letras", {});
  const ajustesFuentes: AjustesFuentes = { sub: "todas", categoria: "todas", orden: "popular", soloVariables: false, variosEstilos: false, texto: TEXTO_PRUEBA, tamano: 36, ...fuentesGuardadas };
  const cambiarFuentes = (a: Partial<AjustesFuentes>) => setFuentes({ ...fuentesGuardadas, ...a });
  // Seguido sólo mientras algo se instala; en reposo, cada cuánto diga la configuración.
  const { datos, error, recargar } = useSondeo<FilaApp[]>("/api/media", (d) => intervaloMedia(d, ESPERA_REVISAR[ajustes.buscarCada]), undefined, { recordar: true });
  const [msg, setMsg] = useState<string | null>(null);
  const [pestanaElegida, setPestana] = useState<"apps" | "fuentes" | null>(null);
  const pestana = pestanaElegida ?? ajustes.abrirEn;
  const [buscar, setBuscar] = useState("");
  const [origen, setOrigen] = useRecordar<"todas" | "artcraft" | "comunidad">("geeper:media:origen", "todas");
  const [grupo, setGrupo] = useRecordar<string>("geeper:media:grupo", "todas");
  const [orden, setOrden] = useRecordar<Orden>("geeper:media:orden", "nombre");
  const [vista, setVista] = useRecordar<"cuadricula" | "lista">("geeper:media:vista", "cuadricula");
  const [fijadasLista, setFijadas] = useRecordar<string[]>("geeper:media:fijadas", []);
  const [vistosLista, setVistos] = useRecordar<string[]>("geeper:media:vistos", []);
  const [sesion, setSesion] = useState<AvisoMedia[]>([]);
  const [revisando, setRevisando] = useState(false);
  const [ficha, setFicha] = useState<string | null>(null);
  const fijadas = useMemo(() => new Set(fijadasLista), [fijadasLista]);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const idBuscar = useId();
  const idOrden = useId();
  const refBuscar = useRef<HTMLInputElement>(null);
  const autoIntentadas = useRef(new Set<string>());

  // Ctrl+K (o ⌘K) lleva al buscador, como en el Launcher.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        refBuscar.current?.focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  async function escritorio(a: FilaApp, accion: "instalar" | "abrir", donde: "dentro" | "ventana" = "ventana") {
    setMsg(null);
    try {
      await pedir(`/api/media/${a.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(accion === "abrir" ? { accion, donde } : { accion }) });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  async function enviar(a: FilaApp, cuerpo: { version?: string; usar?: string } = {}) {
    setMsg(null);
    try {
      await pedir(`/api/media/${a.app}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  async function revisarAhora() {
    setRevisando(true);
    try {
      await pedir("/api/media?revisar=1");
    } catch {
      /* el aviso de error lo da la lista */
    }
    await recargar();
    setRevisando(false);
  }

  const conNueva = (datos ?? []).filter((a) => a.instalada && !a.soloEscritorio && a.ultima && masNueva(a.ultima.version, a.instalada));
  const algoInstalando = (datos ?? []).some((a) => instalando(a.instalacion));

  // «Instalar las actualizaciones solas»: de a una, y una sola vez por versión (si falla, no se reintenta sola).
  useEffect(() => {
    if (!ajustes.instalarSolas || algoInstalando) return;
    const siguiente = conNueva.find((a) => !autoIntentadas.current.has(`${a.app}@${a.ultima!.version}`));
    if (!siguiente) return;
    autoIntentadas.current.add(`${siguiente.app}@${siguiente.ultima!.version}`);
    void enviar(siguiente);
  });

  const avisos: AvisoMedia[] = [
    ...(datos ?? []).filter((a) => instalando(a.instalacion)).map((a): AvisoMedia => ({
      id: `curso:${a.app}`, tipo: "curso", texto: `Instalando ${sinCraft(a.nombre)}: ${a.instalacion!.detalle || `${Math.round(a.instalacion!.progreso * 100)} %`}`,
    })),
    ...(datos ?? []).filter((a) => a.instalacion?.fase === "error").map((a): AvisoMedia => ({
      id: `error:${a.app}:${a.instalacion!.detalle}`, tipo: "error", texto: `No se pudo instalar ${sinCraft(a.nombre)}: ${a.instalacion!.detalle}`,
    })),
    ...(ajustes.avisar ? conNueva.filter((a) => !instalando(a.instalacion)).map((a): AvisoMedia => ({
      id: `nueva:${a.app}@${a.ultima!.version}`, tipo: "nueva", texto: `Hay una versión nueva de ${sinCraft(a.nombre)}: la ${a.ultima!.version}.`,
      accion: { texto: "Actualizar", hacer: () => void enviar(a) },
    })) : []),
    ...sesion,
  ];
  const vistos = new Set(vistosLista);

  const nombres = datos ? datos.map((a) => ({ ...a, nombre: sinCraft(a.nombre) })) : [];
  const deArtCraft = (a: FilaApp) => (a.editor ?? "ArtCraft") === "ArtCraft";
  const porOrigen = nombres.filter((a) => (ajustes.ocultarComunidad || origen === "artcraft" ? deArtCraft(a) : origen === "comunidad" ? !deArtCraft(a) : true));
  const visibles = ordenarApps(porOrigen.filter((a) => grupo === "todas" || a.grupo === grupo), orden, buscar, fijadas);
  const grupos = GRUPOS.filter((g) => porOrigen.some((a) => a.grupo === g));
  const comprobado = datos?.find((a) => a.comprobado)?.comprobado ?? null;
  const acciones = (a: FilaApp): Acciones => ({
    enviar, escritorio, recargar: async () => void (await recargar()), guarde, faltan, abrirApps: ajustes.abrirApps,
    fijada: fijadas.has(a.app),
    abrirFicha: () => setFicha(a.app),
    alternarFijada: () => setFijadas(fijadas.has(a.app) ? fijadasLista.filter((x) => x !== a.app) : [...fijadasLista, a.app]),
  });
  const ORIGENES = [
    { valor: "todas" as const, texto: "Todas las aplicaciones", n: nombres.length },
    { valor: "artcraft" as const, texto: "ArtCraft", n: nombres.filter(deArtCraft).length },
    ...(ajustes.ocultarComunidad ? [] : [{ valor: "comunidad" as const, texto: "Comunidad", n: nombres.filter((a) => !deArtCraft(a)).length }]),
  ];
  const lista = (filas: FilaApp[]) => (
    <ul className={vista === "cuadricula"
      ? "rejilla-tarjetas gap-4"
      : "overflow-hidden rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel divide-y divide-white/[.06]"}>
      {filas.map((a) => (vista === "cuadricula" ? <Tarjeta key={a.app} a={a} x={acciones(a)} /> : <Fila key={a.app} a={a} x={acciones(a)} />))}
    </ul>
  );
  const PESTANA = "segmento";
  const elegida = (_si: boolean) => "";

  return (
    <div className="space-y-4" data-densidad={ajustes.densidad}
      style={{ "--min-tarjeta": ANCHO_TARJETA[ajustes.tarjetas], "--icono-app": TAM_ICONO[ajustes.iconos] } as React.CSSProperties}>
      <div>
        <h1 className="titulo-pagina">Apps</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Programas para fotos, video, documentos y 3D, y letras para tus diseños: cada cosa se instala una vez. Los programas se abren a pantalla completa y lo que guardes va a tu carpeta de Descargas.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-borde pb-3">
        <div role="tablist" aria-label="Qué ver" className="segmentado">
          {([["apps", "Aplicaciones"], ["fuentes", "Fuentes"]] as const).map(([valor, texto]) => (
            <button key={valor} type="button" role="tab" aria-selected={pestana === valor} onClick={() => setPestana(valor)}
              className={`${PESTANA} ${elegida(pestana === valor)}`}>
              {texto}
            </button>
          ))}
        </div>
        <div className="relative order-last w-full min-w-0 sm:order-none sm:mx-auto sm:w-auto sm:max-w-md sm:flex-1">
          <label htmlFor={idBuscar} className="sr-only">Buscar aplicaciones y letras</label>
          <Icono d={I.buscar} className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-tenue" />
          <input ref={refBuscar} id={idBuscar} type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)}
            placeholder={pestana === "fuentes" ? "Buscar letras" : "Buscar aplicaciones"}
            className="h-10 w-full rounded-[10px] border border-borde bg-panel pl-8 pr-14 text-base sm:text-sm" />
          <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 text-xs text-tenue tabular-nums [@media(hover:hover)_and_(pointer:fine)]:block">Ctrl+K</kbd>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <button type="button" className={CHICO} aria-label="Buscar actualizaciones" title="Buscar actualizaciones" disabled={revisando} onClick={() => void revisarAhora()}>
            <Icono d={I.refrescar} className={`size-4 ${revisando ? "animate-spin motion-reduce:animate-none" : ""}`} />
          </button>
          <Campana avisos={avisos} vistos={vistos} marcarVistos={() => setVistos([...new Set([...vistosLista, ...avisos.map((a) => a.id)])].slice(-300))} />
          <Link href="/configuracion?seccion=apps" className={CHICO} aria-label="Configuración de las apps" title="Configuración de las apps">
            <Icono d={I.engranaje} />
          </Link>
        </div>
      </div>

      <>
          {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
          {msg && <Aviso tipo="error">{msg}</Aviso>}

          {pestana === "apps" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div role="tablist" aria-label="De quién son" className="segmentado min-w-0">
                  {ORIGENES.map((o) => (
                    <button key={o.valor} type="button" role="tab" aria-selected={(ajustes.ocultarComunidad && o.valor === "comunidad" ? "todas" : origen) === o.valor} onClick={() => setOrigen(o.valor)}
                      className={`${PESTANA} ${elegida(origen === o.valor)}`}>
                      {o.texto}<span className="text-xs text-tenue tabular-nums">{o.n}</span>
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <label htmlFor={idOrden} className="text-xs font-medium text-tenue">Ordenar</label>
                  <select id={idOrden} value={orden} onChange={(e) => setOrden(e.target.value as Orden)} className="h-10 min-w-0 flex-1 rounded-[10px] border border-borde bg-panel px-2 text-base sm:flex-none sm:text-sm">
                    {ORDENES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                  </select>
                  <div className="flex" role="group" aria-label="Cómo verlas">
                    <button type="button" className={`${CHICO} rounded-r-none`} aria-pressed={vista === "cuadricula"} aria-label="En cuadrícula" onClick={() => setVista("cuadricula")}><Icono d={I.cuadricula} /></button>
                    <button type="button" className={`${CHICO} -ml-px rounded-l-none`} aria-pressed={vista === "lista"} aria-label="En lista" onClick={() => setVista("lista")}><Icono d={I.lista} /></button>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Categorías">
                {["todas", ...grupos].map((g) => (
                  <button key={g} type="button" aria-pressed={grupo === g} onClick={() => setGrupo(g)}
                    className={`h-9 rounded-full border px-3 text-sm transition-colors ${grupo === g ? "border-transparent bg-[#0a84ff] text-white" : "border-transparent bg-white/[.06] text-[#d1d1d6] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
                    {g === "todas" ? "Todas" : g}
                  </button>
                ))}
              </div>

              {!datos && !error && <Cargando>Cargando las apps…</Cargando>}
              {datos && (visibles.length === 0 ? (
                <p className="py-10 text-center text-sm text-tenue">{buscar ? `Ninguna app coincide con «${buscar}».` : "No hay apps con estos filtros."}</p>
              ) : orden === "tarea" && grupo === "todas" ? (
                <div className="space-y-6">
                  {grupos.map((g) => {
                    const suyas = visibles.filter((a) => a.grupo === g);
                    return suyas.length ? (
                      <section key={g} className="space-y-2">
                        <h2 className="text-xs font-medium text-tenue">{g} · {suyas.length}</h2>
                        {lista(suyas)}
                      </section>
                    ) : null;
                  })}
                </div>
              ) : lista(visibles))}
            </>
          )}

          {pestana === "fuentes" && (
            <PestanaFuentes buscar={buscar} ajustes={ajustesFuentes} cambiar={cambiarFuentes} vista={vista} previas={ajustes.previas}
              avisar={(texto, tipo) => setSesion((s) => [{ id: `sesion:${Date.now()}`, texto, tipo }, ...s].slice(0, 20))} />
          )}

          {(() => {
            const a = ficha ? nombres.find((f) => f.app === ficha) : null;
            if (!a) return null;
            const x = acciones(a);
            return (
              <HojaApp key={a.app} app={a.app} nombre={a.nombre} accion={a.accion} editor={a.editor ?? "ArtCraft"} version={versionVisible(a)} instalada={a.instalada}
                paraGeeper={a.paraGeeper} icono={<Inicial a={a} />} boton={<AccionPrincipal a={a} x={x} />} administrar={<Administrar a={a} x={x} />}
                cerrar={() => setFicha(null)} />
            );
          })()}

          {datos && (
            <p className="border-t border-borde pt-3 text-xs font-medium text-tenue">
              Comprobado {haceCuanto(comprobado)} · con el catálogo de ArtCraft, Google Fonts y GitHub
            </p>
          )}
      </>
    </div>
  );
}

/** Una app Craft a pantalla completa, con una barra mínima para volver. */
export function AppCraftAbierta({ app, nombre, version }: { app: string; nombre: string; version: string | null }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-borde bg-fondo px-3 text-sm">
        <Link href="/media" className="text-tenue hover:text-white">← Apps</Link>
        <span className="font-medium">{nombre}</span>
        {version && <span className="text-xs text-tenue">{version}</span>}
        <span className="hidden text-xs text-tenue sm:inline">Guarda antes de salir: lo que no descargues se pierde.</span>
        <a href={ruta(`/craft/${app}/index.html`)} target="_blank" rel="noreferrer" className="ml-auto text-xs text-tenue underline">Abrir en otra pestaña</a>
      </div>
      {version ? (
        <iframe title={nombre} src={ruta(`/craft/${app}/index.html`)} className="w-full flex-1 border-0"
          allow="clipboard-read; clipboard-write; fullscreen" />
      ) : (
        <div className="m-auto max-w-md p-6 text-center text-sm">
          <p>{nombre} todavía no está instalada.</p>
          <Link href="/media" className="boton mt-3 inline-block">Ir a Apps para instalarla</Link>
        </div>
      )}
    </div>
  );
}
