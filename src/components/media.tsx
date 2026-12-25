"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AppCraft } from "@/lib/craft-web";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, pedir, useGuardeAntes, useSondeo } from "./comun";
import { ruta } from "@/lib/web";
import { AJUSTES_INICIALES, ANCHO_TARJETA, ESPERA_REVISAR, Interruptor, TAM_ICONO, type AjustesMedia } from "./media-ajustes";
import { publicarAviso } from "@/lib/avisos-cliente";
import { PestanaFuentes, TEXTO_PRUEBA, type AjustesFuentes } from "./media-fuentes";
import { ElegirVersion, HojaApp, type PestanaFicha } from "./media-ficha";
import { CLAVE_INICIO, enEstaComputadora, type Apertura, type OpcionesInicio } from "./abrir-apps";
import { useFraseServidor } from "@/i18n/textos";
import { InstalarPieza } from "./instalar-pieza";
import { usePaginado } from "./ventanas";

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
  /** Su página web, si tiene. */
  sitio?: string | null;
  /** Se puede instalar otra versión publicada (las nocturnas y las compiladas, no). */
  eligeVersion?: boolean;
  /** En esta computadora no se puede mostrar dentro de Geeper: se abre siempre en su ventana. */
  soloVentana?: boolean;
  /** Tiene el modo compatible (abrirla sin la tarjeta de video). */
  modoCompatible?: boolean;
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
type IdEstado = "instalando" | "soloDescarga" | "faltaPaso" | "versionNueva" | "instalada" | "disponible";
/** Lo que dice la insignia de una tarjeta: su id (el texto es «media.apps.estados.<id>») y su color (función pura). */
export function estadoDeApp(a: Pick<FilaApp, "soloEscritorio" | "escritorio" | "instalada" | "instalacion" | "falta" | "ultima">): { id: IdEstado; tono: Tono } {
  if (instalando(a.instalacion)) return { id: "instalando", tono: "curso" };
  if (a.soloEscritorio && !a.escritorio) return { id: "soloDescarga", tono: "descarga" };
  if (a.instalada && a.falta) return { id: "faltaPaso", tono: "falta" };
  if (a.instalada && a.ultima && masNueva(a.ultima.version, a.instalada)) return { id: "versionNueva", tono: "nueva" };
  if (a.instalada) return { id: "instalada", tono: "lista" };
  return { id: "disponible", tono: "libre" };
}

export type Orden = "nombre" | "nombre-desc" | "recientes" | "instaladas" | "tarea";
/** Cuántas apps o letras se ven por ventana. */
const POR_VENTANA = [10, 25, 50, 100];
/** El nombre de cada orden es «media.apps.ordenes.<clave>». */
const ORDENES: { valor: Orden; clave: "nombre" | "nombreDesc" | "recientes" | "instaladas" | "tarea" }[] = [
  { valor: "nombre", clave: "nombre" },
  { valor: "nombre-desc", clave: "nombreDesc" },
  { valor: "recientes", clave: "recientes" },
  { valor: "instaladas", clave: "instaladas" },
  { valor: "tarea", clave: "tarea" },
];
/** Los grupos llegan del catálogo en español; su nombre en pantalla es «media.apps.grupos.<clave>». */
const GRUPOS = ["Imagen y diseño", "Video y sonido", "Documentos", "3D y técnico"];
const CLAVE_GRUPO: Record<string, "imagen" | "video" | "documentos" | "tecnico"> = { "Imagen y diseño": "imagen", "Video y sonido": "video", "Documentos": "documentos", "3D y técnico": "tecnico" };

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

/** El traductor de «media.apps.hace» (en las pruebas, uno creado con los mensajes). */
export type TraductorHace = ReturnType<typeof useTranslations<"media.apps.hace">>;

/** «hace 5 min», «ahora mismo»… (función pura que habla con el traductor que se le pase). */
export function haceCuanto(iso: string | null | undefined, ahora: number, t: TraductorHace, idioma: string): string {
  if (!iso) return t("sinRevisar");
  const min = Math.round((ahora - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min)) return t("sinRevisar");
  if (min < 1) return t("ahoraMismo");
  if (min < 60) return t("minutos", { n: min });
  if (min < 48 * 60) return t("horas", { n: Math.round(min / 60) });
  return t("el", { fecha: fechaCorta(iso, idioma) });
}

