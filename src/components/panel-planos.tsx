"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Plano } from "@/lib/esquema";
import { PLANOS, TIPOS_PLANO, type TipoPlano } from "@/lib/planos-catalogo";
import { numero, postJson, useSondeo } from "./comun";

/** Dibujo esquemático de cada plano, con texto marcado como ejemplo: nada de esto entra en el video. */
function Miniatura({ tipo }: { tipo: TipoPlano }) {
  const t = useTranslations("paneles.planos");
  const barra = "rounded-sm bg-white/60";
  const dibujo = {
    titulo: <><span className="h-2.5 w-12 rounded-sm bg-acento" /><span className={`h-1.5 w-9 ${barra}`} /></>,
    tarjeta: <span className="flex w-12 flex-col gap-1 rounded bg-white/10 p-1"><span className="h-5 rounded-sm bg-acento/70" /><span className={`h-1 ${barra}`} /><span className={`h-1 w-3/4 ${barra}`} /></span>,
    selector: <><span className="h-2 w-12 rounded-full bg-acento" /><span className="h-2 w-12 rounded-full bg-white/20" /><span className="h-2 w-12 rounded-full bg-white/20" /></>,
    rejilla: <span className="grid w-12 grid-cols-2 gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className="h-6 rounded-sm bg-white/25" />)}</span>,
    barras: <span className="flex h-12 items-end gap-1">{[30, 60, 100].map((h) => <span key={h} className="w-3 rounded-t-sm bg-acento" style={{ height: `${h}%` }} />)}</span>,
    cierre: <><span className="h-6 w-6 rounded-full bg-white/70" /><span className={`h-1.5 w-10 ${barra}`} /><span className="h-2.5 w-8 rounded-full bg-acento" /></>,
  }[tipo];
  return (
    <span className="relative flex h-[96px] w-[56px] flex-col items-center justify-center gap-1.5 rounded bg-black" aria-hidden>
      {dibujo}
      <span className="absolute bottom-0.5 text-[11px] text-tenue">{t("ejemplo")}</span>
    </span>
  );
}

const VACIO = { titulo: "", puntos: ["", "", "", ""], imagenes: [] as string[], datos: [0, 1, 2, 3].map(() => ({ nombre: "", valor: "" })) };

