"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Aviso, AvisoTarjeta, LineaFalta, faltanConGuardar, pedir, useGuardeAntes } from "./comun";
import type { VozDisenada } from "./disenar-voz";

interface Avance { estado: string; etapa: string; error: string | null; voz: VozDisenada | null }

/**
 * «Usar mi voz»: se graba con el micrófono o se sube un audio o video donde se oiga la voz. Geeper aprende
 * la voz (6–20 s bastan) y queda en la biblioteca para el video o el avatar que se quiera.
 */
export function ClonarVoz({ nombreSugerido = "", idioma = "es", alGuardar, alCancelar }: {
  nombreSugerido?: string;
  idioma?: string;
  alGuardar: (v: VozDisenada) => void;
  alCancelar: () => void;
}) {
  const t = useTranslations("voces.clonarVoz");
  const [nombre, setNombre] = useState(nombreSugerido || t("miVoz"));
  const [archivoSubido, setArchivoSubido] = useState<File | null>(null);
  const [grabado, setGrabado] = useState<{ blob: Blob; url: string } | null>(null);
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [consiento, setConsiento] = useState(false);
  const [trabajo, setTrabajo] = useState<string | null>(null);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grabadora = useRef<MediaRecorder | null>(null);
  const guarde = useGuardeAntes();
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (reloj.current) clearInterval(reloj.current); grabadora.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => () => { if (grabado) URL.revokeObjectURL(grabado.url); }, [grabado]);

  useEffect(() => {
    if (!trabajo) return;
    let vivo = true;
    const tick = async () => {
      try {
        const d = await pedir<Avance>(`/api/voces/clonar?trabajo=${trabajo}`);
        if (!vivo) return;
        setAvance(d);
        if (d.estado === "hecho" && d.voz) alGuardar(d.voz);
        else if (d.estado === "pendiente" || d.estado === "corriendo") setTimeout(() => void tick(), 3000);
      } catch (e) {
        if (vivo) setError((e as Error).message);
      }
    };
    void tick();
    return () => { vivo = false; };
  }, [trabajo, alGuardar]);

  async function empezar() {
    setError(null);
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const trozos: Blob[] = [];
      const g = new MediaRecorder(flujo);
      g.ondataavailable = (e) => { if (e.data.size) trozos.push(e.data); };
      g.onstop = () => {
        flujo.getTracks().forEach((t) => t.stop());
        const blob = new Blob(trozos, { type: g.mimeType || "audio/webm" });
        setGrabado({ blob, url: URL.createObjectURL(blob) });
        setArchivoSubido(null);
      };
      grabadora.current = g;
      g.start();
      setGrabado(null);
      setSegundos(0);
      setGrabando(true);
      reloj.current = setInterval(() => setSegundos((s) => s + 1), 1000);
    } catch {
      setError(t("sinMicrofono"));
    }
  }

  function parar() {
    if (reloj.current) clearInterval(reloj.current);
    grabadora.current?.stop();
    setGrabando(false);
  }

  async function enviar() {
    setError(null);
    const f = new FormData();
    if (grabado) f.set("audio", new File([grabado.blob], `grabacion.${grabado.blob.type.includes("mp4") ? "mp4" : "webm"}`, { type: grabado.blob.type }));
    else if (archivoSubido) f.set("audio", archivoSubido);
    f.set("nombre", nombre.trim());
    f.set("idioma", idioma);
    f.set("consiento", consiento ? "si" : "no");
    try {
      const r = await fetch("/api/voces/clonar", { method: "POST", body: f });
      const j = (await r.json()) as { trabajo?: string; error?: string };
      if (!r.ok || !j.trabajo) throw new Error(j.error ?? t("noSePudoEmpezar"));
      setTrabajo(j.trabajo);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const hayAudio = Boolean(grabado || archivoSubido);
  const trabajando = Boolean(trabajo) && avance?.estado !== "fallido";
  const faltan = faltanConGuardar(guarde, [!nombre.trim() && t("faltaNombre"), !hayAudio && t("faltaAudio"), !consiento && t("faltaConsentimiento")].filter((x): x is string => Boolean(x)));

  function entradaAudio() {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {!grabando ? (
          <button type="button" className="boton" disabled={trabajando} onClick={() => void empezar()}>{grabado ? t("grabarOtraVez") : t("grabarConMicrofono")}</button>
        ) : (
          <button type="button" className="boton boton-primario" onClick={parar}>{t("terminar", { segundos })}</button>
        )}
        <span className="text-xs text-tenue">{t("o")}</span>
        <label className="boton cursor-pointer">
          {t("subirAudio")}
          <input type="file" className="sr-only" accept="audio/*,video/*" disabled={trabajando || grabando}
            onChange={(e) => { setArchivoSubido(e.target.files?.[0] ?? null); setGrabado(null); }} />
        </label>
        {archivoSubido && <span className="text-xs">{archivoSubido.name}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-borde p-3">
      <p className="text-sm">{t("intro")}</p>
      <p className="text-xs text-tenue">{t("guion")}</p>
      <label className="etiqueta" htmlFor="nombre-voz-propia">{t("nombreDeLaVoz")}</label>
      <input id="nombre-voz-propia" className="campo" maxLength={60} value={nombre} disabled={trabajando} onChange={(e) => setNombre(e.target.value)} />

      {entradaAudio()}
      {grabado && <audio controls src={grabado.url} className="h-8 w-full" aria-label={t("tuGrabacion")} />}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={consiento} disabled={trabajando} onChange={(e) => setConsiento(e.target.checked)} />
        <span>{t("consentimiento")}</span>
      </label>

      <AvisoTarjeta g={guarde}>{t("avisoTarjeta")}</AvisoTarjeta>
      {trabajando && <p className="text-sm" role="status">{avance?.estado === "corriendo" ? avance.etapa || t("aprendiendo") : t("enLaFila")}</p>}
      {avance?.estado === "fallido" && <Aviso tipo="error">{t("noSePudoAprender", { error: avance.error ?? "" })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex gap-2">
        <button type="button" className="boton boton-primario" disabled={faltan.length > 0 || trabajando} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void enviar()}>{t("aprenderMiVoz")}</button>
        <button type="button" className="boton" onClick={alCancelar}>{t("cancelar")}</button>
      </div>
      {!trabajando && <LineaFalta id={guarde.idFalta} faltan={faltan} />}
    </div>
  );
}
