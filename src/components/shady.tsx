"use client";
/**
 * ShadyAI (DECISIONES §39): conversar con Nemotron o con la IA local, y pedirle a Claude Code que cambie
 * Geeper, Farol u otro repo en una rama aparte que sólo se integra cuando pulsas «Integrar».
 */
import { sinLecturasDeCache } from "@/lib/shady/tokens";
import { useContextoShady } from "./shady-contexto";
import { EtiquetaRed } from "./shady-red";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useFraseDatos } from "@/i18n/datos";
import { useFraseServidor } from "@/i18n/textos";
import { EsperandoRespuesta, RelojTarea } from "./shady-tiempos";
import { useNombreMotor, useTextosCharla } from "@/i18n/shady";
import { mediana, sumarTiempo } from "@/lib/shady/tiempos";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";
import { CuentasIa } from "./cuentas-ia";
import { avisarNuevosModelos, MenuModelo, MenuPermisos, modelosApagados } from "./shady-menus";
import { AUTO_SIN_CENSURA, esSinCensura } from "@/lib/shady/enrutador";
import type { ResumenModelo } from "@/lib/shady/rendimiento";
import { CATALOGO_CLAUDE, porCapacidad, presentar } from "@/lib/shady/duenos";
import { ImagenDeTrabajo, pedirImagen, VistaImagenes } from "./shady-imagenes";
import { crearSite, VistaSites } from "./shady-sites";
import { useRouter } from "next/navigation";
import { VistaPacks } from "./shady-packs";
import { VistaEntregas } from "./shady-entregas";
import { VistaProgramadas } from "./shady-programadas";
import { contextoProyecto, elegirProyectoNuevo, tomarProyectoNuevo, useProyectos, VistaProyectos, type ResumenProyecto } from "./shady-proyectos";
import { ConversarPorVoz } from "./shady-voz";
import { AdministrarRepos } from "./shady-repos";
import { VisorArchify } from "./shady-visor";
import { prepararCambio, useCambioPreparado, VistaMapas } from "./shady-mapas";
import { useMenuBarra, type AccionBarra } from "./shady-skills";
import { conversacionMarkdown, desdeUltimoResumen, mensajeResumen, MINIMO_PARA_RESUMIR, pedidoResumen, tocaResumir, UMBRAL_RESUMEN, usoContexto } from "@/lib/shady/compactar";
import { BarraShady, elementosHistorial, useHistorial, VistaPlugins, type Vista } from "./shady-historial";
import { limpiarMejora, pedidoMejora } from "@/lib/shady/mejorar";
import { VERSION_SHADY, esModeloDeEstaPc, ladoDe, MODELOS_CLAUDE, MOTORES_CHARLA, NOMBRE_MOTOR, PERMISOS, type ModeloCambio, type MotorCharla, type Permisos } from "@/lib/shady/texto";
import { pedidoDesdeCharla, REPO_PC } from "@/lib/shady/pc";
import { ACEPTA_ADJUNTO, esMotorLocal, espacioProyecto, presupuestoCharla, viajaPorRed, mensajeConAdjunto, prepararAdjunto, recortarCharla, separarPensamiento, type AdjuntoCharla } from "@/lib/shady/charla";

export interface Estado { version?: number; trabajando?: boolean; repos: string[]; nube: boolean; local: boolean; claude: boolean; codex?: boolean; modelos?: { id: string; nombre: string; grupo?: string; contexto?: number }[];
  /** Nemotron y los modelos de esta PC que sirven para cambiar código (hace falta Codex instalado, sin sesión). */
  codigo?: string[];
  /** Modelos nuevos (Claude, ChatGPT, NVIDIA, Hugging Face) que la persona todavía no vio. */
  nuevosModelos?: number;
  /** Cómo ha rendido cada modelo (src/lib/shady/rendimiento.ts). */
  rendimiento?: Record<string, ResumenModelo> }
/** `texto` es lo que recibe el modelo; `visible`, lo que escribió la persona (sin el archivo). */
// Detectar nuevos proyectos no debe cambiar el destino habitual por orden alfabético.
const repoInicial = (repos: string[]) => repos.includes("geeper") ? "geeper" : repos[0] ?? "";

export function ColaMensajes({ enCola, local }: { enCola?: string[]; local?: boolean }) {
  const t = useTranslations("shady.compositor");
  return (
      <div role="status" className="max-h-28 overflow-auto rounded-lg bg-fondo text-xs">
        {!!enCola?.length && <>
          <p className="px-3 pt-2 font-semibold">{t("cola")} {local && t("colaLocal")}</p>
          <ol className="list-inside list-decimal px-3 py-2 text-tenue">
            {enCola.map((m, i) => <li className="truncate" key={i} title={m}>{m}</li>)}
          </ol>
        </>}
      </div>
  );
}

export function useColaCharla() {
  const cola = useRef<{ texto: string; ejecutar: (historial: Mensaje[]) => Promise<string | null> }[]>([]);
  const [enCola, setEnCola] = useState<string[]>([]);
  function agregar(texto: string, ejecutar: (historial: Mensaje[]) => Promise<string | null>) {
    cola.current.push({ texto, ejecutar });
    setEnCola(cola.current.map(m => m.texto));
  }
  function siguiente() {
    const turno = cola.current.shift();
    if (turno) setEnCola(cola.current.map(m => m.texto));
    return turno;
  }
  function cancelar() {
    setEnCola([]);
    return cola.current.splice(0).map(m => m.texto);
  }
  return { enCola, agregar, siguiente, cancelar, vacia: () => !cola.current.length };
}

export interface Mensaje { rol: "persona" | "ia"; texto: string; motor?: string; razon?: string; rid?: string; voto?: 1 | -1; visible?: string; adjunto?: string; segundos?: number; imagen?: string; resumen?: boolean }
interface Evento { tipo: "texto" | "herramienta" | "fin" | "error" | "aviso"; texto: string }
export interface Tarea {
  enCola?: string[];
  bloqueo?: string;
  tokens?: import("@/lib/shady/tokens").Tokens;
  id: string; repo: string; rama: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; eventos: number; prueba?: string;
  modelo?: string; nivel?: string; permisos?: Permisos; ayudantes?: number; ayudantesTotal?: number;
  /** La vuelta en curso: cuándo empezó y cuánto suele tardar (segundos). */
  inicio?: string; estimado?: number;
  rapido?: boolean; ultracode?: boolean;
  /** Trabajó directo en la PC (modo «Esta PC»): no hay cambios que ver ni integrar. */
  pc?: boolean;
  /** Cuánto ocupa su conversación y cuánto cabe en el modelo (tokens). */
  contexto?: { usado: number; tope: number };
}

export { EsperandoRespuesta };

const CLAVE_TIEMPOS = "geeper:shady:tiempos";
function leerTiempos(): Record<string, number[]> {
  try { return JSON.parse(localStorage.getItem(CLAVE_TIEMPOS) ?? "{}") as Record<string, number[]>; } catch { return {}; }
}

/** Una respuesta de ShadyAI. Si el modelo escribió su razonamiento, va aparte y plegado. */
export function RespuestaIa({ texto, segundos }: { texto: string; segundos?: number }) {
  const t = useTranslations("shady.respuesta");
  const { pensamiento, respuesta, incompleta } = separarPensamiento(texto);
  return (
    <>
      {pensamiento && (
        <details className="mb-2 rounded border border-borde px-2 py-1 text-xs text-tenue">
          <summary className="cursor-pointer select-none">{segundos ? t("penso", { n: segundos }) : t("comoPenso")}</summary>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{pensamiento}</p>
        </details>
      )}
      {respuesta ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{respuesta}</span> : null}
      {!respuesta && incompleta && <span className="text-tenue">{t("incompleta")}</span>}
    </>
  );
}

/** Lo que escribió la persona, con el nombre del archivo que adjuntó. */
export function MensajePersona({ m }: { m: Mensaje }) {
  return (
    <>
      {m.adjunto && <span className="mb-1 block text-xs opacity-80">📎 {m.adjunto}</span>}
      <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.visible ?? m.texto}</span>
    </>
  );
}

/** El botón 📎 y, si ya hay un archivo, su nombre con una × para quitarlo. Sólo archivos de texto o código. */
export function AdjuntarArchivo({ adjunto, cambiar, fallo, redondo }: { adjunto: AdjuntoCharla | null; cambiar: (a: AdjuntoCharla | null) => void; fallo: (m: string) => void; redondo?: boolean }) {
  const t = useTranslations("shady.adjunto");
  const selector = useRef<HTMLInputElement>(null);
  async function elegido(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    if (archivo.size > 1024 * 1024) return fallo(t("muyGrande"));
    const a = prepararAdjunto(archivo.name, await archivo.text());
    if (!a) return fallo(t("vacio"));
    cambiar(a);
  }
  return (
    <>
      <input ref={selector} data-accion="adjuntar" type="file" accept={ACEPTA_ADJUNTO} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void elegido(e)} />
      {adjunto ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded bg-white/10 px-2 py-1 text-xs">
          <span className="min-w-0 truncate">📎 {adjunto.nombre}{adjunto.cortado ? t("recortado") : ""}</span>
          <button type="button" className="px-1" aria-label={t("quitar")} onClick={() => cambiar(null)}>×</button>
        </span>
      ) : redondo ? (
        <button type="button" className="boton-redondo" title={t("adjuntar")} aria-label={t("adjuntar")} onClick={() => selector.current?.click()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      ) : (
        <button type="button" className="boton px-2 py-1 text-sm" title={t("adjuntar")} aria-label={t("adjuntar")} onClick={() => selector.current?.click()}>📎</button>
      )}
    </>
  );
}

/** Aviso de que la charla ya no entra entera, con la salida: empezar otra. */
export function AvisoOlvido({ olvidados, nueva }: { olvidados: number; nueva: () => void }) {
  const t = useTranslations("shady.olvido");
  if (!olvidados) return null;
  return (
    <p className="text-xs text-tenue">
      {t("aviso", { n: olvidados })}{" "}
      <button type="button" className="underline" onClick={nueva}>{t("nueva")}</button>
    </p>
  );
}

