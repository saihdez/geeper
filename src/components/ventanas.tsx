"use client";
/**
 * Ventanas: una página larga partida en partes que se ven de a una, con una lista para elegir cuál. Todas quedan
 * montadas (ocultas), así lo que se escribió no se pierde y los enlaces internos siguen sirviendo: un «#ancla»,
 * el «Ir ahí» del asistente o el evento «geeper:mostrar» abren las ventanas que contienen ese lugar y lo muestran.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useRecordar } from "./use-recordar";

/** Lo mismo que `lg:` de las clases: por debajo, la pantalla es de teléfono o tableta y todo va en una columna. */
const ANGOSTA = "(max-width: 1023.98px)";
const escucharAncho = (avisar: () => void) => {
  const m = matchMedia(ANGOSTA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
};
/** ¿Se ve en una columna (teléfono o tableta)? En el servidor, no. */
export const useAngosta = () => useSyncExternalStore(escucharAncho, () => matchMedia(ANGOSTA).matches, () => false);

type Elecciones = Record<string, string>;
interface CtxVentanas {
  elegida: (grupo: string) => string | undefined;
  elegir: (grupo: string, id: string) => void;
  /** Busca otra vez el «#ancla» de la dirección (cuando ya llegó lo que hay que mostrar). */
  revisarAncla: () => void;
}
const Ctx = createContext<CtxVentanas | null>(null);

/** Nombre del evento con el que cualquier parte de Geeper pide mostrar un lugar (detalle: un selector CSS). */
export const EVENTO_MOSTRAR = "geeper:mostrar";

/** Pide abrir las ventanas que contienen `selector` y, un momento después, lo lleva a la vista. */
export function mostrarLugar(selector: string, alLlegar?: (el: HTMLElement) => void): boolean {
  let el: HTMLElement | null = null;
  try { el = document.querySelector<HTMLElement>(selector); } catch { return false; }
  if (!el) return false;
  window.dispatchEvent(new CustomEvent(EVENTO_MOSTRAR, { detail: selector }));
  // Dos cuadros: el primero dibuja la ventana que se abrió, el segundo ya puede desplazarse hasta ahí.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el!.scrollIntoView({ behavior: "smooth", block: "start" });
    alLlegar?.(el!);
  }));
  return true;
}

/** Las ventanas que envuelven a `el` (de adentro hacia afuera); de paso abre los desplegables cerrados. */
export function ventanasDe(el: Element): [string, string][] {
  const pares: [string, string][] = [];
  for (let x: Element | null = el; x; x = x.parentElement) {
    const v = x.getAttribute("data-ventana");
    if (v) {
      const i = v.indexOf(":");
      if (i > 0) pares.push([v.slice(0, i), v.slice(i + 1)]);
    }
    if (typeof HTMLDetailsElement !== "undefined" && x instanceof HTMLDetailsElement && x !== el && !x.open) x.open = true;
  }
  return pares;
}

