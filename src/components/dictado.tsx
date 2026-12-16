"use client";

/**
 * Dictado por voz, el mismo en todos los chats de Geeper. Se toca el micrófono, se habla y se corta solo
 * cuando la persona deja de hablar (o al tocarlo otra vez; Esc cancela). La voz se pasa a texto en esta
 * computadora (whisper en el procesador) y el texto se suma al campo para revisarlo: nada se envía solo.
 *
 * Uso estándar:
 *   const voz = useDictado({ valor: texto, cambiar: setTexto, campo: ref });
 *   <BotonDictar {...voz.boton} disabled={ocupado} />   // junto al botón de enviar
 *   <AvisoDictado aviso={voz.aviso} />                  // debajo del campo
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { pedir } from "./comun";

type Estado = "listo" | "pidiendo" | "escuchando" | "escribiendo";

const MAX_SEGUNDOS = 120;
/** Silencio tras haber hablado que da el dictado por terminado. */
const SILENCIO_MS = 2200;
/** Nivel (RMS 0..1) a partir del cual se considera voz. */
const UMBRAL_VOZ = 0.02;

/** Suma lo dictado a lo que ya estaba escrito, sin pasarse del largo del campo. */
export function sumarDictado(actual: string, dicho: string, max?: number): string {
  const t = actual.trim() ? `${actual.trimEnd()} ${dicho}` : dicho;
  return max ? t.slice(0, max) : t;
}

const LISTO = "Listo: revisa el texto antes de enviarlo.";

/** Lo que cada chat necesita para dictar: el botón y el aviso, con la misma conducta en todos. */
export function useDictado(o: { valor: string; cambiar: (v: string) => void; campo?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>; max?: number }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const ultimo = useRef(o);
  useEffect(() => {
    ultimo.current = o;
  });
  const onTexto = useCallback((dicho: string) => {
    const { valor, cambiar, campo, max } = ultimo.current;
    cambiar(sumarDictado(valor, dicho, max));
    requestAnimationFrame(() => {
      const c = campo?.current;
      if (!c) return;
      c.focus();
      c.setSelectionRange(c.value.length, c.value.length);
    });
  }, []);
  // Al enviar (el campo queda vacío) el «revisa el texto» ya no hace falta.
  const visible = aviso === LISTO && !o.valor.trim() ? null : aviso;
  return { aviso: visible, boton: { onTexto, onAviso: setAviso } };
}

export function AvisoDictado({ aviso, className = "" }: { aviso: string | null; className?: string }) {
  if (!aviso) return null;
  return <p role="status" className={`text-xs text-tenue ${className}`}>{aviso}</p>;
}

