"use client";
/**
 * Graba la pantalla, una ventana o una pestaña desde el navegador, con tu voz y el sonido de lo que muestras.
 * Lo graba el navegador y queda en la pestaña: no sale de esta computadora hasta que la persona elige qué hacer.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { GRABANDO, marcar } from "./avisar-afuera";
import { Aviso, pedir } from "./comun";

type Estado = "listo" | "eligiendo" | "contando" | "grabando" | "pausa" | "cerrando";
type Falla = "sinPermiso" | "sinCaptura" | "vacia";

/** Una hora: lo grabado espera en la memoria del navegador. */
const MAX_MS = 60 * 60_000;
const CUENTA = 3;
const TIPOS = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4"];

export const reloj = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** «Pantalla 2026-12-27 20.41.webm»: se distingue en la lista y sirve en los tres sistemas. */
export function nombreGrabacion(prefijo: string, tipo: string, d: Date): string {
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${prefijo} ${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}.${dos(d.getMinutes())}.${tipo.includes("mp4") ? "mp4" : "webm"}`;
}

/** Tiempo grabado sin contar las pausas. */
class Cronometro {
  private antes = 0;
  private desde: number | null = null;
  seguir() { this.desde ??= performance.now(); }
  parar() { this.antes = this.ms(); this.desde = null; }
  ms() { return this.antes + (this.desde === null ? 0 : performance.now() - this.desde); }
}

interface Sesion { grabadora: MediaRecorder; reloj: Cronometro; soltar: () => void }

/** La imagen elegida más un solo sonido con la voz y lo que suena: un video no lleva dos pistas de audio. */
async function prepararFlujo(pantalla: MediaStream, microfono: boolean): Promise<{ flujo: MediaStream; sinVoz: boolean; soltar: () => void }> {
  const voz = microfono ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch(() => null) : null;
  const fuentes = [pantalla, voz].filter((f): f is MediaStream => !!f?.getAudioTracks().length);
  const ctx = fuentes.length ? new AudioContext() : null;
  const mezcla = ctx?.createMediaStreamDestination();
  await ctx?.resume();
  for (const f of fuentes) ctx!.createMediaStreamSource(new MediaStream(f.getAudioTracks())).connect(mezcla!);
  return {
    flujo: new MediaStream([...pantalla.getVideoTracks(), ...(mezcla?.stream.getAudioTracks() ?? [])]),
    sinVoz: microfono && !voz,
    soltar: () => {
      for (const f of [pantalla, voz]) f?.getTracks().forEach((p) => p.stop());
      void ctx?.close().catch(() => {});
    },
  };
}

function useGrabador(alTerminar: (f: File) => void, prefijo: string) {
  const [estado, setEstado] = useState<Estado>("listo");
  const [ms, setMs] = useState(0);
  const [cuenta, setCuenta] = useState(CUENTA);
  const [falla, setFalla] = useState<Falla | null>(null);
  const [sinVoz, setSinVoz] = useState(false);
  const sesion = useRef<Sesion | null>(null);
  const entregar = useRef(alTerminar);
  useEffect(() => { entregar.current = alTerminar; });

  const terminar = useCallback(() => {
    const g = sesion.current?.grabadora;
    if (!g || g.state === "inactive") return;
    setEstado("cerrando");
    g.stop();
  }, []);

  // Al salir de la página no queda nada grabando.
  const viva = useRef(true);
  useEffect(() => {
    viva.current = true;
    return () => {
      viva.current = false;
      sesion.current?.soltar();
      sesion.current = null;
    };
  }, []);

  const enCurso = estado === "grabando" || estado === "pausa";
  useEffect(() => {
    if (!enCurso) return;
    const cada = setInterval(() => {
      const t = sesion.current?.reloj.ms() ?? 0;
      setMs(t);
      if (t >= MAX_MS) terminar();
    }, 250);
    const salir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", salir);
    const soltar = marcar(GRABANDO);
    return () => { clearInterval(cada); window.removeEventListener("beforeunload", salir); soltar(); };
  }, [enCurso, terminar]);

  async function empezar(o: { microfono: boolean; sonido: boolean }) {
    setFalla(null);
    setSinVoz(false);
    setMs(0);
    setEstado("eligiendo");
    let pantalla: MediaStream;
    try {
      pantalla = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } }, audio: o.sonido,
        // Sin la propia pestaña de Geeper en la lista, y con el sonido de la computadora donde se puede.
        ...{ selfBrowserSurface: "exclude", systemAudio: "include", surfaceSwitching: "include" },
      });
    } catch (e) {
      setEstado("listo");
      // Cerrar la ventana de elegir también llega como «NotAllowedError»: no es una falla que explicar a gritos.
      setFalla((e as Error).name === "NotAllowedError" ? "sinPermiso" : "sinCaptura");
      return;
    }
    const p = await prepararFlujo(pantalla, o.microfono);
    setSinVoz(p.sinVoz);
    const imagen = pantalla.getVideoTracks()[0]!;
    let cancelada = false;
    imagen.addEventListener("ended", () => { cancelada = true; });
    setEstado("contando");
    for (let n = CUENTA; n > 0 && !cancelada && viva.current; n--) {
      setCuenta(n);
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    if (cancelada || !viva.current) {
      p.soltar();
      setEstado("listo");
      return;
    }
    const tipo = TIPOS.find((t) => MediaRecorder.isTypeSupported(t));
    const g = new MediaRecorder(p.flujo, { mimeType: tipo, videoBitsPerSecond: 8_000_000 });
    const partes: Blob[] = [];
    const cronometro = new Cronometro();
    g.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    g.onstop = () => {
      p.soltar();
      sesion.current = null;
      if (!viva.current) return;
      setEstado("listo");
      if (!partes.length) return setFalla("vacia");
      const mime = (g.mimeType || "video/webm").split(";")[0]!;
      entregar.current(new File(partes, nombreGrabacion(prefijo, mime, new Date()), { type: mime }));
    };
    // El botón «Dejar de compartir» del navegador también termina.
    imagen.addEventListener("ended", terminar);
    sesion.current = { grabadora: g, reloj: cronometro, soltar: () => { if (g.state !== "inactive") g.stop(); p.soltar(); } };
    g.start(1000);
    cronometro.seguir();
    setEstado("grabando");
  }

  function pausar() {
    const s = sesion.current;
    if (!s) return;
    if (s.grabadora.state === "paused") { s.grabadora.resume(); s.reloj.seguir(); setEstado("grabando"); }
    else { s.grabadora.pause(); s.reloj.parar(); setEstado("pausa"); }
  }

  return { estado, ms, cuenta, falla, sinVoz, empezar, pausar, terminar };
}

type Soporte = "si" | "escritorio" | "no";
/** La app de escritorio no puede capturar la pantalla (SEG-07) y los navegadores de teléfono tampoco. */
function soporteDe(): Soporte {
  if (/Electron\//.test(navigator.userAgent)) return "escritorio";
  return typeof MediaRecorder !== "undefined" && "getDisplayMedia" in (navigator.mediaDevices ?? {}) ? "si" : "no";
}

function AbrirNavegador() {
  const t = useTranslations("grabar");
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const abrir = () => pedir("/api/sistema/navegador", { method: "POST" })
    .then(() => setAviso({ tipo: "ok", texto: t("yaAbri") }), (e: Error) => setAviso({ tipo: "error", texto: e.message }));
  return (
    <div className="space-y-3">
      <p className="text-sm text-tenue">{t("enEscritorio")}</p>
      <button type="button" className="boton boton-primario" onClick={() => void abrir()}>{t("abrirNavegador")}</button>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}

function Interruptor({ marcado, cambiar, titulo, texto }: { marcado: boolean; cambiar: (v: boolean) => void; titulo: string; texto: string }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={marcado} onChange={(e) => cambiar(e.target.checked)} />
      <span>{titulo}<span className="block text-xs text-tenue">{texto}</span></span>
    </label>
  );
}

/** `sinSonido`: donde el sonido de la grabación no se usa (la demo lleva su propia voz), no se pregunta por él. */
export function Grabador({ alTerminar, sinSonido = false }: { alTerminar: (f: File) => void; sinSonido?: boolean }) {
  const t = useTranslations("grabar");
  const g = useGrabador(alTerminar, t("nombreArchivo"));
  const [microfono, setMicrofono] = useState(true);
  const [sonido, setSonido] = useState(true);
  const [soporte, setSoporte] = useState<Soporte | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo el navegador sabe si puede grabar
  useEffect(() => setSoporte(soporteDe()), []);

  // El tiempo en la pestaña: mientras se graba, la persona está mirando otra ventana.
  const enCurso = g.estado === "grabando" || g.estado === "pausa";
  const segundos = enCurso ? reloj(g.ms) : null;
  useEffect(() => {
    if (segundos === null) return;
    const antes = document.title;
    document.title = `● ${segundos}`;
    return () => { document.title = antes; };
  }, [segundos]);

  if (soporte === null) return <div className="min-h-24" />;
  if (soporte === "escritorio") return <AbrirNavegador />;
  if (soporte === "no") return <p className="text-sm text-tenue">{t("sinSoporte")}</p>;

  if (enCurso || g.estado === "cerrando") return (
    <div className="space-y-3">
      <p className="flex items-center gap-3 text-2xl font-semibold tabular-nums">
        <span aria-hidden className={`size-3 rounded-full ${g.estado === "grabando" ? "bg-red-500 motion-safe:animate-pulse" : "bg-tenue"}`} />
        {reloj(g.ms)}
      </p>
      <p role="status" className="text-sm text-tenue">{t(g.estado === "pausa" ? "enPausa" : g.estado === "cerrando" ? "cerrando" : "grabando")}</p>
      {g.sinVoz && !sinSonido && <Aviso tipo="alerta">{t("sinVoz")}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={g.estado === "cerrando"} onClick={g.terminar}>{t("terminar")}</button>
        <button type="button" className="boton" disabled={g.estado === "cerrando"} onClick={g.pausar}>{g.estado === "pausa" ? t("seguir") : t("pausar")}</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {!sinSonido && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Interruptor marcado={microfono} cambiar={setMicrofono} titulo={t("conVoz")} texto={t("conVozAyuda")} />
          <Interruptor marcado={sonido} cambiar={setSonido} titulo={t("conSonido")} texto={t("conSonidoAyuda")} />
        </div>
      )}
      <button type="button" className="boton boton-primario" disabled={g.estado !== "listo"} onClick={() => void g.empezar({ microfono: microfono && !sinSonido, sonido: sonido && !sinSonido })}>
        {g.estado === "contando" ? t("empiezaEn", { n: g.cuenta }) : g.estado === "eligiendo" ? t("eligiendo") : t("empezar")}
      </button>
      {g.falla && <Aviso tipo={g.falla === "sinPermiso" ? "info" : "error"}>{t(`fallas.${g.falla}`)}</Aviso>}
    </div>
  );
}