/** El estado del servicio de ShadyAI (corre en Linux) y cómo encenderlo. Lo usan esta página y la pestaña del asistente. */
export function useShady() {
  const frd = useFraseDatos();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [apagado, setApagado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [encendiendo, setEncendiendo] = useState(false);
  const intentado = useRef(false);

  const cargar = useCallback(
    () =>
      pedir<Estado>("/api/shady/estado").then(
        (d) => {
          setEstado({ ...d, modelos: d.modelos?.map((m) => ({ ...m, nombre: frd(m.nombre), ...(m.grupo ? { grupo: frd(m.grupo) } : {}) })) });
          avisarNuevosModelos(d.nuevosModelos ?? 0);
          setApagado(false);
          setError(null);
        },
        (e: unknown) => {
          const m = e instanceof Error ? e.message : String(e);
          if (/no está encendido/.test(m)) {
            setApagado(true);
            // Se enciende solo una vez al entrar: así lo que estaba trabajando sigue sin pulsar nada.
            if (!intentado.current) {
              intentado.current = true;
              void encenderRef.current();
            }
          } else setError(m);
        },
      ),
    [frd],
  );
  useEffect(() => void cargar(), [cargar]);
  // Si había tareas en curso, el servicio aplazó la actualización. Vuelve a consultar hasta que quede libre.
  useEffect(() => {
    if (!estado?.version || estado.version >= VERSION_SHADY) return;
    const reloj = setInterval(() => void cargar(), 30_000);
    return () => clearInterval(reloj);
  }, [estado?.version, cargar]);
  // Al agregar o quitar un modelo de NVIDIA desde el menú, la lista «Modelo» se vuelve a leer.
  useEffect(() => {
    const alCambiar = () => void cargar();
    window.addEventListener("shady:modelos", alCambiar);
    return () => window.removeEventListener("shady:modelos", alCambiar);
  }, [cargar]);

  const encenderRef = useRef(encender);
  useEffect(() => { encenderRef.current = encender; });

  async function encender() {
    setEncendiendo(true);
    try {
      await postJson("/api/shady/encender", {});
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEncendiendo(false);
    }
  }

  return { estado, apagado, error, encendiendo, encender, recargar: cargar };
}

type Modo = "charlar" | "cambiar";

/**
 * El círculo de contexto, como el de Claude Code: se llena con la conversación; al llegar a UMBRAL_RESUMEN
 * se resume sola antes de enviar. Tocarlo resume ahora.
 */
export function MedidorContexto({ uso, resumir, disabled }: { uso: number; resumir: () => void; disabled?: boolean }) {
  const t = useTranslations("shady.charla");
  const usado = Math.round(uso * 100);
  const libre = Math.max(0, Math.round((UMBRAL_RESUMEN - uso) * 100));
  const r = 7, largo = 2 * Math.PI * r;
  const color = uso >= UMBRAL_RESUMEN * 0.9 ? "text-naranja" : "text-tenue";
  return (
    <button type="button" className={`boton-redondo ${color}`} disabled={disabled} onClick={resumir}
      aria-label={t("medidorEtiqueta", { usado })} title={t("medidor", { libre })}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="-rotate-90">
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          strokeDasharray={largo} strokeDashoffset={largo * (1 - Math.min(uso / UMBRAL_RESUMEN, 1))} className="transition-[stroke-dashoffset] duration-300 ease-[var(--ease-out)]" />
      </svg>
    </button>
  );
}

/**
 * La barra para escribir, como la de un editor de código: flota abajo de la página, crece con el texto
 * (hasta un tope) y envía con Enter (Mayúsculas+Enter hace otra línea). Abajo van las pastillas de modo y
 * modelo a la izquierda y la flecha de enviar a la derecha.
 */
function Compositor({ contextoIA, id, texto, cambiar, enviar, puedeEnviar: habilitado, ocupado, placeholder, etiqueta, izquierda, derecha, nota, voz: conversarPorVoz, mejorar, fallo, acciones, medidor, detener, enCola, local }: {
  contextoIA: ReturnType<typeof useContextoShady>;
  id: string; texto: string; cambiar: (t: string) => void; enviar: () => void; puedeEnviar: boolean; ocupado?: boolean;
  placeholder: string; etiqueta: string; izquierda: React.ReactNode; derecha?: React.ReactNode; nota?: React.ReactNode;
  /** Conversar por voz, junto al dictado. */
  voz?: React.ReactNode;
  /** Pide al modelo la instrucción mejorada a partir del borrador. */
  mejorar?: (borrador: string) => Promise<string>; fallo?: (m: string | null) => void;
  /** Lo que suma esta pantalla al menú de «/» (además de modelo, plugins y cuentas). */
  acciones?: AccionBarra[];
  /** El medidor de contexto, junto a «mejorar». */
  medidor?: React.ReactNode;
  enCola?: string[];
  local?: boolean;
  detener?: () => void;
}) {
  const t = useTranslations("shady.compositor");
  const { errorLegible } = useTextosCharla();
  const puedeEnviar = habilitado && !contextoIA.bloqueado;
  const area = useRef<HTMLTextAreaElement>(null);
  const voz = useDictado({ valor: texto, cambiar, campo: area });
  const [mejorando, setMejorando] = useState(false);
  const [previo, setPrevio] = useState<string | null>(null);
  async function alMejorar() {
    if (!mejorar) return;
    setMejorando(true);
    fallo?.(null);
    try {
      const nuevo = limpiarMejora(await mejorar(texto));
      if (!nuevo) throw new Error(t("noPude"));
      setPrevio(texto);
      cambiar(nuevo);
      area.current?.focus();
    } catch (e) {
      fallo?.(errorLegible(e instanceof Error ? e.message : String(e)));
    } finally {
      setMejorando(false);
    }
  }
  // Crece con lo escrito; el tope lo pone el CSS (40 % de la pantalla) y desde ahí se desplaza por dentro.
  useEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [texto]);
  const forma = useRef<HTMLFormElement>(null);
  const tMenu = useTranslations("shady.compositor.acciones");
  const tPacks = useTranslations("shady.packs");
  // Abre un control que ya está en la barra (el menú de modelo, las cuentas…): así hace lo mismo que tocarlo.
  const pulsar = (accion: string) => forma.current?.querySelector<HTMLElement>(`[data-accion="${accion}"]`)?.click();
  const todas: AccionBarra[] = [
    ...(acciones ?? []),
    { comando: "modelo", grupo: "modelo", titulo: tMenu("modelo"), detalle: tMenu("modeloDetalle"), hacer: () => pulsar("modelo") },
    { comando: "packs", grupo: "personalizar", titulo: tPacks("titulo"), hacer: () => window.dispatchEvent(new CustomEvent("shady:ir", { detail: { tipo: "packs" } })) },
    { comando: "plugins", grupo: "personalizar", titulo: tMenu("plugins"), detalle: tMenu("pluginsDetalle"), hacer: () => window.dispatchEvent(new CustomEvent("shady:ir", { detail: { tipo: "plugins" } })) },
    { comando: "cuentas", grupo: "configuracion", titulo: tMenu("cuentas"), detalle: tMenu("cuentasDetalle"), hacer: () => pulsar("cuentas") },
  ];
  const skills = useMenuBarra(texto, cambiar, todas);
  function alTeclear(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (skills.alTeclear(e)) return;
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (puedeEnviar && !ocupado) enviar();
  }

  return (
    <div className="sticky bottom-0 z-20 -mx-1 bg-gradient-to-t from-fondo via-fondo/90 to-transparent px-1 pb-3 pt-6">
      <ColaMensajes enCola={enCola} local={local} />
      <form
        ref={forma}
        className="compositor relative"
        onSubmit={(e) => { e.preventDefault(); if (puedeEnviar && !ocupado) enviar(); }}
      >
        <label className="sr-only" htmlFor={id}>{etiqueta}</label>
        {skills.menu}
        <div className="flex items-start px-2 [&>.boton-redondo]:mt-1.5 [&>.boton-redondo]:shrink-0">
          {mejorar && (
            <button
              type="button"
              className="boton-redondo"
              disabled={mejorando || ocupado || texto.trim().length < 3}
              aria-label={mejorando ? t("mejorando") : t("mejorar")}
              title={t("mejorar")}
              onClick={() => void alMejorar()}
            >
              {mejorando ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6.5 1.5 7.6 4.9 11 6l-3.4 1.1L6.5 10.5 5.4 7.1 2 6l3.4-1.1L6.5 1.5Zm6 7 .6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6.6-1.9Z" /></svg>
              )}
            </button>
          )}
          <textarea
            {...skills.atributos}
            onPaste={contextoIA.pegar}
            ref={area}
            id={id}
            rows={2}
            className="min-w-0 flex-1 px-2! text-base sm:text-sm"
            value={texto}
            onChange={(e) => cambiar(e.target.value)}
            onKeyDown={alTeclear}
            placeholder={placeholder}
            readOnly={mejorando}
            aria-busy={mejorando}
          />
          <button type="submit" className="boton-redondo boton-enviar" disabled={ocupado || !puedeEnviar || mejorando}
            aria-label={ocupado ? t("esperando") : t("enviar")} title={t("enviarTitulo")}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" /></svg>
          </button>
        </div>
        {contextoIA.vista}
        {/* Al enviar (la barra queda vacía) ya no hay a qué volver. */}
        {previo !== null && texto !== "" && !mejorando && (
          <p className="px-3.5 pb-1 text-xs text-tenue">
            {t("mejorado")}{" "}
            <button type="button" className="text-enlace" onClick={() => { cambiar(previo); setPrevio(null); }}>{t("volver")}</button>
          </p>
        )}
        <AvisoDictado aviso={voz.aviso} className="px-3.5 pb-1" />
        <div className="flex flex-wrap items-center gap-1.5 px-2 pb-2">
          {izquierda}
          <span className="flex-1" />
          {derecha}
          {medidor}
          <BotonDictar {...voz.boton} forma="redondo" disabled={mejorando || ocupado} />
          {conversarPorVoz}
          {detener && (
            <button type="button" className="boton-redondo" aria-label={t("detener")} title={t("detener")} onClick={detener} disabled={ocupado}>
              <span className="h-2.5 w-2.5 rounded-sm bg-current" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
      {nota && <p className="mt-1.5 px-2 text-center text-[11px] text-tenue">{nota}</p>}
    </div>
  );
}

/** Conversar o Cambiar un repo, arriba y con íconos, como el selector de chat y código de Claude. */
function SelectorModo({ modo, cambiar }: { modo: Modo; cambiar: (m: Modo) => void }) {
  const t = useTranslations("shady.modo");
  const opciones: [Modo, string, React.ReactNode][] = [
    ["charlar", t("charlar"), <path key="c" d="M4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7.5l-3 2.5V11A1.5 1.5 0 0 1 3 9.5v-5A1.5 1.5 0 0 1 4.5 3Z" />],
    ["cambiar", t("cambiar"), <path key="r" d="M6 4.5 2.5 8 6 11.5M10 4.5 13.5 8 10 11.5" />],
  ];
  return (
    <div role="group" aria-label={t("etiqueta")} className="inline-flex shrink-0 rounded-xl bg-[rgb(var(--tinta)/.06)] p-0.5">
      {opciones.map(([id, nombre, icono]) => (
        <button key={id} type="button" aria-pressed={modo === id} aria-label={nombre} title={nombre} onClick={() => cambiar(id)}
          className={`inline-flex size-8 items-center justify-center rounded-[.6rem] transition-colors duration-150 ${modo === id ? "bg-[rgb(var(--tinta)/.14)] text-[var(--color-texto)]" : "text-tenue hover:text-[var(--color-texto-2)]"}`}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icono}</svg>
        </button>
      ))}
    </div>
  );
}

/** Para cambiar código, del más eficiente al menos. */

/**
 * Los modelos de la charla en sus grupos (rápidos, más capaces, sin censura), cada uno del más eficiente al
 * menos, como los manda ShadyAI. Si el servicio es de antes y no trae grupos, la lista de siempre.
 */
/** El resultado final repite el último texto del agente: se muestra una sola vez. */
function sinRepetir(eventos: Evento[], i: number): boolean {
  const ev = eventos[i]!, siguiente = eventos[i + 1];
  return !(ev.tipo === "texto" && (siguiente?.tipo === "fin" || siguiente?.tipo === "error") && siguiente.texto.trim() === ev.texto.trim());
}