interface Props {
  onTexto: (texto: string) => void;
  /** Lo que se le cuenta a la persona mientras dicta (o un error); null para volver al texto normal. */
  onAviso: (aviso: string | null) => void;
  disabled?: boolean;
  /** Nombres propios que ayudan a escribirlos bien (p. ej. el nombre del negocio). */
  glosario?: string;
  idioma?: string;
  /** «redondo» para las barras con botones redondos (ShadyAI); si no, el botón normal de Geeper. */
  forma?: "normal" | "redondo";
}

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function BotonDictar({ onTexto, onAviso, disabled, glosario, idioma = "es", forma = "normal" }: Props) {
  const [estado, setEstado] = useState<Estado>("listo");
  const grabadora = useRef<MediaRecorder | null>(null);
  const cancelado = useRef(false);
  const anillo = useRef<HTMLSpanElement>(null);
  const limpiar = useRef<() => void>(() => {});
  const corte = useRef<AbortController | null>(null);
  const avisar = useRef(onAviso);
  const entregar = useRef(onTexto);
  useEffect(() => {
    avisar.current = onAviso;
    entregar.current = onTexto;
  });

  useEffect(() => () => {
    cancelado.current = true;
    limpiar.current();
    corte.current?.abort();
  }, []);

  useEffect(() => {
    if (estado !== "escuchando") return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelado.current = true;
        grabadora.current?.stop();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [estado]);

  async function escribir(blob: Blob) {
    setEstado("escribiendo");
    avisar.current("Escribiendo lo que dijiste…");
    const f = new FormData();
    f.append("audio", blob, blob.type.includes("ogg") ? "voz.ogg" : blob.type.includes("mp4") ? "voz.m4a" : "voz.webm");
    f.append("idioma", idioma);
    if (glosario) f.append("glosario", glosario.slice(0, 300));
    corte.current = new AbortController();
    try {
      const { texto } = await pedir<{ texto: string }>("/api/dictado", { method: "POST", body: f, signal: corte.current.signal });
      entregar.current(texto);
      avisar.current(LISTO);
    } catch (e) {
      if ((e as Error).name !== "AbortError") avisar.current((e as Error).message);
    } finally {
      corte.current = null;
      setEstado("listo");
    }
  }

  async function empezar() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onAviso("Este navegador no deja usar el micrófono. Escribe tu pedido.");
      return;
    }
    setEstado("pidiendo");
    onAviso("Permite el micrófono si te lo pregunta…");
    let flujo: MediaStream;
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      setEstado("listo");
      const nombre = (e as Error).name;
      onAviso(
        nombre === "NotFoundError"
          ? "No encontré un micrófono. Conecta uno o escribe tu pedido."
          : nombre === "NotReadableError"
            ? "Otro programa está usando el micrófono. Ciérralo y vuelve a intentarlo."
            : "No tengo permiso para usar el micrófono. Permítelo en el candado junto a la dirección de la página.",
      );
      return;
    }
    cancelado.current = false;
    const trozos: Blob[] = [];
    const tipo = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const g = new MediaRecorder(flujo, tipo ? { mimeType: tipo } : undefined);
    grabadora.current = g;

    // Nivel de la voz: mueve el anillo del botón y detecta cuándo se dejó de hablar.
    const ctx = new AudioContext();
    const fuente = ctx.createMediaStreamSource(flujo);
    const analizador = ctx.createAnalyser();
    analizador.fftSize = 1024;
    fuente.connect(analizador);
    const muestras = new Float32Array(analizador.fftSize);
    const inicio = performance.now();
    let ultimaVoz = 0;
    let hablo = false;
    let segundo = -1;
    let cuadro = 0;
    const mirar = () => {
      analizador.getFloatTimeDomainData(muestras);
      let suma = 0;
      for (const v of muestras) suma += v * v;
      const nivel = Math.sqrt(suma / muestras.length);
      const ahora = performance.now();
      if (nivel > UMBRAL_VOZ) {
        hablo = true;
        ultimaVoz = ahora;
      }
      if (anillo.current) anillo.current.style.transform = `scale(${1 + Math.min(nivel * 8, 0.6)})`;
      const s = Math.floor((ahora - inicio) / 1000);
      if (s !== segundo) {
        segundo = s;
        avisar.current(`Escuchando… ${reloj(s)} · ${hablo ? "se corta solo cuando dejes de hablar" : "habla ahora"} (Esc para cancelar)`);
      }
      if ((hablo && ahora - ultimaVoz > SILENCIO_MS) || s >= MAX_SEGUNDOS) {
        if (g.state === "recording") g.stop();
        return;
      }
      cuadro = requestAnimationFrame(mirar);
    };

    limpiar.current = () => {
      cancelAnimationFrame(cuadro);
      flujo.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
      if (g.state === "recording") g.stop();
      grabadora.current = null;
    };
    g.ondataavailable = (e) => {
      if (e.data.size) trozos.push(e.data);
    };
    g.onstop = () => {
      limpiar.current();
      limpiar.current = () => {};
      if (anillo.current) anillo.current.style.transform = "";
      if (cancelado.current) {
        setEstado("listo");
        avisar.current(null);
        return;
      }
      if (!hablo) {
        setEstado("listo");
        avisar.current("No te escuché. Revisa que el micrófono esté conectado y vuelve a intentarlo.");
        return;
      }
      void escribir(new Blob(trozos, { type: g.mimeType || "audio/webm" }));
    };
    g.start();
    setEstado("escuchando");
    cuadro = requestAnimationFrame(mirar);
  }

  const escuchando = estado === "escuchando";
  const etiqueta = escuchando ? "Terminar de dictar" : estado === "escribiendo" ? "Escribiendo lo que dijiste" : "Dictar con tu voz";

  return (
    <button
      type="button"
      className={`${forma === "redondo" ? "boton-redondo" : "boton h-10 w-10 shrink-0 p-0!"} relative ${escuchando ? "text-red-400" : ""}`}
      aria-label={etiqueta}
      aria-pressed={escuchando}
      title={escuchando ? "Toca para terminar (Esc cancela)" : "Dictar con tu voz"}
      disabled={(disabled && !escuchando) || estado === "pidiendo" || estado === "escribiendo"}
      onClick={() => (escuchando ? grabadora.current?.stop() : void empezar())}
    >
      {escuchando && <span ref={anillo} aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] bg-red-500/20 transition-transform duration-75" />}
      {estado === "escribiendo" ? (
        <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-tenue border-t-transparent motion-reduce:animate-none" />
      ) : escuchando ? (
        <span aria-hidden className="relative h-3 w-3 rounded-sm bg-red-400" />
      ) : (
        <svg aria-hidden viewBox="0 0 24 24" className={forma === "redondo" ? "h-4 w-4" : "h-5 w-5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      )}
    </button>
  );
}