/** «Planos de lanzamiento»: elegir viéndolo, escribir lo suyo y ponerlo sobre una escena. Sin tarjeta de video. */
export function PanelPlanos({ proyectoId, escenas, ocupado, alCambiar }: {
  proyectoId: string; escenas: { numero: number; inicio: number; duracion: number }[]; ocupado: boolean; alCambiar: () => void;
}) {
  const t = useTranslations("paneles.planos");
  const { datos, recargar } = useSondeo<{ planos: Plano[]; imagenes: { id: string; url: string }[] }>(`/api/proyectos/${proyectoId}/planos`, () => 60_000);
  const [tipo, setTipo] = useState<TipoPlano | null>(null);
  const [f, setF] = useState(VACIO);
  const [escena, setEscena] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = tipo ? PLANOS[tipo] : null;

  async function enviar(edicion: object) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion });
      await recargar();
      alCambiar();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setEnviando(false);
    }
  }

  const puntos = info?.puntos ? f.puntos.slice(0, info.puntos.maximo).map((x) => x.trim()).filter(Boolean) : [];
  const cifras = f.datos.filter((d) => d.nombre.trim() && d.valor.trim() && Number.isFinite(Number(d.valor.replace(",", "."))) && Number(d.valor.replace(",", ".")) >= 0)
    .map((d) => ({ nombre: d.nombre.trim(), valor: Number(d.valor.replace(",", ".")) }));
  const falta = !info ? null
    : !f.titulo.trim() ? t("falta.titulo", { que: t(`tipo.${tipo!}.campo`).toLowerCase() })
    : puntos.length < (info.puntos?.minimo ?? 0) ? t("falta.puntos", { n: info.puntos!.minimo, etiqueta: t(`tipo.${tipo!}.puntos` as never) })
    : info.imagenes && f.imagenes.length < info.imagenes.minimo ? t("falta.imagenes", { n: info.imagenes.minimo })
    : info.datos && cifras.length < 2 ? t("falta.cifras")
    : null;

  async function poner() {
    const s = escenas[escena];
    if (!tipo || !info || !s) return;
    const ok = await enviar({
      tipo: "agregarPlano",
      plano: {
        tipo, inicio: +s.inicio.toFixed(3), duracion: +Math.min(8, Math.max(3, s.duracion)).toFixed(2), titulo: f.titulo.trim(), puntos,
        ...(info.imagenes && f.imagenes.length ? { imagenes: f.imagenes } : {}),
        ...(info.datos ? { datos: cifras } : {}),
      },
    });
    if (ok) { setTipo(null); setF(VACIO); }
  }

  const imagenes = datos?.imagenes ?? [];
  const sinImagenes = (k: TipoPlano) => imagenes.length < (PLANOS[k].imagenes?.minimo ?? 0);

  function configuracionPlano() {
    return (
      tipo && info && (
        <div className="space-y-2">
          <p className="text-sm text-tenue">{t(`tipo.${tipo}.cuando`)}</p>
          <label className="block space-y-1 text-sm">
            {t(`tipo.${tipo}.campo`)}
            <input className="campo" maxLength={60} value={f.titulo} placeholder={t("ejemploDe", { texto: t(`tipo.${tipo}.ejemplo`) })} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
          </label>
          {info.puntos && (
            <fieldset className="space-y-1 text-sm">
              <legend>{t(`tipo.${tipo}.puntos` as never)}</legend>
              {f.puntos.slice(0, info.puntos.maximo).map((v, i) => (
                <input key={i} className="campo" maxLength={40} value={v} aria-label={`${t(`tipo.${tipo}.puntos` as never)} ${i + 1}`} placeholder={i === 0 ? t("ejemploDe", { texto: t(`tipo.${tipo}.puntosEjemplo` as never) }) : ""}
                  onChange={(e) => setF({ ...f, puntos: f.puntos.map((x, k) => (k === i ? e.target.value : x)) })} />
              ))}
            </fieldset>
          )}
          {info.datos && (
            <fieldset className="space-y-1 text-sm">
              <legend>{t("tusCifras")}</legend>
              {f.datos.map((d, i) => (
                <div key={i} className="flex gap-2">
                  <input className="campo" maxLength={20} value={d.nombre} aria-label={t("nombreBarra", { n: i + 1 })} placeholder={i === 0 ? t("ejemploAntes") : t("nombre")}
                    onChange={(e) => setF({ ...f, datos: f.datos.map((x, k) => (k === i ? { ...x, nombre: e.target.value } : x)) })} />
                  <input className="campo w-28" inputMode="decimal" value={d.valor} aria-label={t("cifraBarra", { n: i + 1 })} placeholder={t("cifra")}
                    onChange={(e) => setF({ ...f, datos: f.datos.map((x, k) => (k === i ? { ...x, valor: e.target.value } : x)) })} />
                </div>
              ))}
            </fieldset>
          )}
          {info.imagenes && imagenes.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("imagenes")}>
              {imagenes.map((img) => {
                const puesta = f.imagenes.includes(img.id);
                return (
                  <button key={img.id} type="button" aria-pressed={puesta} aria-label={t("imagen", { id: img.id })}
                    disabled={!puesta && f.imagenes.length >= info.imagenes!.maximo}
                    onClick={() => setF({ ...f, imagenes: puesta ? f.imagenes.filter((x) => x !== img.id) : [...f.imagenes, img.id] })}
                    className={`h-20 w-14 overflow-hidden rounded border-2 disabled:opacity-40 ${puesta ? "border-acento" : "border-transparent"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className="h-full w-full object-cover" />
                  </button>
                );
              })}
            </div>
          )}
          <label className="block text-sm">
            {t("sobreEscena")}{" "}
            <select className="campo w-auto py-1" value={escena} onChange={(e) => setEscena(Number(e.target.value))}>
              {escenas.map((s, i) => <option key={s.numero} value={i}>{t("escena", { numero: s.numero })}</option>)}
            </select>
          </label>
          <button type="button" className="boton boton-primario" disabled={ocupado || enviando || Boolean(falta) || !escenas.length} onClick={() => void poner()}>{t("ponerlo")}</button>
          {falta && <p className="text-xs text-tenue">{falta}</p>}
        </div>
      )
    );
  }

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-planos">
      <div>
        <h2 id="titulo-planos" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>
      {(datos?.planos.length ?? 0) > 0 && (
        <ul className="space-y-1 text-sm">
          {datos!.planos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span>{t("item", { nombre: t(`tipo.${p.tipo}.nombre`), titulo: p.titulo, inicio: numero(p.inicio, 1) })}</span>
              <button type="button" className="boton py-0.5 text-xs" disabled={ocupado || enviando} onClick={() => void enviar({ tipo: "quitarPlano", id: p.id })}>{t("quitar")}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("plano")}>
        {TIPOS_PLANO.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={tipo === k} disabled={sinImagenes(k)} onClick={() => { setTipo(k); setF(VACIO); setError(null); }}
            className={`flex w-[104px] flex-col items-center gap-1 rounded-lg border p-1.5 text-center text-xs disabled:cursor-not-allowed disabled:opacity-50 ${tipo === k ? "border-acento bg-acento/10" : "border-borde hover:bg-white/5"}`}>
            <Miniatura tipo={k} />
            {t(`tipo.${k}.nombre`)}
          </button>
        ))}
      </div>
      {TIPOS_PLANO.some(sinImagenes) && <p className="text-xs text-tenue">{t("necesitaImagenes")}</p>}
      {configuracionPlano()}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </section>
  );
}