export function gruposCharla(estado: Estado, texto: { otros: string; modelos: string; nombre: (m: MotorCharla) => string } = { otros: "Otros", modelos: "Modelos", nombre: (m) => NOMBRE_MOTOR[m] }): [string, { id: string; nombre: string; detalle?: string; apagado?: boolean }[]][] {
  const modelos = estado.modelos ?? [];
  if (modelos.some((m) => m.grupo)) {
    const grupos = new Map<string, { id: string; nombre: string }[]>();
    for (const m of modelos) {
      const g = m.grupo ?? texto.otros;
      grupos.set(g, [...(grupos.get(g) ?? []), { id: m.id, nombre: m.nombre }]);
    }
    return [...grupos];
  }
  const fijos = MOTORES_CHARLA.filter((m) => m !== "auto").map((m) => ({ id: m, nombre: texto.nombre(m), apagado: (m.startsWith("nemotron") && !estado.nube) || (m === "local" && !estado.local) }));
  return [[texto.modelos, [...fijos, ...modelos.filter((m) => !fijos.some((f) => f.id === m.id))]]];
}

const CLAVE_VISTA = "geeper:shady:vista";
const CLAVE_PANEL = "geeper:shady:panel";
const CLAVE_PERMISOS = "geeper:shady:permisos";
const CLAVE_ULTRACODE = "geeper:shady:ultracode";

/** Cuántos agentes trabajan: cada cambio en curso y los ayudantes que lanzó. */
function PastillaAgentes({ n }: { n: number }) {
  const t = useTranslations("shady.estado");
  return (
    <span className="pastilla-sutil" role="status" title={t("agentesTitulo")}>
      <span className={`size-1.5 rounded-full ${n ? "bg-emerald-400" : "bg-current opacity-40"}`} aria-hidden="true" />
      <span className="tabular-nums">{t("agentes", { n })}</span>
    </span>
  );
}

/** Una preferencia de esta página guardada en el navegador (sin almacenamiento, dura hasta recargar). */
const EVENTO_PREFERENCIA = "geeper:shady:preferencia";
const enMemoria = new Map<string, string>();
function usePreferencia(clave: string, defecto: string): [string, (v: string) => void] {
  const leer = () => {
    try { return localStorage.getItem(clave) ?? enMemoria.get(clave) ?? defecto; } catch { return enMemoria.get(clave) ?? defecto; }
  };
  const valor = useSyncExternalStore((avisar) => {
    window.addEventListener(EVENTO_PREFERENCIA, avisar);
    window.addEventListener("storage", avisar);
    return () => { window.removeEventListener(EVENTO_PREFERENCIA, avisar); window.removeEventListener("storage", avisar); };
  }, leer, () => defecto);
  const cambiar = useCallback((v: string) => {
    enMemoria.set(clave, v);
    try { localStorage.setItem(clave, v); } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new Event(EVENTO_PREFERENCIA));
  }, [clave]);
  return [valor, cambiar];
}

/** El último modo elegido para cambiar repos, recordado en este navegador. */
function usePermisos(): [Permisos, (p: Permisos) => void] {
  const [v, cambiar] = usePreferencia(CLAVE_PERMISOS, "edits");
  return [(PERMISOS as readonly string[]).includes(v) ? (v as Permisos) : "edits", cambiar];
}

export function Shady() {
  const t = useTranslations("shady.shady");
  const tHist = useTranslations("shady.historial");
  const { estado, apagado, error, encendiendo, encender, recargar } = useShady();
  const [modo, setModo] = useState<Modo>("charlar");
  const [vista, setVista] = useState<Vista>({ tipo: "nueva" });
  const [barraTel, setBarraTel] = useState(false);
  const tEstado = useTranslations("shady.estado");
  const [estadoPanel, setEstadoPanel] = usePreferencia(CLAVE_PANEL, "visible");
  const panel = estadoPanel !== "oculto";
  const alternarPanel = () => setEstadoPanel(panel ? "oculto" : "visible");
  const historial = useHistorial();
  const proyectos = useProyectos();
  const agentes = historial.tareas.filter((x) => x.estado === "trabajando").reduce((n, x) => n + 1 + (x.ayudantes ?? 0), 0);
  const recargarHistorial = historial.recargar;
  const alConectar = useCallback(() => void recargar(), [recargar]);
  // Estable: DetalleTarea vuelve a mirar cada vez que cambia.
  const alCambiarTarea = useCallback(() => void recargarHistorial(), [recargarHistorial]);

  // Al volver, abre lo último que tenía abierto.
  useEffect(() => {
    const leer = () => {
      try { const v = JSON.parse(sessionStorage.getItem(CLAVE_VISTA) ?? "null") as Vista | null; if (v?.tipo) setVista(v); } catch { /* nada guardado */ }
    };
    leer();
  }, []);
  const ir = useCallback((v: Vista) => {
    setVista(v);
    setBarraTel(false);
    try { sessionStorage.setItem(CLAVE_VISTA, JSON.stringify(v)); } catch { /* sin almacenamiento */ }
  }, []);
  // El menú de «/» pide ir a otra vista (p. ej. /plugins) con este evento.
  useEffect(() => {
    const alPedir = (e: Event) => { const v = (e as CustomEvent<Vista>).detail; if (v?.tipo === "plugins" || v?.tipo === "packs") ir(v); };
    window.addEventListener("shady:ir", alPedir);
    return () => window.removeEventListener("shady:ir", alPedir);
  }, [ir]);
  const recargarProyectos = proyectos.recargar;
  const alGuardar = useCallback((id: string) => { ir({ tipo: "charla", id }); void recargarHistorial(); void recargarProyectos(); }, [ir, recargarHistorial, recargarProyectos]);

  function tituloVista() {
    switch (vista.tipo) {
      case "packs": return tHist("packs");
      case "plugins": return t("plugins");
      case "nueva": return "ShadyAI";
      case "charla":
      case "tarea":
        return elementosHistorial(historial.charlas, historial.tareas, historial.marcas, tHist("sinNombre"))
          .find((e) => e.id === vista.id)?.titulo ?? "ShadyAI";
      default: return tHist(`secciones.${vista.tipo}`);
    }
  }

  // En un cambio abierto el modo es «Cambiar un repo»; en una conversación, «Conversar».
  const modoActivo: Modo = vista.tipo === "tarea" ? "cambiar" : vista.tipo === "charla" ? "charlar" : modo;
  const elegirModo = (m: Modo) => { setModo(m); ir({ tipo: "nueva" }); };
  const selectorModo = <SelectorModo modo={modoActivo} cambiar={elegirModo} />;
  const botonPanel = (
    <button type="button" className="boton-redondo" aria-controls="shady-panel" aria-expanded={panel}
      aria-label={panel ? tEstado("ocultarPanel") : tEstado("mostrarPanel")} title={panel ? tEstado("ocultarPanel") : tEstado("mostrarPanel")} onClick={alternarPanel}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" /><path d="M6 3v10" />{!panel && <path d="M8.5 6.5 10 8l-1.5 1.5" strokeLinecap="round" strokeLinejoin="round" />}</svg>
    </button>
  );

  function contenidoVista() {
    switch (vista.tipo) {
      case "packs": return <VistaPacks />;
      case "plugins": return <VistaPlugins />;
      case "imagenes": return <VistaImagenes key={vista.id ?? ""} id={vista.id} ir={ir} />;
      case "sites": return <VistaSites key={vista.id ?? ""} id={vista.id} ir={ir} />;
      case "entregas": return <VistaEntregas />;
      case "programadas": return <VistaProgramadas key={vista.id ?? ""} id={vista.id} ir={ir} />;
      case "proyectos": return <VistaProyectos key={vista.id ?? ""} id={vista.id} ir={ir} />;
      case "mapas":
        if (vista.visor) return <VisorArchify visor={vista.visor} volver={() => ir({ tipo: "mapas", id: vista.id })} />;
        return <VistaMapas alCambiarRepos={() => { alConectar(); void recargarHistorial(); }} key={vista.id ?? ""} id={vista.id} ir={ir} pedirCambio={(r, p) => { prepararCambio(r, p); elegirModo("cambiar"); }}
          arreglar={estado ? (p) => <ArreglarTodo estado={estado} {...p} alEmpezar={(id) => { ir({ tipo: "tarea", id }); void recargarHistorial(); }} /> : undefined} />;
      case "charla":
        return estado && <Charla key={vista.id} id={vista.id} proyectos={proyectos.proyectos} estado={estado} agentes={agentes} cuentas={<CuentasIa sutil alConectar={alConectar} />} cambiarModo={elegirModo} alGuardar={alGuardar} />;
      case "tarea":
        return estado && <DetalleTarea estadoMotor={estado} key={vista.id} id={vista.id} alCambiar={alCambiarTarea} alContinuar={nueva => ir({ tipo: "tarea", id: nueva.id })} cuentas={<CuentasIa sutil alConectar={alConectar} />} />;
      case "nueva":
        return estado && (modo === "charlar"
          ? <Charla key="nueva" proyectos={proyectos.proyectos} estado={estado} agentes={agentes} cuentas={<CuentasIa sutil alConectar={alConectar} />} cambiarModo={setModo} alGuardar={alGuardar} />
          : <Cambios estado={estado} agentes={agentes} cuentas={<CuentasIa sutil alConectar={alConectar} />} recargarEstado={alConectar} alEmpezar={(id) => { ir({ tipo: "tarea", id }); void recargarHistorial(); }} />);
    }
  }

  return (
    <section className="shady-app -mx-4 -my-6 flex min-h-[calc(100dvh-3.25rem)] sm:-mx-6 2xl:-mx-10">
      <aside id="shady-panel" className={`${barraTel ? "fixed inset-0 z-40 flex bg-fondo p-3" : "hidden"} w-full shrink-0 flex-col border-r border-white/[.06] md:sticky md:top-[3.25rem] ${panel ? "md:flex" : "md:hidden"} md:h-[calc(100dvh-3.25rem)] md:w-64 md:bg-transparent md:p-3 md:pt-4`}>
        <div className="mb-2 hidden items-center justify-between md:flex">
          {botonPanel}
          {selectorModo}
        </div>
        <div className="mb-2 flex items-center justify-between md:hidden">
          <p className="font-semibold">ShadyAI</p>
          <button type="button" className="boton px-3 py-1 text-sm" onClick={() => setBarraTel(false)}>{t("cerrar")}</button>
        </div>
        <BarraShady vista={vista} ir={ir} repos={estado?.repos ?? []} historial={historial} proyectos={proyectos.proyectos} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-3 px-4 py-4 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="md:hidden"><button type="button" className="boton px-3 py-1.5 text-sm" onClick={() => setBarraTel(true)}>{t("historial")}</button></span>
            {/* Con el panel oculto, el botón del panel y el modo quedan aquí arriba; en el teléfono, el modo siempre. */}
            {!panel && <span className="hidden items-center gap-2 md:inline-flex">{botonPanel}{selectorModo}</span>}
            <span className="md:hidden">{selectorModo}</span>
            <h1 className={`truncate text-base font-semibold ${vista.tipo !== "nueva" && vista.tipo !== "charla" && vista.tipo !== "tarea" ? "sr-only" : ""}`}>{tituloVista()}</h1>
          </div>
        </div>
        {error && <Aviso tipo="error">
          <p>{error}</p>
          <button type="button" className="boton mt-2 px-3 py-2 text-sm" onClick={() => void recargar()}>{t("reintentar")}</button>
        </Aviso>}
        {apagado && (
          <Aviso tipo="alerta">
            <p>{t("apagado")}</p>
            <button type="button" className="boton boton-primario mt-2" disabled={encendiendo} onClick={() => void encender()}>
              {encendiendo ? t("encendiendo") : t("encender")}
            </button>
          </Aviso>
        )}
        {!estado && !apagado && !error && <Cargando>{t("buscando")}</Cargando>}
        {contenidoVista()}
      </div>
    </section>
  );
}

