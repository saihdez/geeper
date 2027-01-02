"use client";
/**
 * Edición avanzada (esquema v2): edición por texto, efectos del plano de cada escena, destino del video,
 * música al ritmo, textos superpuestos y pistas libres. Todo son ediciones de geeper.json (sin GPU).
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ACCEPT_IMAGEN } from "@/lib/formatos-vector";
import type { Fusion } from "@/lib/efectos-esquema";
import { numero, segundos } from "./comun";
import { ASPECTOS, claveAspecto, claveTransicion, GaleriaAspectos, GaleriaTransiciones, SelectorMezcla, SelectorRitmo, TRANSICIONES, useNombreOpcion, type TransicionV } from "./galeria-efectos";
import { componiendo } from "@/lib/teclado";

export type Motivo = "palabras" | "silencio" | "muletilla";

export interface PalabraV {
  texto: string;
  /** En el tiempo del asset de voz (segundos). */
  inicio: number;
  fin: number;
  confianza: number | null;
  dudosa: boolean;
  recorte: Motivo | null;
}

export interface EfectosV {
  transicion: { tipo: string; duracion: number } | null;
  movimiento: { desde: { escala: number; x: number; y: number }; hasta: { escala: number; x: number; y: number }; curva?: string } | null;
  velocidad: number;
  color: { brillo: number; contraste: number; saturacion: number } | null;
  /** Efectos del clip (efectos.ts), tal como están en geeper.json. */
  efectos: object[] | null;
}

export interface ExtrasV {
  /** Si el proyecto es un clip de material ajeno: de dónde salió y la descripción sugerida del post. */
  clip?: {
    url: string; titulo: string; canal: string | null; inicio: number; fin: number; encuadre: string; reencuadre?: string;
    credito: string; descripcion: string; campania?: { nombre?: string } | null;
  } | null;
  destino: { comercial: boolean; plataformas: string[]; master: boolean; marca: boolean };
  textos: { id: string; texto: string; inicio: number; duracion: number; estilo: string; posicion: string }[];
  estilo: EstiloV;
  libres: {
    id: string; tipo: "video" | "audio";
    clips: {
      id: string; asset: string; ruta: string; inicio: number; duracion: number; desde: number; tipoAsset: string;
      fusion: string | null; efectos: object[] | null; transicion: object | null; opacidad: number;
    }[];
  }[];
  musica: { inicio: number; pulsos: number } | null;
  confianza: { medidas: number; dudosas: number; proporcion: number };
}

type Editar = (ed: object) => Promise<void>;
/** El traductor de este archivo, para las funciones que dicen algo con datos («cuandoAparece», «opcionesVelocidad»). */
export type Traductor = ReturnType<typeof useTranslations<"editor.edicionAvanzada">>;

/** Umbrales de confianza del tiempo de cada palabra (confianza.ts: < 0,6 = dudosa). */
const DUDOSA = 0.6;
const MEDIA = 0.8;
const nivel = (w: PalabraV): "baja" | "media" | null =>
  w.confianza === null ? null : w.confianza < DUDOSA ? "baja" : w.confianza < MEDIA ? "media" : null;

/** Reproduce sólo un tramo del audio (con un margen para entender la palabra en su contexto). */
function useTramo(audio: string) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [sonando, setSonando] = useState(false);
  useEffect(() => () => ref.current?.pause(), []);
  const tocar = useCallback((inicio: number, hasta: number) => {
    if (!ref.current) ref.current = new Audio(audio);
    const a = ref.current;
    if (!a.src.endsWith(audio)) a.src = audio;
    a.pause();
    const fin = hasta + 0.3;
    a.currentTime = Math.max(0, inicio - 0.3);
    const vigilar = () => {
      if (a.paused || a.currentTime >= fin) {
        a.pause();
        setSonando(false);
        return;
      }
      requestAnimationFrame(vigilar);
    };
    void a.play().then(() => {
      setSonando(true);
      requestAnimationFrame(vigilar);
    }).catch(() => setSonando(false));
  }, [audio]);
  const parar = useCallback(() => {
    ref.current?.pause();
    setSonando(false);
  }, []);
  return { tocar, parar, sonando };
}

/**
 * Tramo elegido tras tocar la palabra `i` (A11-07). Con una sola palabra elegida, tocar otra elige el
 * tramo entre las dos (en un teléfono no hay Mayús); tocar la misma la suelta; con un tramo ya elegido,
 * se empieza de nuevo. `extender` (Mayús+clic, Mayús+flecha) alarga el tramo hasta `i`.
 */
export function elegirTramo(sel: [number, number] | null, i: number, extender = false): [number, number] | null {
  if (sel && extender) return [Math.min(sel[0], i), Math.max(sel[1], i + 1)];
  if (sel && sel[1] - sel[0] === 1) return sel[0] === i ? null : [Math.min(sel[0], i), Math.max(sel[1], i + 1)];
  return [i, i + 1];
}

/**
 * Palabras de una escena: se toca una y después la última del tramo (o Mayús+clic), se escuchan y se
 * recortan o restauran. Con teclado: sólo una palabra está en el orden de Tab y las flechas se mueven
 * entre ellas (A11-07: antes había que pasar por cada palabra con Tab). Las de tiempo dudoso se revisan una por una («Revisar dudosas»): se escucha el tramo y se
 * confirma («Suena bien»), se recorta o se salta. Idea de la pantalla «OCR Verify» de PdfCraft.
 */
