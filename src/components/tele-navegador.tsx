"use client";
/** La tele de esta computadora a pantalla completa (/tv/tele): la enciende si hace falta, la muestra y le pasa el teclado y el mouse. */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Encendido } from "@/lib/tele";
import { fuerza, type Orden, type Tecla } from "@/lib/tele-flujo";
import { type Fin, puedeVerTele, reproducirTele, type Reproductor } from "@/lib/tele-reproductor";
import { FRANJA_TELE } from "@/lib/ventana-tele";
import { postJson } from "./comun";

const TECLADO: Record<string, Tecla> = {
  ArrowUp: "arriba", ArrowDown: "abajo", ArrowLeft: "izquierda", ArrowRight: "derecha", Enter: "elegir", Escape: "atras", Home: "inicio", Backspace: "borrar",
  MediaPlayPause: "pausa", MediaTrackNext: "siguiente", MediaTrackPrevious: "anterior",
};
type Estado = "encendiendo" | "viendo" | "apagada" | "sinSoporte" | Fin | Extract<Encendido, { ok: false }>["motivo"];
const VOLUMEN = "geeper-tele-volumen";
/** El volumen elegido la última vez en este navegador; si no hay, 100 %. */
function volumenGuardado(): number {
  try {
    const v = Number(localStorage.getItem(VOLUMEN));
    return v > 0 && v <= 2 ? v : 1;
  } catch { return 1; }
}
const PRINCIPAL = "rounded-full bg-white px-6 py-2.5 text-sm font-medium text-black transition hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** Dibujos de los botones, en 24×24. */
const DIBUJOS = {
  atras: <path d="M9.5 6 4 11.5 9.5 17M4.5 11.5H15a5 5 0 0 1 0 10h-2" />,
  inicio: <path d="m3.5 11.5 8.5-7.5 8.5 7.5M6 9.5V20h4.5v-5.5h3V20H18V9.5" />,
  pausa: <><path d="M4 6v12l8.5-6z" /><path d="M16 6v12M20 6v12" /></>,
  anterior: <path d="M18.5 6v12L9 12zM5.5 6v12" />,
  siguiente: <path d="M5.5 6v12l9.5-6zM18.5 6v12" />,
  ajustes: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
  sonido: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></>,
  mudo: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
  completa: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  salirCompleta: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  apagar: <><path d="M12 3.5v8" /><path d="M7 6.5a7.5 7.5 0 1 0 10 0" /></>,
} as const;

function Boton({ dibujo, nombre, tecla, alPulsar, peligro = false }: { dibujo: keyof typeof DIBUJOS; nombre: string; tecla?: string; alPulsar: () => void; peligro?: boolean }) {
  return (
    <button
      type="button" aria-label={nombre} title={tecla ? `${nombre} (${tecla})` : nombre} onClick={alPulsar}
      // El clic no se queda con el teclado: Enter y las flechas siguen siendo de la tele.
      onMouseDown={(e) => e.preventDefault()}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/85 transition hover:text-white active:scale-90 focus-visible:outline-2 focus-visible:outline-white motion-reduce:transition-none ${peligro ? "hover:bg-red-500/80" : "hover:bg-white/15"}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[22px] w-[22px] fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{DIBUJOS[dibujo]}</svg>
    </button>
  );
}

