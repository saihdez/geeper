"use client";
/** La barra para escribir de ShadyAI y lo que va en ella: la usan la charla, los cambios y el panel flotante. */
import { useContextoShady } from "./shady-contexto";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useTextosCharla } from "@/i18n/shady";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";
import { useMenuBarra, type AccionBarra } from "./shady-skills";
import { UMBRAL_RESUMEN } from "@/servicios/shady/compactar";
import { limpiarMejora } from "@/servicios/shady/mejorar";
import { ACEPTA_ADJUNTO, prepararAdjunto, type AdjuntoCharla } from "@/servicios/shady/charla";
import { Icono } from "./iconos-secciones";
import { componiendo } from "@/lib/teclado";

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

/** El botón del clip y, si ya hay un archivo, su nombre con una × para quitarlo. Sólo archivos de texto o código. */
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
          <Icono ruta="clip" className="size-3.5" />
          <span className="min-w-0 truncate">{adjunto.nombre}{adjunto.cortado ? t("recortado") : ""}</span>
          <button type="button" className="px-1" aria-label={t("quitar")} onClick={() => cambiar(null)}>×</button>
        </span>
      ) : redondo ? (
        <button type="button" className="boton-redondo" title={t("adjuntar")} aria-label={t("adjuntar")} onClick={() => selector.current?.click()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      ) : (
        <button type="button" className="boton px-2 py-1 text-sm" title={t("adjuntar")} aria-label={t("adjuntar")} onClick={() => selector.current?.click()}><Icono ruta="clip" className="size-4" /></button>
      )}
    </>
  );
}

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
 * modelo a la izquierda y la flecha de enviar a la derecha. `enPanel`: fija abajo del panel del asistente.
 */