export function EdicionPorTexto({ escena, audio, palabras, duracion, duracionOriginal, editar, ocupado, vozReal = false, correcciones = [] }: {
  escena: string; audio: string; palabras: PalabraV[]; duracion: number; duracionOriginal: number; editar: Editar; ocupado: boolean;
  /**
   * Voz real (clips): el subtítulo es lo que entendió whisper, así que una palabra dudosa puede estar MAL
   * ESCRITA (no sólo mal ubicada) y se corrige escribiendo lo que se oye. En una voz TTS el texto sale del
   * guion y lo dudoso es el tiempo.
   */
  vozReal?: boolean;
  correcciones?: { desde: number; hasta: number; texto: string }[];
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const [sel, setSel] = useState<[number, number] | null>(null);
  // Revisión en clips: «No, dice otra cosa…» abre este campo con la palabra para corregirla.
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null);
  /** Texto corregido de una palabra suelta (las correcciones de varias palabras se ven en los subtítulos). */
  const corregida = (i: number) => correcciones.find((c) => c.desde === i && c.hasta === i + 1)?.texto ?? null;
  const [revisando, setRevisando] = useState(false);
  // Al terminar: si hay otra escena con dudosas más abajo, para ofrecer seguir con ella.
  const [terminada, setTerminada] = useState<{ hayProxima: boolean } | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const acciones = useRef<HTMLDivElement>(null);
  // La palabra que está en el orden de Tab (las demás se alcanzan con las flechas).
  const [foco, setFoco] = useState(0);
  const { tocar, parar, sonando } = useTramo(audio);
  const enfocarPalabra = (i: number) => caja.current?.querySelector<HTMLButtonElement>(`[data-palabra="${i}"]`)?.focus();
  const elegir = (i: number, extender: boolean) => {
    const nuevo = elegirTramo(sel, i, extender);
    setSel(nuevo);
    // Con una palabra elegida, el foco pasa a sus acciones (Escuchar, Recortar…); Esc vuelve.
    if (nuevo) requestAnimationFrame(() => acciones.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true }));
  };
  const cerrarAcciones = () => {
    const i = sel?.[0] ?? foco;
    setSel(null);
    parar();
    enfocarPalabra(i);
  };
  /** Flechas entre palabras; Mayús+flecha alarga el tramo elegido sin salir de las palabras. */
  const teclaPalabra = (ev: React.KeyboardEvent, i: number) => {
    const destino = ev.key === "ArrowRight" ? i + 1 : ev.key === "ArrowLeft" ? i - 1 : ev.key === "Home" ? 0 : ev.key === "End" ? palabras.length - 1 : null;
    if (destino === null || destino < 0 || destino >= palabras.length) return;
    ev.preventDefault();
    if (ev.shiftKey) setSel(elegirTramo(sel ?? [i, i + 1], destino, true));
    setFoco(destino);
    enfocarPalabra(destino);
  };
  const recortadas = sel ? palabras.slice(sel[0], sel[1]).every((w) => w.recorte) : false;
  // Pendientes de revisar: dudosas que todavía se oyen.
  const pendientes = palabras.map((w, i) => (w.dudosa && !w.recorte ? i : -1)).filter((i) => i >= 0);
  const medidas = palabras.some((w) => w.confianza !== null);
  const escuchar = (desde: number, hasta: number) => tocar(palabras[desde]!.inicio, palabras[hasta - 1]!.fin);
  const textoDe = (r: [number, number]) => palabras.slice(r[0], r[1]).map((w) => w.texto).join(" ");

  /** El botón «Revisarlas» de la próxima escena con dudosas (está más abajo en la página). */
  const proximaEscena = () => [...document.querySelectorAll<HTMLButtonElement>("[data-revisar-dudosas]")]
    .find((b) => caja.current && !caja.current.contains(b) && caja.current.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  /** Va a la siguiente dudosa después de `despues` (o la primera) y la hace sonar. */
  const siguiente = (despues: number, lista = pendientes) => {
    const i = lista.find((x) => x > despues) ?? lista.find((x) => x !== despues);
    if (i === undefined) {
      setSel(null);
      setRevisando(false);
      setTerminada({ hayProxima: !!proximaEscena() });
      parar();
      return;
    }
    setSel([i, i + 1]);
    setRevisando(true);
    setTerminada(null);
    setCorrigiendo(null);
    escuchar(i, i + 1);
  };
  const actual = revisando && sel ? sel[0] : null;
  const resolver = async (ed: object) => {
    if (actual === null) return;
    await editar(ed);
    siguiente(actual, pendientes.filter((x) => x !== actual));
  };

  function finRevision() {
    return (
      terminada && !revisando && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-emerald-800 bg-emerald-950/40 px-2 py-1.5 text-xs" role="status">
          <span>
            {pendientes.length === 0 ? t("listoRevisaste") : t("terminasteEscena", { n: pendientes.length })}
          </span>
          {terminada.hayProxima && (
            <button type="button" className="boton ml-auto py-0.5" onClick={() => {
              const b = proximaEscena();
              setTerminada(null);
              b?.scrollIntoView({ behavior: "smooth", block: "center" });
              b?.click();
            }}>{t("seguirProxima")}</button>
          )}
          <button type="button" className="boton py-0.5" onClick={() => setTerminada(null)}>{t("cerrar")}</button>
        </div>
      )
    );
  }

  function inicioRevision() {
    return (
      pendientes.length > 0 && !revisando && !terminada && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-amber-700/60 bg-amber-950/30 px-2 py-1.5 text-xs">
          <span className="text-amber-200">
            {t(vozReal ? "dudosasVoz" : "dudosasTiempo", { n: pendientes.length })}
          </span>
          <button type="button" data-revisar-dudosas className="boton ml-auto py-0.5" disabled={ocupado} onClick={() => siguiente(-1)}>{t("revisarUnaPorUna")}</button>
        </div>
      )
    );
  }

  function barraPalabras() {
    return (
      <div role="toolbar" className="flex flex-wrap gap-1 text-sm leading-relaxed" aria-label={t("palabrasEtiqueta")}>
        {palabras.map((w, i) => {
          const elegida = sel && i >= sel[0] && i < sel[1];
          const n = nivel(w);
          return (
            <button key={i} type="button" disabled={ocupado} data-palabra={i} tabIndex={i === Math.min(foco, palabras.length - 1) ? 0 : -1}
              onFocus={() => setFoco(i)}
              onKeyDown={(ev) => teclaPalabra(ev, i)}
              onClick={(ev) => { setRevisando(false); setFoco(i); elegir(i, ev.shiftKey); }}
              aria-pressed={Boolean(elegida)}
              aria-description={n === "baja" ? t(vozReal ? "descBajaVoz" : "descBajaTiempo") : n === "media" ? t(vozReal ? "descMediaVoz" : "descMediaTiempo") : undefined}
              title={[
                w.recorte ? t(`motivos.${w.recorte}`) : null,
                corregida(i) !== null ? t("titleCorregida", { texto: w.texto }) : null,
                w.confianza !== null ? t(vozReal ? "seguridadEntendido" : "seguridadTiempo", { n: Math.round(w.confianza * 100) }) : null,
              ].filter(Boolean).join(" · ") || undefined}
              className={[
                // En pantallas táctiles, palabras de 32 px de alto para poder tocarlas.
                "rounded px-1 pointer-coarse:min-h-8 pointer-coarse:px-2",
                elegida ? "bg-sky-700 text-white" : n === "baja" ? "bg-amber-500/20 hover:bg-amber-500/30" : "hover:bg-white/10",
                w.recorte ? "text-tenue line-through" : "",
                n === "baja" ? "underline decoration-amber-400 decoration-wavy underline-offset-4" : "",
                n === "media" ? "underline decoration-amber-200/60 decoration-dotted underline-offset-4" : "",
              ].join(" ")}>
              {corregida(i) ?? w.texto}
            </button>
          );
        })}
      </div>
    );
  }

  function revisionPalabra() {
    if (actual === null || !sel) return null;
    return (
      <div className="space-y-2 rounded border border-sky-800 bg-sky-950/40 p-2 text-sm" role="group" aria-label={t("revisionEtiqueta")}>
        <p>
          {t.rich(vozReal ? "revisandoVoz" : "revisandoTts", {
            pos: pendientes.indexOf(actual) + 1 > 0 ? t("posicion", { i: pendientes.indexOf(actual) + 1, n: pendientes.length }) : "",
            texto: textoDe(sel),
            b: (c) => <span className="font-semibold">{c}</span>,
          })}
        </p>
        {vozReal && corrigiendo !== null && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`corregir-${escena}`}>{t("loQueSeOye")}</label>
            <input id={`corregir-${escena}`} className="campo grow" autoFocus value={corrigiendo} maxLength={80}
              onChange={(e) => setCorrigiendo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && corrigiendo.trim() && !componiendo(e)) { e.preventDefault(); void resolver({ tipo: "corregirSubtitulo", escena, desde: sel[0], hasta: sel[1], texto: corrigiendo, revisada: true }); }
                if (e.key === "Escape") setCorrigiendo(null);
              }} />
            <button type="button" className="boton py-1" onClick={() => (sonando ? parar() : escuchar(sel[0], sel[1]))}>{sonando ? t("parar") : t("escucharOtraVez")}</button>
            <button type="button" className="boton boton-primario py-1" disabled={ocupado || !corrigiendo.trim()}
              onClick={() => void resolver({ tipo: "corregirSubtitulo", escena, desde: sel[0], hasta: sel[1], texto: corrigiendo, revisada: true })}>{t("guardarSeguir")}</button>
            <button type="button" className="boton py-1" onClick={() => setCorrigiendo(null)}>{t("cancelar")}</button>
          </div>
        )}
        {corrigiendo === null && <div className="flex flex-wrap gap-2">
          <button type="button" className="boton py-1" onClick={() => (sonando ? parar() : escuchar(sel[0], sel[1]))}>{sonando ? t("parar") : t("escucharOtraVez")}</button>
          <button type="button" className="boton boton-primario py-1" disabled={ocupado}
            onClick={() => void resolver({ tipo: "confirmarPalabras", escena, desde: sel[0], hasta: sel[1] })}>{vozReal ? t("siDiceEso") : t("siSuenaBien")}</button>
          {vozReal && corrigiendo === null && (
            <button type="button" className="boton py-1" disabled={ocupado} onClick={() => setCorrigiendo(corregida(sel[0]) ?? textoDe(sel))}>{t("noDiceOtra")}</button>
          )}
          <button type="button" className="boton boton-peligro py-1" disabled={ocupado}
            onClick={() => void resolver({ tipo: "recortarPalabras", escena, desde: sel[0], hasta: sel[1] })}>{t("recortarla")}</button>
          <button type="button" className="boton py-1" onClick={() => siguiente(actual)}>{t("saltar")}</button>
          <button type="button" className="boton py-1" onClick={() => { setRevisando(false); setSel(null); setCorrigiendo(null); setTerminada({ hayProxima: !!proximaEscena() }); parar(); }}>{t("terminar")}</button>
        </div>}
        {vozReal ? (
          <p className="text-xs text-tenue">{t("notaVoz")}</p>
        ) : (
          <p className="text-xs text-tenue">{t("notaTts")}</p>
        )}
      </div>
    );
  }

  function accionesSeleccion(sel: [number, number]) {
    return (
      <div ref={acciones} className="flex flex-wrap gap-2" role="group" aria-label={t("queHacer", { texto: textoDe(sel) })}
        onKeyDown={(ev) => { if (ev.key === "Escape") { ev.preventDefault(); cerrarAcciones(); } }}>
        <button type="button" className="boton py-1" onClick={() => (sonando ? parar() : escuchar(sel[0], sel[1]))}>{sonando ? t("parar") : t("escuchar")}</button>
        {recortadas
          ? <button type="button" className="boton py-1" disabled={ocupado} onClick={() => void editar({ tipo: "restaurarPalabras", escena, desde: sel[0], hasta: sel[1] }).then(() => setSel(null))}>{t("restaurar")}</button>
          : <button type="button" className="boton boton-peligro py-1" disabled={ocupado} onClick={() => void editar({ tipo: "recortarPalabras", escena, desde: sel[0], hasta: sel[1] }).then(() => setSel(null))}>{t("recortarTexto", { texto: textoDe(sel) })}</button>}
        {palabras.slice(sel[0], sel[1]).some((w) => w.dudosa) && (
          <button type="button" className="boton py-1" disabled={ocupado} onClick={() => void editar({ tipo: "confirmarPalabras", escena, desde: sel[0], hasta: sel[1] }).then(() => setSel(null))}>{t("sueneBien")}</button>
        )}
        <button type="button" className="boton py-1" onClick={cerrarAcciones}>{t("cancelar")}</button>
      </div>
    );
  }

  return (
    <div className="space-y-2" ref={caja}>
      <p className="text-xs text-tenue">
        {t("intro")}
        {" "}{t("teclado")}
        {duracionOriginal - duracion > 0.05 && <> {t("recortado", { n: numero(duracionOriginal - duracion, 2) })}</>}
      </p>
      {finRevision()}
      {inicioRevision()}
      {barraPalabras()}
      {medidas && palabras.some((w) => nivel(w)) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-tenue" aria-label={t("marcasEtiqueta")}>
          <span><span className="rounded bg-amber-500/20 px-1 underline decoration-amber-400 decoration-wavy underline-offset-4">{t("palabra")}</span> {vozReal ? t("leyendaBajaVoz") : t("leyendaBajaTiempo", { n: DUDOSA * 100 })}</span>
          <span><span className="px-1 underline decoration-amber-200/60 decoration-dotted underline-offset-4">{t("palabra")}</span> {t("leyendaMedia", { a: DUDOSA * 100, b: MEDIA * 100 })}</span>
          <span>{t("sinMarca")}</span>
        </p>
      )}
      {revisionPalabra()}
      {sel && actual === null && accionesSeleccion(sel)}
    </div>
  );
}