export function TeleNavegador() {
  const t = useTranslations("ajustes.tele");
  const [estado, setEstado] = useState<Estado>("encendiendo");
  const [vez, setVez] = useState(0);
  const [mudo, setMudo] = useState(false);
  const [volumen, setVolumen] = useState(1);
  const [sinSonido, setSinSonido] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [quieto, setQuieto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const tele = useRef<Reproductor | null>(null);
  // Una orden detrás de otra: si se cruzaran, una tecla podría soltarse antes de bajar.
  const fila = useRef<Promise<unknown>>(Promise.resolve());
  const mandar = useCallback((o: Orden) => {
    fila.current = fila.current.then(() => postJson("/api/tele/control", o)).catch(() => undefined);
  }, []);
  const tocar = (tecla: Tecla) => { mandar({ tipo: "tecla", tecla, baja: true, repite: 0 }); mandar({ tipo: "tecla", tecla, baja: false, repite: 0 }); };
  const otraVez = () => { setEstado("encendiendo"); setVez((n) => n + 1); };

  useEffect(() => {
    const corte = new AbortController();
    let propia: Reproductor | null = null;
    void (async () => {
      if (!puedeVerTele()) return setEstado("sinSoporte");
      const r = await postJson<Encendido>("/api/tele", { accion: "encender" });
      if (corte.signal.aborted) return;
      if (!r.ok) return setEstado(r.motivo);
      const flujo = await fetch("/api/tele/ver", { signal: corte.signal, cache: "no-store" });
      if (!flujo.ok || !flujo.body) return setEstado("cortada");
      propia = tele.current = reproducirTele(flujo.body, lienzo.current!, {
        imagen: () => { setVolumen(volumenGuardado()); setEstado("viendo"); },
        fin: (f) => { tele.current = null; setEstado((e) => (e === "apagada" ? e : f)); },
      });
      const { sonido } = propia;
      setSinSonido(sonido.state !== "running");
      sonido.onstatechange = () => setSinSonido(sonido.state === "suspended");
    })().catch(() => { if (!corte.signal.aborted) setEstado("fallo"); });
    return () => { corte.abort(); propia?.cerrar(); };
  }, [vez]);

  useEffect(() => { if (tele.current) tele.current.volumen.gain.value = mudo ? 0 : fuerza(volumen); }, [mudo, volumen, estado]);

  useEffect(() => {
    if (estado !== "viendo") return;
    const bajas = new Map<string, number>();
    const baja = (e: KeyboardEvent) => {
      void tele.current?.sonido.resume();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // En los botones de la página, Enter y espacio son del botón.
      if (e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
      // Con el volumen elegido desde el teclado, las flechas lo mueven.
      if (e.target instanceof HTMLInputElement && e.key.startsWith("Arrow")) return;
      const tecla = TECLADO[e.key];
      if (tecla) {
        const repite = e.repeat ? (bajas.get(e.key) ?? 0) + 1 : 0;
        bajas.set(e.key, repite);
        mandar({ tipo: "tecla", tecla, baja: true, repite });
      } else if ([...e.key].length === 1) mandar({ tipo: "texto", texto: e.key });
      else return;
      e.preventDefault();
    };
    const sube = (e: KeyboardEvent) => {
      if (bajas.delete(e.key)) mandar({ tipo: "tecla", tecla: TECLADO[e.key]!, baja: false, repite: 0 });
    };
    // Si se cambia de ventana con una tecla apretada, la tele la seguiría repitiendo.
    const soltar = () => { for (const k of bajas.keys()) mandar({ tipo: "tecla", tecla: TECLADO[k]!, baja: false, repite: 0 }); bajas.clear(); };
    window.addEventListener("keydown", baja);
    window.addEventListener("keyup", sube);
    window.addEventListener("blur", soltar);
    return () => { soltar(); window.removeEventListener("keydown", baja); window.removeEventListener("keyup", sube); window.removeEventListener("blur", soltar); };
  }, [estado, mandar]);

  const ponerVolumen = (v: number) => {
    setMudo(false);
    setVolumen(v);
    try { localStorage.setItem(VOLUMEN, String(v)); } catch { /* igual se oye */ }
  };

  // A pantalla completa los botones van sobre la imagen y se esconden solos.
  useEffect(() => {
    let reloj: ReturnType<typeof setTimeout>;
    const mover = () => { setQuieto(false); clearTimeout(reloj); reloj = setTimeout(() => setQuieto(true), 3000); };
    mover();
    for (const e of ["pointermove", "pointerdown", "focusin"]) window.addEventListener(e, mover);
    return () => { clearTimeout(reloj); for (const e of ["pointermove", "pointerdown", "focusin"]) window.removeEventListener(e, mover); };
  }, []);

  useEffect(() => {
    // A pantalla completa Esc es «volver» en la tele; para salir se deja apretada (sólo Chrome y Edge lo permiten).
    const teclado = (navigator as Navigator & { keyboard?: { lock?: (k: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
    const cambio = () => {
      const si = document.fullscreenElement !== null;
      setCompleta(si);
      if (si) void teclado?.lock?.(["Escape"]).catch(() => undefined);
      else teclado?.unlock?.();
    };
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, []);

  const donde = (e: React.PointerEvent | React.WheelEvent) => {
    const { left, top, width, height } = lienzo.current!.getBoundingClientRect();
    const { width: ancho, height: alto } = lienzo.current!;
    const lugar = (v: number, max: number) => Math.round(Math.max(0, Math.min(1, v)) * (max - 1));
    return { x: lugar((e.clientX - left) / width, ancho), y: lugar((e.clientY - top) / height, alto), ancho, alto };
  };
  const toque = (fase: "baja" | "sube" | "mueve", e: React.PointerEvent) => {
    if (estado !== "viendo" || (fase === "baja" ? e.button !== 0 : !e.currentTarget.hasPointerCapture(e.pointerId))) return;
    if (fase === "baja") { e.currentTarget.setPointerCapture(e.pointerId); void tele.current?.sonido.resume(); }
    mandar({ tipo: "toque", fase, ...donde(e) });
  };

  async function apagar() {
    setEstado("apagada");
    await postJson("/api/tele", { accion: "apagar" }).catch(() => undefined);
  }

  const viendo = estado === "viendo";
  const oculto = viendo && completa && quieto;
  const mensaje = estado === "virtualizacion" ? t(`virtualizacion.${typeof navigator !== "undefined" && /Win/.test(navigator.platform) ? "windows" : "linux"}`)
    : estado === "memoria" || estado === "fallo" ? t(estado) : viendo ? "" : t(`pagina.${estado}`);
  const boton = estado === "apagada" ? "encender" : estado === "otra" ? "aqui" : "reintentar";
  const alternarCompleta = () => void (completa ? document.exitFullscreen() : caja.current?.requestFullscreen())?.catch(() => undefined);
  const nivel = mudo ? 0 : volumen;
  return (
    <div ref={caja} className={`fixed inset-0 z-[200] flex flex-col bg-black text-white select-none ${oculto ? "cursor-none" : ""}`}>
      {/* La imagen crece hasta donde quepa, también en pantallas más grandes que la de la tele. */}
      <div className="relative grid min-h-0 flex-1 place-items-center overflow-hidden" style={{ containerType: "size" }}>
        <canvas
          ref={lienzo} role="img" aria-label={t("pagina.pantalla")} width={1920} height={1080}
          style={{ width: "min(100cqw, 100cqh * 16 / 9)" }}
          className={`aspect-video touch-none ${viendo ? "" : "invisible"}`}
          onPointerDown={(e) => toque("baja", e)} onPointerMove={(e) => toque("mueve", e)} onPointerUp={(e) => toque("sube", e)} onPointerCancel={(e) => toque("sube", e)}
          onWheel={(e) => { if (viendo && e.deltaY) mandar({ tipo: "rueda", pasos: e.deltaY > 0 ? -1 : 1, ...donde(e) }); }}
        />
        {!viendo && (
          <div role="status" className="absolute grid max-w-lg justify-items-center gap-5 px-6 text-center">
            {estado === "encendiendo" && <span aria-hidden="true" className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/20 border-t-white motion-reduce:animate-none" />}
            <p className="text-lg text-balance">{mensaje}</p>
            {estado === "encendiendo" ? <p className="text-sm text-balance text-white/60">{t("pagina.ayuda")}</p>
              : estado !== "sinSoporte" && <button type="button" className={PRINCIPAL} onClick={otraVez}>{t(`pagina.${boton}`)}</button>}
          </div>
        )}
        {viendo && sinSonido && <p className="pointer-events-none absolute top-6 rounded-full bg-black/75 px-4 py-2 text-sm">{t("pagina.sinSonido")}</p>}
      </div>
      {viendo && (
        <div
          role="toolbar" aria-label={t("pagina.controles")} style={{ height: FRANJA_TELE }}
          className={`grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 transition-opacity duration-200 sm:px-5 ${completa ? "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-black/50" : "bg-neutral-950"} ${oculto ? "pointer-events-none opacity-0" : ""}`}
        >
          <div className="flex items-center gap-1">
            <Boton dibujo="atras" nombre={t("pagina.atras")} tecla="Esc" alPulsar={() => tocar("atras")} />
            <Boton dibujo="inicio" nombre={t("pagina.inicio")} alPulsar={() => tocar("inicio")} />
            <Boton dibujo="ajustes" nombre={t("pagina.ajustes")} alPulsar={() => void postJson("/api/tele", { accion: "ajustes" }).catch(() => undefined)} />
          </div>
          <div className="flex items-center gap-1">
            <span className="contents max-[500px]:hidden"><Boton dibujo="anterior" nombre={t("pagina.anterior")} alPulsar={() => tocar("anterior")} /></span>
            <Boton dibujo="pausa" nombre={t("pagina.pausa")} alPulsar={() => tocar("pausa")} />
            <span className="contents max-[500px]:hidden"><Boton dibujo="siguiente" nombre={t("pagina.siguiente")} alPulsar={() => tocar("siguiente")} /></span>
          </div>
          <div className="flex items-center justify-end gap-1">
            <Boton dibujo={nivel === 0 ? "mudo" : "sonido"} nombre={t(nivel === 0 ? "pagina.sonido" : "pagina.silenciar")} alPulsar={() => { if (nivel === 0 && volumen === 0) ponerVolumen(1); else setMudo(!mudo); }} />
            <input
              type="range" min={0} max={2} step={0.05} value={nivel} aria-label={t("pagina.volumen")} aria-valuetext={`${Math.round(nivel * 100)} %`} title={t("pagina.volumenAyuda")}
              className="hidden w-28 cursor-pointer accent-white sm:block"
              onChange={(e) => ponerVolumen(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()}
            />
            <span aria-hidden="true" className="mr-1 hidden w-11 text-right text-xs tabular-nums text-white/60 sm:block">{Math.round(nivel * 100)} %</span>
            <Boton dibujo={completa ? "salirCompleta" : "completa"} nombre={t(completa ? "pagina.salirCompleta" : "pagina.completa")} alPulsar={alternarCompleta} />
            <Boton dibujo="apagar" nombre={t("pagina.apagar")} alPulsar={() => void apagar()} peligro />
          </div>
        </div>
      )}
    </div>
  );
}
