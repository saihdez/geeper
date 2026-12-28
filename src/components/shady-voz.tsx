"use client";
/**
 * Conversar por voz con ShadyAI: escucha, envía solo cuando dejas de hablar, lee la respuesta en voz alta y
 * vuelve a escuchar, hasta que pulsas «Terminar». Si le hablas encima, se calla y te escucha. Lo que dices se escribe con el mismo dictado de siempre
 * (whisper en esta computadora, sin la tarjeta) y la respuesta se lee con las voces del sistema: nada de pago.
 */
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { pedir } from "./comun";
import { separarPensamiento } from "@/servicios/shady/charla";
import { crearInterrupcion, crearTurno, fraseIncompleta } from "@/lib/turno-voz";

type Fase = "apagada" | "escuchando" | "escribiendo" | "pensando" | "hablando";

/** Cuánto silencio, después de hablar, cierra el turno; y el tope de un turno. */
const SILENCIO_MS = 1300;
const TOPE_MS = 45_000;
/** Cuánto se espera a que siga quien dejó una frase a medias. */
const SEGUIR_MS = 5000;

/** Lo que se lee en voz alta: sin el razonamiento ni las marcas de texto. */
export function textoParaLeer(respuesta: string): string {
  return separarPensamiento(respuesta).respuesta.replace(/[*#_`>]+/g, " ").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}

export function ConversarPorVoz({ decir, disabled, alTerminar }: {
  /** Envía lo dicho y devuelve la respuesta (null si falló: el error ya se mostró). */
  decir: (texto: string) => Promise<string | null>;
  disabled?: boolean;
  /** Al terminar la conversación por voz (por ejemplo, para abrir la conversación guardada). */
  alTerminar?: () => void;
}) {
  const t = useTranslations("shady.voz");
  const idioma = useLocale();
  const [fase, setFase] = useState<Fase>("apagada");
  const [aviso, setAviso] = useState<string | null>(null);
  const activa = useRef(false);
  const microfono = useRef<MediaStream | null>(null);
  /** Corta lo que esté pasando ahora: el turno que se graba o la respuesta que se lee. */
  const cerrarTurno = useRef<(() => void) | null>(null);
  const decirRef = useRef(decir);
  const alTerminarRef = useRef(alTerminar);
  useEffect(() => { decirRef.current = decir; alTerminarRef.current = alTerminar; });

  function soltarMicrofono() {
    microfono.current?.getTracks().forEach((p) => p.stop());
    microfono.current = null;
  }

  function terminar() {
    const estaba = activa.current;
    activa.current = false;
    cerrarTurno.current?.();
    cerrarTurno.current = null;
    soltarMicrofono();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setFase("apagada");
    if (estaba) alTerminarRef.current?.();
  }
  // Al salir de la página se suelta el micrófono y se calla (sin abrir nada).
  useEffect(() => () => {
    activa.current = false;
    cerrarTurno.current?.();
    microfono.current?.getTracks().forEach((p) => p.stop());
    microfono.current = null;
  }, []);

  /** Mide el volumen cada 50 ms hasta que se llame a lo que devuelve. */
  function medir(flujo: MediaStream, alMedir: (nivel: number, t: number) => void): () => void {
    const audio = new AudioContext();
    const analizador = audio.createAnalyser();
    analizador.fftSize = 1024;
    audio.createMediaStreamSource(flujo).connect(analizador);
    const muestras = new Float32Array(analizador.fftSize);
    const reloj = setInterval(() => {
      analizador.getFloatTimeDomainData(muestras);
      let suma = 0;
      for (const m of muestras) suma += m * m;
      alMedir(Math.sqrt(suma / muestras.length), performance.now());
    }, 50);
    return () => { clearInterval(reloj); void audio.close().catch(() => {}); };
  }

  /** Graba un turno: termina con un silencio después de hablar (o al tope). Null si no dijo nada en `esperaMs`. */
  function escuchar(flujo: MediaStream, esperaMs = TOPE_MS): Promise<Blob | null> {
    return new Promise((resolver) => {
      const tipo = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((x) => MediaRecorder.isTypeSupported(x));
      const grabadora = new MediaRecorder(flujo, tipo ? { mimeType: tipo } : undefined);
      const partes: Blob[] = [];
      const turno = crearTurno({ silencioMs: SILENCIO_MS });
      const inicio = performance.now();
      let hablo = false;
      const cerrar = () => { if (grabadora.state !== "inactive") grabadora.stop(); };
      const dejarDeMedir = medir(flujo, (nivel, t) => {
        const oido = turno.medir(nivel, t);
        hablo = oido.hablo;
        if (oido.termino || t - inicio > (hablo ? TOPE_MS : esperaMs)) cerrar();
      });
      grabadora.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
      grabadora.onstop = () => {
        dejarDeMedir();
        cerrarTurno.current = null;
        resolver(hablo && activa.current ? new Blob(partes, { type: grabadora.mimeType }) : null);
      };
      cerrarTurno.current = cerrar;
      grabadora.start(250);
    });
  }

  /** Lo que dijo; si dejó la frase a medias, espera un poco a que la termine. */
  async function oirPedido(flujo: MediaStream): Promise<string> {
    let dicho = "";
    do {
      setFase("escuchando");
      const audio = await escuchar(flujo, dicho ? SEGUIR_MS : TOPE_MS);
      if (!audio || !activa.current) break;
      setFase("escribiendo");
      try {
        dicho = `${dicho} ${await escribir(audio)}`.trim();
        setAviso(null);
      } catch (e) {
        setAviso(e instanceof Error ? e.message : String(e));
        break;
      }
    } while (activa.current && fraseIncompleta(dicho));
    return dicho;
  }

  async function escribir(audio: Blob): Promise<string> {
    const f = new FormData();
    f.append("audio", audio, audio.type.includes("ogg") ? "voz.ogg" : audio.type.includes("mp4") ? "voz.m4a" : "voz.webm");
    f.append("idioma", idioma.slice(0, 2));
    const { texto } = await pedir<{ texto: string }>("/api/dictado", { method: "POST", body: f });
    return texto.trim();
  }

  /** Lee la respuesta. Si la persona habla encima, se calla y la escucha. */
  function hablar(texto: string, flujo: MediaStream): Promise<void> {
    return new Promise((resolver) => {
      if (typeof speechSynthesis === "undefined" || !texto) return resolver();
      const frase = new SpeechSynthesisUtterance(texto);
      const voz = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(idioma.slice(0, 2)));
      if (voz) frase.voice = voz;
      frase.lang = voz?.lang ?? (idioma.startsWith("es") ? "es-ES" : "en-US");
      let dejarDeMedir = () => {};
      const fin = () => { dejarDeMedir(); cerrarTurno.current = null; resolver(); };
      const callar = () => { speechSynthesis.cancel(); fin(); };
      frase.onstart = () => {
        const interrupcion = crearInterrupcion();
        dejarDeMedir = medir(flujo, (nivel, t) => { if (interrupcion.medir(nivel, t)) callar(); });
      };
      frase.onend = fin;
      frase.onerror = fin;
      cerrarTurno.current = callar;
      speechSynthesis.cancel();
      speechSynthesis.speak(frase);
    });
  }

  async function empezar() {
    setAviso(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setAviso(t("sinMicrofono"));
    activa.current = true;
    let flujo: MediaStream;
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      setAviso(t("permiso"));
      return terminar();
    }
    microfono.current = flujo;
    if (!activa.current) return soltarMicrofono();
    while (activa.current) {
      // Micrófono desconectado o permiso quitado a mitad de la conversación.
      if (!flujo.active) {
        setAviso(t("permiso"));
        return terminar();
      }
      const dicho = await oirPedido(flujo);
      if (!activa.current) break;
      if (dicho.length < 2) continue;
      setFase("pensando");
      const respuesta = await decirRef.current(dicho);
      if (!activa.current) break;
      if (respuesta === null) return terminar();
      setFase("hablando");
      await hablar(textoParaLeer(respuesta), flujo);
    }
  }

  const etiqueta = fase === "apagada" ? t("empezar") : t(fase);
  return (
    <>
      {fase === "apagada" ? (
        <button type="button" className="boton-redondo" disabled={disabled} aria-label={t("empezar")} title={t("empezar")} onClick={() => void empezar()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M2.5 7v2M5 5v6M8 3v10M11 5v6M13.5 7v2" /></svg>
        </button>
      ) : (
        <button type="button" className="pastilla-sutil bg-[var(--color-acento)] !text-white" aria-label={`${etiqueta}. ${t("terminar")}`} title={t("terminar")} onClick={terminar}>
          <span className="size-1.5 rounded-full bg-white motion-safe:animate-pulse" aria-hidden="true" />
          {etiqueta}
          <span className="opacity-80">· {t("terminar")}</span>
        </button>
      )}
      <span className="sr-only" role="status">{fase === "apagada" ? "" : etiqueta}</span>
      {aviso && <span className="basis-full px-1.5 text-xs text-amber-300">{aviso}</span>}
    </>
  );
}