const MOVIMIENTOS: Record<string, EfectosV["movimiento"]> = {
  ninguno: null,
  acercar: { desde: { escala: 1, x: 0, y: 0 }, hasta: { escala: 1.15, x: 0, y: 0 } },
  alejar: { desde: { escala: 1.15, x: 0, y: 0 }, hasta: { escala: 1, x: 0, y: 0 } },
  "izquierda-derecha": { desde: { escala: 1.15, x: -0.12, y: 0 }, hasta: { escala: 1.15, x: 0.12, y: 0 } },
  "derecha-izquierda": { desde: { escala: 1.15, x: 0.12, y: 0 }, hasta: { escala: 1.15, x: -0.12, y: 0 } },
};
const COLORES: Record<string, EfectosV["color"]> = {
  natural: null,
  vivo: { brillo: 1, contraste: 1.08, saturacion: 1.25 },
  claro: { brillo: 1.12, contraste: 1, saturacion: 1 },
  apagado: { brillo: 0.95, contraste: 0.95, saturacion: 0.75 },
  "blanco-negro": { brillo: 1, contraste: 1.1, saturacion: 0 },
};
const clave = <T,>(tabla: Record<string, T>, v: T) => Object.entries(tabla).find(([, x]) => JSON.stringify(x) === JSON.stringify(v))?.[0] ?? "personalizado";