export function Compositor({ contextoIA, enPanel, max, id, texto, cambiar, enviar, puedeEnviar: habilitado, ocupado, placeholder, etiqueta, izquierda, derecha, nota, voz: conversarPorVoz, mejorar, fallo, acciones, medidor, detener, enCola, local }: {
  /** Imágenes pegadas y archivos. Sin esto (pestaña «Asistente») tampoco hay menú de «/». */
  contextoIA?: ReturnType<typeof useContextoShady>;
  enPanel?: boolean; max?: number;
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
  const puedeEnviar = habilitado && !contextoIA?.bloqueado;
  const area = useRef<HTMLTextAreaElement>(null);
  const voz = useDictado({ valor: texto, cambiar, campo: area, max });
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
    // Oculta (panel cerrado u otra pestaña) mide 0: se queda con sus dos líneas.
    if (t.scrollHeight) t.style.height = `${t.scrollHeight}px`;
  }, [texto]);
  const forma = useRef<HTMLFormElement>(null);
  const tMenu = useTranslations("shady.compositor.acciones");
  const tPacks = useTranslations("shady.packs");
  // Abre un control que ya está en la barra (el menú de modelo, las cuentas…): así hace lo mismo que tocarlo.
  const pulsar = (accion: string) => forma.current?.querySelector<HTMLElement>(`[data-accion="${accion}"]`)?.click();
  const todas: AccionBarra[] = [
    { comando: "adjuntar", grupo: "contexto", titulo: tMenu("adjuntar"), detalle: tMenu("adjuntarDetalle"), hacer: () => pulsar("adjuntar") },
    ...(acciones ?? []),
    { comando: "modelo", grupo: "modelo", titulo: tMenu("modelo"), detalle: tMenu("modeloDetalle"), hacer: () => pulsar("modelo") },
    // Estas abren vistas de la página de ShadyAI: en el panel no existen.
    ...(enPanel ? [] : [
    { comando: "packs", grupo: "personalizar", titulo: tPacks("titulo"), hacer: () => window.dispatchEvent(new CustomEvent("shady:ir", { detail: { tipo: "packs" } })) },
    { comando: "plugins", grupo: "personalizar", titulo: tMenu("plugins"), detalle: tMenu("pluginsDetalle"), hacer: () => window.dispatchEvent(new CustomEvent("shady:ir", { detail: { tipo: "plugins" } })) },
    { comando: "cuentas", grupo: "configuracion", titulo: tMenu("cuentas"), detalle: tMenu("cuentasDetalle"), hacer: () => pulsar("cuentas") },
    ] satisfies AccionBarra[]),
  ];
  const skills = useMenuBarra(contextoIA ? texto : "", cambiar, todas);
  function alTeclear(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (skills.alTeclear(e)) return;
    if (e.key !== "Enter" || e.shiftKey || componiendo(e)) return;
    e.preventDefault();
    if (puedeEnviar && !ocupado) enviar();
  }

  function botonMejorar() {
    return (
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
    );
  }

  /** Lo de abajo: modo y modelo a la izquierda; dictar, hablar y detener a la derecha. */
  function pastillas() {
    return (
      <div className={`flex flex-wrap items-center px-2 pb-2 ${enPanel ? "gap-1" : "gap-1.5"}`}>
        {izquierda}
        {!(enPanel && derecha) && <span className="flex-1" />}
        {/* En el panel el modelo se achica antes que pasar a otra línea. */}
        {enPanel && derecha ? <span className="flex min-w-0 flex-1 basis-16 justify-end [&>*]:min-w-0 [&_.pastilla]:max-w-full! [&_.pastilla>.text-tenue]:min-w-0 [&_.pastilla>.text-tenue]:shrink-[99] [&_.pastilla>.text-tenue]:truncate">{derecha}</span> : derecha}
        {medidor}
        <BotonDictar {...voz.boton} forma="redondo" disabled={mejorando || ocupado} />
        {conversarPorVoz}
        {detener && (
          <button type="button" className="boton-redondo" aria-label={t("detener")} title={t("detener")} onClick={detener} disabled={ocupado}>
            <span className="h-2.5 w-2.5 rounded-sm bg-current" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={enPanel ? "px-3 pb-3 pt-2" : "sticky bottom-0 z-20 -mx-1 bg-gradient-to-t from-fondo via-fondo/90 to-transparent px-1 pb-3 pt-6"}>
      <ColaMensajes enCola={enCola} local={local} />
      <form
        ref={forma}
        className="compositor relative"
        onSubmit={(e) => { e.preventDefault(); if (puedeEnviar && !ocupado) enviar(); }}
      >
        <label className="sr-only" htmlFor={id}>{etiqueta}</label>
        {skills.menu}
        <div className="flex items-start px-2 [&>.boton-redondo]:mt-1.5 [&>.boton-redondo]:shrink-0">
          {mejorar && botonMejorar()}
          <textarea
            {...skills.atributos}
            onPaste={contextoIA?.pegar}
            ref={area}
            id={id}
            rows={2}
            maxLength={max}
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
        {contextoIA?.vista}
        {/* Al enviar (la barra queda vacía) ya no hay a qué volver. */}
        {previo !== null && texto !== "" && !mejorando && (
          <p className="px-3.5 pb-1 text-xs text-tenue">
            {t("mejorado")}{" "}
            <button type="button" className="text-enlace" onClick={() => { cambiar(previo); setPrevio(null); }}>{t("volver")}</button>
          </p>
        )}
        <AvisoDictado aviso={voz.aviso} className="px-3.5 pb-1" />
        {pastillas()}
      </form>
      {nota && <p className="mt-1.5 px-2 text-center text-[11px] text-tenue">{nota}</p>}
    </div>
  );
}

/** En el panel, angosto, los permisos van sólo con su ícono (el nombre sigue para el lector de pantalla). */
export const SOLO_ICONO = "[&_.pastilla>.truncate]:sr-only";

/** Cuántos agentes trabajan: cada cambio en curso y los ayudantes que lanzó. */
export function PastillaAgentes({ n }: { n: number }) {
  const t = useTranslations("shady.estado");
  return (
    <span className="pastilla-sutil" role="status" title={t("agentesTitulo")}>
      <span className={`size-1.5 rounded-full ${n ? "bg-emerald-400" : "bg-current opacity-40"}`} aria-hidden="true" />
      <span className="tabular-nums">{t("agentes", { n })}</span>
    </span>
  );
}