const ahoraMs = () => Date.now();
const fechaCorta = (iso: string, idioma: string) => new Date(iso).toLocaleDateString(idioma, { day: "numeric", month: "short", year: "numeric" });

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
  libre: "bg-[#0a84ff]/15 text-enlace",
  lista: "bg-[#30d158]/15 text-verde",
  nueva: "bg-[#ff9f0a]/15 text-naranja",
  curso: "bg-[#0a84ff]/15 text-enlace",
  falta: "bg-[#ff9f0a]/15 text-naranja",
  descarga: "bg-white/[.06] text-tenue",
};
function Insignia({ e }: { e: { id: IdEstado; tono: Tono } }) {
  const t = useTranslations("media.apps");
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONOS[e.tono]}`}>{t(`estados.${e.id}`)}</span>;
}

/** El botón principal de la tarjeta: azul, redondeado, en minúsculas normales. */
const GRANDE = "inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-[#0a84ff] px-4 text-sm font-semibold text-white transition-[transform,background-color] duration-150 [transition-timing-function:var(--ease-out)] active:scale-[.97] active:bg-[#0071e3] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#1a8cff]";
const CHICO = "grid size-10 shrink-0 place-items-center rounded-full bg-white/[.06] text-tenue transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white aria-pressed:text-[#0a84ff]";

/** Un menú chico («…»): se cierra al tocar afuera o con Escape. */
function Menu({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  // Hacia donde haya más lugar en la pantalla, y con su propia barra si no cabe entero.
  const [lugar, setLugar] = useState({ arriba: true, alto: 400 });
  const caja = useRef<HTMLDivElement>(null);
  function alternar() {
    const r = caja.current?.getBoundingClientRect();
    if (r) {
      const abajo = window.innerHeight - r.bottom;
      const arriba = r.top > abajo;
      setLugar({ arriba, alto: Math.max(160, (arriba ? r.top : abajo) - 16) });
    }
    setAbierto(!abierto);
  }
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
      <button type="button" className={CHICO} aria-label={etiqueta} aria-expanded={abierto} aria-controls={id} onClick={alternar}><Icono d={I.mas} /></button>
      {abierto && (
        <div id={id} role="menu" onClick={() => setAbierto(false)} style={{ maxHeight: lugar.alto }}
          className={`${lugar.arriba ? "bottom-full mb-1" : "top-full mt-1"} absolute right-0 z-20 flex w-64 flex-col overflow-y-auto overscroll-contain rounded-md border border-borde bg-panel p-1 text-sm shadow-xl shadow-black/40 [&>:not(hr)]:shrink-0 [&>:not(hr)]:rounded [&>:not(hr)]:px-3 [&>:not(hr)]:py-2 [&>:not(hr)]:text-left [@media(hover:hover)_and_(pointer:fine)]:[&>:not(hr):hover]:bg-white/5`}>
          {children}
        </div>
      )}
    </div>
  );
}

/** La última versión, si es más nueva que la instalada. */
const versionNueva = (a: FilaApp) => (a.instalada && a.ultima && masNueva(a.ultima.version, a.instalada) ? a.ultima : null);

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
  abrirFicha: (pestana?: PestanaFicha) => void;
  /** Mostrar la carpeta, crear el acceso directo o desinstalar (en esta PC). */
  accion: (a: FilaApp, que: "carpeta" | "acceso" | "desinstalar") => Promise<void>;
  oculta: boolean;
  alternarOculta: () => void;
  inicio: OpcionesInicio;
  cambiarInicio: (o: OpcionesInicio) => void;
}

const LINEA = <hr className="my-1 border-borde" />;

/** Las otras formas de abrirla, qué cambió y volver a una versión anterior. */
function MenuAbrir({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  const anteriores = a.versiones.filter((v) => v !== a.instalada).slice(0, 2);
  return (
    <>
      {a.asistente && (x.abrirApps === "ventana"
        ? <button type="button" role="menuitem" onClick={() => window.open(ruta(`/programa-chat?app=${a.app}`), `chat-${a.app}`, "width=480,height=760")}>{t("abrirConAsistente")}</button>
        : <Link role="menuitem" href={`/programa-chat?app=${a.app}`}>{t("abrirConAsistente")}</Link>)}
      {a.soloEscritorio && a.instalada && !a.soloVentana && x.abrirApps === "dentro" && <button type="button" role="menuitem" onClick={() => void x.escritorio(a, "abrir", "ventana")}>{t("abrirVentana")}</button>}
      {!a.soloEscritorio && a.instalada && <a role="menuitem" href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer">{t("abrirPestana")}</a>}
      {a.ultima && a.instalada && !a.soloEscritorio && masNueva(a.ultima.version, a.instalada) && <a role="menuitem" href={a.ultima.url} target="_blank" rel="noreferrer">{t("queCambio", { version: a.ultima.version })}</a>}
      {anteriores.map((v) => <button key={v} type="button" role="menuitem" onClick={() => void x.enviar(a, { usar: v })}>{t("volverASiNoAnda", { version: v })}</button>)}
    </>
  );
}

/** Lo que sólo tiene sentido con la app instalada. */
function MenuInstalada({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  const ocupada = instalando(a.instalacion);
  const reinstalar = () => {
    // La misma versión que ya tiene; las que no eligen versión se instalan en la fijada por Geeper.
    const version = a.eligeVersion && a.instalada ? a.instalada : undefined;
    void (a.soloEscritorio && !version ? x.escritorio(a, "instalar") : x.enviar(a, version ? { version } : {}));
  };
  return (
    <>
      <button type="button" role="menuitem" onClick={() => x.abrirFicha("administrar")}>{t("opcionesInicio")}</button>
      <button type="button" role="menuitem" onClick={() => void x.accion(a, "carpeta")}>{t("mostrarCarpeta")}</button>
      <button type="button" role="menuitem" onClick={() => void x.accion(a, "acceso")}>{t("accesoDirecto")}</button>
      {!ocupada && <button type="button" role="menuitem" onClick={reinstalar}>{t("reinstalar")}</button>}
      {LINEA}
      {!ocupada && <button type="button" role="menuitem" className="text-red-300" onClick={() => { if (confirm(t("confirmarDesinstalar", { nombre: a.nombre }))) void x.accion(a, "desinstalar"); }}>{t("desinstalar")}</button>}
    </>
  );
}

function MenuEnlaces({ a }: { a: FilaApp }) {
  const t = useTranslations("media.apps");
  return (
    <>
      {a.sitio && <a role="menuitem" href={a.sitio} target="_blank" rel="noreferrer">{t("sitioWeb")}</a>}
      {a.repo && <a role="menuitem" href={`https://github.com/${a.repo}`} target="_blank" rel="noreferrer">{t("verEnGithub")}</a>}
      {a.repo ? <a role="menuitem" href={`https://github.com/${a.repo}/releases`} target="_blank" rel="noreferrer">{t("todasVersiones")}</a>
        : a.soloEscritorio && <a role="menuitem" href={a.release} target="_blank" rel="noreferrer">{t("paginaDescarga")}</a>}
    </>
  );
}