/** Cuando todavía no hay nada arriba de la barra: una frase al centro, sin ruido. */
function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
      <p className="text-lg font-semibold">{titulo}</p>
      <p className="mt-1 max-w-md text-sm text-tenue">{texto}</p>
    </div>
  );
}

function Charla({ id, proyectos, estado, agentes, cuentas, cambiarModo, alGuardar }: { id?: string; proyectos: ResumenProyecto[]; estado: Estado; agentes: number; cuentas: React.ReactNode; cambiarModo: (m: Modo) => void; alGuardar: (id: string) => void }) {
  const t = useTranslations("shady.charla");
  const enEstaPc = useEnEstaPc();
  const tR = useTranslations("shady.rendimiento");
  const tGrupos = useTranslations("shady.grupos");
  const nombreMotor = useNombreMotor();
  const idioma = useLocale() === "en" ? "en" : "es";
  const { mensajeLargo, errorLegible } = useTextosCharla();
  const [motor, setMotor] = useState<string>("auto");
  // La conversación nueva hereda el proyecto elegido en «Nueva conversación en este proyecto». Se lee sin olvidarlo
  // (React puede llamar dos veces al inicializador) y se olvida al montar.
  const [proyecto, setProyecto] = useState<string | undefined>(() => {
    if (id) return undefined;
    const elegido = tomarProyectoNuevo();
    if (elegido) elegirProyectoNuevo(elegido);
    return elegido;
  });
  useEffect(() => { if (!id) tomarProyectoNuevo(); }, [id]);
  const nombreProyecto = proyecto ? proyectos.find((p) => p.id === proyecto)?.nombre : undefined;
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [cargando, setCargando] = useState(!!id);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [estimado, setEstimado] = useState<number | undefined>();
  const [olvidados, setOlvidados] = useState(0);
  const [resumiendo, setResumiendo] = useState(false);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [error, setError] = useState<string | null>(null);
  const final = useRef<HTMLDivElement>(null);

  const contextoIA = useContextoShady(motor, false, setError, setAdjunto);
  const tAcc = useTranslations("shady.compositor.acciones");
  /** Cuánto del espacio para el modelo ya ocupa la conversación (desde el último resumen). */
  const local = !viajaPorRed(motor, estado);
  const ventana = estado.modelos?.find(m => m.id === motor)?.contexto
    ?? (motor.startsWith("basalt:") ? 64000 : /^(gguf|lms):/.test(motor) ? 32768 : undefined);
  const tope = presupuestoCharla(local, ventana);
  const uso = usoContexto(mensajes, tope);
  const turno = useRef<AbortController | null>(null);
  const cola = useColaCharla();
  const borrador = useRef("");
  useEffect(() => () => turno.current?.abort(), []);

  // Una conversación guardada: se trae con sus mensajes y su modelo.
  useEffect(() => {
    if (!id) return;
    let vivo = true;
    void pedir<{ motor: string; mensajes: Mensaje[]; proyecto?: string }>(`/api/shady/charlas/${id}`).then((c) => {
      if (!vivo) return;
      setMensajes(c.mensajes);
      setMotor(c.motor);
      setProyecto(c.proyecto);
    }, (e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e))).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [id]);

  // Cada mensaje nuevo queda a la vista, encima de la barra.
  useEffect(() => {
    if (mensajes.length || pensando) final.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [mensajes.length, pensando]);

  function nueva() {
    // Una guardada se deja como está: se empieza otra desde la barra.
    if (id) return cambiarModo("charlar");
    contextoIA.limpiar();
    setMensajes([]);
    setOlvidados(0);
    setError(null);
  }

  /** El id con que quedó guardada (una nueva lo recibe con la primera respuesta). */
  const idGuardada = useRef(id);
  /** Mientras se conversa por voz no se abre la guardada (cortaría la voz): se abre al terminar. */
  const porVoz = useRef(false);
  const [vozActiva, setVozActiva] = useState(false);

  /** Lo que hace el envío: conversar (lo normal), crear una imagen o crear una web. */
  const [herramienta, setHerramienta] = useState<"charlar" | "imagen" | "web">("charlar");
  const router = useRouter();

  /** Guarda la conversación (la primera vez la crea; si es por voz, la abre al terminar). */
  async function guardar(conRespuesta: Mensaje[]) {
    const previa = idGuardada.current;
    const guardada = await postJson<{ id: string }>("/api/shady/charlas", { ...(previa ? { id: previa } : {}), ...(proyecto && !previa ? { proyecto } : {}), motor, mensajes: conRespuesta }).catch(() => null);
    if (guardada && !id) {
      idGuardada.current = guardada.id;
      if (!porVoz.current && cola.vacia() && !borrador.current) alGuardar(guardada.id);
    }
  }

  /** «Crear imagen»: la pide a la fila de la tarjeta y la muestra en la conversación cuando está. */
  async function crearImagen(pedido: string) {
    setPensando(true);
    setError(null);
    try {
      const trabajo = await pedirImagen(pedido);
      const nuevos: Mensaje[] = [...mensajes, { rol: "persona", texto: pedido }, { rol: "ia", texto: t("imagenPedida", { pedido }), imagen: trabajo }];
      setMensajes(nuevos);
      setTexto("");
      await guardar(nuevos);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPensando(false);
    }
  }

  /** «Crear una web»: la arma con Webs y te lleva al editor. */
  async function crearWeb(descripcion: string) {
    setPensando(true);
    setError(null);
    try {
      const { enlace } = await crearSite(descripcion);
      router.push(enlace);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPensando(false);
    }
  }

  /** Resume lo que el modelo todavía ve y deja la marca en el historial; devuelve la conversación con ella. */
  async function resumir(base: Mensaje[], signal?: AbortSignal): Promise<Mensaje[]> {
    setResumiendo(true);
    try {
      const r = await pedir<{ texto: string }>("/api/shady/charla", {
        method: "POST", signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ modo: "charlar", motor, mensajes: [{ rol: "persona", texto: pedidoResumen(base, tope) }], ...(motor === "auto" || motor === AUTO_SIN_CENSURA ? { evitar: modelosApagados() } : {}) }),
      });
      if (!r.texto?.trim()) throw Error(t("sinRespuesta"));
      return [...base, mensajeResumen(r.texto)];
    } finally {
      setResumiendo(false);
    }
  }

  /** «/compact» o el medidor: resume ahora. */
  async function resumirAhora() {
    if (pensando || resumiendo) return;
    if (desdeUltimoResumen(mensajes).length < MINIMO_PARA_RESUMIR) { setError(t("nadaQueResumir")); return; }
    setError(null);
    try {
      const nuevos = await resumir(mensajes);
      setMensajes(nuevos);
      setOlvidados(0);
      await guardar(nuevos);
    } catch (err) {
      setError(errorLegible(err instanceof Error ? err.message : String(err)));
    }
  }

  /** Descarga la conversación como Markdown. */
  function guardarArchivo() {
    const url = URL.createObjectURL(new Blob([conversacionMarkdown(mensajes)], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${t("archivo")}.md` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Envía lo escrito, o lo `dicho` por voz; devuelve la respuesta (null si falló). */
  async function enviar(dicho?: string): Promise<string | null> {
    const base = (dicho ?? texto).trim();
    if (dicho === undefined && herramienta === "imagen") { await crearImagen(base); return null; }
    if (dicho === undefined && herramienta === "web") { await crearWeb(base); return null; }
    const archivo = dicho === undefined ? adjunto : null;
    const completo = mensajeConAdjunto(base, archivo);
    if (resumiendo || (pensando && (!turno.current || porVoz.current || dicho !== undefined))) return null;
    const largo = mensajeLargo(completo, tope);
    if (largo) { setError(largo); return null; }
    const dePersona: Mensaje = { rol: "persona", texto: completo, visible: base, ...(archivo ? { adjunto: archivo.nombre } : {}) };
    if (dicho === undefined) {
      borrador.current = "";
      setTexto("");
      setAdjunto(null);
      contextoIA.limpiar();
    }
    // Cada turno conserva su modelo y adjuntos, y recibe el historial ya contestado.
    const ejecutar = (historial: Mensaje[]) => responder(historial, dePersona, dicho !== undefined);
    if (turno.current) {
      cola.agregar(base || archivo?.nombre || completo, ejecutar);
      return null;
    }
    return ejecutar(mensajes);
  }

  async function responder(mensajes: Mensaje[], dePersona: Mensaje, voz: boolean): Promise<string | null> {
    const completo = dePersona.texto;
    const control = new AbortController();
    turno.current = control;
    setMensajes([...mensajes, dePersona]);
    setPensando(true);
    setEstimado(mediana(leerTiempos()[motor] ?? []));
    setError(null);
    const inicio = ahora();
    let respondio = false;

    type RespuestaTurno = { texto: string; motor: string; razon?: string; rid?: string };
    function pedirRespuesta(nuevos: Mensaje[], restante: number, prefijo: string) {
      const paraEnviar = recortarCharla(desdeUltimoResumen(nuevos).map(({ rol, texto }) => ({ rol, texto })), restante);
      setOlvidados(paraEnviar.olvidados);
      const aEnviar = paraEnviar.mensajes.map((m, i) => i === 0 ? { ...m, texto: prefijo + m.texto } : m);
      return pedir<RespuestaTurno>("/api/shady/charla", {
        method: "POST", headers: { "content-type": "application/json" }, signal: control.signal,
        body: JSON.stringify({ modo: "charlar", motor, mensajes: aEnviar, ...contextoIA.datos, ...(motor === "auto" || motor === AUTO_SIN_CENSURA ? { evitar: modelosApagados() } : {}) }),
      });
    }

    function completarTurno(nuevos: Mensaje[], r: RespuestaTurno) {
      respondio = true;
      if (voz) contextoIA.limpiar();
      const segundos = Math.round((ahora() - inicio) / 1000);
      try { localStorage.setItem(CLAVE_TIEMPOS, JSON.stringify(sumarTiempo(leerTiempos(), motor, segundos))); } catch { /* sin almacenamiento */ }
      const conRespuesta: Mensaje[] = [...nuevos, { rol: "ia", texto: r.texto, motor: r.motor, ...(r.razon ? { razon: r.razon } : {}), ...(r.rid ? { rid: r.rid } : {}), segundos }];
      setMensajes(conRespuesta);
      return conRespuesta;
    }

    function recuperarTurno(err: unknown) {
      const recuperar = cola.cancelar();
      if (!respondio && !voz) recuperar.unshift(dePersona.visible ?? completo);
      if (recuperar.length) {
        borrador.current = [...recuperar, borrador.current].filter(Boolean).join("\n");
        setTexto(borrador.current);
      }
      if (!respondio) {
        if (!voz && adjunto) setAdjunto(actual => actual ?? adjunto);
        setMensajes(mensajes);
        setOlvidados(olvidados);
      }
      if (!control.signal.aborted) setError(errorLegible(err instanceof Error ? err.message : String(err)));
    }

    try {
      const ctx = proyecto ? await contextoProyecto(proyecto) : null;
      control.signal.throwIfAborted();
      const { prefijo, restante, recortado } = espacioProyecto(tope, completo, ctx?.texto ?? "");
      if (recortado || ctx?.recortado) setError(t("proyectoRecortado"));
      let previos = mensajes;
      if (restante > completo.length && tocaResumir([...mensajes, dePersona], restante)) {
        try { previos = await resumir(mensajes, control.signal); } catch { /* conservar los últimos turnos si falla el resumen */ }
        control.signal.throwIfAborted();
      }
      const nuevos = [...previos, dePersona];
      const r = await pedirRespuesta(nuevos, restante, prefijo);
      control.signal.throwIfAborted();
      if (!r.texto?.trim()) throw Error(t("sinRespuesta"));
      const conRespuesta = completarTurno(nuevos, r);
      // Queda en el historial: la primera respuesta crea la conversación; las siguientes la siguen.
      await guardar(conRespuesta);
      control.signal.throwIfAborted();
      const siguiente = cola.siguiente();
      if (siguiente) {
        return siguiente.ejecutar(conRespuesta);
      }
      return r.texto;
    } catch (err) {
      recuperarTurno(err);
      return null;
    } finally {
      if (turno.current === control) {
        turno.current = null;
        setPensando(false);
      }
    }
  }

  /** El 👍/👎 de una respuesta: lo anota ShadyAI (para que el Automático aprenda) y queda en la conversación. */
  async function votarRespuesta(i: number, voto: 1 | -1 | undefined) {
    const rid = mensajes[i]?.rid;
    if (!rid) return;
    await postJson("/api/shady/charla/voto", { rid, voto: voto ?? 0 });
    const nuevos = mensajes.map((x, j) => (j === i ? { ...x, voto } : x));
    setMensajes(nuevos);
    await guardar(nuevos);
  }

  function historialCharla() {
    return (
      cargando ? <Cargando>{t("abriendo")}</Cargando> : mensajes.length === 0 && !pensando ? (
        <Vacio titulo={t("vacioTitulo")} texto={t("vacioTexto")} />
      ) : (
        <ul className="flex-1 space-y-2" aria-live="polite">
          {mensajes.map((m, i) => m.resumen ? (
            <li key={i} className="py-1 text-xs text-tenue">
              <details>
                <summary className="flex min-h-9 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="h-px flex-1 bg-white/10" aria-hidden />{t("resumidaAqui")} · <span className="text-enlace">{t("verResumen")}</span><span className="h-px flex-1 bg-white/10" aria-hidden />
                </summary>
                <p className="mt-2 whitespace-pre-wrap rounded-xl bg-white/[.04] p-3 [overflow-wrap:anywhere]">{m.texto.replace(/^[^\n]*\n/, "")}</p>
              </details>
            </li>
          ) : (
            <li key={i} className={`whitespace-pre-wrap rounded-2xl p-3 text-sm [overflow-wrap:anywhere] ${m.rol === "persona" ? "ml-auto max-w-[85%] bg-[rgb(var(--tinta)/.08)]" : "mr-6"}`}>
              {m.rol === "ia" && <p className="mb-1 text-xs text-tenue">{t("respondeIa", { motor: m.motor && m.motor in NOMBRE_MOTOR ? nombreMotor(m.motor as MotorCharla) : (estado.modelos?.find((x) => x.id === m.motor) ? presentar(estado.modelos.find((x) => x.id === m.motor)!, idioma, undefined, estado.modelos).nombre : m.motor ?? "") })}{m.razon && <span title={m.razon}> · {t("porAuto", { razon: m.razon })}</span>}</p>}
              {m.rol === "ia" ? <RespuestaIa texto={m.texto} segundos={m.segundos} /> : <MensajePersona m={m} />}
              {m.rol === "ia" && m.rid && <Votar voto={m.voto} cambiar={(voto) => votarRespuesta(i, voto)} />}
              {m.rol === "ia" && i === mensajes.length - 1 && !pensando && (
                <button type="button" className="boton mt-2 text-xs" title={t("hazloAyuda")}
                  onClick={() => { prepararCambio(enEstaPc ? REPO_PC : repoInicial(estado.repos), pedidoDesdeCharla(desdeUltimoResumen(mensajes))); cambiarModo("cambiar"); }}>
                  {t("hazlo")}
                </button>
              )}
              {m.imagen && <div className="mt-2"><ImagenDeTrabajo trabajoId={m.imagen} alPedirDeNuevo={(p) => { setHerramienta("imagen"); setTexto(p); }} /></div>}
            </li>
          ))}
          {resumiendo && <li className="px-3 text-sm text-tenue" role="status">{t("resumiendo")}</li>}
          {pensando && !resumiendo && <li className="px-3"><EsperandoRespuesta local={esMotorLocal(motor, estado.nube)} estimado={estimado} /></li>}
        </ul>
      )
    );
  }

  function selectorMotor() {
    return (
      <>
        {cuentas}
        <span className="flex flex-col items-center gap-1">
          <MenuModelo etiqueta={t("modelo")} valor={motor} cambiar={setMotor} ajustes={contextoIA.ajustes}
            ultracode={motor.startsWith("claude:") ? "soloRepo" : undefined}
            grupos={[[tGrupos("automatico"), [{ id: "auto", nombre: tGrupos("autoNombre"), detalle: tGrupos("autoDetalle") },
              ...((estado.modelos ?? []).some((m) => esSinCensura(m.id)) ? [{ id: AUTO_SIN_CENSURA, nombre: tGrupos("autoSinCensuraNombre"), detalle: tGrupos("autoSinCensuraDetalle") }] : [])]],
              ...gruposCharla(estado, { otros: tGrupos("otros"), modelos: tGrupos("modelos"), nombre: nombreMotor }).map(([g, o]): [string, typeof o] => [g, o.map((m) => conRendimiento(presentar(m, idioma, g, estado.modelos ?? []), estado.rendimiento?.[m.id], tR))])]} />
          <EtiquetaRed motor={motor} conectados={estado} />
        </span>
      </>
    );
  }

  function compositorCharla() {
    return (
      <Compositor
        contextoIA={contextoIA}
        id="shady-texto"
        etiqueta={t("etiqueta")}
        texto={texto}
        cambiar={valor => { borrador.current = valor; setTexto(valor); }}
        enviar={() => void enviar()}
        voz={
          <ConversarPorVoz
            disabled={pensando}
            decir={(dicho) => { porVoz.current = true; setVozActiva(true); return enviar(dicho); }}
            alTerminar={() => {
              porVoz.current = false;
              setVozActiva(false);
              if (!id && idGuardada.current) alGuardar(idGuardada.current);
            }}
          />
        }
        puedeEnviar={texto.trim().length >= 2 || !!adjunto}
        ocupado={resumiendo || (pensando && (herramienta !== "charlar" || vozActiva)) || cola.enCola.length >= 10}
        enCola={cola.enCola}
        local
        acciones={[
          { comando: "adjuntar", grupo: "contexto", titulo: tAcc("adjuntar"), detalle: tAcc("adjuntarDetalle"), hacer: () => document.querySelector<HTMLInputElement>('.compositor [data-accion="adjuntar"]')?.click() },
          { comando: "nueva", grupo: "contexto", titulo: tAcc("nueva"), detalle: tAcc("nuevaDetalle"), hacer: nueva },
          { comando: "compact", grupo: "contexto", titulo: tAcc("compact"), detalle: tAcc("compactDetalle"), valor: `${Math.round(uso * 100)} %`, hacer: () => void resumirAhora() },
          { comando: "exportar", grupo: "contexto", titulo: tAcc("exportar"), detalle: tAcc("exportarDetalle"), hacer: guardarArchivo },
        ]}
        placeholder={herramienta === "imagen" ? t("placeholderImagen") : herramienta === "web" ? t("placeholderWeb") : t("placeholder")}
        fallo={setError}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: [{ rol: "persona", texto: pedidoMejora(b, "charlar") }] })).texto}
        izquierda={
          <>
            <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={setError} />
            <select className="pastilla" aria-label={t("herramienta")} disabled={pensando} value={herramienta} onChange={(e) => setHerramienta(e.target.value as typeof herramienta)}>
              <option value="charlar">{t("herramientas.charlar")}</option>
              <option value="imagen">{t("herramientas.imagen")}</option>
              <option value="web">{t("herramientas.web")}</option>
            </select>
            {/* Tocarlo hace lo mismo que «/compact». */}
            <MedidorContexto uso={uso} disabled={pensando || resumiendo || desdeUltimoResumen(mensajes).length < MINIMO_PARA_RESUMIR} resumir={() => void resumirAhora()} />
            <PastillaAgentes n={agentes} />
          </>
        }
        derecha={selectorMotor()}
        nota={!estado.nube ? t("notaSinClave") : undefined}
      />
    );
  }

  return (
    <>
      {nombreProyecto && <p className="pastilla-sutil self-start">{t("enProyecto", { nombre: nombreProyecto })}</p>}
      {historialCharla()}
      <AvisoOlvido olvidados={olvidados} nueva={nueva} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {pensando && herramienta === "charlar" && <button type="button" className="boton self-start px-3 py-1 text-sm" onClick={() => turno.current?.abort()}>{t("cancelarEspera")}</button>}
      <div ref={final} />
      {compositorCharla()}
    </>
  );
}

/** Durante la actualización un servicio antiguo puede anunciar un GGUF sólo en charla.
 * Conserva el pedido en esta vista hasta que el servidor acepte el mismo modelo en Coding. */
function useEsperaModelo(estado: Estado | null, modelo: string) {
  const t = useTranslations("shady.cambios");
  const cancelar = useTranslations("shady.charla");
  const pendiente = useRef<((listo: boolean) => void) | null>(null);
  const [esperando, setEsperando] = useState(false);
  const deCatalogo = modelo.startsWith("nvidia:") || (modelo.startsWith("claude-") && !(MODELOS_CLAUDE as readonly string[]).includes(modelo));
  const requiere = modelo.startsWith("gguf:") ? 46 : deCatalogo ? 52 : 0;
  // La v53 ofrece Ultra en el catálogo pero aún usa el conector que corta la espera.
  const esperaUltra = modelo === "nemotron-ultra" && !!estado && (estado.version ?? 0) < 54;
  const listo = !esperaUltra && ((estado?.version ?? 0) >= requiere || !!estado?.codigo?.includes(modelo));
  useEffect(() => {
    if (listo) pendiente.current?.(true);
  }, [listo]);
  useEffect(() => () => pendiente.current?.(false), [modelo]);
  async function esperarModelo() {
    if (listo) return true;
    if (pendiente.current) return false;
    setEsperando(true);
    const continuar = await new Promise<boolean>((resolver) => { pendiente.current = resolver; });
    pendiente.current = null;
    setEsperando(false);
    return continuar;
  }
  const espera = esperando && (
    <div role="status" className="px-2 py-1 text-xs text-tenue">
      {t(esperaUltra ? "ultraPendiente" : "modeloPendiente")}{" "}
      <button type="button" className="text-enlace" onClick={() => pendiente.current?.(false)}>{cancelar("cancelarEspera")}</button>
    </div>
  );
  return { esperarModelo, espera };
}

/** Nemotron y los modelos de esta PC que cambian código. */
function gratisCambio(estado: Estado) {
  // El servicio 44 ya acepta LM Studio, pero aún no sabe cargar GGUF para código.
  const actualizando = (estado.version ?? 0) >= 44 && (estado.version ?? 0) < 46 && !!estado.codigo?.length;
  const disponibles = (estado.modelos ?? []).filter((m) => estado.codigo?.includes(m.id)
    || (estado.codigo?.includes("nemotron-ultra") && m.id.startsWith("nvidia:"))
    || (actualizando && /^(lms|gguf):/.test(m.id) && esSinCensura(m.id)));
  return disponibles;
}

/** Los modelos para cambiar un repo: Claude Code, Codex con los modelos de ChatGPT, Nemotron y los de esta PC. */
function gruposCambio(estado: Estado, t: (k: "grupoClaude" | "grupoCodex" | "grupoNemotron" | "grupoPc") => string, nombreMotor: ReturnType<typeof useNombreMotor>, idioma: "es" | "en"): [string, { id: string; nombre: string }[]][] {
  const deChatgpt = estado.codex ? (estado.modelos ?? []).filter((m) => m.id.startsWith("chatgpt:")) : [];
  const gratis = porCapacidad(gratisCambio(estado)).map((m) => {
    const opcion = presentar(m, idioma);
    if (!m.id.startsWith("nvidia:")) return opcion;
    return { ...opcion, detalle: idioma === "es" ? "NVIDIA recibe el código" : "NVIDIA receives the code" };
  });
  const claude = ["auto", ...CATALOGO_CLAUDE.map(c => c.alias)].map(id => presentar({
    id, nombre: nombreMotor(`claude-${id as (typeof MODELOS_CLAUDE)[number]}`),
  }, idioma));
  for (const m of estado.modelos ?? []) {
    if (m.id.startsWith("claude:claude-") && !claude.some(c => c.id === m.id.slice(7))) {
      claude.push(presentar({ id: m.id.slice(7), nombre: m.nombre }, idioma));
    }
  }
  const grupo = (titulo: string, lista: typeof gratis): [string, { id: string; nombre: string }[]][] => (lista.length ? [[titulo, lista]] : []);
  return [
    ...(estado.claude ? grupo(t("grupoClaude"), claude) : []),
    ...(deChatgpt.length ? [[t("grupoCodex"), porCapacidad(deChatgpt).map((m) => presentar(m, idioma, undefined, deChatgpt))] as [string, { id: string; nombre: string }[]]] : []),
    ...grupo(t("grupoNemotron"), gratis.filter((m) => !esModeloDeEstaPc(m.id))),
    ...grupo(t("grupoPc"), gratis.filter((m) => esModeloDeEstaPc(m.id))),
  ];
}

/**
 * Modelo, permisos y Ultracode para cambiar un repo (este navegador recuerda permisos y Ultracode), con sus menús.
 * Lo usan «Cambiar un repo» y «Arreglar todo» de Mapas de código.
 */
function useMotorCambio(estado: Estado, fallo: (m: string | null) => void, abajo = false, adjuntar?: (a: AdjuntoCharla) => void) {
  const t = useTranslations("shady.cambios");
  const nombreMotor = useNombreMotor();
  const idioma = useLocale() === "en" ? "en" : "es";
  const [permisos, setPermisos] = usePermisos();
  const [ultracodeGuardado, guardarUltracode] = usePreferencia(CLAVE_ULTRACODE, "0");
  const ultracode = ultracodeGuardado === "1";
  const setUltracode = (v: boolean) => guardarUltracode(v ? "1" : "0");
  const [modelo, setModelo] = useState<ModeloCambio>(() => estado.claude ? "auto" : estado.codex ? "chatgpt:auto" : (gratisCambio(estado)[0]?.id as ModeloCambio | undefined) ?? "chatgpt:auto");
  // Codex cambia repos con los mismos modelos de ChatGPT que ofrece la charla.
  const deChatgpt = estado.codex ? (estado.modelos ?? []).filter((m) => m.id.startsWith("chatgpt:")) : [];
  const contextoIA = useContextoShady(modelo, true, fallo, adjuntar);
  const esCodex = ladoDe(modelo) !== "claude";
  const sinMotor = !estado.claude && !deChatgpt.length && !gratisCambio(estado).length;
  const menus = (
    <>
      <MenuPermisos valor={permisos} cambiar={setPermisos} abajo={abajo} />
      <MenuModelo etiqueta={t("modelo")} valor={modelo} cambiar={(m) => setModelo(m as ModeloCambio)} ajustes={contextoIA.ajustes}
        repo abajo={abajo} ultracode={esCodex ? undefined : { activo: ultracode, cambiar: setUltracode }}
        grupos={gruposCambio(estado, t, nombreMotor, idioma)} />
    </>
  );
  /** Lo que va en el pedido de la tarea además del repo y el pedido. */
  const datos = () => ({ ...contextoIA.datos, ...(ultracode && !esCodex ? { ultracode: true } : {}), modelo, permisos });
  const espera = useEsperaModelo(estado, modelo);
  return { contextoIA, sinMotor, menus, datos, ...espera };
}

function Cambios({ estado, agentes, cuentas, recargarEstado, alEmpezar }: {
  estado: Estado; agentes: number; cuentas: React.ReactNode; recargarEstado: () => void; alEmpezar: (id: string) => void;
}) {
  const t = useTranslations("shady.cambios");
  const tRepos = useTranslations("shady.repos");
  // Un pedido que dejó listo otra sección (p. ej. «Pídeselo a ShadyAI» en Mapas de código).
  const preparado = useCambioPreparado();
  const [repo, setRepo] = useState(preparado?.repo ?? repoInicial(estado.repos));
  const [administrando, setAdministrando] = useState(false);
  // Un pedido pendiente nunca debe cambiar de destino por sí solo.
  // «Esta PC» sólo aparece sentado en la PC (en la web no se puede pedir).
  const enEstaPc = useEnEstaPc();
  const repoValido = estado.repos.includes(repo) || (repo === REPO_PC && enEstaPc) ? repo : "";
  const enPc = repoValido === REPO_PC;
  const [pedido, setPedido] = useState(preparado?.pedido ?? "");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const { contextoIA, sinMotor, menus, datos, esperarModelo, espera } = useMotorCambio(estado, setError, false, setAdjunto);

  async function empezar() {
    if (!repoValido) return;
    setError(null);
    setEnviando(true);
    try {
      if (!enPc && !(await esperarModelo())) return;
      const t = await postJson<Tarea>(enPc ? "/api/shady/pc/tareas" : "/api/shady/tareas", { modo: "cambiar", ...datos(), repo: repoValido, ...pedidoConArchivo(pedido, adjunto) });
      contextoIA.limpiar();
      setAdjunto(null);
      setPedido("");
      alEmpezar(t.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      {sinMotor && <Aviso tipo="alerta">{t.rich("sinMotor", { code: (c) => <code>{c}</code> })}</Aviso>}
      <Vacio titulo={t("vacioTitulo")} texto={t("vacioTexto")} />
      {espera}
      {administrando && <AdministrarRepos cerrar={() => setAdministrando(false)} alCambiar={recargarEstado} />}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Compositor
        contextoIA={contextoIA}
        id="shady-pedido"
        etiqueta={t("etiqueta")}
        texto={pedido}
        cambiar={setPedido}
        enviar={() => void empezar()}
        puedeEnviar={!sinMotor && (pedido.trim().length >= 3 || !!adjunto) && !!repoValido}
        ocupado={enviando}
        placeholder={t("placeholder")}
        fallo={setError}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor: "auto", mensajes: [{ rol: "persona", texto: pedidoMejora(b, "cambiar", repoValido) }] })).texto}
        izquierda={
          <>
            <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={setError} />
            <select className="pastilla" aria-label={t("repo")} value={repoValido} onChange={(e) => (e.target.value === "__administrar" ? setAdministrando(true) : setRepo(e.target.value))}>
              {!repoValido && <option value="" disabled>{t("elegirRepo")}</option>}
              {enEstaPc && <option value={REPO_PC}>{t("estaPc")}</option>}
              {estado.repos.map((r) => <option key={r} value={r}>{r}</option>)}
              <option value="__administrar">{tRepos("administrar")}</option>
            </select>
            <PastillaAgentes n={agentes} />
          </>
        }
        derecha={sinMotor ? cuentas : <>{cuentas}{menus}</>}
        nota={enPc ? t("notaPc") : t("nota")}
      />
    </>
  );
}

/** ¿La página se abrió en esta misma PC? (no en Geeper en la web ni desde otro equipo) */
function useEnEstaPc(): boolean {
  return useSyncExternalStore(() => () => {}, () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname), () => false);
}

/** Mapas de código → «Arreglar todo»: elegir con qué modelo y empezar una sola tarea con todo lo pendiente. */
function ArreglarTodo({ estado, repo, armarPedido, cerrar, alEmpezar }: {
  estado: Estado; repo: string; armarPedido: () => Promise<string>; cerrar: () => void; alEmpezar: (id: string) => void;
}) {
  const t = useTranslations("shadyMapas");
  const tCambios = useTranslations("shady.cambios");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { contextoIA, sinMotor, menus, datos, esperarModelo, espera } = useMotorCambio(estado, setError, true);
  const conocido = estado.repos.includes(repo);
  const lotes = (estado.version ?? 0) >= 51 && datos().permisos !== "plan";

  async function empezar() {
    setError(null);
    setEnviando(true);
    try {
      if (!(await esperarModelo())) { setEnviando(false); return; }
      const pedido = lotes ? t("arreglarResumen", { repo }) : await armarPedido();
      const tarea = await postJson<Tarea>("/api/shady/tareas", { modo: "cambiar", ...datos(), repo, pedido, arreglarMapa: lotes });
      contextoIA.limpiar();
      alEmpezar(tarea.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <div className="tarjeta space-y-3 p-3 sm:p-4">
      <div className="space-y-1">
        <h3 className="text-sm font-medium">{t("arreglarTitulo")}</h3>
        <p className="text-xs text-tenue">{t(datos().permisos === "plan" ? "arreglarPlan" : lotes ? "arreglarExplica" : "arreglarAnterior")}</p>
      </div>
      {sinMotor && <Aviso tipo="alerta">{tCambios.rich("sinMotor", { code: (c) => <code>{c}</code> })}</Aviso>}
      {espera}
      {!conocido && <Aviso tipo="alerta">{t("arreglarSinRepo")}</Aviso>}
      <div className="flex flex-wrap items-center gap-2">
        {!sinMotor && menus}
        <span className="ml-auto flex gap-2">
          <button type="button" className="boton" disabled={enviando} onClick={cerrar}>{t("cancelar")}</button>
          <button type="button" className="boton boton-primario" disabled={enviando || sinMotor || !conocido} onClick={() => void empezar()}>
            {enviando ? t("arreglarEmpezando") : t("arreglarEmpezar")}
          </button>
        </span>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

/** Lo que va en el pedido de un cambio: con un archivo, su contenido va a la IA y en pantalla queda lo escrito. */
const pedidoConArchivo = (texto: string, a: AdjuntoCharla | null) => (a ? { pedido: mensajeConAdjunto(texto, a), visible: texto.trim() } : { pedido: texto.trim() });

/** ¿La página está casi al final? (para seguir bajando sola con lo nuevo sin mover a quien está leyendo arriba) */
const cercaDelFinal = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240;

/**
 * Un cambio pedido: su estado, todo lo que hizo, integrar, probar o descartar, y la misma barra del chat para pedirle
 * más. `cuentas`: en la página de ShadyAI ocupa todo el alto, como una conversación; sin él, va dentro del panel flotante.
 */
export function DetalleTarea({ id, alCambiar, cuentas, alContinuar, estadoMotor }: { estadoMotor: Estado | null; alContinuar: (nueva: Tarea) => void; id: string; alCambiar: () => void; cuentas?: React.ReactNode }) {
  const enPagina = cuentas !== undefined;
  const t = useTranslations("shady.detalle");
  const fr = useFraseServidor();
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarea, setTarea] = useState<Tarea | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [otra, setOtra] = useState("");
  const [afinando, setAfinando] = useState(false);
  const integrada = tarea?.estado === "integrada" && !tarea.pc;
  useEffect(() => {
    if (afinando) document.getElementById(`otra-${id}`)?.focus();
  }, [afinando, id]);
  const tEstado = useTranslations("shady.estado");
  const tNivel = useTranslations("shady.contexto");
  const nombreMotor = useNombreMotor();
  const [permisosOtra, setPermisosOtra] = useState<Permisos | null>(null);
  // Para terminar la tarea con otro modelo (Claude o ChatGPT): la vuelta siguiente retoma lo hecho.
  const [modeloOtra, setModeloOtra] = useState<string | null>(null);
  const tCambios = useTranslations("shady.cambios");
  const idiomaTarea = useLocale() === "en" ? "en" : "es";
  const [ultracodeOtra, setUltracodeOtra] = useState<boolean | null>(null);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const fallo = (m: string | null) => setAviso(m ? { tipo: "error", texto: m } : null);
  const modelo = modeloOtra ?? tarea?.modelo ?? "auto";
  const { esperarModelo, espera: esperaModelo } = useEsperaModelo(estadoMotor, modelo);
  const contextoOtra = useContextoShady(modelo, true, fallo, setAdjunto);
  const tAcc = useTranslations("shady.compositor.acciones");
  const [enviando, setEnviando] = useState(false);
  /** Quien conversa por voz espera aquí a que termine la vuelta para oír la respuesta. */
  const alTerminarVuelta = useRef<((texto: string | null) => void) | null>(null);
  const seguirAbajo = useRef(true);
  // El servicio anterior sigue activo hasta que terminen todas sus tareas.
  const pendientes = useRef<{ enviar: () => Promise<Tarea>; texto: string }[]>([]);
  const [locales, setLocales] = useState<string[]>([]);
  const cuantos = useRef(0);
  /** Sube con cada «Seguir» para volver a mirar mientras trabaja. */
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    const traer = async () => {
      try {
        const r = await pedir<Tarea & { nuevos: Evento[] }>(`/api/shady/tareas/${id}?desde=${cuantos.current}`);
        if (!vivo) return;
        seguirAbajo.current = cuantos.current === 0 || cercaDelFinal();
        cuantos.current += r.nuevos.length;
        if (r.nuevos.length) setEventos((e) => [...e, ...r.nuevos]);
        if (pendientes.current.length && r.estado !== "trabajando") {
          if (r.estado === "lista") {
            const siguiente = pendientes.current.shift()!;
            setEnviando(true);
            try {
              const actual = await siguiente.enviar();
              if (vivo) setTarea(actual);
              setLocales(pendientes.current.map(p => p.texto));
              return;
            } catch (err) {
              pendientes.current.unshift(siguiente);
              setAviso({ tipo: "error", texto: String(err) });
            } finally {
              setEnviando(false);
              setVuelta(v => v + 1);
            }
          }
          const sinEnviar = pendientes.current.splice(0).map(p => p.texto);
          setOtra(actual => [...sinEnviar, actual].join("\n"));
          setLocales([]);
        }
        if (r.estado !== "trabajando") {
          alTerminarVuelta.current?.(r.estado === "lista" ? r.nuevos.findLast((e) => e.tipo === "texto" || (e.tipo === "fin" && e.texto !== "Terminado."))?.texto ?? null : null);
          alTerminarVuelta.current = null;
        }
        setTarea(r);
        if (r.estado === "trabajando") espera = setTimeout(() => void traer(), 2000);
        else alCambiar();
      } catch {
        if (vivo) espera = setTimeout(() => void traer(), 5000);
      }
    };
    void traer();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [id, alCambiar, vuelta]);

  // Como en el chat: al abrirla y con lo nuevo, se ve el final.
  useEffect(() => { if (enPagina && eventos.length && seguirAbajo.current) window.scrollTo({ top: document.documentElement.scrollHeight }); }, [enPagina, eventos.length]);

  async function accion(que: "integrar" | "descartar" | "detener") {
    setAviso(null);
    try {
      const r = await postJson<{ mensaje?: string; estado?: Tarea["estado"] }>(`/api/shady/tareas/${id}/${que}`, {});
      setAviso({ tipo: "ok", texto: r.mensaje ?? (que === "descartar" ? t("descartadaAviso") : t("detenida")) });
      if (que === "detener") {
        pendientes.current = [];
        setLocales([]);
      }
      alCambiar();
      const nuevo = r.estado ?? (que === "integrar" ? "integrada" : que === "descartar" ? "descartada" : undefined);
      setTarea((t) => (t && nuevo ? { ...t, estado: nuevo, prueba: undefined } : t));
      // Si la IA está juntando las dos versiones, se vuelve a mirar cómo avanza.
      if (nuevo === "trabajando") setVuelta((v) => v + 1);
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const [borrando, setBorrando] = useState<"preguntar" | "borrando" | null>(null);
  const [borrada, setBorrada] = useState(false);
  async function borrar() {
    setBorrando("borrando");
    try {
      await postJson(`/api/shady/tareas/${id}/borrar`, {});
      setBorrada(true);
      alCambiar();
    } catch (e) {
      setBorrando(null);
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const [preparando, setPreparando] = useState(false);
  async function probar(parar = false) {
    setAviso(null);
    if (!parar) setPreparando(true);
    try {
      const r = await postJson<{ url?: string }>(`/api/shady/tareas/${id}/${parar ? "parar-prueba" : "probar"}`, {});
      setTarea((t) => (t ? { ...t, prueba: parar ? undefined : r.url } : t));
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setPreparando(false);
    }
  }

  async function seguir(que: { pedido: string; visible?: string }, alternativo?: "nemotron-lightning"): Promise<boolean> {
    const destino = alternativo ?? modeloOtra;
    setAviso(null);
    setEnviando(true);
    try {
      if (!alternativo && !(await esperarModelo())) return false;
      const enviar = () => postJson<Tarea>(tarea?.pc ? "/api/shady/pc/tareas" : "/api/shady/tareas", {
        modo: "cambiar", ...contextoOtra.datos, repo: tarea?.repo ?? "geeper", ...que, tarea: id,
        ...(integrada ? { continuarIntegrada: true } : {}),
        ...(permisosOtra && !tarea?.pc ? { permisos: permisosOtra } : {}),
        ...(ultracodeOtra !== null ? { ultracode: ultracodeOtra } : {}),
        ...(destino && destino !== tarea?.modelo ? { modelo: destino, cambiarModelo: true } : {}),
      });
      try {
        const actual = await enviar();
        if (integrada) {
          alContinuar(actual);
          alCambiar();
          return true;
        }
        setTarea(actual);
      } catch (err) {
        if (integrada && err instanceof Error && err.message.startsWith("Esa tarea ya terminó")) throw new Error(t("actualizarServicio"));
        if (!(err instanceof Error) || err.message !== "Esa tarea todavía está trabajando." || pendientes.current.length >= 10) throw err;
        pendientes.current.push({ enviar, texto: que.visible || que.pedido });
        setLocales(pendientes.current.map(p => p.texto));
      }
      setModeloOtra(null);
      setUltracodeOtra(null);
      contextoOtra.limpiar();
      setVuelta((v) => v + 1);
      return true;
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setEnviando(false);
    }
  }
  async function enviarEscrito() {
    if (!(await seguir(pedidoConArchivo(otra, adjunto)))) return;
    setOtra(actual => actual === otra ? "" : actual);
    setAdjunto(actual => actual === adjunto ? null : actual);
  }
  /** Conversar por voz: manda lo dicho y, cuando termina, devuelve lo último que contó (para leerlo). */
  async function decir(dicho: string): Promise<string | null> {
    if (dicho.trim().length < 3) return null;
    const respuesta = new Promise<string | null>((ok) => { alTerminarVuelta.current = ok; });
    return (await seguir({ pedido: dicho.trim() })) ? respuesta : null;
  }

  const abierta = tarea && (tarea.estado === "lista" || tarea.estado === "error");
  const trabaja = tarea?.estado === "trabajando";
  const sinIntegrar = abierta || trabaja;
  if (borrada) return <p className="mt-2 text-xs text-tenue">{t("borrada")}</p>;
  const botonBorrar = borrando === null ? (
    <button type="button" className="boton" onClick={() => setBorrando("preguntar")}>{t("borrar")}</button>
  ) : (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      <span>{sinIntegrar ? t("borrarSinIntegrar") : t("borrarDeLista")}</span>
      <button type="button" className="boton boton-peligro" disabled={borrando === "borrando"} onClick={() => void borrar()}>{borrando === "borrando" ? t("borrando") : t("siBorrar")}</button>
      <button type="button" className="boton" disabled={borrando === "borrando"} onClick={() => setBorrando(null)}>{t("no")}</button>
    </span>
  );

  function resumenTarea(tarea: Tarea) {
    const nombreModelo = !tarea.modelo ? null : tarea.modelo.startsWith("chatgpt:") ? tarea.modelo.slice(8)
      : (MODELOS_CLAUDE as readonly string[]).includes(tarea.modelo) ? nombreMotor(`claude-${tarea.modelo as (typeof MODELOS_CLAUDE)[number]}`)
      : presentar(estadoMotor?.modelos?.find((m) => m.id === tarea.modelo) ?? { id: tarea.modelo, nombre: tarea.modelo }, idiomaTarea).nombre;
    return (
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {nombreModelo && <span className="pastilla-sutil">{nombreModelo}</span>}
        <span className="pastilla-sutil" title={tEstado(`permisosAyuda.${tarea.permisos ?? "edits"}`)}>{tEstado(`permisos.${tarea.permisos ?? "edits"}`)}</span>
        <span className="pastilla-sutil">{tEstado("esfuerzo", { nivel: tarea.nivel && ["low", "medium", "high", "xhigh", "max"].includes(tarea.nivel) ? tNivel(`niveles.${tarea.nivel as "low"}`) : tNivel("nivelAuto") })}</span>
        {tarea.tokens ? (
          <details className="min-w-0 text-xs">
            <summary className="pastilla-sutil cursor-pointer tabular-nums">
              {tEstado(tarea.tokens.parcial ? "tokensParciales" : "tokensTotal", { n: sinLecturasDeCache(tarea.tokens) })}
            </summary>
            <p className="mt-1 text-tenue">{tEstado("tokensDetalle", { total: tarea.tokens.entrada + tarea.tokens.salida, entrada: tarea.tokens.entrada - tarea.tokens.cache, cache: tarea.tokens.cache, salida: tarea.tokens.salida })}</p>
            <p className="text-tenue">{tEstado("tokensNota")}</p>
          </details>
        ) : <span className="text-tenue">{tEstado(trabaja ? "tokensPendientes" : "tokensSinDatos")}</span>}
        {tarea.rapido && <span className="pastilla-sutil">{tEstado("rapido")}</span>}
        {tarea.ultracode && <span className="pastilla-sutil">Ultracode</span>}
        {!!tarea.ayudantesTotal && <span className="pastilla-sutil">{tEstado("ayudantesTotal", { n: tarea.ayudantesTotal })}</span>}
      </div>
    );
  }

  function listaEventos() {
    return (
      <ol className={`space-y-1 ${enPagina ? "flex-1 text-sm" : "max-h-96 overflow-y-auto text-xs"}`}>
        {eventos.map((ev, i) => (sinRepetir(eventos, i) &&
          <li key={i} className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${ev.tipo === "herramienta" ? "text-tenue" : ev.tipo === "error" ? "text-red-300" : ev.tipo === "aviso" ? "font-medium" : ""}`}>
            {ev.tipo === "herramienta" ? `→ ${ev.texto}` : ev.tipo === "texto" ? ev.texto : fr(ev.texto)}
          </li>
        ))}
      </ol>
    );
  }

  function accionesTarea(tarea: Tarea) {
    return (
      <>
        {tarea.bloqueo && <Aviso tipo="alerta">{fr(tarea.bloqueo)} {t("sinIntegrar", { repo: tarea.repo })}</Aviso>}
        {tarea.pc && <p className="text-xs text-tenue">{t("enPc")}</p>}
        <div className="flex flex-wrap gap-2">
          {!tarea.pc && <button type="button" className="boton" onClick={() => void pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`).then((r) => setDiff(r.diff))}>{t("verCambios")}</button>}
          {!tarea.bloqueo && tarea.repo === "geeper" && !tarea.prueba && (
            <button type="button" className="boton" disabled={preparando} onClick={() => void probar()}>{preparando ? t("preparando") : t("probar")}</button>
          )}
          {tarea.estado === "lista" && !tarea.pc && !tarea.bloqueo && <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>{t("integrar")}</button>}
          {!tarea.pc && <button type="button" className="boton" onClick={() => void accion("descartar")}>{t("descartar")}</button>}
          {botonBorrar}
        </div>
        {preparando && <p className="text-xs text-tenue">{t("armando")}</p>}
        {tarea.prueba && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[rgb(var(--tinta)/.06)] p-2 text-xs">
            <span className="min-w-0 flex-1">{t("pruebaLista")}</span>
            <a className="boton boton-primario" href={tarea.prueba} target="_blank" rel="noreferrer">{t("abrirPrueba")}</a>
            <button type="button" className="boton" onClick={() => void probar(true)}>{t("cerrarPrueba")}</button>
          </div>
        )}
        {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || t("sinCambios")}</pre>}
      </>
    );
  }

  const resumirTarea = () => void seguir({ pedido: "/compact" });
  function compositorTarea(tarea: Tarea) {
    const uso = tarea?.contexto ? Math.min(1, tarea.contexto.usado / tarea.contexto.tope) : 0;
    // Claude Code resume al pedírselo; Codex (ChatGPT y los gratis) lo hace solo cuando se llena.
    const puedeResumir = !!tarea?.contexto && !integrada && !trabaja && !enviando && ladoDe(modelo) === "claude" && !modeloOtra;
    return (
      <Compositor
        contextoIA={contextoOtra}
        id={`otra-${id}`}
        etiqueta={t("otraVuelta")}
        texto={otra}
        cambiar={setOtra}
        enviar={() => void enviarEscrito()}
        detener={trabaja ? () => void accion("detener") : undefined}
        puedeEnviar={otra.trim().length >= 3 || !!adjunto}
        ocupado={enviando}
        enCola={locales.length ? locales : tarea.enCola}
        local={!!locales.length}
        placeholder={integrada ? t("ajuste") : trabaja ? t("durante") : t("otraPlaceholder")}
        nota={integrada ? t("notaContinuar") : undefined}
        fallo={fallo}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor: "auto", mensajes: [{ rol: "persona", texto: pedidoMejora(b, "cambiar", tarea.repo) }] })).texto}
        voz={enPagina && !integrada && <ConversarPorVoz disabled={trabaja || enviando} decir={decir} />}
        acciones={[
          { comando: "adjuntar", grupo: "contexto", titulo: tAcc("adjuntar"), detalle: tAcc("adjuntarDetalle"), hacer: () => document.querySelector<HTMLInputElement>('.compositor [data-accion="adjuntar"]')?.click() },
          ...(puedeResumir ? [{ comando: "compact", grupo: "contexto" as const, titulo: tAcc("compact"), detalle: tAcc("compactDetalle"), valor: `${Math.round(uso * 100)} %`, hacer: resumirTarea }] : []),
        ]}
        izquierda={
          <>
            <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={fallo} />
            {!tarea.pc && <MenuPermisos valor={permisosOtra ?? tarea.permisos ?? "edits"} cambiar={setPermisosOtra} />}
            {!integrada && <MedidorContexto uso={uso} disabled={!puedeResumir} resumir={() => void seguir({ pedido: "/compact" })} />}
            <PastillaAgentes n={trabaja ? 1 + (tarea.ayudantes ?? 0) : 0} />
          </>
        }
        derecha={
          <>
            {cuentas}
            {estadoMotor && (
              <MenuModelo etiqueta={tCambios("modelo")} valor={modelo} cambiar={setModeloOtra} ajustes={contextoOtra.ajustes} repo
                ultracode={ladoDe(modelo) === "claude" ? { activo: ultracodeOtra ?? !!tarea.ultracode, cambiar: setUltracodeOtra } : undefined}
                grupos={gruposCambio(tarea.pc ? { ...estadoMotor, codex: false, codigo: [] } : estadoMotor, tCambios, nombreMotor, idiomaTarea)} />
            )}
          </>
        }
      />
    );
  }

  return (
    <div className={enPagina ? "flex flex-1 flex-col gap-2" : "mt-2 space-y-2"}>
      {tarea && resumenTarea(tarea)}
      {listaEventos()}
      {esperaModelo}
      {trabaja && (
        <div className="flex flex-wrap items-center gap-2">
          <Cargando>{t("trabajando")}</Cargando>
          <RelojTarea key={tarea.inicio} inicio={tarea.inicio} estimado={tarea.estimado} />
        </div>
      )}
      {tarea?.estado === "error" && !tarea.bloqueo && tarea.modelo === "nemotron-ultra" &&
        estadoMotor?.codigo?.includes("nemotron-lightning") && (tarea.contexto?.usado ?? 0) < 120_000 &&
        eventos.at(-1)?.tipo === "error" && /conexión|transmisión|no respondió|dejó de enviar|respuesta quedó incompleta|NVIDIA tiene un problema/.test(eventos.at(-1)!.texto) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-tenue">
            <button type="button" className="boton boton-primario" disabled={enviando || !!adjunto || !!otra.trim()}
              onClick={() => void seguir({ pedido: t("retomarPedido") }, "nemotron-lightning")}>
              {t("retomarLightning")}
            </button>
            <span>{t("notaLightning")}</span>
          </div>
        )}
      {abierta && accionesTarea(tarea)}
      {tarea && !abierta && !trabaja && (
        <div className="flex flex-wrap items-center gap-2">
          {integrada && borrando === null && (
            <button type="button" className={afinando ? "boton" : "boton boton-primario"} disabled={enviando}
              aria-expanded={afinando} onClick={() => setAfinando(!afinando)}>
              {afinando ? t("cancelarAjuste") : t("continuarIntegrada")}
            </button>
          )}
          {!afinando && botonBorrar}
        </div>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {tarea && !tarea.bloqueo && (sinIntegrar || (integrada && afinando)) && compositorTarea(tarea)}
    </div>
  );
}

/** La hora en milisegundos, para medir cuánto tardó una respuesta (fuera del render). */
const ahora = () => Date.now();

/** «… · responde en ~4 s · 👍 90 %»: lo que se ha medido de un modelo (desde 3 respuestas). */
export function conRendimiento<T extends { detalle?: string }>(o: T, r: ResumenModelo | undefined, t: (k: "segundos" | "aprobacion" | "falla", v: Record<string, number>) => string): T {
  if (!r || r.n < 3) return o;
  const partes = [
    r.segundos !== null ? t("segundos", { s: r.segundos < 10 ? Math.round(r.segundos * 10) / 10 : Math.round(r.segundos) }) : null,
    r.aprobacion !== null ? t("aprobacion", { p: Math.round(r.aprobacion * 100) }) : null,
    r.fiable < 0.9 ? t("falla", { p: Math.round((1 - r.fiable) * 100) }) : null,
  ].filter(Boolean);
  return partes.length ? { ...o, detalle: [o.detalle, ...partes].filter(Boolean).join(" · ") } : o;
}

/** 👍/👎 debajo de una respuesta: el Automático aprende de esto. Tocar el mismo otra vez lo quita. */
function Votar({ voto, cambiar }: { voto?: 1 | -1; cambiar: (v: 1 | -1 | undefined) => Promise<void> }) {
  const t = useTranslations("shady.voto");
  const [ocupado, setOcupado] = useState(false);
  const boton = (v: 1 | -1, etiqueta: string, d: string) => (
    <button type="button" aria-label={etiqueta} title={etiqueta} aria-pressed={voto === v} disabled={ocupado}
      className={`grid size-7 place-items-center rounded-md transition-colors hover:bg-[rgb(var(--tinta)/.08)] ${voto === v ? "text-[var(--color-acento)]" : "text-tenue"}`}
      onClick={async () => { setOcupado(true); try { await cambiar(voto === v ? undefined : v); } catch { /* sin conexión: queda como estaba */ } finally { setOcupado(false); } }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill={voto === v ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
  return (
    <div className="mt-1 flex items-center gap-0.5">
      {boton(1, t("bien"), "M7 10v11H3V10h4Zm0 0 4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.6 21H7")}
      {boton(-1, t("mal"), "M17 14V3h4v11h-4Zm0 0-4 8a3 3 0 0 1-3-3v-4H4a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.4 3H17")}
    </div>
  );
}