/**
 * Movimientos de cámara con los mismos nombres que «Animar esta escena» (UX-35). Cada tarjeta se mueve
 * como el movimiento: la elegida siempre; las demás al pasar el cursor o con el foco.
 */
export const OPCIONES_MOV = [
  { clave: "ninguno", reposo: "none", anim: null },
  { clave: "acercar", reposo: "scale(1.07)", anim: "gm-acercar" },
  { clave: "alejar", reposo: "scale(1.07)", anim: "gm-alejar" },
  { clave: "izquierda-derecha", reposo: "scale(1.15)", anim: "gm-derecha" },
  { clave: "derecha-izquierda", reposo: "scale(1.15)", anim: "gm-izquierda" },
] as const;
// El nombre y la ayuda de cada movimiento están en los mensajes («movimientos.<clave>»).

const tamMini = (formato: string) => (formato === "16:9" ? { w: 112, h: 63 } : formato === "1:1" ? { w: 80, h: 80 } : { w: 63, h: 112 });

function EstilosMovimiento() {
  return (
    <style>{`
      @keyframes gm-acercar { from { transform: scale(1); } to { transform: scale(1.15); } }
      @keyframes gm-alejar { from { transform: scale(1.15); } to { transform: scale(1); } }
      @keyframes gm-derecha { from { transform: scale(1.15) translateX(6%); } to { transform: scale(1.15) translateX(-6%); } }
      @keyframes gm-izquierda { from { transform: scale(1.15) translateX(-6%); } to { transform: scale(1.15) translateX(6%); } }
      .gm-tarjeta:hover .gm-img, .gm-tarjeta:focus-visible .gm-img, .gm-tarjeta[aria-checked="true"] .gm-img {
        animation-name: var(--gm-anim); animation-duration: 2.4s; animation-iteration-count: infinite;
        animation-direction: alternate; animation-timing-function: ease-in-out;
      }
      @media (prefers-reduced-motion: reduce) { .gm-img { animation: none !important; } }
    `}</style>
  );
}

