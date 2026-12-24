"use client";
/**
 * Los menús de la barra de ShadyAI, como los de Claude: el del modelo (modelo, esfuerzo, Ultracode y modo
 * rápido en una sola pastilla) y el de cómo trabaja al cambiar un repo (Manual, Editar, Plan, Automático).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { pedir, postJson } from "./comun";
import { esSinCensura } from "@/servicios/shady/enrutador";
import { duenoDe, porDueno, sinRedundancias } from "@/servicios/shady/duenos";
import { PERMISOS, type Permisos } from "@/servicios/shady/texto";
import type { useContextoShady } from "./shady-contexto";
import { componiendo } from "@/lib/teclado";

type Ajustes = ReturnType<typeof useContextoShady>["ajustes"];
type Nivel = Ajustes["nivel"];
export interface OpcionModelo { id: string; nombre: string; detalle?: string; apagado?: boolean }

/** «Claude Code con Opus» → «Opus»; «Nemotron Ultra (el más capaz, gratis)» → «Nemotron Ultra». */
export function nombreCorto(nombre: string): string {
  return nombre.replace(/\s*\([^)]*\)\s*$/, "").replace(/^Claude Code (con|with) /, "").replace(/^(Automático|Automatic): /, "") || nombre;
}

const MARGEN = 8;
const ANCHO_MENU = 320;

/** En la app de escritorio, lo que ocupan arriba los botones de la ventana (minimizar, cerrar…). */
function techoVentana(): number {
  const wco = (navigator as Navigator & { windowControlsOverlay?: { visible: boolean; getTitlebarAreaRect(): DOMRect } }).windowControlsOverlay;
  return wco?.visible ? wco.getTitlebarAreaRect().height : 0;
}

/**
 * Dónde va el menú para que entre siempre entero en la ventana (pura): del lado preferido si ahí cabe, si no del
 * que tenga más lugar, y con su alto limitado a ese lugar.
 */
export function ubicarMenu(boton: { top: number; bottom: number; right: number }, ventana: { ancho: number; alto: number; techo?: number }, alto: number, abajo: boolean) {
  const arribaLibre = boton.top - (ventana.techo ?? 0) - 2 * MARGEN, abajoLibre = ventana.alto - boton.bottom - 2 * MARGEN;
  const preferido = abajo ? abajoLibre : arribaLibre, otro = abajo ? arribaLibre : abajoLibre;
  const haciaAbajo = alto <= preferido || preferido >= otro ? abajo : !abajo;
  const ancho = Math.min(ANCHO_MENU, ventana.ancho - 2 * MARGEN);
  return {
    haciaAbajo, ancho,
    maxAlto: Math.max(0, haciaAbajo ? abajoLibre : arribaLibre),
    izquierda: Math.min(Math.max(MARGEN, boton.right - ancho), ventana.ancho - ancho - MARGEN),
    arriba: haciaAbajo ? boton.bottom + MARGEN : null,
    abajo: haciaAbajo ? null : ventana.alto - boton.top + MARGEN,
  };
}

/** Un botón-pastilla que abre un menú; se cierra con Escape, al tocar fuera o al elegir. Nunca se corta: ver ubicarMenu. */
function Desplegable({ etiqueta, boton, children, accion, abajo = false }: {
  etiqueta: string; boton: React.ReactNode;
  /** Prefiere abrir hacia abajo (cuando el botón queda arriba en la página, p. ej. «Arreglar todo» en Mapas de código). */
  abajo?: boolean;
  /** Para abrirlo desde el menú de «/» (data-accion). */
  accion?: string;
  children: (cerrar: () => void) => React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const m = menu.current;
    if (!abierto || !m || !caja.current) return;
    // Por encima de todo (como un diálogo): ningún contenedor de la página lo recorta.
    m.showPopover?.();
    const ubicar = () => {
      // Su alto natural, sin el límite de la vez anterior.
      m.style.maxHeight = "none";
      const p = ubicarMenu(caja.current!.getBoundingClientRect(), { ancho: document.documentElement.clientWidth, alto: window.innerHeight, techo: techoVentana() }, m.offsetHeight, abajo);
      Object.assign(m.style, {
        width: `${p.ancho}px`, left: `${p.izquierda}px`, maxHeight: `${p.maxAlto}px`,
        top: p.arriba === null ? "auto" : `${p.arriba}px`, bottom: p.abajo === null ? "auto" : `${p.abajo}px`,
        transformOrigin: p.haciaAbajo ? "top right" : "bottom right",
      });
    };
    const alDesplazar = (e: Event) => { if (!m.contains(e.target as Node)) ubicar(); };
    ubicar();
    // Cambia de vista (Esfuerzo, Elegir modelos…), carga algo o la ventana cambia de tamaño: se acomoda otra vez.
    const cambios = new MutationObserver(ubicar);
    cambios.observe(m, { childList: true, subtree: true });
    window.addEventListener("resize", ubicar);
    window.addEventListener("scroll", alDesplazar, true);
    return () => { cambios.disconnect(); window.removeEventListener("resize", ubicar); window.removeEventListener("scroll", alDesplazar, true); };
  }, [abierto, abajo]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setAbierto(false); } };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);
  return (
    <div ref={caja} className="relative">
      <button type="button" data-accion={accion} className="pastilla flex items-center gap-1" aria-haspopup="true" aria-expanded={abierto} aria-controls={id} aria-label={etiqueta} title={etiqueta}
        onClick={() => setAbierto((a) => !a)}>
        {boton}
      </button>
      {abierto && (
        <div ref={menu} id={id} role="group" aria-label={etiqueta} popover="manual"
          className="tarjeta fixed inset-auto z-30 m-0 flex-col overflow-y-auto overscroll-contain p-1.5 text-sm text-texto shadow-xl [-webkit-app-region:no-drag] open:flex motion-safe:animate-[menu-entra_150ms_var(--ease-out)]">
          {children(() => setAbierto(false))}
        </div>
      )}
    </div>
  );
}

/** Una vista del menú: si no hay lugar para todo, se achica la lista de modelos y lo demás queda a la vista. */
const VISTA = "flex min-h-0 flex-col *:shrink-0";
const LISTA = "min-h-36 shrink! overflow-y-auto overscroll-contain";

function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-tenue">{children}</p>;
}

