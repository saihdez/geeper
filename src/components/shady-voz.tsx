"use client";
/**
 * Conversar por voz con ShadyAI: escucha, envía solo cuando dejas de hablar, lee la respuesta en voz alta y
 * vuelve a escuchar, hasta que pulsas «Terminar». Si le hablas encima, se calla y te escucha. Lo que dices se escribe con el mismo dictado de siempre
 * (whisper en esta computadora, sin la tarjeta) y la respuesta se lee con las voces de Geeper (Kokoro, en el procesador);
 * si no están listas, con las del sistema. Nada de pago.
 */
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { pedir } from "./comun";
import { separarPensamiento } from "@/servicios/shady/charla";
import { crearInterrupcion, crearTurno, fraseIncompleta } from "@/lib/turno-voz";
import { frasesParaLeer } from "@/lib/geepy";
import { mandoHablado } from "@/lib/geepy-mando";
import { tomarVoz, soltarVoz, vozPasada } from "./voz-relevo";
import { KOKORO } from "@/lib/voces-kokoro";

type Fase = "apagada" | "escuchando" | "escribiendo" | "pensando" | "hablando";

/** Cuánto silencio, después de hablar, cierra el turno; y el tope de un turno. */
const SILENCIO_MS = 1300;
const TOPE_MS = 45_000;
/** Cuánto se espera a que siga quien dejó una frase a medias. */
const SEGUIR_MS = 5000;
/** Un audio que no avanza en este tiempo se da por terminado. */
const QUIETO_MS = 3000;
/** El sonido del navegador parado este tiempo: se avisa en vez de seguir «escuchando» sin oír. */
const SIN_SONIDO_MS = 5000;
const CLAVE_VOZ = "geeper:geepy:voz";

