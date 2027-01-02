"use client";
/**
 * «Lo que pregunta la gente»: se elige un tema y salen las búsquedas, las dudas y los videos que más se están viendo,
 * cada cosa con su enlace y con un botón para hacer el video que la contesta. Los temas seguidos se miran solos cada semana.
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { TEMAS_DE, type Conversacion as Datos } from "@/lib/conversacion";
import { negocioActivo } from "@/lib/negocios";
import { Campo } from "./anuncios/ui";
import { Aviso, Cargando, haceCuanto, numero, pedir, postJson, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { GuardarIdea } from "./mis-ideas";
import { SelectorModelo } from "./selector-modelo";
import { useNegocios } from "./use-negocios";
import { UsarDatos } from "./usar-datos";
import { usePaginado } from "./ventanas";

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const crearVideo = (tema: string) => `/nuevo?tema=${encodeURIComponent(tema)}`;
const PARTES = ["buscan", "preguntan", "videos", "ideas"] as const;
type Parte = (typeof PARTES)[number];

function Acciones({ texto, crear }: { texto: string; crear: string }) {
  return (
    <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-3">
      <GuardarIdea texto={texto} origen="temas" />
      <Link href={crearVideo(texto)} className="boton">{crear}</Link>
    </div>
  );
}

function Ideas({ c, recargar }: { c: Datos; recargar: () => Promise<unknown> }) {
  const t = useTranslations("conversacion");
  const [usar, setUsar] = useState(true);
  const [pensando, setPensando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  async function idear() {
    setPensando(true);
    setFallo(null);
    try {
      await postJson(`/api/conversacion/${c.id}`, { usarDatos: usar });
      await recargar();
    } catch (e) {
      setFallo(mensajeDe(e));
    }
    setPensando(false);
  }
  return (
    <div className="space-y-3 p-4">
      <p className="text-sm text-tenue">{t("ideasTexto")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`boton ${c.ideas ? "" : "boton-primario"}`} disabled={pensando} onClick={() => void idear()}>{pensando ? t("pensando") : c.ideas ? t("otras") : t("dameIdeas")}</button>
        <SelectorModelo tarea="ideas-tema" />
        <UsarDatos para="temas" usar={usar} alCambiar={setUsar} />
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {!!c.ideas?.length && (
        <ul className="divide-y divide-borde">
          {c.ideas.map((i) => (
            <li key={i.titulo} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="break-words font-medium">{i.titulo}</p>
                <p className="break-words"><span className="text-tenue">{t("empieza")}</span> {i.gancho}</p>
                <p className="break-words text-xs text-tenue">{t("contesta", { texto: i.responde })}</p>
              </div>
              <Acciones texto={`${i.titulo}. ${i.gancho}`} crear={t("crear")} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ResultadoConversacion({ c, recargar }: { c: Datos; recargar: () => Promise<unknown> }) {
  const t = useTranslations("conversacion");
  const [parte, setParte] = useState<Parte>("buscan");
  const idioma = useLocale();
  /** Sólo mes y año: YouTube da la fecha de un comentario aproximada. */
  const mes = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString(idioma, { month: "short", year: "numeric" });
  const buscan = usePaginado(c.buscan, [5, 4], c.id);
  const preguntan = usePaginado(c.preguntan, [5, 3], c.id);
  const videos = usePaginado(c.videos, [6, 3], c.id);
  const cuantos = { buscan: c.buscan.length, preguntan: c.preguntan.length, videos: c.videos.length, ideas: c.ideas?.length ?? 0 };
  const vacio = (p: Exclude<Parte, "ideas">) => <p className="p-4 text-sm text-tenue">{t(c.sinRespuesta.includes(p === "buscan" ? "buscador" : "youtube") ? "noRespondio" : `vacio.${p}`)}</p>;
  const filas = "divide-y divide-borde";
  const fila = "flex items-center justify-between gap-3 px-4 py-2 text-sm";
  return (
    <section className="space-y-3">
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
        <div className="segmentado w-max" role="group" aria-label={t("partes.etiqueta")}>
          {PARTES.map((p) => <button key={p} type="button" className="segmento" aria-pressed={parte === p} onClick={() => setParte(p)}>{t(`partes.${p}`)} {cuantos[p] > 0 && <span className="tabular-nums text-tenue">{cuantos[p]}</span>}</button>)}
        </div>
      </div>
      {c.sinRespuesta.length > 0 && <Aviso tipo="info">{t(`sin.${c.sinRespuesta[0]!}`)}</Aviso>}
      <div className="tarjeta">
        {parte === "buscan" && (c.buscan.length ? (
          <ul className={filas}>
            {buscan.pagina.map((b) => (
              <li key={b.texto} className={fila}>
                <p className="min-w-0 break-words">{b.texto} {b.nueva && <span className="ml-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-verde">{t("nueva")}</span>}</p>
                <Acciones texto={b.texto} crear={t("crear")} />
              </li>
            ))}
          </ul>
        ) : vacio("buscan"))}
        {parte === "preguntan" && (c.preguntan.length ? (
          <ul className={filas}>
            {preguntan.pagina.map((p) => (
              <li key={p.url + p.texto} className={fila}>
                <div className="min-w-0 space-y-1">
                  <p className="break-words">{p.texto}</p>
                  <p className="break-words text-xs text-tenue">{p.gustas > 0 && `${t("gustas", { n: p.gustas })} · `}{mes(p.fecha)} · <a className="underline" href={p.url} target="_blank" rel="noreferrer">{t("verComentario")}</a></p>
                </div>
                <Acciones texto={p.texto} crear={t("contestar")} />
              </li>
            ))}
          </ul>
        ) : vacio("preguntan"))}
        {parte === "videos" && (c.videos.length ? (
          <ul className={filas}>
            {videos.pagina.map((v) => (
              <li key={v.url} className={fila}>
                <div className="min-w-0 space-y-1">
                  <a className="break-words font-medium" href={v.url} target="_blank" rel="noreferrer">{v.titulo}</a>
                  <p className="break-words text-xs text-tenue">{t("porDia", { n: numero(v.porDia) })} · {t("vistas", { n: numero(v.vistas) })} · {mes(v.fecha)} · {v.canal}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : vacio("videos"))}
        {parte === "ideas" && <Ideas key={c.id} c={c} recargar={recargar} />}
      </div>
      {parte === "buscan" && buscan.botones}
      {parte === "preguntan" && preguntan.botones}
      {parte === "videos" && videos.botones}
    </section>
  );
}

export function Conversacion() {
  const t = useTranslations("conversacion");
  const idioma = useLocale() === "en" ? "en" : "es";
  const { lista } = useNegocios();
  const negocio = lista ? negocioActivo(lista) : null;
  const { datos, error, recargar } = useSondeo<{ temas: Datos[] }>("/api/conversacion", 60_000);
  const { visibles, barra, vacio } = useDeNegocio(datos?.temas);
  const [tema, setTema] = useState(useSearchParams().get("tema")?.slice(0, 60) ?? "");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [mirando, setMirando] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const actual = visibles?.find((c) => c.id === abierto) ?? visibles?.[0];
  const corto = tema.trim().length < 3;

  async function mirar(cual: string, en: string = idioma) {
    setTema(cual);
    setMirando(cual);
    setFallo(null);
    try {
      const c = await postJson<Datos>("/api/conversacion", { tema: cual, idioma: en });
      await recargar();
      setAbierto(c.id);
    } catch (e) {
      setFallo(mensajeDe(e));
    }
    setMirando(null);
  }
  async function cambiar(id: string, init: RequestInit) {
    try {
      await pedir(`/api/conversacion/${id}`, init);
      await recargar();
    } catch (e) {
      setFallo(mensajeDe(e));
    }
  }

  return (
    <div className="space-y-4">
      <form className="tarjeta space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (!corto && !mirando) void mirar(tema.trim()); }}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <Campo etiqueta={t("tema")}><input className="campo" maxLength={60} placeholder={t("ejemplo")} value={tema} onChange={(e) => setTema(e.target.value)} /></Campo>
          <button type="submit" className="boton boton-primario" disabled={corto || !!mirando}>{mirando ? t("mirando") : t("mirar")}</button>
        </div>
        {idioma === "es" && !tema && visibles?.length === 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-tenue">{t("prueba")}</span>
            {TEMAS_DE[negocio?.preset ?? "generico"].map((x) => <button key={x} type="button" className="boton" disabled={!!mirando} onClick={() => void mirar(x)}>{x}</button>)}
          </div>
        )}
        <p className="text-xs text-tenue" role="status">{mirando ? t("tarda", { tema: mirando }) : t("deDonde")}</p>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      </form>

      {barra}
      {!visibles && (error ? <Aviso tipo="error">{error}</Aviso> : <Cargando />)}
      {!actual && vacio}
      {!!visibles && visibles.length > 1 && (
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <div className="segmentado w-max" role="group" aria-label={t("tusTemas")}>
            {visibles.map((c) => <button key={c.id} type="button" className="segmento" aria-pressed={c.id === actual?.id} onClick={() => setAbierto(c.id)}>{c.tema}</button>)}
          </div>
        </div>
      )}
      {actual && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              {visibles!.length === 1 && <h2 className="break-words font-semibold">{actual.tema}</h2>}
              <p className="text-xs text-tenue">{t("mirado", { cuando: haceCuanto(actual.creado) })}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={actual.seguir} onChange={(e) => void cambiar(actual.id, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ seguir: e.target.checked }) })} />
                {t("seguir")}
              </label>
              <button type="button" className="boton" disabled={!!mirando} onClick={() => void mirar(actual.tema, actual.idioma)}>{t("otraVez")}</button>
              <button type="button" className="boton" onClick={() => void cambiar(actual.id, { method: "DELETE" })}>{t("quitar")}</button>
            </div>
          </div>
          <ResultadoConversacion key={actual.id} c={actual} recargar={recargar} />
        </>
      )}
    </div>
  );
}
