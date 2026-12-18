"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ruta } from "@/lib/web";
import { useTema } from "./tema";

const VISTAS = ["completo", "arquitectura", "network"] as const;
type Pestaña = typeof VISTAS[number];
export type VisorMapa = { repo: string; vista: Pestaña; diagrama?: string };

export function VisorArchify({ visor, volver }: { visor: VisorMapa; volver: () => void }) {
  const t = useTranslations("shadyMapas");
  const idioma = useLocale();
  const { visible } = useTema();
  const marco = useRef<HTMLIFrameElement>(null);
  const [vista, cambiar] = useState(visor.vista);
  const [cargado, setCargado] = useState(false);
  const [listo, setListo] = useState(false);
  const [intento, reintentar] = useState(0);
  const [demora, setDemora] = useState(false);
  const { repo, diagrama } = visor;
  const pagina = `/api/shady/mapas/${encodeURIComponent(repo)}${diagrama ? "/diagramas/" + encodeURIComponent(diagrama) : ""}/pagina`;

  useEffect(() => {
    const recibir = (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow || e.data?.tipo !== "archify:vista") return;
      if (VISTAS.includes(e.data.vista)) cambiar(e.data.vista);
      setListo(true);
    };
    window.addEventListener("message", recibir);
    return () => window.removeEventListener("message", recibir);
  }, []);

  useEffect(() => {
    if (listo) return;
    const timer = setTimeout(() => setDemora(true), cargado ? 1000 : 15000);
    return () => clearTimeout(timer);
  }, [listo, intento, cargado]);

  // El visor tiene origen opaco. Sólo recibe preferencias visuales, sin acceso al DOM de Geeper.
  useEffect(() => {
    if (!listo) return;
    const style = getComputedStyle(document.documentElement);
    const colores = Object.fromEntries(["fondo", "panel", "borde", "texto", "tenue", "acento", "enlace", "verde", "elevado", "segmento"]
      .map(k => [k, style.getPropertyValue("--color-" + k).trim()]));
    marco.current?.contentWindow?.postMessage({
      tipo: "geeper:visor", tema: visible === "claro" ? "light" : "dark", colores, vista,
    }, "*");
  }, [visible, listo, vista]);

  // Si el HTML terminó de cargar pero faltan los controles, deja usar el Atlas nativo.
  const nativo = cargado && demora && !listo;
  function recargar() {
    setCargado(false);
    setDemora(false);
    reintentar(n => n + 1);
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3" aria-label={t("titulo")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" className="pastilla-sutil" onClick={volver}>← {t("titulo")}</button>
          <h2 className="truncate text-base font-semibold">{repo}</h2>
        </div>
        {!diagrama && !nativo && <div className="segmentado" role="group" aria-label={t("titulo")}>
          {VISTAS.map(v => <button type="button" className="segmento text-sm" key={v} aria-pressed={vista === v}
            disabled={!listo} onClick={() => cambiar(v)}>{t(v === "completo" ? "verMapa" : v)}</button>)}
        </div>}
        {nativo && <button type="button" className="boton" onClick={recargar}>{t("reintentar")}</button>}
      </div>
      <div className="relative min-h-[55dvh] flex-1 overflow-hidden rounded-tarjeta bg-fondo">
        {!listo && !nativo && <div className="absolute inset-0 grid place-content-center gap-3 text-center text-sm text-tenue" role="status">
          {demora ? t("demora") : t("cargandoVisor")}
          {demora && <button type="button" className="boton" onClick={recargar}>{t("reintentar")}</button>}
        </div>}
        <iframe key={intento} title={repo + " · Archify"} ref={marco}
          className={`absolute inset-0 h-full w-full border-0 ${listo || nativo ? "" : "invisible"}`}
          sandbox="allow-scripts allow-downloads allow-modals"
          onLoad={() => {
            setCargado(true);
            marco.current?.contentWindow?.postMessage({ tipo: "geeper:iniciar" }, "*");
          }}
          src={ruta(`${pagina}?lang=${idioma}&geeper=1#${visor.vista}`)} />
      </div>
    </section>
  );
}