function Fila({ elegido, onClick, children, disabled, derecha }: { elegido?: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean; derecha?: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={elegido} onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[rgb(var(--tinta)/.08)] disabled:opacity-40 disabled:hover:bg-transparent">
      <span className="min-w-0 flex-1">{children}</span>
      {derecha}
      {elegido && <Marca />}
    </button>
  );
}

function Marca() {
  return <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--color-acento)]" aria-hidden="true"><path d="m3 8.5 3.2 3L13 4.5" /></svg>;
}

function Interruptor({ activo, cambiar, etiqueta, disabled }: { activo: boolean; cambiar: (v: boolean) => void; etiqueta: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={disabled} onClick={() => cambiar(!activo)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-40 ${activo ? "bg-[var(--color-acento)]" : "bg-[rgb(var(--tinta)/.2)]"}`}>
      <span className={`absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform duration-150 ease-[var(--ease-out)] ${activo ? "translate-x-[1.125rem]" : "translate-x-0.5"}`} />
    </button>
  );
}

const Rayo = () => <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9 1 3 9h4l-1 6 6-8H8l1-6Z" /></svg>;

/** Sin mayúsculas ni acentos, para buscar «qwen», «Opus» o «rapido» como sea que se escriba. */
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Los grupos con sólo los modelos cuyo nombre (o su grupo) tiene todas las palabras buscadas. */
export function filtrarModelos(grupos: [string, OpcionModelo[]][], consulta: string): [string, OpcionModelo[]][] {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return grupos;
  return grupos
    .map(([g, o]): [string, OpcionModelo[]] => [g, o.filter((m) => { const texto = normalizar(`${m.nombre} ${m.detalle ?? ""} ${m.id} ${g}`); return palabras.every((p) => texto.includes(p)); })])
    .filter(([, o]) => o.length > 0);
}

const TEXTO_BUSCAR = {
  es: {
    agregarModelo: "Agregar modelo", guardando: "Agregando…", buscar: "Buscar un modelo", nada: "Ningún modelo se llama así.", elegir: "Elegir modelos", volver: "Elegir modelos",
    elegirAyuda: "Apaga los que no uses para que no salgan en la lista. Puedes agregar otro de una cuenta conectada escribiendo su nombre.",
    agregados: "Agregados por ti", agregar: "Agregar", quitar: "Quitar", nombre: "Nombre del modelo", cuenta: "Cuenta",
    ejemploClaude: "Por ejemplo: claude-sonnet-5-5", ejemploChatgpt: "Por ejemplo: gpt-5.5",
    malClaude: "Escribe un nombre de Claude: fable, opus, sonnet, haiku o uno que empiece con «claude-».",
    malChatgpt: "Escribe el nombre del modelo de ChatGPT, por ejemplo gpt-5.5.", yaEsta: "Ese modelo ya está en la lista.",
    sinCuentas: "Conecta Claude o ChatGPT en «Cuentas» para agregar sus modelos.",
    descubrir: "Modelos nuevos", descubrirAyuda: "De cada lugar, los más nuevos primero. Agrega el que quieras.", todos: "Todos",
    fuentes: { claude: "Claude", chatgpt: "ChatGPT", nvidia: "NVIDIA", huggingface: "Hugging Face" },
    fuenteAyuda: { claude: "Con tu suscripción de Claude.", chatgpt: "Con tu suscripción de ChatGPT: Codex los suma solo a la lista.", nvidia: "Gratis, por internet, con tu clave de NVIDIA.", huggingface: "Se bajan a esta PC y funcionan sin internet (la descarga no usa la tarjeta)." },
    fuenteSin: { claude: "Inicia sesión en Claude Code (en «Cuentas») para verlos.", chatgpt: "Inicia sesión en Codex (en «Cuentas») para verlos.", nvidia: "Pon tu clave de NVIDIA en Configuración para verlos.", huggingface: "No pude ver la lista de Hugging Face. ¿Hay internet?" },
    enLista: "En la lista", enPc: "En tu PC", noCabe: "No cabe", bajar: (gb?: number) => (gb ? `Bajar · ${gb} GB` : "Bajar"), cancelar: "Cancelar",
    revisarAhora: "Buscar novedades ahora", revisando: "Buscando…", verTodos: (n: number) => `Ver los ${n}`,
    nuevo: "Nuevo", cargando: "Buscando modelos…", nvidiaError: "No pude ver la lista. Prueba de nuevo en un rato.", nuevos: (n: number) => (n === 1 ? "1 nuevo" : `${n} nuevos`),
    desde: (f: string) => `desde el ${new Date(f).toLocaleDateString("es", { day: "numeric", month: "short" })}`,
  },
  en: {
    agregarModelo: "Add model", guardando: "Adding…", buscar: "Search a model", nada: "No model matches that name.", elegir: "Choose models", volver: "Choose models",
    elegirAyuda: "Turn off the ones you don't use so they don't show up. You can add another one from a connected account by typing its name.",
    agregados: "Added by you", agregar: "Add", quitar: "Remove", nombre: "Model name", cuenta: "Account",
    ejemploClaude: "For example: claude-sonnet-5-5", ejemploChatgpt: "For example: gpt-5.5",
    malClaude: "Type a Claude name: fable, opus, sonnet, haiku or one starting with “claude-”.",
    malChatgpt: "Type the ChatGPT model name, for example gpt-5.5.", yaEsta: "That model is already in the list.",
    sinCuentas: "Connect Claude or ChatGPT in “Accounts” to add their models.",
    descubrir: "New models", descubrirAyuda: "From each source, newest first. Add the one you want.", todos: "All",
    fuentes: { claude: "Claude", chatgpt: "ChatGPT", nvidia: "NVIDIA", huggingface: "Hugging Face" },
    fuenteAyuda: { claude: "With your Claude subscription.", chatgpt: "With your ChatGPT subscription: Codex adds them to the list on its own.", nvidia: "Free, online, with your NVIDIA key.", huggingface: "They download to this PC and work offline (the download doesn't use the graphics card)." },
    fuenteSin: { claude: "Sign in to Claude Code (in “Accounts”) to see them.", chatgpt: "Sign in to Codex (in “Accounts”) to see them.", nvidia: "Add your NVIDIA key in Settings to see them.", huggingface: "I couldn't get Hugging Face's list. Is there internet?" },
    enLista: "In the list", enPc: "On your PC", noCabe: "Too big", bajar: (gb?: number) => (gb ? `Download · ${gb} GB` : "Download"), cancelar: "Cancel",
    revisarAhora: "Check for new ones now", revisando: "Checking…", verTodos: (n: number) => `See all ${n}`,
    nuevo: "New", cargando: "Looking for models…", nvidiaError: "I couldn't get the list. Try again in a while.", nuevos: (n: number) => `${n} new`,
    desde: (f: string) => `since ${new Date(f).toLocaleDateString("en", { day: "numeric", month: "short" })}`,
  },
};
type TextoMenu = (typeof TEXTO_BUSCAR)[keyof typeof TEXTO_BUSCAR];
const useTexto = (): TextoMenu => TEXTO_BUSCAR[useLocale().startsWith("en") ? "en" : "es"];

/** Lo que la persona apagó y lo que agregó a mano (sólo en esta computadora). */
export interface ModelosPropios { incluidos?: string[]; ocultos: string[]; extra: { id: string; nombre: string }[] }
const CLAVE_PROPIOS = "geeper:shady:modelos";
const VACIO: ModelosPropios = { ocultos: [], extra: [] };
let cache: { crudo: string | null; valor: ModelosPropios } = { crudo: null, valor: VACIO };
function leerPropios(): ModelosPropios {
  const crudo = localStorage.getItem(CLAVE_PROPIOS);
  if (crudo === cache.crudo) return cache.valor;
  let valor = VACIO;
  try {
    const v = JSON.parse(crudo ?? "null") as Partial<ModelosPropios> | null;
    valor = {
      incluidos: Array.isArray(v?.incluidos) ? v.incluidos.filter((x): x is string => typeof x === "string") : [],
      ocultos: Array.isArray(v?.ocultos) ? v.ocultos.filter((x): x is string => typeof x === "string") : [],
      extra: Array.isArray(v?.extra) ? v.extra.filter((x) => typeof x?.id === "string" && typeof x?.nombre === "string") : [],
    };
  } catch { /* lo guardado se rompió: se empieza de cero */ }
  cache = { crudo, valor };
  return valor;
}
/** Los modelos que la persona apagó: el automático no los usa. */
export const modelosApagados = () => (typeof localStorage === "undefined" ? [] : leerPropios().ocultos);
const avisosPropios = new Set<() => void>();
function guardarPropios(v: ModelosPropios) {
  localStorage.setItem(CLAVE_PROPIOS, JSON.stringify(v));
  avisosPropios.forEach((a) => a());
}
function suscribirPropios(avisar: () => void) {
  avisosPropios.add(avisar);
  window.addEventListener("storage", avisar);
  return () => { avisosPropios.delete(avisar); window.removeEventListener("storage", avisar); };
}
const useModelosPropios = () => useSyncExternalStore(suscribirPropios, leerPropios, () => VACIO);

/** El id de un modelo agregado a mano, o el motivo por el que no vale (pura). */
export function idPropio(cuenta: "claude" | "chatgpt", nombre: string): string | null {
  const n = nombre.trim().toLowerCase();
  if (cuenta === "claude") return /^(fable|opus|sonnet|haiku|claude-[a-z0-9][a-z0-9.-]{1,60})$/.test(n) ? `claude:${n}` : null;
  return /^[a-z0-9][\w.-]{1,60}$/.test(n) && n !== "auto" ? `chatgpt:${n}` : null;
}

/** Los grupos como se muestran: sin los apagados (salvo el elegido) y con los agregados de cuentas conectadas. */
export function gruposVisibles(grupos: [string, OpcionModelo[]][], propios: ModelosPropios, valor: string, tituloAgregados: string): [string, OpcionModelo[]][] {
  const todos = new Set(grupos.flatMap(([, o]) => o.map((m) => m.id)));
  const conectadas = { claude: [...todos].some((id) => id.startsWith("claude:")), chatgpt: [...todos].some((id) => id.startsWith("chatgpt:")) };
  const extra = propios.extra.filter((m) => !todos.has(m.id) && (m.id.startsWith("claude:") ? conectadas.claude : conectadas.chatgpt));
  const oculto = new Set(propios.ocultos.filter((id) => id !== valor));
  return [...grupos, ...(extra.length ? [[tituloAgregados, extra] as [string, OpcionModelo[]]] : [])]
    .map(([g, o]): [string, OpcionModelo[]] => [g, o.filter((m) => !oculto.has(m.id))])
    .filter(([, o]) => o.length > 0);
}

/** Mostrar u ocultar cada modelo, y agregar uno de una cuenta conectada por su nombre. */
// ---- Modelos nuevos de Claude, ChatGPT, NVIDIA y Hugging Face (scripts/shady/catalogo.ts) ----

type FuenteModelos = "claude" | "chatgpt" | "nvidia" | "huggingface";
interface ModeloNuevo {
  id: string; nombre: string; desde: string; fechaReal: boolean; nuevo: boolean;
  accion: "agregar" | "quitar" | "ya" | "bajar" | "bajando" | "en-pc" | "no-cabe"; gb?: number; avance?: number; error?: string;
}
interface Catalogo { fuentes: { id: FuenteModelos; disponible: boolean; nuevos: number; modelos: ModeloNuevo[] }[]; nuevos: number }

let nuevosModelos = 0;
const avisosModelos = new Set<() => void>();
/** Cuántos modelos nuevos hay sin ver (lo pone el estado de ShadyAI al cargar). */
export function avisarNuevosModelos(n: number) {
  if (n === nuevosModelos) return;
  nuevosModelos = n;
  avisosModelos.forEach((a) => a());
}
const useNuevosModelos = () => useSyncExternalStore((a) => { avisosModelos.add(a); return () => void avisosModelos.delete(a); }, () => nuevosModelos, () => 0);
/** Pide que ShadyAI vuelva a leer su estado (la lista «Modelo» cambia al agregar o quitar uno). */
const recargarModelos = () => window.dispatchEvent(new Event("shady:modelos"));

function Volver({ texto, volver }: { texto: string; volver: () => void }) {
  return (
    <button type="button" className="flex w-full items-center gap-1 rounded-lg px-2 py-1 text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)]" onClick={volver}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
      {texto}
    </button>
  );
}

const PASTILLA_NUEVO = "shrink-0 rounded-full bg-[var(--color-acento)]/20 px-1.5 text-[10px] text-[var(--color-acento)]";

function FilaNuevo({ m, ocupado, hacer, tx, idioma }: { m: ModeloNuevo; ocupado: boolean; hacer: (accion: string) => void; tx: TextoMenu; idioma: string }) {
  const fecha = new Date(m.desde).toLocaleDateString(idioma, { day: "numeric", month: "short" });
  const detalle = [m.fechaReal ? fecha : null, m.gb ? `${m.gb} GB` : null].filter(Boolean).join(" · ");
  const boton = "shrink-0 rounded-md px-2 py-0.5 text-xs disabled:opacity-40";
  return (
    <div className="rounded-lg px-2.5 py-1.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate" title={m.id}>{m.nombre}</span>
          {detalle && <span className="block text-[11px] text-tenue tabular-nums">{detalle}</span>}
        </span>
        {m.nuevo && <span className={PASTILLA_NUEVO}>{tx.nuevo}</span>}
        {m.accion === "agregar" && <button type="button" disabled={ocupado} onClick={() => hacer("agregar")} className={`${boton} bg-[var(--color-acento)] font-medium text-white`}>{tx.agregar}</button>}
        {m.accion === "bajar" && <button type="button" disabled={ocupado} onClick={() => hacer("bajar")} className={`${boton} bg-[var(--color-acento)] font-medium text-white`}>{tx.bajar(m.gb)}</button>}
        {m.accion === "quitar" && <button type="button" disabled={ocupado} onClick={() => hacer("quitar")} className={`${boton} text-tenue hover:bg-[rgb(var(--tinta)/.08)] hover:text-[var(--color-texto)]`}>{tx.quitar}</button>}
        {m.accion === "bajando" && <button type="button" disabled={ocupado} onClick={() => hacer("cancelar")} className={`${boton} text-tenue hover:bg-[rgb(var(--tinta)/.08)]`}>{tx.cancelar}</button>}
        {(m.accion === "ya" || m.accion === "en-pc" || m.accion === "no-cabe") && (
          <span className="shrink-0 text-xs text-tenue">{m.accion === "ya" ? tx.enLista : m.accion === "en-pc" ? tx.enPc : tx.noCabe}</span>
        )}
      </div>
      {m.accion === "bajando" && (
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-[rgb(var(--tinta)/.1)]" role="progressbar" aria-label={m.nombre} aria-valuenow={Math.round((m.avance ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full w-full origin-left bg-[var(--color-acento)] transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${m.avance ?? 0})` }} />
        </div>
      )}
      {m.error && <p role="alert" className="mt-1 text-xs text-red-400">{m.error}</p>}
    </div>
  );
}

