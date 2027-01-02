"use client";
/** La tele de esta computadora a pantalla completa (/tv/tele): la enciende si hace falta, la muestra y le pasa el teclado y el mouse. */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Encendido } from "@/lib/tele";
import type { Orden, Tecla } from "@/lib/tele-flujo";
import { type Fin, puedeVerTele, reproducirTele, type Reproductor } from "@/lib/tele-reproductor";
import { postJson } from "./comun";

const TECLADO: Record<string, Tecla> = {
  ArrowUp: "arriba", ArrowDown: "abajo", ArrowLeft: "izquierda", ArrowRight: "derecha", Enter: "elegir", Escape: "atras", Home: "inicio", Backspace: "borrar",
  MediaPlayPause: "pausa", MediaTrackNext: "siguiente", MediaTrackPrevious: "anterior",
};
type Estado = "encendiendo" | "viendo" | "apagada" | "sinSoporte" | Fin | Extract<Encendido, { ok: false }>["motivo"];
const BOTON = "rounded-full bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white";

export function TeleNavegador() {
  const t = useTranslations("ajustes.tele");
  const [estado, setEstado] = useState<Estado>("encendiendo");
  const [vez, setVez] = useState(0);
  const [mudo, setMudo] = useState(false);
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
        imagen: () => setEstado("viendo"),
        fin: (f) => { tele.current = null; setEstado((e) => (e === "apagada" ? e : f)); },
      });
      const { sonido } = propia;
      setSinSonido(sonido.state !== "running");
      sonido.onstatechange = () => setSinSonido(sonido.state === "suspended");
    })().catch(() => { if (!corte.signal.aborted) setEstado("fallo"); });
    return () => { corte.abort(); propia?.cerrar(); };
  }, [vez]);

  useEffect(() => { if (tele.current) tele.current.volumen.gain.value = mudo ? 0 : 1; }, [mudo, estado]);

  useEffect(() => {
    if (estado !== "viendo") return;
    const bajas = new Map<string, number>();
    const baja = (e: KeyboardEvent) => {
      void tele.current?.sonido.resume();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // En los botones de la página, Enter y espacio son del botón.
      if (e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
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

  // Los botones se esconden solos mientras se mira.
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
  const oculto = viendo && quieto;
  const mensaje = estado === "virtualizacion" ? t(`virtualizacion.${typeof navigator !== "undefined" && /Win/.test(navigator.platform) ? "windows" : "linux"}`)
    : estado === "memoria" || estado === "fallo" ? t(estado) : viendo ? "" : t(`pagina.${estado}`);
  const boton = estado === "apagada" ? "encender" : estado === "otra" ? "aqui" : "reintentar";
  return (
    <div ref={caja} className={`fixed inset-0 z-[200] grid place-items-center bg-black text-white ${oculto ? "cursor-none" : ""}`}>
      <canvas
        ref={lienzo} role="img" aria-label={t("pagina.pantalla")} width={1920} height={1080}
        className={`max-h-full max-w-full touch-none ${viendo ? "" : "invisible"}`}
        onPointerDown={(e) => toque("baja", e)} onPointerMove={(e) => toque("mueve", e)} onPointerUp={(e) => toque("sube", e)} onPointerCancel={(e) => toque("sube", e)}
        onWheel={(e) => { if (viendo && e.deltaY) mandar({ tipo: "rueda", pasos: e.deltaY > 0 ? -1 : 1, ...donde(e) }); }}
      />
      {!viendo && (
        <div role="status" className="absolute grid max-w-lg justify-items-center gap-5 px-6 text-center">
          <p className="text-lg">{mensaje}</p>
          {estado === "encendiendo" ? <p className="text-sm text-white/60">{t("pagina.ayuda")}</p>
            : estado !== "sinSoporte" && <button type="button" className={BOTON} onClick={otraVez}>{t(`pagina.${boton}`)}</button>}
        </div>
      )}
      {viendo && sinSonido && <p className="pointer-events-none absolute top-6 rounded-full bg-black/70 px-4 py-2 text-sm">{t("pagina.sinSonido")}</p>}
      {viendo && (
        <div role="toolbar" aria-label={t("pagina.controles")} className={`absolute bottom-6 flex max-w-full flex-wrap justify-center gap-2 rounded-3xl bg-black/70 p-2 transition-opacity ${oculto ? "pointer-events-none opacity-0" : ""}`}>
          <button type="button" className={BOTON} onClick={() => tocar("atras")}>{t("pagina.atras")}</button>
          <button type="button" className={BOTON} onClick={() => tocar("inicio")}>{t("pagina.inicio")}</button>
          <button type="button" className={BOTON} onClick={() => setMudo(!mudo)}>{t(mudo ? "pagina.sonido" : "pagina.silenciar")}</button>
          <button type="button" className={BOTON} onClick={() => void (completa ? document.exitFullscreen() : caja.current?.requestFullscreen())?.catch(() => undefined)}>{t(completa ? "pagina.salirCompleta" : "pagina.completa")}</button>
          <button type="button" className={BOTON} onClick={() => void apagar()}>{t("pagina.apagar")}</button>
        </div>
      )}
    </div>
  );
}