/** Una frase con una voz de Geeper; null si no se pudo (la dice la voz del sistema). */
async function traerVoz(texto: string, voz: string, signal: AbortSignal): Promise<Blob | null> {
  const r = await fetch("/api/geepy/voz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto, voz }), signal }).catch(() => null);
  return r?.ok ? r.blob().catch(() => null) : null;
}

/** Lo que se lee en voz alta: sin el razonamiento ni las marcas de texto. */
export function textoParaLeer(respuesta: string): string {
  return separarPensamiento(respuesta).respuesta.replace(/[*#_`>]+/g, " ").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}

export function ConversarPorVoz({ nombre = "ShadyAI", decir, parar, recibe, disabled, alTerminar }: {
  /** Con quién se habla. */
  nombre?: string;
  /** Envía lo dicho y devuelve la respuesta (null si falló: el error ya se mostró). Con `avisar` se dice algo mientras tanto. */
  decir: (texto: string, avisar: (texto: string) => void) => Promise<string | null>;
  /** Detiene lo que se está haciendo cuando la persona dice «para». */
  parar?: () => void;
  /** Sigue la conversación que venía de otra parte (voz-relevo.ts), empezando por este pedido si no está vacío. */
  recibe?: string;
  disabled?: boolean;
  /** Al terminar la conversación por voz (por ejemplo, para abrir la conversación guardada). */
  alTerminar?: () => void;
}) {
  const t = useTranslations("shady.voz");
  const idioma = useLocale();
  const [fase, setFase] = useState<Fase>("apagada");
  const [aviso, setAviso] = useState<string | null>(null);
  const voces = KOKORO[idioma.startsWith("en") ? "en" : "es"]!;
  const [vozElegida, setVozElegida] = useState<string | null>(null);
  const voz = voces.find((v) => v.voz === vozElegida)?.voz ?? voces[0]!.voz;
  const vozRef = useRef(voz);
  const activa = useRef(false);
  const microfono = useRef<MediaStream | null>(null);
  /** Corta lo que esté pasando ahora: el turno que se graba o la respuesta que se lee. */
  const cerrarTurno = useRef<(() => void) | null>(null);
  const decirRef = useRef(decir);
  const alTerminarRef = useRef(alTerminar);
  const pararRef = useRef(parar);
  useEffect(() => { pararRef.current = parar; decirRef.current = decir; alTerminarRef.current = alTerminar; vozRef.current = voz; });

  function soltarMicrofono() {
    microfono.current?.getTracks().forEach((p) => p.stop());
    microfono.current = null;
  }

  function terminar() {
    const estaba = activa.current;
    activa.current = false;
    soltarVoz(terminar);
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
    let iba = -1;
    let desde = performance.now();
    const reloj = setInterval(() => {
      // Si el navegador pierde la salida de sonido (unos audífonos que se desconectan), su reloj se para y el micrófono da puro silencio.
      if (audio.currentTime !== iba) { iba = audio.currentTime; desde = performance.now(); }
      else if (performance.now() - desde > SIN_SONIDO_MS) { setAviso(t("sinSonido")); return terminar(); }
      analizador.getFloatTimeDomainData(muestras);
      let suma = 0;
      for (const m of muestras) suma += m * m;
      alMedir(Math.sqrt(suma / muestras.length), performance.now());
    }, 50);
    return () => { clearInterval(reloj); void audio.close().catch(() => {}); };
  }

  /** Graba un turno: termina con un silencio después de hablar (o al tope). Null si no dijo nada en `esperaMs`. */
  function escuchar(flujo: MediaStream, esperaMs = TOPE_MS, aparte?: AbortSignal): Promise<Blob | null> {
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
        if (!aparte) cerrarTurno.current = null;
        resolver(hablo && activa.current && !aparte?.aborted ? new Blob(partes, { type: grabadora.mimeType }) : null);
      };
      if (aparte) aparte.addEventListener("abort", cerrar, { once: true });
      else cerrarTurno.current = cerrar;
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
    // Sin esto, whisper escribe «Geepy» como «Happy» o «GEPI».
    f.append("glosario", `${nombre}, Geeper`);
    const { texto } = await pedir<{ texto: string }>("/api/dictado", { method: "POST", body: f });
    return texto.trim();
  }

  /** La voz del sistema, por si la de Geeper no está lista. */
  function decirConSistema(texto: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolver) => {
      if (typeof speechSynthesis === "undefined") return resolver();
      const frase = new SpeechSynthesisUtterance(texto);
      const deSistema = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(idioma.slice(0, 2)));
      if (deSistema) frase.voice = deSistema;
      frase.lang = deSistema?.lang ?? (idioma.startsWith("es") ? "es-ES" : "en-US");
      frase.onend = frase.onerror = () => resolver();
      signal.addEventListener("abort", () => { speechSynthesis.cancel(); resolver(); }, { once: true });
      speechSynthesis.cancel();
      speechSynthesis.speak(frase);
    });
  }

  function sonar(audio: Blob, signal: AbortSignal): Promise<void> {
    return new Promise((resolver) => {
      const url = URL.createObjectURL(audio);
      const sonido = new Audio(url);
      // Si se corta la salida de sonido, el navegador deja el audio quieto y no avisa: la conversación no se queda esperando.
      let iba = 0;
      const vigia = setInterval(() => { if (sonido.currentTime === iba) fin(); iba = sonido.currentTime; }, QUIETO_MS);
      const fin = () => { clearInterval(vigia); sonido.pause(); URL.revokeObjectURL(url); resolver(); };
      sonido.onended = sonido.onerror = fin;
      signal.addEventListener("abort", fin, { once: true });
      sonido.play().catch(fin);
    });
  }

  /** Lee la respuesta frase por frase: mientras suena una se prepara la que sigue. Si la persona habla encima, se calla y la escucha. */
  async function hablar(texto: string, flujo: MediaStream): Promise<void> {
    const frases = frasesParaLeer(texto);
    if (!frases.length) return;
    const control = new AbortController();
    const { signal } = control;
    cerrarTurno.current = () => control.abort();
    let dejarDeMedir: (() => void) | null = null;
    let siguiente = traerVoz(frases[0]!, vozRef.current, signal);
    for (let i = 0; i < frases.length && !signal.aborted; i++) {
      const audio = await siguiente;
      if (signal.aborted) break;
      if (i + 1 < frases.length) siguiente = traerVoz(frases[i + 1]!, vozRef.current, signal);
      if (!dejarDeMedir) {
        const interrupcion = crearInterrupcion();
        dejarDeMedir = medir(flujo, (nivel, t) => { if (interrupcion.medir(nivel, t)) control.abort(); });
      }
      await (audio ? sonar(audio, signal) : decirConSistema(frases[i]!, signal));
    }
    dejarDeMedir?.();
    cerrarTurno.current = null;
  }

  function elegirVoz(v: string) {
    setVozElegida(v);
    try { localStorage.setItem(CLAVE_VOZ, v); } catch { /* sin almacenamiento */ }
  }

  /** Mientras trabaja sigue oyendo, sólo por si la persona dice «para» o se despide. Cualquier otra cosa se ignora. */
  async function oirMando(flujo: MediaStream, signal: AbortSignal): Promise<"para" | "adios" | null> {
    while (!signal.aborted && activa.current && flujo.active) {
      const audio = await escuchar(flujo, TOPE_MS, signal);
      const mando = audio && mandoHablado(await escribir(audio).catch(() => ""));
      if (mando && !signal.aborted) return mando;
    }
    return null;
  }

  /** Un pedido hasta su respuesta. Null si falló; si la persona lo paró, lo dice. */
  async function atender(dicho: string, flujo: MediaStream): Promise<string | null> {
    const oyendo = new AbortController();
    let mando: "para" | "adios" | null = null;
    void oirMando(flujo, oyendo.signal).then((m) => { mando = m; if (m) pararRef.current?.(); });
    let aviso = Promise.resolve();
    const respuesta = await decirRef.current(dicho, (texto) => { if (activa.current) aviso = aviso.then(() => hablar(textoParaLeer(texto), flujo)); });
    oyendo.abort();
    // Llegó la respuesta: el aviso que siga sonando se corta.
    cerrarTurno.current?.();
    await aviso;
    // Con una función: TypeScript no ve que se asigna mientras se espera.
    const dijo = (() => mando)();
    if (dijo === "adios") terminar();
    return dijo === "para" ? t("parado") : respuesta;
  }

  async function empezar(primero = "") {
    setAviso(null);
    try { setVozElegida(localStorage.getItem(CLAVE_VOZ)); } catch { /* sin almacenamiento */ }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setAviso(t("sinMicrofono"));
    tomarVoz(terminar);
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
    let pedido = primero;
    while (activa.current) {
      // Micrófono desconectado o permiso quitado a mitad de la conversación.
      if (!flujo.active) {
        setAviso(t("permiso"));
        return terminar();
      }
      const dicho = pedido || (await oirPedido(flujo));
      pedido = "";
      if (!activa.current) break;
      if (dicho.length < 2) continue;
      const mando = mandoHablado(dicho);
      if (mando === "adios") return terminar();
      if (mando) pararRef.current?.();
      setFase("pensando");
      const respuesta = mando ? t("parado") : await atender(dicho, flujo);
      if (!activa.current) break;
      if (respuesta === null) return terminar();
      setFase("hablando");
      await hablar(textoParaLeer(respuesta), flujo);
    }
  }

  // Se pidió hablando en otra parte de Geeper: la conversación sigue aquí en cuanto se pueda.
  const empezarRef = useRef(empezar);
  useEffect(() => { empezarRef.current = empezar; });
  useEffect(() => {
    if (recibe === undefined || disabled) return;
    // Un instante después: React puede montar, quitar y volver a montar, y la conversación se entrega una sola vez.
    const reloj = setTimeout(() => { if (vozPasada()) void empezarRef.current(recibe); }, 50);
    return () => clearTimeout(reloj);
  }, [recibe, disabled]);

  const etiqueta = fase === "apagada" ? t("empezar", { nombre }) : t(fase);
  return (
    <>
      {fase === "apagada" ? (
        <button type="button" className="boton-redondo" data-geepy disabled={disabled} aria-label={etiqueta} title={etiqueta} onClick={() => void empezar()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M2.5 7v2M5 5v6M8 3v10M11 5v6M13.5 7v2" /></svg>
        </button>
      ) : (
        <button type="button" className="pastilla-sutil bg-boton !text-white" aria-label={`${etiqueta}. ${t("terminar")}`} title={t("terminar")} onClick={terminar}>
          <span className="size-1.5 rounded-full bg-white motion-safe:animate-pulse" aria-hidden="true" />
          {etiqueta}
          <span className="opacity-80">· {t("terminar")}</span>
        </button>
      )}
      {fase !== "apagada" && (
        <select className="pastilla" aria-label={t("voz")} title={t("voz")} value={voz} onChange={(e) => elegirVoz(e.target.value)}>
          {voces.map((v) => <option key={v.voz} value={v.voz}>{v.nombre}</option>)}
        </select>
      )}
      <span className="sr-only" role="status">{fase === "apagada" ? "" : etiqueta}</span>
      {aviso && <span className="basis-full px-1.5 text-xs text-amber-300">{aviso}</span>}
    </>
  );
}