export function ProveedorVentanas({ children }: { children: React.ReactNode }) {
  const [elecciones, setElecciones] = useState<Elecciones>({});
  const elegir = useCallback((grupo: string, id: string) => setElecciones((e) => (e[grupo] === id ? e : { ...e, [grupo]: id })), []);
  const abrir = useCallback((selector: string): Element | null => {
    let el: Element | null = null;
    try { el = document.querySelector(selector); } catch { return null; }
    if (!el) return null;
    const pares = ventanasDe(el);
    if (!pares.length) return null;
    setElecciones((e) => {
      const n = { ...e };
      for (const [g, id] of pares) n[g] = id;
      return n;
    });
    return el;
  }, []);

  useEffect(() => {
    const desplazar = (el: Element) => requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" })));
    const alHash = () => {
      if (location.hash.length < 2) return;
      const el = abrir(decodeURIComponent(location.hash).replace(/^#(.*)$/, (_, id: string) => `#${CSS.escape(id)}`));
      if (el) desplazar(el);
    };
    // Un enlace «#algo» dentro de la página: se abre su ventana antes de que el navegador intente ir (y no encuentre nada visible).
    const alClic = (ev: MouseEvent) => {
      const a = (ev.target as Element | null)?.closest?.("a[href^='#']");
      const h = a?.getAttribute("href");
      if (!h || h.length < 2 || ev.defaultPrevented) return;
      const el = abrir(`#${CSS.escape(decodeURIComponent(h.slice(1)))}`);
      if (!el) return;
      ev.preventDefault();
      history.replaceState(null, "", h);
      desplazar(el);
    };
    const alPedido = (ev: Event) => {
      const sel = (ev as CustomEvent<unknown>).detail;
      if (typeof sel === "string") abrir(sel);
    };
    window.addEventListener("hashchange", alHash);
    document.addEventListener("click", alClic, true);
    window.addEventListener(EVENTO_MOSTRAR, alPedido);
    return () => {
      window.removeEventListener("hashchange", alHash);
      document.removeEventListener("click", alClic, true);
      window.removeEventListener(EVENTO_MOSTRAR, alPedido);
    };
  }, [abrir]);

  const revisarAncla = useCallback(() => {
    if (location.hash.length < 2) return;
    const el = abrir(`#${CSS.escape(decodeURIComponent(location.hash.slice(1)))}`);
    // Si se pidió una sección entera, con abrirla alcanza: la página queda arriba, con su título a la vista.
    if (el && !el.hasAttribute("data-seccion")) requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView({ block: "start" })));
  }, [abrir]);

  const valor = useMemo<CtxVentanas>(() => ({ elegida: (g) => elecciones[g], elegir, revisarAncla }), [elecciones, elegir, revisarAncla]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** Cuando `listo` pasa a verdadero (llegaron los datos), se abre lo que pide el «#ancla» con que se abrió la página. */
export function useAnclaInicial(listo: boolean) {
  const c = useContext(Ctx);
  const revisar = c?.revisarAncla;
  useEffect(() => {
    if (listo) revisar?.();
  }, [listo, revisar]);
}

/** La ventana elegida de un grupo (o `porDefecto`) y cómo cambiarla. */
export function useVentana(grupo: string, porDefecto: string): [string, (id: string) => void] {
  const c = useContext(Ctx);
  const [propia, setPropia] = useState(porDefecto);
  if (!c) return [propia, setPropia];
  return [c.elegida(grupo) ?? porDefecto, (id) => c.elegir(grupo, id)];
}

export interface ItemVentana {
  id: string;
  titulo: React.ReactNode;
  /** Una línea corta bajo el título. */
  detalle?: React.ReactNode;
  /** Un punto para llamar la atención (algo en marcha, algo que revisar). */
  aviso?: boolean;
  /** Una imagen chica al lado del título (las escenas). */
  imagen?: string;
  /** Un id para llegar con «#…» aunque la ventana todavía no se haya abierto. */
  ancla?: string;
  /** Lo de adentro pide datos o mira cada tanto: se monta recién la primera vez que se abre. */
  perezoso?: boolean;
  contenido: React.ReactNode;
}

/**
 * Un grupo de ventanas: la lista a la izquierda (arriba en el teléfono) y sólo la elegida a la derecha. Con
 * `pasoAPaso`, abajo de cada una van «Anterior» y «Siguiente». Con `arriba`, la lista es una fila de pestañas; con
 * `enDireccion`, la elegida queda en la dirección y al recargar se vuelve a ella. Con `soloAngosta`, en la PC no hay
 * lista y se ven todas.
 */
export function GrupoVentanas({ grupo, items, etiqueta, porDefecto, pasoAPaso = false, anchoLista = "15rem", arriba = false, enDireccion = false, soloAngosta = false, columnas }: {
  grupo: string;
  items: (ItemVentana | false | null | undefined)[];
  etiqueta: string;
  porDefecto?: string;
  pasoAPaso?: boolean;
  anchoLista?: string;
  arriba?: boolean;
  enDireccion?: boolean;
  /** Sólo se separa en pantallas angostas; en la PC se ven todas las partes juntas, una debajo de la otra. */
  soloAngosta?: boolean;
  /** Con `soloAngosta`: en la PC las partes van en columnas (las clases `lg:` de la grilla). */
  columnas?: string;
}) {
  const t = useTranslations("editor.ventanas");
  const lista = items.filter((x): x is ItemVentana => !!x);
  const [elegida, elegir] = useVentana(grupo, porDefecto ?? lista[0]?.id ?? "");
  const activa = lista.some((x) => x.id === elegida) ? elegida : lista[0]?.id;
  const i = lista.findIndex((x) => x.id === activa);
  // Las perezosas que ya se abrieron siguen montadas (no pierden lo escrito ni vuelven a cargar).
  const [vistas, setVistas] = useState<ReadonlySet<string>>(() => new Set());
  if (activa && !vistas.has(activa)) setVistas(new Set(vistas).add(activa));
  const anclaDe = (x: ItemVentana) => x.ancla ?? `${grupo}-${x.id}`;
  const ir = (id: string) => {
    elegir(id);
    if (enDireccion) history.replaceState(null, "", `#${anclaDe(lista.find((x) => x.id === id)!)}`);
    // En el teléfono la lista queda arriba: se sube al principio de lo elegido.
    requestAnimationFrame(() => {
      document.getElementById(`${grupo}-${id}-panel`)?.scrollIntoView({ block: "nearest" });
      document.getElementById(`${grupo}-${id}-tab`)?.scrollIntoView({ block: "nearest", inline: "center" });
    });
  };
  if (!lista.length) return null;

  function pestana(x: ItemVentana, n: number) {
    const sel = x.id === activa;
    return (
      <button key={x.id} type="button" role="tab" id={`${grupo}-${x.id}-tab`} aria-selected={sel} aria-controls={`${grupo}-${x.id}-panel`} tabIndex={sel ? 0 : -1}
        onClick={() => ir(x.id)}
        onKeyDown={(e) => {
          const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          const otro = lista[(n + d + lista.length) % lista.length]!;
          ir(otro.id);
          document.getElementById(`${grupo}-${otro.id}-tab`)?.focus();
        }}
        className={arriba ? "segmento" : `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150 lg:w-full ${sel ? "bg-white/10 text-white" : "text-tenue hover:bg-white/5 hover:text-white"}`}>
        {x.imagen && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={x.imagen} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded object-cover" />
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 whitespace-nowrap font-medium">
            {x.titulo}
            {x.aviso && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-label={t("hayAlgo")} />}
          </span>
          {x.detalle && !arriba && <span className="hidden max-w-[13rem] truncate text-xs text-tenue lg:block">{x.detalle}</span>}
        </span>
      </button>
    );
  }

  function panel(x: ItemVentana) {
    return (
      <div key={x.id} role="tabpanel" id={`${grupo}-${x.id}-panel`} aria-labelledby={`${grupo}-${x.id}-tab`} data-ventana={`${grupo}:${x.id}`}
        hidden={!soloAngosta && x.id !== activa} className={`scroll-mt-28${soloAngosta && x.id !== activa ? " max-lg:hidden" : ""}`}>
        <div id={anclaDe(x)} data-seccion={x.ancla ? undefined : ""} className="scroll-mt-28 space-y-4">{!x.perezoso || vistas.has(x.id) ? x.contenido : null}</div>
      </div>
    );
  }

  return (
    <div className={arriba ? "space-y-4" : "grid items-start gap-4 lg:grid-cols-[var(--ancho-lista)_minmax(0,1fr)]"} style={{ "--ancho-lista": anchoLista } as React.CSSProperties}>
      <div role="tablist" hidden={arriba && lista.length === 1} aria-label={etiqueta} aria-orientation={arriba ? "horizontal" : "vertical"}
        className={arriba ? `segmentado${soloAngosta ? " lg:hidden!" : ""}` : "-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100dvh-8rem)] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible lg:px-0"}>
        {lista.map(pestana)}
      </div>
      <div className={soloAngosta ? `min-w-0 ${columnas ? `lg:grid lg:gap-x-8 lg:gap-y-4 ${columnas}` : "lg:space-y-4"}` : "min-w-0"}>
        {lista.map(panel)}
        {pasoAPaso && lista.length > 1 && (
          <div className="mt-4 flex items-center gap-2">
            <button type="button" className="boton" disabled={i <= 0} onClick={() => ir(lista[i - 1]!.id)}>{t("anterior")}</button>
            <span className="text-xs tabular-nums text-tenue">{t("posicion", { i: i + 1, n: lista.length })}</span>
            <button type="button" className="boton ml-auto" disabled={i >= lista.length - 1} onClick={() => ir(lista[i + 1]!.id)}>{t("siguiente")}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Las secciones de una página: pestañas arriba y una sola a la vista, para que no haya que bajar. Un enlace con
 * «#ancla» abre la sección que la contiene; `listo` avisa que llegaron los datos y vuelve a buscarla.
 */
export function Secciones({ listo = true, ...grupo }: Omit<React.ComponentProps<typeof GrupoVentanas>, "arriba" | "enDireccion" | "anchoLista"> & { listo?: boolean }) {
  return (
    <ProveedorVentanas>
      <AnclaInicial listo={listo} />
      <GrupoVentanas {...grupo} arriba enDireccion />
    </ProveedorVentanas>
  );
}

/** Partes de una pantalla que en la PC se ven juntas y en el teléfono de a una, con pestañas. */
export function PartesAngosta(grupo: Omit<React.ComponentProps<typeof GrupoVentanas>, "arriba" | "enDireccion" | "anchoLista" | "soloAngosta" | "pasoAPaso">) {
  return <GrupoVentanas {...grupo} arriba soloAngosta />;
}

function AnclaInicial({ listo }: { listo: boolean }) {
  useAnclaInicial(true);
  useAnclaInicial(listo);
  return null;
}

const POR_VENTANA = [10, 25, 50, 100];

/**
 * Una lista larga de a páginas: los elementos de la página en la que se está y los botones para cambiarla y para elegir cuántos ver por ventana.
 * Al cambiar `filtro` se vuelve a la primera; con `ancla` se empieza en la página de lo que pide el «#…» de la dirección. `cuantos` son los que
 * caben de entrada: puede ser [en la PC, en el teléfono]. Con `recuerdo` (una clave propia) ese navegador recuerda la cantidad elegida.
 */
export function usePaginado<T>(lista: readonly T[], cuantos: number | readonly [pc: number, angosta: number], filtro = "", ancla?: (x: T) => string, recuerdo?: string): { pagina: T[]; botones: React.ReactNode; irA: (n: number) => void } {
  const t = useTranslations("editor.ventanas");
  const angosta = useAngosta();
  const deEntrada = typeof cuantos === "number" ? cuantos : cuantos[angosta ? 1 : 0];
  const [recordada, recordar] = useRecordar<number | undefined>(recuerdo ?? "geeper:por-ventana", undefined);
  const [suelta, setSuelta] = useState<number | undefined>(undefined);
  const opciones = [...new Set([deEntrada, ...POR_VENTANA])].sort((a, b) => a - b);
  const pedidaPorVentana = recuerdo ? recordada : suelta;
  const porPagina = pedidaPorVentana && opciones.includes(pedidaPorVentana) ? pedidaPorVentana : deEntrada;
  const [elegida, setElegida] = useState<{ filtro: string; n: number } | null>(null);
  const irA = (n: number) => setElegida({ filtro, n });
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const pedida = ancla && lista.length ? Math.max(0, Math.floor(lista.findIndex((x) => `#${ancla(x)}` === window.location.hash) / porPagina)) : 0;
  const n = Math.min(elegida ? (elegida.filtro === filtro ? elegida.n : 0) : pedida, total - 1);
  return {
    irA,
    pagina: lista.slice(n * porPagina, (n + 1) * porPagina),
    botones: lista.length > opciones[0]! && (
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {total > 1 && (
          <nav className="flex items-center justify-center gap-3" aria-label={t("paginas")}>
            <button type="button" className="boton" disabled={n === 0} onClick={() => irA(n - 1)}>{t("anterior")}</button>
            <span className="text-xs tabular-nums text-tenue" role="status">{t("posicion", { i: n + 1, n: total })}</span>
            <button type="button" className="boton" disabled={n === total - 1} onClick={() => irA(n + 1)}>{t("siguiente")}</button>
          </nav>
        )}
        <label className="flex items-center gap-2 text-xs font-medium text-tenue">
          {t("mostrar")}
          <select value={porPagina} onChange={(e) => { (recuerdo ? recordar : setSuelta)(Number(e.target.value)); irA(0); }} className="h-10 rounded-[10px] border border-borde bg-panel px-2 text-base text-texto tabular-nums sm:text-sm">
            {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {t("porVentana")}
        </label>
      </div>
    ),
  };
}