/** El menú «…» de una app: lo que no es el botón grande. */
function MenuApp({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  return (
    <Menu etiqueta={t("masOpciones", { nombre: a.nombre })}>
      <button type="button" role="menuitem" onClick={() => x.abrirFicha()}>{t("verFicha")}</button>
      <button type="button" role="menuitem" onClick={() => x.abrirFicha("novedades")}>{t("notasVersion")}</button>
      {a.eligeVersion && a.instalada && <button type="button" role="menuitem" onClick={() => x.abrirFicha("administrar")}>{t("elegirVersion")}</button>}
      {LINEA}
      <MenuAbrir a={a} x={x} />
      {LINEA}
      <button type="button" role="menuitem" onClick={x.alternarFijada}>{x.fijada ? t("dejarDeFijarCorto") : t("fijarArribaCorto")}</button>
      {a.instalada && <MenuInstalada a={a} x={x} />}
      {LINEA}
      <MenuEnlaces a={a} />
      {LINEA}
      <button type="button" role="menuitem" onClick={x.alternarOculta}>{x.oculta ? t("volverAMostrar") : t("ocultarApp")}</button>
    </Menu>
  );
}

/** El botón grande y lo que va con él, según en qué está la app. */
function AccionPrincipal({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  if (instalando(a.instalacion)) {
    return (
      <div className="min-w-0 flex-1 space-y-1">
        <Barra valor={a.instalacion!.progreso} etiqueta={t("avanceInstalando", { nombre: a.nombre })} />
        <p className="truncate text-xs text-tenue" role="status">{a.instalacion!.detalle}</p>
      </div>
    );
  }
  if (a.soloEscritorio && !a.escritorio) return <a className={GRANDE} href={a.release} target="_blank" rel="noreferrer">{t("descargar")}</a>;
  if (a.instalada && a.falta) return <button type="button" className={GRANDE} onClick={() => void x.recargar()}>{t("yaLoHice")}</button>;
  if (a.soloEscritorio && a.instalada) {
    const frenada = !!a.usaTarjeta && x.faltan.length > 0;
    if (x.abrirApps === "dentro" && !a.soloVentana && !frenada) return <Link href={`/media/${a.app}`} className={GRANDE}>{t("abrir")}</Link>;
    return <button type="button" className={GRANDE} disabled={frenada} aria-describedby={frenada ? x.guarde.idFalta : undefined} onClick={() => void x.escritorio(a, "abrir", "ventana")}>{t("abrir")}</button>;
  }
  if (a.soloEscritorio) return <button type="button" className={GRANDE} onClick={() => void x.escritorio(a, "instalar")}>{t("instalar")}</button>;
  if (a.instalada && x.abrirApps === "ventana") return <a href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer" className={GRANDE}>{t("abrir")}</a>;
  if (a.instalada) return <Link href={`/media/${a.app}`} className={GRANDE}>{t("abrir")}</Link>;
  return <button type="button" className={GRANDE} onClick={() => void x.enviar(a)}>{t("instalar")}</button>;
}

/** Lo que va debajo de la descripción: pasos que faltan, avisos de la tarjeta y la versión nueva. */
function Detalles({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  const idioma = useLocale();
  const nueva = versionNueva(a);
  return (
    <>
      {a.instalada && a.falta && (
        <InstalarPieza tono="text-amber-300" texto={t("faltaPieza")} comando={a.falta} alTerminar={x.recargar} />
      )}
      {a.soloEscritorio && a.instalada && !a.falta && a.sugerencia && (
        <InstalarPieza texto={a.sugerencia.texto} comando={a.sugerencia.comando} alTerminar={x.recargar} />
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
          <span>{t.rich("actualizarARich", { version: nueva.version, b: (c) => <strong>{c}</strong> })}{nueva.fecha && <span className="text-tenue"> ({fechaCorta(nueva.fecha, idioma)})</span>}</span>
          <Icono d={I.refrescar} className="size-3.5 shrink-0" />
        </button>
      )}
      {a.instalacion?.fase === "error" && <p className="text-xs text-red-300" role="alert">{t(a.instalada ? "errorActualizar" : "errorInstalar", { detalle: a.instalacion.detalle })}</p>}
    </>
  );
}

const versionVisible = (a: FilaApp) => (a.instalada && /^\d+\.\d+\.\d+$/.test(a.instalada) ? a.instalada : (a.ultima?.version ?? a.version));

const FILA_ADMIN = "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3";

/** Dónde se abre la app y el modo compatible. */
function OpcionesDeInicio({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  return (
    <section className="space-y-2">
      <h3 className="titulo-grupo">{t("inicio.titulo")}</h3>
      <div className="divide-y divide-white/[.06] overflow-hidden rounded-[14px] bg-white/[.04]">
        <div className={FILA_ADMIN}>
          <span>{t("inicio.donde")}</span>
          {a.soloVentana ? <span className="text-tenue">{t("inicio.soloVentana")}</span> : (
            <select aria-label={t("inicio.donde")} value={x.inicio.donde ?? ""} className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm"
              onChange={(e) => x.cambiarInicio({ ...x.inicio, donde: (e.target.value || undefined) as OpcionesInicio["donde"] })}>
              <option value="">{t("inicio.comoTodas")}</option>
              <option value="dentro">{t("inicio.dentro")}</option>
              <option value="ventana">{t("inicio.ventana")}</option>
            </select>
          )}
        </div>
        {a.modoCompatible && (
          <div className={FILA_ADMIN}>
            <span>{t("inicio.compatible")}<span className="block text-xs text-tenue">{t("inicio.compatibleAyuda")}</span></span>
            <Interruptor activo={!!x.inicio.compatible} cambiar={() => x.cambiarInicio({ ...x.inicio, compatible: !x.inicio.compatible })} etiqueta={t("inicio.compatible")} />
          </div>
        )}
      </div>
    </section>
  );
}

/** Actualizar, abrirla de otra forma o volver a una versión anterior. */
function BotonesDeVersion({ a, x, anteriores }: { a: FilaApp; x: Acciones; anteriores: string[] }) {
  const t = useTranslations("media.apps");
  const nueva = versionNueva(a);
  const boton = "inline-flex h-9 items-center rounded-full bg-white/[.06] px-4 text-sm transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10";
  if (!nueva && !anteriores.length && !a.instalada) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {nueva && !instalando(a.instalacion) && <button type="button" className={GRANDE} onClick={() => void x.enviar(a, { version: nueva.version })}>{t("actualizarA", { version: nueva.version })}</button>}
      {a.soloEscritorio && a.instalada && !a.soloVentana && <button type="button" className={boton} onClick={() => void x.escritorio(a, "abrir", "ventana")}>{t("abrirVentana")}</button>}
      {!a.soloEscritorio && a.instalada && <a className={boton} href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer">{t("abrirPestana")}</a>}
      {anteriores.map((v) => <button key={v} type="button" className={boton} onClick={() => void x.enviar(a, { usar: v })}>{t("volverA", { version: v })}</button>)}
    </div>
  );
}

/** La pestaña «Administrar» de la ficha: versión, actualizar, volver atrás y cómo abrirla. */
export function Administrar({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  const idioma = useLocale();
  const anteriores = a.versiones.filter((v) => v !== a.instalada);
  return (
    <div className="max-w-2xl space-y-5">
      <div className="divide-y divide-white/[.06] overflow-hidden rounded-[14px] bg-white/[.04]">
        <div className={FILA_ADMIN}><span>{t("admin.estado")}</span><Insignia e={estadoDeApp(a)} /></div>
        <div className={FILA_ADMIN}><span>{t("admin.versionInstalada")}</span><span className="text-tenue tabular-nums">{a.instalada ?? t("admin.ninguna")}</span></div>
        <div className={FILA_ADMIN}><span>{t("admin.ultimaVersion")}</span><span className="text-tenue tabular-nums">{a.ultima?.version ?? a.version}{a.actualizada ? ` · ${fechaCorta(a.actualizada, idioma)}` : ""}</span></div>
        {!a.instalada && <div className={FILA_ADMIN}><span>{t("admin.descarga")}</span><span className="text-tenue">{a.peso ?? t("admin.pesoPorDefecto")}</span></div>}
        <div className={FILA_ADMIN}>
          <span>{t("admin.fijarla")}</span>
          <Interruptor activo={x.fijada} cambiar={x.alternarFijada} etiqueta={t("admin.fijarla")} />
        </div>
        {a.eligeVersion && a.instalada && !instalando(a.instalacion) && (
          <ElegirVersion key={a.instalada} app={a.app} instalada={a.instalada} enDisco={a.versiones}
            elegir={(v) => void x.enviar(a, a.versiones.includes(v) ? { usar: v } : { version: v })} />
        )}
      </div>
      {a.instalada && <OpcionesDeInicio a={a} x={x} />}
      <Detalles a={a} x={x} />
      <BotonesDeVersion a={a} x={x} anteriores={anteriores} />
      {anteriores.length > 0 && <p className="text-xs text-tenue">{t("admin.notaVolver")}</p>}
    </div>
  );
}

/** Lo único que la tarjeta muestra además del nombre: actualizar o el error de una instalación. */
function AvisoCorto({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  const nueva = versionNueva(a);
  if (a.instalacion?.fase === "error") return <p className="text-xs text-red-300" role="alert">{t(a.instalada ? "errorActualizarCorto" : "errorInstalarCorto")}</p>;
  if (nueva && !instalando(a.instalacion)) {
    return (
      <button type="button" className="inline-flex items-center gap-1.5 self-start rounded-full bg-[#ff9f0a]/15 px-2.5 py-1 text-xs font-medium text-naranja"
        onClick={() => void x.enviar(a, { version: nueva.version })}>
        <Icono d={I.refrescar} className="size-3" />{t("actualizarA", { version: nueva.version })}
      </button>
    );
  }
  return null;
}

/** Tocar la tarjeta (fuera de sus botones) abre la ficha de la app. */
const alTocar = (abrir: () => void) => (e: React.MouseEvent) => {
  if ((e.target as Element).closest("a, button, input, select, [role='menu']")) return;
  abrir();
};

function Tarjeta({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  return (
    <li onClick={alTocar(x.abrirFicha)}
      className="group flex min-w-0 cursor-pointer flex-col gap-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 max-sm:gap-2 max-sm:p-3 transition-[background-color,transform] duration-150 [transition-timing-function:var(--ease-out)] active:scale-[.99] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.03]">
      <div className="flex items-center gap-3 max-sm:gap-2">
        <Inicial a={a} />
        <h3 className="min-w-0 flex-1 break-words text-lg font-semibold leading-tight tracking-[-.01em] max-sm:text-sm">
          {/* El nombre es el botón para el teclado y los lectores de pantalla; con el ratón, toda la tarjeta. */}
          <button type="button" onClick={() => x.abrirFicha()} className="text-left" aria-label={t("verFichaDe", { nombre: a.nombre })}><NombreApp nombre={a.nombre} /></button>
        </h3>
        <button type="button" className={`${CHICO} self-start max-sm:hidden`} aria-pressed={x.fijada} aria-label={x.fijada ? t("dejarDeFijar", { nombre: a.nombre }) : t("fijarArriba", { nombre: a.nombre })} title={x.fijada ? t("fijadaArriba") : t("fijarArribaCorto")} onClick={x.alternarFijada}>
          <Icono d={I.fijar} className={`size-4 ${x.fijada ? "fill-current" : ""}`} />
        </button>
      </div>
      <AvisoCorto a={a} x={x} />
      <div className="mt-auto flex items-center gap-2">
        <AccionPrincipal a={a} x={x} />
        <MenuApp a={a} x={x} />
      </div>
    </li>
  );
}

function Fila({ a, x }: { a: FilaApp; x: Acciones }) {
  const t = useTranslations("media.apps");
  return (
    <li onClick={alTocar(x.abrirFicha)}
      className="flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.03]">
      <Inicial a={a} chica />
      <div className="min-w-0 flex-1 space-y-1">
        <button type="button" onClick={() => x.abrirFicha()} className="block max-w-full truncate text-left font-semibold" aria-label={t("verFichaDe", { nombre: a.nombre })}><NombreApp nombre={a.nombre} /></button>
        <AvisoCorto a={a} x={x} />
      </div>
      <div className="flex w-44 shrink-0 items-center gap-2 sm:w-56">
        <AccionPrincipal a={a} x={x} />
        <MenuApp a={a} x={x} />
      </div>
    </li>
  );
}

/** Media: las apps de la Craft App Suite y las letras de Google Fonts, como en el ArtCraft Launcher. */
export function Media() {
  const t = useTranslations("media.apps");
  const th = useTranslations("media.apps.hace");
  const idioma = useLocale();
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
  const [porVentanaGuardado, setPorVentana] = useRecordar<number>("geeper:media:por-ventana", 10);
  const porVentana = POR_VENTANA.includes(porVentanaGuardado) ? porVentanaGuardado : 10;
  const [fijadasLista, setFijadas] = useRecordar<string[]>("geeper:media:fijadas", []);
  const [revisando, setRevisando] = useState(false);
  const [ficha, setFicha] = useState<{ app: string; pestana?: PestanaFicha } | null>(null);
  const [ocultas, setOcultas] = useRecordar<string[]>("geeper:media:ocultas", []);
  const [verOcultas, setVerOcultas] = useState(false);
  const [inicio, setInicio] = useRecordar<Record<string, OpcionesInicio>>(CLAVE_INICIO, {});
  const [nota, setNota] = useState<string | null>(null);
  const fr = useFraseServidor();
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

  async function escritorio(a: FilaApp, accion: "instalar" | "abrir", donde: "dentro" | "ventana" = "ventana", version: { version?: string; usar?: string } = {}) {
    setMsg(null);
    setNota(null);
    if (accion === "abrir" && !enEstaComputadora()) return setMsg(t("soloEnLaPc", { nombre: a.nombre }));
    if (accion === "abrir") setNota(t("abriendo", { nombre: a.nombre }));
    try {
      const cuerpo = accion === "abrir" ? { accion, donde, ...(inicio[a.app]?.compatible ? { compatible: true } : {}) } : { accion, ...version };
      const r = await pedir<Apertura>(`/api/media/${a.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      if (accion === "abrir") setNota([t("seAbrio", { nombre: a.nombre }), r.donde === "ventana" && r.motivo ? fr(r.motivo) : ""].join(" ").trim());
    } catch (e) {
      setNota(null);
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  async function accion(a: FilaApp, que: "carpeta" | "acceso" | "desinstalar") {
    setMsg(null);
    setNota(null);
    if (!enEstaComputadora()) return setMsg(t("soloEnLaPc", { nombre: a.nombre }));
    try {
      await pedir("/api/media/acciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: a.app, accion: que }) });
      if (que !== "carpeta") setNota(t(que === "acceso" ? "accesoListo" : "desinstalada", { nombre: a.nombre }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  async function enviar(a: FilaApp, cuerpo: { version?: string; usar?: string } = {}) {
    if (a.soloEscritorio) return escritorio(a, "instalar", "ventana", cuerpo);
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

  const conNueva = (datos ?? []).filter((a) => a.instalada && a.ultima && masNueva(a.ultima.version, a.instalada));
  const algoInstalando = (datos ?? []).some((a) => instalando(a.instalacion));

  // «Instalar las actualizaciones solas»: de a una, y una sola vez por versión (si falla, no se reintenta sola).
  useEffect(() => {
    if (!ajustes.instalarSolas || algoInstalando) return;
    const siguiente = conNueva.find((a) => !autoIntentadas.current.has(`${a.app}@${a.ultima!.version}`));
    if (!siguiente) return;
    autoIntentadas.current.add(`${siguiente.app}@${siguiente.ultima!.version}`);
    void enviar(siguiente);
  });

  // Lo que no se pudo instalar va también a la campana del encabezado (las versiones nuevas ya las avisa ella).
  const errores = (datos ?? []).filter((a) => a.instalacion?.fase === "error").map((a) => `${a.app}\u0000${sinCraft(a.nombre)}\u0000${a.instalacion!.detalle}`).join("\n");
  useEffect(() => {
    for (const linea of errores ? errores.split("\n") : []) {
      const [app, nombre, detalle] = linea.split("\u0000");
      publicarAviso({ id: `error:${app}:${detalle}`, tipo: "error", texto: t("noSePudoInstalar", { nombre: nombre ?? "", detalle: detalle ?? "" }), enlace: "/media" });
    }
  }, [errores, t]);

  const nombres = datos ? datos.map((a) => ({ ...a, nombre: sinCraft(a.nombre) })) : [];
  const deArtCraft = (a: FilaApp) => (a.editor ?? "ArtCraft") === "ArtCraft";
  const setOculta = new Set(ocultas);
  const nOcultas = nombres.filter((a) => setOculta.has(a.app)).length;
  const aLaVista = nombres.filter((a) => verOcultas || !setOculta.has(a.app));
  const delOrigen = (a: FilaApp) => (ajustes.ocultarComunidad || origen === "artcraft" ? deArtCraft(a) : origen === "comunidad" ? !deArtCraft(a) : true);
  const porOrigen = aLaVista.filter(delOrigen);
  const visibles = ordenarApps(porOrigen.filter((a) => grupo === "todas" || a.grupo === grupo), orden, buscar, fijadas);
  const grupos = GRUPOS.filter((g) => porOrigen.some((a) => a.grupo === g));
  const porTarea = orden === "tarea" && grupo === "todas";
  const { pagina, botones } = usePaginado(porTarea ? grupos.flatMap((g) => visibles.filter((a) => a.grupo === g)) : visibles, porVentana, [grupo, origen, orden, buscar, porVentana].join("|"));
  const comprobado = datos?.find((a) => a.comprobado)?.comprobado ?? null;
  const acciones = (a: FilaApp): Acciones => ({
    enviar, escritorio, recargar: async () => void (await recargar()), guarde, faltan, abrirApps: inicio[a.app]?.donde ?? ajustes.abrirApps, accion,
    oculta: setOculta.has(a.app),
    alternarOculta: () => setOcultas(setOculta.has(a.app) ? ocultas.filter((x) => x !== a.app) : [...ocultas, a.app]),
    inicio: inicio[a.app] ?? {},
    cambiarInicio: (o) => setInicio({ ...inicio, [a.app]: o }),
    fijada: fijadas.has(a.app),
    abrirFicha: (pestana) => setFicha({ app: a.app, pestana }),
    alternarFijada: () => setFijadas(fijadas.has(a.app) ? fijadasLista.filter((x) => x !== a.app) : [...fijadasLista, a.app]),
  });
  const ORIGENES = [
    { valor: "todas" as const, texto: t("origenes.todas"), n: aLaVista.length },
    { valor: "artcraft" as const, texto: t("origenes.artcraft"), n: aLaVista.filter(deArtCraft).length },
    ...(ajustes.ocultarComunidad ? [] : [{ valor: "comunidad" as const, texto: t("origenes.comunidad"), n: aLaVista.filter((a) => !deArtCraft(a)).length }]),
  ];
  const lista = (filas: FilaApp[]) => (
    <ul className={vista === "cuadricula"
      // En el teléfono, dos columnas compactas: caben seis sin bajar.
      ? "rejilla-tarjetas gap-4 max-sm:gap-2 max-sm:[--icono-app:2.5rem] max-sm:[--min-tarjeta:9rem]"
      : "overflow-hidden rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel divide-y divide-white/[.06]"}>
      {filas.map((a) => (vista === "cuadricula" ? <Tarjeta key={a.app} a={a} x={acciones(a)} /> : <Fila key={a.app} a={a} x={acciones(a)} />))}
    </ul>
  );
  const nombreGrupo = (g: string) => (CLAVE_GRUPO[g] ? t(`grupos.${CLAVE_GRUPO[g]}`) : g);
  const PESTANA = "segmento";
  const elegida = (_si: boolean) => "";

  function selectorVista() {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-borde pb-3">
        <div role="tablist" aria-label={t("queVer")} className="segmentado">
          {(["apps", "fuentes"] as const).map((valor) => (
            <button key={valor} type="button" role="tab" aria-selected={pestana === valor} onClick={() => setPestana(valor)}
              className={`${PESTANA} ${elegida(pestana === valor)}`}>
              {t(`pestanas.${valor}`)}
            </button>
          ))}
        </div>
        <div className="relative order-last w-full min-w-0 sm:order-none sm:mx-auto sm:w-auto sm:max-w-md sm:flex-1">
          <label htmlFor={idBuscar} className="sr-only">{t("buscarEtiqueta")}</label>
          <Icono d={I.buscar} className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-tenue" />
          <input ref={refBuscar} id={idBuscar} type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)}
            placeholder={pestana === "fuentes" ? t("buscarLetras") : t("buscarApps")}
            className="h-10 w-full rounded-[10px] border border-borde bg-panel pl-8 pr-14 text-base sm:text-sm" />
          <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 text-xs text-tenue tabular-nums [@media(hover:hover)_and_(pointer:fine)]:block">Ctrl+K</kbd>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <button type="button" className={CHICO} aria-label={t("buscarActualizaciones")} title={t("buscarActualizaciones")} disabled={revisando} onClick={() => void revisarAhora()}>
            <Icono d={I.refrescar} className={`size-4 ${revisando ? "animate-spin motion-reduce:animate-none" : ""}`} />
          </button>
        </div>
      </div>
    );
  }

  /** De quién son, en qué orden, cómo verlas y de qué tarea. */
  function filtrosApps() {
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label={t("deQuienSon")} className="segmentado min-w-0">
            {ORIGENES.map((o) => (
              <button key={o.valor} type="button" role="tab" aria-selected={(ajustes.ocultarComunidad && o.valor === "comunidad" ? "todas" : origen) === o.valor} onClick={() => setOrigen(o.valor)}
                className={`${PESTANA} ${elegida(origen === o.valor)}`}>
                {o.texto}<span className="text-xs text-tenue tabular-nums">{o.n}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select aria-label={t("categorias")} value={grupo} onChange={(e) => setGrupo(e.target.value)} className="h-10 min-w-0 flex-1 rounded-[10px] border border-borde bg-panel px-2 text-base sm:hidden">
              {["todas", ...grupos].map((g) => <option key={g} value={g}>{g === "todas" ? t("todas") : nombreGrupo(g)}</option>)}
            </select>
            <label htmlFor={idOrden} className="text-xs font-medium text-tenue max-sm:sr-only">{t("ordenar")}</label>
            <select id={idOrden} value={orden} onChange={(e) => setOrden(e.target.value as Orden)} className="h-10 min-w-0 flex-1 rounded-[10px] border border-borde bg-panel px-2 text-base sm:flex-none sm:text-sm">
              {ORDENES.map((o) => <option key={o.valor} value={o.valor}>{t(`ordenes.${o.clave}`)}</option>)}
            </select>
            <div className="flex" role="group" aria-label={t("comoVerlas")}>
              <button type="button" className={`${CHICO} rounded-r-none`} aria-pressed={vista === "cuadricula"} aria-label={t("enCuadricula")} onClick={() => setVista("cuadricula")}><Icono d={I.cuadricula} /></button>
              <button type="button" className={`${CHICO} -ml-px rounded-l-none`} aria-pressed={vista === "lista"} aria-label={t("enLista")} onClick={() => setVista("lista")}><Icono d={I.lista} /></button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:hidden" role="group" aria-label={t("categorias")}>
          {["todas", ...grupos].map((g) => (
            <button key={g} type="button" aria-pressed={grupo === g} onClick={() => setGrupo(g)}
              className={`h-9 rounded-full border px-3 text-sm transition-colors ${grupo === g ? "border-transparent bg-[#0a84ff] text-white" : "border-transparent bg-white/[.06] text-texto-2 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"}`}>
              {g === "todas" ? t("todas") : nombreGrupo(g)}
            </button>
          ))}
        </div>
      </>
    );
  }

  /** Los botones de página (al pasar de una a otra se vuelve arriba) y cuántas se ven en cada una. */
  function pie(paginas: React.ReactNode) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
        <div className="contents" onClickCapture={() => window.scrollTo({ top: 0 })}>{paginas}</div>
        <label className="flex items-center gap-2 text-xs font-medium text-tenue">
          {t("mostrar")}
          <select value={porVentana} onChange={(e) => setPorVentana(Number(e.target.value))} className="h-10 rounded-[10px] border border-borde bg-panel px-2 text-base text-texto tabular-nums sm:text-sm">
            {POR_VENTANA.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          {t("porVentana")}
        </label>
      </div>
    );
  }

  function listaApps() {
    if (visibles.length === 0) {
      return <p className="py-10 text-center text-sm text-tenue">{buscar ? t("ningunaCoincide", { buscar }) : t("sinFiltros")}</p>;
    }
    if (!porTarea) return <>{lista(pagina)}{pie(botones)}</>;
    return (
      <div className="space-y-6">
        {grupos.map((g) => {
          const suyas = pagina.filter((a) => a.grupo === g);
          return suyas.length ? (
            <section key={g} className="space-y-2">
              <h2 className="text-xs font-medium text-tenue">{nombreGrupo(g)} · {visibles.filter((a) => a.grupo === g).length}</h2>
              {lista(suyas)}
            </section>
          ) : null;
        })}
        {pie(botones)}
      </div>
    );
  }

  function fichaAbierta() {
    const a = ficha ? nombres.find((f) => f.app === ficha.app) : null;
    if (!a) return null;
    const x = acciones(a);
    return (
      <HojaApp key={`${a.app}:${ficha?.pestana ?? ""}`} inicial={ficha?.pestana} app={a.app} nombre={a.nombre} accion={a.accion} editor={a.editor ?? "ArtCraft"} version={versionVisible(a)} instalada={a.instalada}
        paraGeeper={a.paraGeeper} icono={<Inicial a={a} />} boton={<AccionPrincipal a={a} x={x} />} administrar={<Administrar a={a} x={x} />}
        cerrar={() => setFicha(null)} />
    );
  }

  function contenidoMedia() {
    return (
      <>
          {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
          {msg && <Aviso tipo="error">{msg}</Aviso>}
          {nota && <Aviso tipo="info">{nota}</Aviso>}

          {pestana === "apps" && (
            <>
              {filtrosApps()}

              {!datos && !error && <Cargando>{t("cargando")}</Cargando>}
              {datos && listaApps()}
            </>
          )}

          {pestana === "fuentes" && (
            <PestanaFuentes buscar={buscar} ajustes={ajustesFuentes} cambiar={cambiarFuentes} vista={vista} porVentana={porVentana} pie={pie} previas={ajustes.previas}
              avisar={(texto, tipo) => publicarAviso({ texto, tipo })} />
          )}

          {fichaAbierta()}

          {datos && (
            <p className={`border-t border-borde pt-3 text-xs font-medium text-tenue${pestana === "apps" && nOcultas > 0 ? "" : " max-sm:hidden"}`}>
              <span className="max-sm:hidden">{t("comprobado", { cuando: haceCuanto(comprobado, ahoraMs(), th, idioma) })}</span>
              {pestana === "apps" && nOcultas > 0 && (
                <button type="button" className="ml-3 text-enlace" onClick={() => setVerOcultas(!verOcultas)}>{verOcultas ? t("noVerOcultas") : t("verOcultas", { n: nOcultas })}</button>
              )}
            </p>
          )}
      </>
    );
  }

  return (
    <div className="space-y-4" data-densidad={ajustes.densidad}
      style={{ "--min-tarjeta": ANCHO_TARJETA[ajustes.tarjetas], "--icono-app": TAM_ICONO[ajustes.iconos] } as React.CSSProperties}>
      <div>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue max-sm:hidden">
          {t("texto")}
        </p>
      </div>

      {selectorVista()}

      {contenidoMedia()}
    </div>
  );
}

/** Una app Craft a pantalla completa, con una barra mínima para volver. */
export function AppCraftAbierta({ app, nombre, version }: { app: string; nombre: string; version: string | null }) {
  const t = useTranslations("media.apps");
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-borde bg-fondo px-3 text-sm">
        <Link href="/media" className="text-tenue hover:text-white">{t("volverAApps")}</Link>
        <span className="font-medium">{nombre}</span>
        {version && <span className="text-xs text-tenue">{version}</span>}
        <span className="hidden text-xs text-tenue sm:inline">{t("guardaAntes")}</span>
        <a href={ruta(`/craft/${app}/index.html`)} target="_blank" rel="noreferrer" className="ml-auto text-xs text-tenue underline">{t("abrirPestana")}</a>
      </div>
      {version ? (
        <iframe title={nombre} src={ruta(`/craft/${app}/index.html`)} className="w-full flex-1 border-0"
          allow="clipboard-read; clipboard-write; fullscreen" />
      ) : (
        <div className="m-auto max-w-md p-6 text-center text-sm">
          <p>{t("noInstalada", { nombre })}</p>
          <Link href="/media" className="boton mt-3 inline-block">{t("irAApps")}</Link>
        </div>
      )}
    </div>
  );
}
