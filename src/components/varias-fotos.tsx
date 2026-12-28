"use client";
/** «Varias fotos»: el mismo arreglo a muchas, o una en todas las medidas (src/servicios/fotos-lote.ts, sin tarjeta). */
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FONDOS_LOTE, FORMAS_LOTE, MAX_FOTOS_LOTE } from "@/lib/fotos-lote";
import { Aviso, Barra, postJson } from "./comun";
import { cancelarEstudio, CabeceraEstudio, CUADRITOS, ElegirImagen, enCurso, urlImagen, useEstudio, type TrabajoEstudio } from "./estudio-comun";
import { usePaginado } from "./ventanas";

type Forma = (typeof FORMAS_LOTE)[number];
const A_LA_VISTA = 8;

export function VariasFotos() {
  const t = useTranslations("acciones.varias");
  const { datos, recargar } = useEstudio("lote");
  // «La misma foto en todas las medidas» llega con `?para=medidas&foto=m_…`.
  const params = useSearchParams();
  const foto = params.get("foto");
  const medidas = params.get("para") === "medidas";
  const [fotos, setFotos] = useState<string[]>(foto && /^m_[a-f0-9]{32}$/.test(foto) ? [foto] : []);
  const [formas, setFormas] = useState<Forma[]>(medidas ? [...FORMAS_LOTE] : []);
  const [fondo, setFondo] = useState<(typeof FONDOS_LOTE)[number]>("dejar");
  const [color, setColor] = useState(!medidas);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const hechos = (datos?.trabajos ?? []).filter((x) => x.estado !== "cancelado");
  const { pagina, botones } = usePaginado(hechos, [3, 2]);
  const nada = !formas.length && fondo === "dejar" && !color;

  // Con la función: al soltar muchas a la vez llegan una por una.
  const alternar = (token: string) => setFotos((f) => (f.includes(token) ? f.filter((x) => x !== token) : [...f, token].slice(0, MAX_FOTOS_LOTE)));

  async function arreglar() {
    setEnviando(true);
    setAviso(null);
    try {
      await postJson("/api/fotos-lote", { fotos, formas, fondo, color });
      setFotos([]);
      setAviso({ tipo: "ok", texto: t("pedido") });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="space-y-6 max-lg:space-y-4">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      <div className="grid gap-5 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-2">
          <ElegirImagen titulo={t("elige")} elegidas={fotos} alElegir={(img) => alternar(img.token)} />
          {fotos.length > 0 && (
            <p className="flex items-center gap-3 text-sm" role="status">{t("elegidas", { n: fotos.length })}
              <button type="button" className="text-acento underline" onClick={() => setFotos([])}>{t("vaciar")}</button>
            </p>
          )}
        </div>
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={color} onChange={(e) => setColor(e.target.checked)} />{t("color")}</label>
          <fieldset className="space-y-1.5 border-0 p-0">
            <legend className="text-sm font-medium">{t("fondo")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {FONDOS_LOTE.map((f) => <button key={f} type="button" className="opcion" aria-pressed={fondo === f} onClick={() => setFondo(f)}>{t(`fondos.${f}`)}</button>)}
            </div>
          </fieldset>
          <fieldset className="space-y-1.5 border-0 p-0">
            <legend className="text-sm font-medium">{t("medidas")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {FORMAS_LOTE.map((f) => <button key={f} type="button" className="opcion" aria-pressed={formas.includes(f)} onClick={() => setFormas((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))}>{t(`forma.${f}`)}</button>)}
              <button type="button" className="opcion" aria-pressed={formas.length === FORMAS_LOTE.length} onClick={() => setFormas((x) => (x.length === FORMAS_LOTE.length ? [] : [...FORMAS_LOTE]))}>{t("todas")}</button>
            </div>
            <p className="text-xs text-tenue">{t("medidasAyuda")}</p>
          </fieldset>
          <button type="button" className="boton boton-primario w-full justify-center" disabled={!fotos.length || nada || enviando} onClick={() => void arreglar()}>{enviando ? t("enviando") : t("arreglar", { n: fotos.length })}</button>
          {fotos.length > 0 && <p className="text-xs text-tenue">{t("saldran", { n: fotos.length * Math.max(1, formas.length) })}</p>}
          {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        </div>
      </div>
      <div className="space-y-3">
        <h2 className="titulo-grupo">{t("tus")}</h2>
        {datos && !hechos.length && <p className="text-sm text-tenue">{t("vacio")}</p>}
        <ul className="list-none space-y-3 p-0">{pagina.map((x) => <Lote key={x.id} trabajo={x} recargar={recargar} />)}</ul>
        {botones}
      </div>
    </section>
  );
}

function Lote({ trabajo: x, recargar }: { trabajo: TrabajoEstudio; recargar: () => Promise<unknown> }) {
  const t = useTranslations("acciones.varias");
  if (enCurso(x)) return (
    <li className="tarjeta space-y-2 p-3 text-sm">
      <div className="flex items-center justify-between gap-2"><span>{x.estado === "pendiente" ? t("enFila") : x.etapa}</span>
        <button type="button" className="text-xs text-tenue hover:text-red-200" onClick={() => void cancelarEstudio(x.id).then(recargar)}>{t("cancelar")}</button></div>
      <Barra valor={x.progreso} etiqueta={t("titulo")} />
    </li>
  );
  if (x.estado !== "hecho") return <li className="tarjeta p-3 text-sm text-amber-300">{x.estado === "fallido" ? t("fallo", { error: x.error ?? "" }) : t("seCorto")}</li>;
  const faltan = x.medios.length - A_LA_VISTA;
  return (
    <li className="tarjeta space-y-2 p-3">
      <div className="flex items-center justify-between gap-2 text-sm"><span>{t("listas", { n: x.medios.length })}</span>
        <a className="boton" href={`/api/fotos-lote?trabajo=${x.id}`} download>{t("descargarTodas")}</a></div>
      <ul className="grid list-none grid-cols-4 gap-2 p-0 lg:grid-cols-8">
        {x.medios.slice(0, A_LA_VISTA).map((token, i) => (
          <li key={token}><a href={`${urlImagen(token)}?descargar`} download title={t("descargar")} className={`block aspect-square overflow-hidden rounded-lg border border-borde ${CUADRITOS}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen local; la miniatura es JPG y taparía lo transparente */}
            <img src={urlImagen(token)} alt={t("resultado", { n: i + 1 })} loading="lazy" className="size-full object-contain" />
          </a></li>
        ))}
      </ul>
      {faltan > 0 && <p className="text-xs text-tenue">{t("mas", { n: faltan })}</p>}
    </li>
  );
}