/** «Movimiento de cámara» de una escena en tarjetas que se mueven (antes, una lista de nombres). */
function GaleriaMovimiento({ valor, formato, img, deshabilitado, onElegir }: {
  valor: string; formato: string; img?: string; deshabilitado: boolean; onElegir: (clave: string) => void;
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const id = useId();
  const { w, h } = tamMini(formato);
  const elegida = OPCIONES_MOV.find((o) => o.clave === valor);
  return (
    <div className="space-y-2">
      <EstilosMovimiento />
      <span id={id} className="etiqueta">{t("movCamara")}</span>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-2 overflow-x-auto pb-1">
        {OPCIONES_MOV.map((o) => (
          <button key={o.clave} type="button" role="radio" aria-checked={valor === o.clave} disabled={deshabilitado} title={t(`movimientos.${o.clave}.ayuda`)}
            onClick={() => onElegir(o.clave)}
            className={`gm-tarjeta flex w-[92px] shrink-0 flex-col items-center gap-1 rounded-lg border p-1.5 text-center text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              valor === o.clave ? "border-acento bg-acento/10" : "border-borde hover:border-white/30 hover:bg-white/5"}`}>
            <span className="relative block overflow-hidden rounded bg-black" style={{ width: w, height: h }} aria-hidden>
              <span className="gm-img absolute inset-0" style={{ transform: o.reposo, ...(o.anim ? { ["--gm-anim" as string]: o.anim } : {}) } as React.CSSProperties}>
                {img
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={img} alt="" className="h-full w-full object-cover" draggable={false} />
                  : <span className="block h-full w-full" style={{ background: "linear-gradient(160deg,#f59e0b,#be185d)" }} />}
              </span>
            </span>
            <span className={`leading-tight ${valor === o.clave ? "font-medium text-white" : ""}`}>{t(`movimientos.${o.clave}.nombre`)}</span>
          </button>
        ))}
        {valor === "personalizado" && (
          <span role="radio" aria-checked aria-disabled className="flex w-[92px] shrink-0 items-center justify-center rounded-lg border border-acento bg-acento/10 p-1.5 text-center text-xs">
            {t("personalizado")}
          </span>
        )}
      </div>
      {elegida && <p className="text-xs text-tenue"><strong className="text-white/90">{t(`movimientos.${elegida.clave}.nombre`)}:</strong> {t(`movimientos.${elegida.clave}.ayuda`)}</p>}
    </div>
  );
}

const VELOCIDADES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const coma = (x: number) => numero(x, 2);

/**
 * Opciones de «Velocidad del video de la escena». Si la escena va a una velocidad que no está en la lista
 * (animar con IA o traducir la ajustan para llenar la escena: 0,759×, 0,97×…), se agrega y queda elegida
 * como «Ajustada a la escena»; antes se mostraba «0.5×», que era falso (UX-22).
 */
export function opcionesVelocidad(t: Traductor, actual: number): { valor: string; texto: string }[] {
  const lista = VELOCIDADES.map((x) => ({ valor: String(x), texto: x === 1 ? t("velNormal") : x < 1 ? t("velLenta", { x: coma(x) }) : t("velRapida", { x: coma(x) }) }));
  if (VELOCIDADES.includes(actual)) return lista;
  return [{ valor: String(actual), texto: t("velAjustada", { x: coma(actual) }) }, ...lista];
}

/** Estilo del video tal como lo muestra la UI (vista.ts). */
export interface EstiloV {
  efectos: object[] | null;
  transicion: TransicionV | null;
  curva: string | null;
}

type EfectoUI = { tipo: string } & Record<string, unknown>;

/** Entrada, aspecto, movimiento de cámara, ritmo, velocidad y color del plano de una escena. */
export function EfectosEscena({ escena, indice, efectos, estilo, formato, imgA, imgB, editar, ocupado }: {
  escena: string; indice: number; efectos: EfectosV; estilo: EstiloV | null; formato: string;
  /** Miniaturas de la escena anterior y de ésta (para las vistas previas de las galerías). */
  imgA?: string; imgB?: string;
  editar: Editar; ocupado: boolean;
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const nombreOpcion = useNombreOpcion();
  const { curva, ...movSinCurva } = efectos.movimiento ?? {};
  const mov = clave(MOVIMIENTOS, efectos.movimiento ? (movSinCurva as EfectosV["movimiento"]) : null);
  const col = clave(COLORES, efectos.color);
  const propia = efectos.transicion as TransicionV | null;
  const trEfectiva = indice === 0 ? null : (propia ?? estilo?.transicion ?? null);
  const aspEfectivo = (efectos.efectos ?? estilo?.efectos ?? []) as EfectoUI[];
  const cambiosPropios = (indice > 0 && propia ? 1 : 0) + (efectos.efectos !== null ? 1 : 0) + (curva ? 1 : 0);
  const resumen = [
    indice === 0 ? null : t("resEntrada", { nombre: nombreOpcion(TRANSICIONES, claveTransicion(trEfectiva)).toLowerCase() }),
    t("resAspecto", { nombre: nombreOpcion(ASPECTOS, claveAspecto(aspEfectivo)).toLowerCase() }),
    efectos.movimiento ? t("resCamara", { nombre: mov === "personalizado" ? t("movPersonalizada") : mov in MOVIMIENTOS ? t(`movimientos.${mov as (typeof OPCIONES_MOV)[number]["clave"]}.nombre`).toLowerCase() : mov }) : null,
  ].filter(Boolean).join(" · ");
  const ed = (cambio: object) => editar({ tipo: "efectosVisual", escena, ...cambio });

  function aspectoEscena() {
    return (
      <GaleriaAspectos titulo={t("aspectoEscena")} valor={efectos.efectos as EfectoUI[] | null} heredado={(estilo?.efectos ?? null) as EfectoUI[] | null}
        formato={formato} img={imgB} deshabilitado={ocupado}
        // «Natural» sin estilo que heredar no es una excepción: se guarda como «sin valor propio».
        onElegir={(e) => void ed({ efectos: e.length === 0 && !estilo?.efectos?.length ? null : e })}
        onVolver={() => void ed({ efectos: null })} />
    );
  }


  function transicionEscena() {
    return (
      indice === 0
        ? <p className="text-xs text-tenue">{t("primeraEscena")}</p>
        : <GaleriaTransiciones titulo={t("comoEntra")} valor={propia} heredado={estilo?.transicion ?? null} conGolpe={!estilo?.transicion}
            formato={formato} imgA={imgA} imgB={imgB} deshabilitado={ocupado}
            onElegir={(t) => void ed({ transicion: t })} onVolver={() => void ed({ transicion: null })} />
    );
  }

  function velocidadYColor() {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="etiqueta">{t("velocidadEscena")}
          <select className="campo py-1" disabled={ocupado} value={String(efectos.velocidad)}
            onChange={(ev) => void ed({ velocidad: Number(ev.target.value) })}>
            {opcionesVelocidad(t, efectos.velocidad).map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </label>
        <label className="etiqueta">{t("color")}
          <select className="campo py-1" disabled={ocupado} value={col}
            onChange={(ev) => void ed({ color: COLORES[ev.target.value] ?? null })}>
            <option value="natural">{t("colores.natural")}</option>
            <option value="vivo">{t("colores.vivo")}</option>
            <option value="claro">{t("colores.claro")}</option>
            <option value="apagado">{t("colores.apagado")}</option>
            {/* Blanco y negro está en «Aspecto»: aquí sólo se muestra si la escena ya lo tiene. */}
            {col === "blanco-negro" && <option value="blanco-negro">{t("colores.blanco-negro")}</option>}
            {col === "personalizado" && <option value="personalizado" disabled>{t("colores.personalizado")}</option>}
          </select>
        </label>
      </div>
    );
  }

  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-tenue">
        {t("efectosPlano")} <span className="text-xs">({resumen}{cambiosPropios ? t("conCambiosPropios") : ""})</span>
      </summary>
      <div className="mt-3 space-y-4">
        {transicionEscena()}
        {aspectoEscena()}
        <GaleriaMovimiento valor={mov} formato={formato} img={imgB} deshabilitado={ocupado}
          onElegir={(k) => {
            const m = MOVIMIENTOS[k];
            void ed({ movimiento: m ? { ...m, ...(curva ? { curva } : {}) } : null });
          }} />
        {velocidadYColor()}
        {efectos.movimiento && (
          <SelectorRitmo titulo={t("ritmoCamara")} valor={curva ?? null} heredado={estilo?.curva ?? null} deshabilitado={ocupado}
            onElegir={(c) => void ed({ curva: c })} onVolver={() => void ed({ curva: null })} />
        )}
      </div>
    </details>
  );
}

/** Estilo del video: aspecto, transición entre escenas y ritmo para todas las escenas a la vez. */
export function PanelEstilo({ estilo, escenas, formato, imgs, editar, editarVarias, ocupado }: {
  estilo: EstiloV;
  escenas: { id: string; indice: number; efectos: EfectosV }[];
  formato: string;
  /** Miniaturas de las dos primeras escenas (vistas previas). */
  imgs: (string | undefined)[];
  editar: Editar;
  editarVarias: (ediciones: object[]) => Promise<void>;
  ocupado: boolean;
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const excepciones = escenas.filter((e) => (e.indice > 0 && e.efectos.transicion) || e.efectos.efectos !== null || e.efectos.movimiento?.curva);
  return (
    <section className="tarjeta space-y-5 p-4">
      <div>
        <h2 className="font-medium">{t("estiloTitulo")}</h2>
        <p className="text-xs text-tenue">{t("estiloAyuda")}</p>
      </div>
      <GaleriaAspectos titulo={t("aspecto")} valor={(estilo.efectos ?? []) as EfectoUI[]} formato={formato} img={imgs[0]} deshabilitado={ocupado}
        onElegir={(e) => void editar({ tipo: "estiloVideo", efectos: e.length ? e : null })} />
      <GaleriaTransiciones titulo={t("pasoEscenas")} valor={estilo.transicion} formato={formato} imgA={imgs[0]} imgB={imgs[1]} deshabilitado={ocupado}
        onElegir={(t) => void editar({ tipo: "estiloVideo", transicion: t })} />
      <SelectorRitmo titulo={t("ritmoEscenasQueSeMueven")} valor={estilo.curva ?? "lineal"} deshabilitado={ocupado}
        onElegir={(c) => void editar({ tipo: "estiloVideo", curva: c })} />
      {excepciones.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3 text-sm">
          <span className="text-tenue">
            {t("ajustesPropios", { n: excepciones.length, lista: excepciones.map((e) => e.indice + 1).join(", ") })}
          </span>
          <button type="button" className="boton ml-auto" disabled={ocupado}
            onClick={() => {
              if (!confirm(t("confirmarQuitar"))) return;
              void editarVarias(excepciones.map((e) => ({
                tipo: "efectosVisual", escena: e.id,
                ...(e.indice > 0 && e.efectos.transicion ? { transicion: null } : {}),
                ...(e.efectos.efectos !== null ? { efectos: null } : {}),
                ...(e.efectos.movimiento?.curva ? { curva: null } : {}),
              })));
            }}>{t("todasSigan")}</button>
        </div>
      )}
    </section>
  );
}

/** Mezcla, entrada y aspecto de una superposición ya agregada. */
function AjustesSuperposicion({ clip, formato, img, editar, ocupado }: {
  clip: ExtrasV["libres"][number]["clips"][number]; formato: string; img?: string; editar: Editar; ocupado: boolean;
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const ed = (cambio: object) => editar({ tipo: "editarClipLibre", clip: clip.id, ...cambio });
  return (
    <div className="space-y-3 rounded border border-borde p-2">
      <SelectorMezcla fusion={clip.fusion as Fusion | null} deshabilitado={ocupado} onElegir={(f) => void ed({ fusion: f })} />
      <details>
        <summary className="cursor-pointer text-xs text-tenue">{t("comoApareceAspecto")}</summary>
        <div className="mt-2 space-y-3">
          <GaleriaTransiciones titulo={t("comoAparece")} valor={clip.transicion as TransicionV | null} conGolpe={false} formato={formato} imgB={img} deshabilitado={ocupado}
            onElegir={(t) => void ed({ transicion: t })} />
          <GaleriaAspectos titulo={t("aspecto")} valor={(clip.efectos ?? []) as EfectoUI[]} formato={formato} img={img} deshabilitado={ocupado}
            onElegir={(e) => void ed({ efectos: e.length ? e : null })} />
        </div>
      </details>
    </div>
  );
}

/** Escena tal como la necesita «Textos en pantalla»: dónde empieza en el video y cuánto dura (s). */
export interface EscenaT {
  numero: number;
  inicio: number;
  duracion: number;
}

const coma1 = (x: number) => numero(x, 1);

/** Cuándo aparece un texto, dicho por escenas (UX-35): «Al empezar la escena 2» o «En la escena 2, a los 1.5 s». */
export function cuandoAparece(t: Traductor, inicio: number, escenas: EscenaT[]): string {
  const e = [...escenas].reverse().find((x) => inicio >= x.inicio - 0.05);
  if (!e) return t("cuandoVideo", { s: coma1(inicio) });
  const dentro = inicio - e.inicio;
  return dentro < 0.05 ? t("cuandoEscenaInicio", { n: e.numero }) : t("cuandoEscenaDentro", { n: e.numero, s: coma1(dentro) });
}

/** Inicio y duración (s) de un texto nuevo a partir de lo elegido en «¿Cuándo aparece?» y «¿Cuánto dura?». */
export function tiempoDelTexto(cuando: string, segundo: string, dura: string, escenas: EscenaT[]): { inicio: number; duracion: number } {
  const e = cuando.startsWith("escena:") ? escenas.find((x) => x.numero === Number(cuando.slice(7))) : undefined;
  const inicio = e ? e.inicio : Math.max(0, Number(segundo) || 0);
  const duracion = dura === "escena" ? (e ? e.duracion : 3) : Number(dura) || 3;
  return { inicio: Math.round(inicio * 100) / 100, duracion: Math.min(60, Math.max(0.3, Math.round(duracion * 100) / 100)) };
}

/**
 * Lo elegido en «¿Cuándo aparece?» (null: nada todavía). Sin elegir, o si la escena elegida ya no está,
 * va «al empezar la escena 1»; sin escenas, en un segundo exacto. Se calcula en cada render: las escenas
 * pueden llegar después de montar el panel.
 */
export function cuandoDe(elegido: string | null, escenas: EscenaT[]): string {
  if (elegido === "segundo") return elegido;
  if (elegido && escenas.some((x) => `escena:${x.numero}` === elegido)) return elegido;
  return escenas.length ? "escena:1" : "segundo";
}

const ESTILOS_TEXTO = { rotulo: 1, titulo: 1, cita: 1 } as const;
const POSICIONES_TEXTO = { arriba: 1, centro: 1, abajo: 1 } as const;
const PLATAFORMAS = [["youtube", "YouTube Shorts"], ["tiktok", "TikTok"], ["instagram", "Instagram Reels"], ["facebook", "Facebook Reels"]] as const;

/** Destino, edición por texto global, música, textos superpuestos y pistas libres del proyecto. */
export function PanelAvanzado({ extras, formato, total, editar, alinearMusica, subirLibre, ocupado, slug, escenas = [] }: {
  extras: ExtrasV; formato: string; total: number; ocupado: boolean;
  /** Escenas del video, para poner un texto «al empezar la escena N» sin calcular segundos. */
  escenas?: EscenaT[];
  /** Para las miniaturas de las superposiciones. */
  slug?: string;
  editar: Editar;
  alinearMusica: () => Promise<void>;
  subirLibre: (f: File, pista: string, inicio: number, licencia: string) => Promise<void>;
}) {
  const t = useTranslations("editor.edicionAvanzada");
  const d = extras.destino;
  const [texto, setTexto] = useState({ texto: "", cuando: null as string | null, inicio: "0", duracion: "3", estilo: "rotulo", posicion: "arriba" });
  const cuando = cuandoDe(texto.cuando, escenas);
  const dura = cuando === "segundo" && texto.duracion === "escena" ? "3" : texto.duracion;
  const [libre, setLibre] = useState({ inicio: "0", licencia: "" });
  const conPlataformas = (pl: string, on: boolean) => editar({ tipo: "cambiarDestino", plataformas: on ? [...d.plataformas, pl] : d.plataformas.filter((x) => x !== pl) });
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div id="destino" className="tarjeta scroll-mt-4 space-y-3 p-4">
        <h2 className="font-medium">{t("destinoTitulo")}</h2>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={d.comercial} disabled={ocupado} onChange={(e) => void editar({ tipo: "cambiarDestino", comercial: e.target.checked })} />
          <span>{t.rich("usoComercial", { b: (c) => <strong>{c}</strong> })}</span>
        </label>
        <fieldset className="space-y-1 text-sm" disabled={ocupado}>
          <legend className="etiqueta">{t("dondePublica")} {formato !== "9:16" && <span className="text-tenue">{t("soloCambia")}</span>}</legend>
          {PLATAFORMAS.map(([id, nombre]) => (
            <label key={id} className="mr-4 inline-flex items-center gap-1">
              <input type="checkbox" checked={d.plataformas.includes(id)} onChange={(e) => void conPlataformas(id, e.target.checked)} /> {nombre}
            </label>
          ))}
          <p className="text-xs text-tenue">{t("plataformasAyuda")}</p>
        </fieldset>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={d.master} disabled={ocupado} onChange={(e) => void editar({ tipo: "cambiarDestino", master: e.target.checked })} />
          <span>{t("master")}</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={d.marca} disabled={ocupado} onChange={(e) => void editar({ tipo: "cambiarDestino", marca: e.target.checked })} />
          <span>{t("marca")}</span>
        </label>
      </div>

      <div className="tarjeta space-y-3 p-4">
        <h2 className="font-medium">{t("edicionTextoRitmo")}</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton" disabled={ocupado} onClick={() => void editar({ tipo: "quitarSilencios" })} title={t("quitarSilenciosTitle", { a: numero(0.6, 1), b: numero(0.25, 2) })}>{t("quitarSilencios")}</button>
          <button type="button" className="boton" disabled={ocupado} onClick={() => void editar({ tipo: "quitarMuletillas" })} title={t("muletillasTitle")}>{t("quitarMuletillas")}</button>
          <button type="button" className="boton" disabled={ocupado} onClick={() => { if (confirm(t("confirmarDeshacer"))) void editar({ tipo: "quitarRecortes" }); }}>{t("deshacerRecortes")}</button>
        </div>
        {extras.confianza.medidas > 0
          ? <p className="text-xs text-tenue">{t("tiemposVoz", { dudosas: extras.confianza.dudosas, medidas: extras.confianza.medidas, pct: Math.round(extras.confianza.proporcion * 100) })}{extras.confianza.dudosas > 0 && t("revisalas")}</p>
          : <p className="text-xs text-tenue">{t("sinMedir")}</p>}
        {extras.musica && (
          <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3 text-sm">
            <span>{t("musicaDesde", { s: numero(extras.musica.inicio, 2), pulsos: extras.musica.pulsos ? t("pulsosMarcados", { n: extras.musica.pulsos }) : t("sinPulsos") })}</span>
            <button type="button" className="boton ml-auto" disabled={ocupado} onClick={() => void alinearMusica()}>{t("alinearCortes")}</button>
          </div>
        )}
      </div>

      <div id="textos" className="tarjeta scroll-mt-4 space-y-3 p-4">
        <h2 className="font-medium">{t("textosTitulo")}</h2>
        {extras.textos.length > 0 && (
          <ul className="space-y-1 text-sm">
            {extras.textos.map((x) => (
              <li key={x.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  {t.rich("textoLinea", {
                    texto: x.texto,
                    cuando: escenas.length ? cuandoAparece(t, x.inicio, escenas) : t("aLosS", { s: coma1(x.inicio) }),
                    dur: coma1(x.duracion),
                    estilo: x.estilo in ESTILOS_TEXTO ? t(`estilosTexto.${x.estilo as "rotulo"}`) : x.estilo,
                    posicion: x.posicion in POSICIONES_TEXTO ? t(`posicionesTexto.${x.posicion as "arriba"}`) : x.posicion,
                    peq: (c) => <span className="text-xs text-tenue">{c}</span>,
                  })}
                </span>
                <button type="button" className="boton py-0.5 text-xs" disabled={ocupado} onClick={() => void editar({ tipo: "quitarTexto", id: x.id })}>{t("quitar")}</button>
              </li>
            ))}
          </ul>
        )}
        <form className="grid gap-2 sm:grid-cols-6" onSubmit={(ev) => {
          ev.preventDefault();
          const t = tiempoDelTexto(cuando, texto.inicio, dura, escenas);
          void editar({ tipo: "agregarTexto", texto: { texto: texto.texto.trim(), ...t, estilo: texto.estilo, posicion: texto.posicion } })
            .then(() => setTexto({ ...texto, texto: "" }));
        }}>
          <input aria-label={t("textoEtiqueta")} className="campo sm:col-span-6" placeholder={t("textoPh")} maxLength={160} value={texto.texto} onChange={(e) => setTexto({ ...texto, texto: e.target.value })} />
          <label className="etiqueta sm:col-span-2">{t("cuandoAparece")}
            <select className="campo py-1" value={cuando} onChange={(e) => setTexto({ ...texto, cuando: e.target.value, duracion: e.target.value === "segundo" && dura === "escena" ? "3" : dura })}>
              {escenas.map((e) => <option key={e.numero} value={`escena:${e.numero}`}>{t("alEmpezarEscena", { n: e.numero })}</option>)}
              <option value="segundo">{t("segundoExacto")}</option>
            </select>
          </label>
          {cuando === "segundo" && (
            <label className="etiqueta sm:col-span-1">{t("segundo")}<input className="campo py-1" type="number" min={0} max={total} step={0.1} value={texto.inicio} onChange={(e) => setTexto({ ...texto, inicio: e.target.value })} /></label>
          )}
          <label className={`etiqueta ${cuando === "segundo" ? "sm:col-span-3" : "sm:col-span-4"}`}>{t("cuantoDura")}
            <select className="campo py-1" value={dura} onChange={(e) => setTexto({ ...texto, duracion: e.target.value })}>
              {["2", "3", "5", "8"].map((x) => <option key={x} value={x}>{t("segundos", { x })}</option>)}
              {cuando !== "segundo" && <option value="escena">{t("todaEscena")}</option>}
            </select>
          </label>
          <label className="etiqueta sm:col-span-3">{t("estilo")}<select className="campo py-1" value={texto.estilo} onChange={(e) => setTexto({ ...texto, estilo: e.target.value })}><option value="rotulo">{t("estilosTexto.rotulo")}</option><option value="titulo">{t("estilosTexto.titulo")}</option><option value="cita">{t("estilosTexto.cita")}</option></select></label>
          <label className="etiqueta sm:col-span-3">{t("donde")}<select className="campo py-1" value={texto.posicion} onChange={(e) => setTexto({ ...texto, posicion: e.target.value })}><option value="arriba">{t("arriba")}</option><option value="centro">{t("centro")}</option><option value="abajo">{t("sobreSub")}</option></select></label>
          <button type="submit" className="boton sm:col-span-6" disabled={ocupado || !texto.texto.trim()}>{t("agregarTexto")}</button>
        </form>
      </div>

      <div id="superposiciones" className="tarjeta scroll-mt-4 space-y-3 p-4">
        <h2 className="font-medium">{t("superTitulo")}</h2>
        {extras.libres.length > 0 && (
          <ul className="space-y-1 text-sm">
            {extras.libres.flatMap((pi) => pi.clips.map((c) => (
              <li key={c.id} className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-24 shrink-0 font-mono text-xs text-tenue">{numero(c.inicio, 1)} s · {segundos(c.duracion)}</span>
                  <span className="min-w-0 flex-1 truncate">{pi.tipo === "audio" ? t("sonido") : t("imagenVideo")}: {c.ruta.split("/").pop()}</span>
                  <button type="button" className="boton py-0.5 text-xs" disabled={ocupado} onClick={() => void editar({ tipo: "quitarClipLibre", clip: c.id })}>{t("quitar")}</button>
                </div>
                {pi.tipo === "video" && (
                  <AjustesSuperposicion clip={c} formato={formato} editar={editar} ocupado={ocupado}
                    img={slug ? `/api/miniatura?p=${slug}&ruta=${encodeURIComponent(c.ruta)}&t=${(c.desde + 0.5).toFixed(1)}` : undefined} />
                )}
              </li>
            )))}
          </ul>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="etiqueta">{t("desdeS")}<input className="campo py-1" type="number" min={0} max={total} step={0.1} value={libre.inicio} onChange={(e) => setLibre({ ...libre, inicio: e.target.value })} /></label>
          <label className="etiqueta">{t("licencia")}<input className="campo py-1" placeholder={t("licenciaPh")} value={libre.licencia} onChange={(e) => setLibre({ ...libre, licencia: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          {([["broll", t("agregarImagen"), `video/*,${ACCEPT_IMAGEN}`], ["efectos", t("agregarSonido"), "audio/*"]] as const).map(([pista, nombre, accept]) => (
            <label key={pista} className="boton cursor-pointer">
              {nombre}
              <input type="file" accept={accept} className="sr-only" disabled={ocupado}
                onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void subirLibre(f, pista, Number(libre.inicio), libre.licencia); ev.target.value = ""; }} />
            </label>
          ))}
        </div>
        <p className="text-xs text-tenue">{t("superAyuda")}</p>
      </div>
    </section>
  );
}