/** «Modelos nuevos»: por categoría (Claude, ChatGPT, NVIDIA, Hugging Face), de lo más nuevo a lo más viejo. */
function ModelosNuevos({ volver }: { volver: () => void }) {
  const tx = useTexto();
  const idioma = useLocale();
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);
  // Se fija al abrir: así los marcados «Nuevo» siguen marcados aunque el aviso ya se apagó.
  const [nuevosAlAbrir, setNuevosAlAbrir] = useState<Set<string> | null>(null);
  const [filtro, setFiltro] = useState<FuenteModelos | "todos">("todos");
  const bajando = cat?.fuentes.some((f) => f.modelos.some((m) => m.accion === "bajando")) ?? false;

  useEffect(() => {
    let vivo = true;
    pedir<Catalogo>("/api/shady/catalogo").then((d) => {
      if (!vivo) return;
      setCat(d);
      const nuevos = new Set(d.fuentes.flatMap((f) => f.modelos.filter((m) => m.nuevo).map((m) => `${f.id}:${m.id}`)));
      setNuevosAlAbrir(nuevos);
      // Con una sola categoría con novedades, se abre directo en ella.
      const conNuevos = d.fuentes.filter((f) => f.nuevos > 0);
      if (conNuevos.length === 1) setFiltro(conNuevos[0]!.id);
      if (d.nuevos > 0) void postJson("/api/shady/catalogo/visto", {}).then(() => avisarNuevosModelos(0), () => {});
    }, () => vivo && setError(true));
    return () => { vivo = false; };
  }, []);
  // Mientras baja un modelo, el avance se actualiza solo.
  useEffect(() => {
    if (!bajando) return;
    const t = setInterval(() => void pedir<Catalogo>("/api/shady/catalogo").then(setCat, () => {}), 3000);
    return () => clearInterval(t);
  }, [bajando]);

  async function hacer(fuente: FuenteModelos, m: ModeloNuevo, accion: string) {
    setOcupado(m.id);
    try {
      setCat(await postJson<Catalogo>(`/api/shady/catalogo/${accion}`, { fuente, id: m.id }));
      if (accion === "agregar") {
        const id = `${fuente}:${m.id}`;
        const preferencias = incluirModelo(leerPropios(), id);
        guardarPropios(fuente === "claude" ? incluirModelo(preferencias, m.id) : preferencias);
      }
      if (accion === "agregar" || accion === "quitar") recargarModelos();
    } catch {
      setError(true);
    } finally {
      setOcupado(null);
    }
  }
  async function revisarAhora() {
    setRevisando(true);
    try { setCat(await postJson<Catalogo>("/api/shady/catalogo/revisar", {})); } catch { setError(true); } finally { setRevisando(false); }
  }

  const fuentes = (cat?.fuentes ?? []).map((f) => ({ ...f, modelos: f.modelos.map((m) => ({ ...m, nuevo: m.nuevo || !!nuevosAlAbrir?.has(`${f.id}:${m.id}`) })) }));
  const cuantosNuevos = (f: (typeof fuentes)[number]) => f.modelos.filter((m) => m.nuevo).length;
  // En «Todos», primero las categorías con novedades; después, lo que se puede sumar (NVIDIA, Hugging Face)
  // antes que lo que ya está en la lista (Claude y ChatGPT entran solos con la suscripción).
  const peso = (f: (typeof fuentes)[number]) => cuantosNuevos(f) * 100 + f.modelos.filter((m) => m.accion !== "ya").length;
  const vistas = filtro === "todos" ? [...fuentes].sort((a, b) => peso(b) - peso(a)) : fuentes.filter((f) => f.id === filtro);

  function pestanasModelos() {
    return (
      <div role="tablist" aria-label={tx.descubrir} className="flex flex-wrap gap-1 px-2 pb-1.5">
        {(["todos", "claude", "chatgpt", "nvidia", "huggingface"] as const).map((id) => {
          const f = fuentes.find((x) => x.id === id);
          const n = id === "todos" ? fuentes.reduce((a, x) => a + cuantosNuevos(x), 0) : f ? cuantosNuevos(f) : 0;
          return (
            <button key={id} type="button" role="tab" aria-selected={filtro === id} onClick={() => setFiltro(id)}
              className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs ${filtro === id ? "bg-[rgb(var(--tinta)/.14)] text-[var(--color-texto)]" : "text-tenue hover:bg-[rgb(var(--tinta)/.08)]"}`}>
              {id === "todos" ? tx.todos : tx.fuentes[id]}
              {n > 0 && <span className="size-1.5 rounded-full bg-[var(--color-acento)]" role="img" aria-label={tx.nuevos(n)} />}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={VISTA}>
      <Volver texto={tx.descubrir} volver={volver} />
      <p className="px-2.5 pb-1.5 pt-1 text-xs text-tenue">{tx.descubrirAyuda}</p>
      {pestanasModelos()}
      <div className={LISTA}>
        {error && <p role="alert" className="px-2.5 py-1 text-xs text-red-400">{tx.nvidiaError}</p>}
        {!cat && !error && <p className="px-2.5 py-2 text-xs text-tenue" role="status">{tx.cargando}</p>}
        {vistas.map((f) => (
          <section key={f.id} aria-label={tx.fuentes[f.id]}>
            {filtro === "todos" && (
              <Titulo>
                <span className="flex items-center gap-1.5">{tx.fuentes[f.id]}{cuantosNuevos(f) > 0 && <span className={PASTILLA_NUEVO}>{tx.nuevos(cuantosNuevos(f))}</span>}</span>
              </Titulo>
            )}
            <p className="px-2.5 pb-1 text-[11px] text-tenue">{f.disponible ? tx.fuenteAyuda[f.id] : tx.fuenteSin[f.id]}</p>
            {/* En «Todos», cada categoría muestra sus 4 más nuevos; la pestaña de la categoría, todos. */}
            {(filtro === "todos" ? f.modelos.slice(0, 4) : f.modelos).map((m) => (
              <FilaNuevo key={m.id} m={m} tx={tx} idioma={idioma} ocupado={ocupado === m.id} hacer={(a) => void hacer(f.id, m, a)} />
            ))}
            {filtro === "todos" && f.modelos.length > 4 && (
              <button type="button" className="w-full rounded-lg px-2.5 py-1 text-left text-xs text-[var(--color-acento)] hover:bg-[rgb(var(--tinta)/.06)]" onClick={() => setFiltro(f.id)}>
                {tx.verTodos(f.modelos.length)}
              </button>
            )}
          </section>
        ))}
      </div>
      <div className="mt-1 border-t border-borde pt-1">
        <button type="button" disabled={revisando} onClick={() => void revisarAhora()} className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)] disabled:opacity-60">
          {revisando ? tx.revisando : tx.revisarAhora}
        </button>
      </div>
    </div>
  );
}

function ElegirModelos({ grupos, volver, agregar: puedeAgregar }: { grupos: [string, OpcionModelo[]][]; volver: () => void; agregar: boolean }) {
  const tx = useTexto();
  const propios = useModelosPropios();
  const ids = grupos.flatMap(([, o]) => o.map((m) => m.id));
  const cuentas = (["claude", "chatgpt"] as const).filter((c) => ids.some((id) => id.startsWith(`${c}:`)));
  const [cuenta, setCuenta] = useState<"claude" | "chatgpt">(cuentas[0] ?? "claude");
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ocultos = ocultosDelMenu(grupos.flatMap(([, o]) => o), propios, !puedeAgregar);
  const cambiar = (id: string, ver: boolean) => guardarPropios(ver ? incluirModelo(propios, id) : { ...propios, ocultos: [...propios.ocultos, id] });
  // Sin <form>: el menú vive dentro del formulario de la barra para escribir, y uno dentro de otro la enviaría.
  function agregar() {
    const id = idPropio(cuenta, nombre);
    if (!id) return setError(cuenta === "claude" ? tx.malClaude : tx.malChatgpt);
    if (ids.includes(id) || propios.extra.some((m) => m.id === id)) return setError(tx.yaEsta);
    guardarPropios({ ...propios, ocultos: propios.ocultos.filter((x) => x !== id), extra: [...propios.extra, { id, nombre: nombre.trim() }] });
    setNombre("");
    setError(null);
  }
  const extra = propios.extra.filter((m) => cuentas.some((c) => m.id.startsWith(`${c}:`)));
  return (
    <div className={VISTA}>
      <button type="button" className="flex w-full items-center gap-1 rounded-lg px-2 py-1 text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)]" onClick={volver}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
        {tx.volver}
      </button>
      <p className="px-2.5 pb-1.5 pt-1 text-xs text-tenue">{tx.elegirAyuda}</p>
      <div className={LISTA}>
        {grupos.map(([g, o]): [string, OpcionModelo[]] => [g, o.filter((m) => m.id !== "auto")]).filter(([, o]) => o.length > 0).map(([grupo, opciones]) => (
          <div key={grupo}>
            <Titulo>{grupo}</Titulo>
            {opciones.map((o) => (
              <div key={o.id} className="flex items-center gap-3 rounded-lg px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate" title={o.nombre}>{nombreCorto(o.nombre)}</span>
                <Interruptor activo={!ocultos.has(o.id)} cambiar={(v) => cambiar(o.id, v)} etiqueta={nombreCorto(o.nombre)} />
              </div>
            ))}
          </div>
        ))}
        {extra.length > 0 && (
          <div>
            <Titulo>{tx.agregados}</Titulo>
            {extra.map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-lg px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate">{m.nombre} <span className="text-xs text-tenue">· {m.id.startsWith("claude:") ? "Claude" : "ChatGPT"}</span></span>
                <button type="button" className="rounded-md px-2 py-0.5 text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)] hover:text-[var(--color-texto)]"
                  onClick={() => guardarPropios({ ...propios, extra: propios.extra.filter((x) => x.id !== m.id) })}>{tx.quitar}</button>
              </div>
            ))}
          </div>
        )}
      </div>
      {puedeAgregar && <div className="mt-1 border-t border-borde px-2.5 pb-1 pt-2">
        {cuentas.length === 0 ? <p className="text-xs text-tenue">{tx.sinCuentas}</p> : (
          <div className="space-y-1.5">
            <div className="flex gap-1.5">
              {cuentas.length > 1 && (
                <select value={cuenta} onChange={(e) => { setCuenta(e.target.value as "claude" | "chatgpt"); setError(null); }} aria-label={tx.cuenta}
                  className="h-8 rounded-lg bg-[rgb(var(--tinta)/.06)] px-1.5 text-base sm:text-sm">
                  <option value="claude">Claude</option>
                  <option value="chatgpt">ChatGPT</option>
                </select>
              )}
              <input type="text" value={nombre} onChange={(e) => { setNombre(e.target.value); setError(null); }} aria-label={tx.nombre}
                onKeyDown={(e) => { if (e.key === "Enter" && !componiendo(e)) { e.preventDefault(); if (nombre.trim()) agregar(); } }}
                placeholder={(cuentas.length > 1 ? cuenta : cuentas[0]) === "chatgpt" ? tx.ejemploChatgpt : tx.ejemploClaude}
                className="h-8 min-w-0 flex-1 rounded-lg bg-[rgb(var(--tinta)/.06)] px-2.5 text-base outline-none placeholder:text-tenue sm:text-sm" />
              <button type="button" onClick={agregar} disabled={!nombre.trim()} className="h-8 rounded-lg bg-[var(--color-acento)] px-3 text-sm font-medium text-white disabled:opacity-40">{tx.agregar}</button>
            </div>
            {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          </div>
        )}
      </div>}
    </div>
  );
}

/** Los que se omiten al principio también pueden recuperarse desde el selector. */
export function ocultosDelMenu(modelos: OpcionModelo[], propios: ModelosPropios, repo: boolean) {
  const normales = new Set(sinRedundancias(modelos).map(m => m.id));
  const incluidos = new Set(propios.incluidos);
  const ocultos = new Set(propios.ocultos);
  for (const { id } of modelos) {
    if (!normales.has(id) && !incluidos.has(id) && !(repo && esSinCensura(id))) ocultos.add(id);
  }
  return ocultos;
}

export function incluirModelo(propios: ModelosPropios, id: string): ModelosPropios {
  return {
    ...propios, ocultos: propios.ocultos.filter(x => x !== id),
    incluidos: [...new Set([...(propios.incluidos ?? []), id])],
  };
}

type Candidato = OpcionModelo & { fuente?: FuenteModelos; original?: string };

export function candidatosModelo(modelos: OpcionModelo[], visibles: Set<string>, cat: Catalogo | null, repo: boolean) {
  const opciones = new Map<string, Candidato>();
  for (const m of modelos) {
    if (!m.apagado && !visibles.has(m.id) && m.id !== "auto") opciones.set(m.id, m);
  }
  for (const fuente of cat?.fuentes ?? []) {
    if (!fuente.disponible || !["claude", "nvidia"].includes(fuente.id)) continue;
    const prefijo = fuente.id === "claude" ? (repo ? "auto" : "claude:") : "nemotron-";
    if (!modelos.some(m => m.id.startsWith(prefijo) && !m.apagado)) continue;
    for (const m of fuente.modelos) {
      const id = repo && fuente.id === "claude" ? m.id : `${fuente.id}:${m.id}`;
      if (m.accion === "agregar" && !visibles.has(id) && !opciones.has(id)) {
        opciones.set(id, { id, nombre: m.nombre, fuente: fuente.id, original: m.id });
      }
    }
  }
  return [...opciones.values()];
}

function AgregarModelo({ modelos, visibles, repo, alAgregar }: {
  modelos: OpcionModelo[]; visibles: Set<string>; repo: boolean; alAgregar: (m: OpcionModelo) => void;
}) {
  const tx = useTexto();
  const t = useTranslations("shady.grupos");
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const control = new AbortController();
    pedir<Catalogo>("/api/shady/catalogo", { signal: control.signal }).then(setCat, () => {
      if (!control.signal.aborted) setError(tx.nvidiaError);
    });
    return () => control.abort();
  }, [tx.nvidiaError]);
  const opciones = candidatosModelo(modelos, visibles, cat, repo);
  async function agregar(id: string) {
    const m = opciones.find(o => o.id === id);
    if (!m || ocupado) return;
    setOcupado(true);
    setError("");
    try {
      if (m.fuente) {
        setCat(await postJson<Catalogo>("/api/shady/catalogo/agregar", { fuente: m.fuente, id: m.original }));
        recargarModelos();
      }
      guardarPropios(incluirModelo(leerPropios(), id));
      alAgregar(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : tx.nvidiaError);
    } finally {
      setOcupado(false);
    }
  }
  const porFuente = new Map<string, Candidato[]>();
  for (const m of opciones) {
    const grupo = m.id.startsWith("nvidia:") ? tx.fuentes.nvidia : t(`duenos.${duenoDe(m)}`);
    if (!porFuente.has(grupo)) porFuente.set(grupo, []);
    porFuente.get(grupo)!.push(m);
  }
  if (!opciones.length && cat && !error) return null;
  return (
    <div className="mt-1 border-t border-borde pt-1">
      <select className="w-full cursor-pointer rounded-lg bg-transparent px-2 py-1.5 text-sm hover:bg-[rgb(var(--tinta)/.08)] disabled:text-tenue"
        aria-label={tx.agregarModelo} value="" disabled={ocupado || !opciones.length} onChange={e => void agregar(e.target.value)}>
        <option disabled value="">{ocupado ? tx.guardando : `＋ ${tx.agregarModelo}`}</option>
        {[...porFuente].map(([grupo, lista]) => (
          <optgroup key={grupo} label={grupo} className="bg-fondo text-texto">
            {lista.map(m => <option key={m.id} value={m.id}>{nombreCorto(m.nombre)}</option>)}
          </optgroup>
        ))}
      </select>
      {error && <p role="alert" className="px-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}

/** La lista de modelos con su buscador arriba (empieza vacío cada vez que se abre el menú). */
function ListaModelos({ grupos: todos, valor, elegir, propios }: { grupos: [string, OpcionModelo[]][]; valor: string; elegir: (id: string) => void; propios: boolean }) {
  const tx = useTexto();
  useEffect(() => { recargarModelos(); }, []);
  const guardados = useModelosPropios();
  const t = useTranslations("shady.grupos");
  const modelos = todos.flatMap(([, o]) => o);
  const ocultos = ocultosDelMenu(modelos, guardados, !propios);
  const visibles = gruposVisibles(todos, { ...guardados, ocultos: [...ocultos], extra: propios ? guardados.extra : [] }, valor, tx.agregados);
  const grupos = porDueno(visibles, (d) => t(`duenos.${d}`), !propios);
  const [categoria, setCategoria] = useState(() => grupos.find(([, modelos]) => modelos.some((m) => m.id === valor))?.[0] ?? tx.todos);
  const panel = useId();
  const [consulta, setConsulta] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  // Con ratón se escribe directo; en el teléfono no se abre el teclado hasta tocar el campo.
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) campo.current?.focus(); }, []);
  const buscando = !!consulta.trim();
  const activa = !buscando && grupos.some(([g]) => g === categoria) ? categoria : tx.todos;
  const vistos = buscando ? filtrarModelos(grupos, consulta) : grupos.filter(([g]) => activa === tx.todos || g === activa);
  const total = grupos.reduce((n, [, modelos]) => n + modelos.length, 0);
  const filtros = [[tx.todos, total] as const, ...grupos.map(([g, modelos]) => [g, modelos.length] as const)];
  const avisoNvidia = !propios ? todos.find(([, opciones]) => opciones.some((m) => m.id.startsWith("nemotron-")))?.[0] : undefined;
  const primero = vistos.flatMap(([, o]) => o).find((o) => !o.apagado);
  return (
    <>
      <div className="mb-1 flex items-center gap-2 rounded-lg bg-[rgb(var(--tinta)/.06)] px-2.5">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-tenue" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input ref={campo} type="text" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder={tx.buscar} aria-label={tx.buscar}
          onKeyDown={(e) => { if (e.key === "Enter" && primero && !componiendo(e)) { e.preventDefault(); elegir(primero.id); } }}
          className="h-8 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-tenue sm:text-sm" />
      </div>
      {grupos.length > 1 && (
        <div role="group" aria-label={t("porDueno")} className="mb-1 flex flex-wrap gap-1 rounded-xl bg-[rgb(var(--tinta)/.05)] p-1">
          {filtros.map(([g, n]) => (
            <button key={g} type="button" aria-pressed={activa === g} aria-controls={panel} title={g}
              onClick={() => { setConsulta(""); setCategoria(g); }}
              className={`flex min-w-0 flex-[1_0_30%] items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-xs hover:bg-[rgb(var(--tinta)/.08)] ${activa === g ? "bg-[rgb(var(--tinta)/.14)] font-medium" : "text-tenue"}`}>
              <span className="truncate">{g.split(" · ")[0]}</span>
              <span className="tabular-nums text-verde">{n}</span>
            </button>
          ))}
        </div>
      )}
      <div id={panel} key={activa} className={`${LISTA} max-h-80`}>
        {vistos.length === 0 && <p className="px-2.5 py-3 text-xs text-tenue">{tx.nada}</p>}
        {vistos.map(([grupo, opciones]) => (
          <div key={grupo}>
            <Titulo>{avisoNvidia && opciones.some((m) => m.id.startsWith("nemotron-")) ? avisoNvidia : grupo}</Titulo>
            {opciones.map((o) => (
              <Fila key={o.id} elegido={o.id === valor} disabled={o.apagado} onClick={() => elegir(o.id)}>
                <span className="block truncate">{nombreCorto(o.nombre)}</span>
                {o.detalle ? <span className="block truncate text-xs text-tenue" title={o.detalle}>{o.detalle}</span>
                  : nombreCorto(o.nombre) !== o.nombre && <span className="block truncate text-xs text-tenue">{o.nombre}</span>}
              </Fila>
            ))}
          </div>
        ))}
      </div>
      <AgregarModelo modelos={propios ? [...modelos, ...guardados.extra] : modelos} visibles={new Set(grupos.flatMap(([, o]) => o.map(m => m.id)))} repo={!propios}
        alAgregar={m => { setConsulta(""); setCategoria(t(`duenos.${duenoDe(m)}`)); }} />
    </>
  );
}

/** El modelo, su esfuerzo (con Ultracode si es Claude Code) y el modo rápido, en un solo menú. */
export function MenuModelo({ valor, grupos, cambiar, ajustes, ultracode: uc, etiqueta, repo = false, abajo = false }: {
  valor: string; grupos: [string, OpcionModelo[]][]; cambiar: (id: string) => void; ajustes: Ajustes; etiqueta: string;
  /** Al cambiar un repo con Claude Code, el interruptor; al conversar con Claude, «soloRepo» lo muestra apagado. */
  ultracode?: { activo: boolean; cambiar: (v: boolean) => void } | "soloRepo";
  /** El menú de «Cambiar un repo» (ahí no van los modelos agregados a mano). */
  repo?: boolean;
  abajo?: boolean;
}) {
  const ultracode = typeof uc === "object" ? uc : undefined;
  const t = useTranslations("shady.menu");
  const tNivel = useTranslations("shady.contexto");
  const tx = useTexto();
  const [vista, setVista] = useState<"modelos" | "esfuerzo" | "elegir" | "nuevos">("modelos");
  // Los agregados a mano sólo sirven para conversar (ahí van «claude:…» y «chatgpt:…»); al cambiar un repo, no.
  const conPropios = !repo;
  const tGrupos = useTranslations("shady.grupos");
  const propios = useModelosPropios();
  const todos = [...grupos.flatMap(([, o]) => o), ...(conPropios ? propios.extra : [])];
  const actual = todos.find((o) => o.id === valor);
  const nombreNivel = (n: Nivel) => (n ? tNivel(`niveles.${n}`) : tNivel("nivelAuto"));
  const nuevos = useNuevosModelos();
  return (
    <Desplegable etiqueta={etiqueta} accion="modelo" abajo={abajo} boton={
      <>
        {nuevos > 0 && <span className="size-1.5 shrink-0 rounded-full bg-[var(--color-acento)]" role="img" aria-label={tx.nuevos(nuevos)} title={tx.nuevos(nuevos)} />}
        {ajustes.rapido && <span className="text-[var(--color-acento)]"><Rayo /></span>}
        <span className="truncate">{nombreCorto(actual?.nombre ?? valor)}</span>
        {(ajustes.niveles.length > 0 || ultracode?.activo) && <span className="text-tenue">{ultracode?.activo ? "Ultracode" : nombreNivel(ajustes.nivel)}</span>}
      </>
    }>
      {(cerrar) => vista === "nuevos" ? (
        <ModelosNuevos volver={() => setVista("modelos")} />
      ) : vista === "elegir" ? (
        <ElegirModelos grupos={porDueno(grupos, (d) => tGrupos(`duenos.${d}`), repo)} agregar={conPropios} volver={() => setVista("modelos")} />
      ) : vista === "esfuerzo" ? (
        <div>
          <button type="button" className="flex w-full items-center gap-1 rounded-lg px-2 py-1 text-xs text-tenue hover:bg-[rgb(var(--tinta)/.08)]" onClick={() => setVista("modelos")}>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
            {t("esfuerzo")}
          </button>
          <p className="px-2.5 pb-1.5 pt-1 text-xs text-tenue">{t("esfuerzoAyuda")}</p>
          <Fila elegido={!ajustes.nivel} onClick={() => { ajustes.cambiarNivel(undefined); cerrar(); }}>{tNivel("nivelAuto")}</Fila>
          {ajustes.niveles.map((n) => (
            <Fila key={n} elegido={ajustes.nivel === n} onClick={() => { ajustes.cambiarNivel(n); cerrar(); }}
              derecha={n === "medium" ? <span className="rounded-full bg-[rgb(var(--tinta)/.1)] px-1.5 text-[10px] text-tenue">{t("recomendado")}</span>
                : n === "max" ? <span className="rounded-full bg-amber-400/15 px-1.5 text-[10px] text-amber-300">{t("maxAviso")}</span> : null}>
              {nombreNivel(n)}
            </Fila>
          ))}
        </div>
      ) : (
        <div className={VISTA}>
          <ListaModelos grupos={grupos} valor={valor} propios={conPropios} elegir={(id) => { cambiar(id); cerrar(); }} />
          <div className="mt-0.5">
            <Fila onClick={() => setVista("elegir")} derecha={
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-tenue" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>}>
              {tx.elegir}
            </Fila>
            <Fila onClick={() => setVista("nuevos")} derecha={
                <span className="flex items-center gap-1.5">
                  {nuevos > 0 && <span className={PASTILLA_NUEVO}>{tx.nuevos(nuevos)}</span>}
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-tenue" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                </span>}>
                {tx.descubrir}
            </Fila>
          </div>
          {(ajustes.niveles.length > 0 || ultracode) && (
            <div className="mt-1 border-t border-borde pt-1">
              <Fila onClick={() => setVista("esfuerzo")} derecha={
                <span className="flex items-center gap-1 text-xs text-tenue">{ultracode?.activo ? "Ultracode" : nombreNivel(ajustes.nivel)}
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                </span>}>
                {t("esfuerzo")}
              </Fila>
            </div>
          )}
          {uc && (
            <div className="mt-1 flex items-center gap-3 border-t border-borde px-2.5 pb-1.5 pt-2">
              <div className="min-w-0 flex-1">
                <p>Ultracode</p>
                <p className="text-xs text-tenue">{ultracode ? t("ultracodeAyuda") : t("ultracodeSoloRepo")}</p>
              </div>
              <Interruptor activo={!!ultracode?.activo} cambiar={(v) => ultracode?.cambiar(v)} etiqueta="Ultracode" disabled={!ultracode} />
            </div>
          )}
          <div className="mt-1 border-t border-borde pt-1">
            <Titulo>{t("rapido")}</Titulo>
            <div className="flex items-center gap-3 px-2.5 pb-1.5">
              <div className="min-w-0 flex-1">
                <p>{t("rapidoActivar")}</p>
                <p className="text-xs text-tenue">{ajustes.puedeRapido ? t("rapidoAyuda") : t("rapidoNo")}</p>
              </div>
              <Interruptor activo={ajustes.rapido} cambiar={ajustes.cambiarRapido} etiqueta={t("rapidoActivar")} disabled={!ajustes.puedeRapido} />
            </div>
          </div>
        </div>
      )}
    </Desplegable>
  );
}

const ICONO_PERMISO: Record<Permisos, React.ReactNode> = {
  manual: <path d="M5.5 8V3.8a1 1 0 0 1 2 0V7m0-.5V2.8a1 1 0 0 1 2 0V7m0-.2V3.8a1 1 0 0 1 2 0v5.4c0 2.7-1.8 4.8-4.4 4.8-1.6 0-2.6-.8-3.4-2.1L2.4 9.4a1 1 0 0 1 1.7-1l1.4 1.4" />,
  edits: <path d="M6 4.5 2.5 8 6 11.5M10 4.5 13.5 8 10 11.5" />,
  plan: <path d="M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h4" />,
  auto: <path d="M9 1.5 3.5 9h4L7 14.5 12.5 7h-4l.5-5.5Z" />,
};
const ORDEN_PERMISOS: Permisos[] = ["manual", "edits", "plan", "auto"];

/** Cómo trabaja el agente al cambiar un repo, con su ícono y qué hace cada modo. */
export function MenuPermisos({ valor, cambiar, abajo = false }: { valor: Permisos; cambiar: (p: Permisos) => void; abajo?: boolean }) {
  const t = useTranslations("shady.estado");
  const icono = (p: Permisos) => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">{ICONO_PERMISO[p]}</svg>;
  return (
    <Desplegable etiqueta={t("permisosEtiqueta")} accion="permisos" abajo={abajo} boton={<>{icono(valor)}<span className="truncate">{t(`permisos.${valor}`)}</span></>}>
      {(cerrar) => (
        <div>
          <Titulo>{t("permisosEtiqueta")}</Titulo>
          {ORDEN_PERMISOS.filter((p) => (PERMISOS as readonly string[]).includes(p)).map((p) => (
            <button key={p} type="button" aria-pressed={valor === p} onClick={() => { cambiar(p); cerrar(); }}
              className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[rgb(var(--tinta)/.08)]">
              <span className="mt-0.5 text-tenue">{icono(p)}</span>
              <span className="min-w-0 flex-1">
                <span className="block">{t(`permisos.${p}`)}</span>
                <span className="block text-xs text-tenue">{t(`permisosAyuda.${p}`)}</span>
              </span>
              {valor === p && <span className="mt-1"><Marca /></span>}
            </button>
          ))}
        </div>
      )}
    </Desplegable>
  );
}
