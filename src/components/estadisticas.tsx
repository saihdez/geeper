"use client";
import type { Reporte } from "@/lib/reporte";
import { ReporteSemana } from "./reporte-semana";
/**
 * «Cómo les fue»: los videos publicados de cada red, del que más se vio por día al que menos, y el
 * formulario corto para anotar los números a mano donde la red no deja leerlos (PUBLICAR.md §14).
 */
import { CompararRed } from "./comparar-red";
import { Vacio } from "./vacio";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, Cargando, haceCuanto, numero, pedir, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";

export interface CifrasV {
  vistas: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
}

interface VideoV extends CifrasV {
  id: string;
  titulo: string;
  url: string | null;
  cuenta: string;
  publicada: string | null;
  vistasPorDia: number | null;
  interaccion: number | null;
  pocosDatos: boolean;
  fuente: "red" | "manual" | null;
  medidas: string | null;
  negocioId?: string | null;
}

interface Refresco {
  cuando: string;
  omitido?: string;
  leidas: number;
  cuentas: { cuenta: string; red: string; leidas: number; error?: string }[];
}

interface DatosEstadisticas {
  grupos: { red: string; nombre: string; videos: VideoV[] }[];
  ultimo: Refresco | null;
  avisos: { cuenta: string; red: string; texto: string }[];
  reporte: Reporte | null;
}

/** Las cuatro cifras; el nombre de cada una está en «resultados.campos». */
const CAMPOS: (keyof CifrasV)[] = ["vistas", "meGusta", "comentarios", "compartidos"];

/** «Anotar números»: las cuatro cifras, ya llenas con lo que hay. Vacío = no lo sé. */
export function FormCifras({ id, inicial, alGuardar, alCancelar }: { id: string; inicial: CifrasV; alGuardar: () => void; alCancelar: () => void }) {
  const [v, setV] = useState<Record<keyof CifrasV, string>>(() => ({
    vistas: inicial.vistas?.toString() ?? "", meGusta: inicial.meGusta?.toString() ?? "", comentarios: inicial.comentarios?.toString() ?? "", compartidos: inicial.compartidos?.toString() ?? "",
  }));
  const t = useTranslations("resultados");
  const tc = useTranslations("comun");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valido = CAMPOS.every((k) => /^\d{0,10}$/.test(v[k].trim()));
  async function guardar() {
    setOcupado(true);
    setError(null);
    try {
      const cuerpo = Object.fromEntries(CAMPOS.map((k) => [k, v[k].trim() === "" ? null : Number(v[k].trim())]));
      await pedir(`/api/publicaciones/${id}/estadisticas`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      alGuardar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className="w-full space-y-2 rounded-lg border border-borde p-3" onSubmit={(e) => { e.preventDefault(); if (valido) void guardar(); }}>
      <p className="text-xs text-tenue">{t("copiaNumeros")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CAMPOS.map((k) => (
          <label key={k} className="text-sm">
            <span className="etiqueta">{t(`campos.${k}`)}</span>
            <input className="campo w-full text-base" inputMode="numeric" pattern="[0-9]*" value={v[k]} placeholder="—" onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/[^\d]/g, "") })} />
          </label>
        ))}
      </div>
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="boton boton-primario py-1" disabled={ocupado || !valido}>{ocupado ? t("guardando") : t("guardar")}</button>
        <button type="button" className="boton py-1" onClick={alCancelar}>{tc("cancelar")}</button>
      </div>
    </form>
  );
}

const porciento = (x: number) => `${numero(x * 100, 1)} %`;

function FilaVideo({ v, puesto, alCambiar }: { v: VideoV; puesto: number; alCambiar: () => void }) {
  const t = useTranslations("resultados");
  const [anotando, setAnotando] = useState(false);
  const sinNada = v.vistas === null && v.meGusta === null && v.comentarios === null && v.compartidos === null;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-borde py-3 first:border-t-0">
      <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-tenue" aria-label={t("puesto", { n: puesto })}>{puesto}</span>
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <p className="break-words font-medium">
          {v.url ? <a className="hover:underline" href={v.url} target="_blank" rel="noreferrer">{v.titulo || t("sinTitulo")}</a> : v.titulo || t("sinTitulo")}
        </p>
        <p className="text-xs text-tenue">{v.cuenta}{v.publicada ? t("publicado", { cuando: haceCuanto(v.publicada) }) : ""}{v.fuente === "manual" ? t("aMano") : ""}</p>
        {sinNada ? (
          <p className="text-sm text-tenue">{t("sinNumeros")}</p>
        ) : (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {v.vistas !== null ? (
              <div><dt className="sr-only">{t("campos.vistas")}</dt><dd>{t.rich("vistas", { n: v.vistas, v: numero(v.vistas), b: (c) => <span className="font-semibold tabular-nums">{c}</span> })}</dd></div>
            ) : (
              <div>
                <dt className="sr-only">{t("sinVistas")}</dt>
                <dd>
                  {[v.meGusta !== null ? t("meGusta", { n: v.meGusta, v: numero(v.meGusta) }) : null, v.comentarios !== null ? t("comentarios", { n: v.comentarios, v: numero(v.comentarios) }) : null].filter(Boolean).join(" · ")}
                  <span className="text-tenue">{t("anotalas")}</span>
                </dd>
              </div>
            )}
            {v.vistasPorDia !== null && <div><dt className="sr-only">{t("vistasPorDia")}</dt><dd>{t.rich("porDia", { n: () => <span className="tabular-nums">{numero(v.vistasPorDia!, v.vistasPorDia! < 10 ? 1 : 0)}</span> })}</dd></div>}
            {v.interaccion !== null && (
              <div>
                <dt className="sr-only">{t("interaccion")}</dt>
                <dd title={t("reaccionoTitulo")}>
                  {t.rich("reacciono", { n: () => <span className="tabular-nums">{porciento(v.interaccion!)}</span> })}
                </dd>
              </div>
            )}
            {v.pocosDatos && v.vistas !== null && <div><dt className="sr-only">{t("aviso")}</dt><dd className="rounded bg-slate-800 px-1.5 text-xs leading-5 text-slate-300">{t("pocos")}</dd></div>}
          </dl>
        )}
        {anotando && <FormCifras id={v.id} inicial={v} alGuardar={() => { setAnotando(false); alCambiar(); }} alCancelar={() => setAnotando(false)} />}
      </div>
      {!anotando && <button type="button" className="boton py-0.5 text-xs" onClick={() => setAnotando(true)}>{t("anotar")}</button>}
    </li>
  );
}

/** La cifra en palabras y qué hacer con ella: repetir el mensaje del que mejor fue (sólo con datos suficientes). */
export function LoQueFunciono({ videos }: { videos: Pick<VideoV, "titulo" | "pocosDatos" | "vistas">[] }) {
  const t = useTranslations("resultados");
  const mejor = videos[0];
  if (!mejor || mejor.pocosDatos || mejor.vistas === null) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-borde p-3 text-sm">
      <p className="min-w-0 flex-1">{t("mejor", { titulo: mejor.titulo })}</p>
      <Link className="boton boton-primario" href={`/nuevo?tema=${encodeURIComponent(mejor.titulo)}`}>{t("repetir")}</Link>
    </div>
  );
}

export function ComoLesFue() {
  const t = useTranslations("resultados");
  const { datos, error, recargar } = useSondeo<DatosEstadisticas>("/api/estadisticas", 60_000);
  const { visibles = [], barra, vacio, todo } = useDeNegocio(datos?.grupos.flatMap((g) => g.videos));
  const grupos = (datos?.grupos ?? []).map((g) => ({ ...g, videos: g.videos.filter((v) => visibles.includes(v)) })).filter((g) => g.videos.length);
  const [leyendo, setLeyendo] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error" | "alerta"; t: string } | null>(null);

  async function actualizar() {
    setLeyendo(true);
    setMsg(null);
    try {
      const { resultado: r } = await pedir<{ resultado: Refresco }>("/api/estadisticas", { method: "POST" });
      const fallas = r.cuentas.filter((c) => c.error);
      if (r.omitido) setMsg({ tipo: "alerta", t: r.omitido });
      else if (fallas.length) setMsg({ tipo: "alerta", t: `${t("actualizados", { n: r.leidas })} ${fallas.map((c) => `${c.cuenta}: ${c.error}`).join(" ")}` });
      else setMsg({ tipo: "ok", t: r.leidas ? t("listo", { n: r.leidas }) : t("sinNuevos") });
      await recargar();
    } catch (e) {
      setMsg({ tipo: "error", t: e instanceof Error ? e.message : String(e) });
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="text-sm text-tenue">{t("intro")}</p>
        <details className="text-sm text-tenue">
          <summary className="cursor-pointer">{t("significa")}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {(["porDiaAyuda", "reaccionoAyuda", "pocosAyuda"] as const).map((k) => <li key={k}>{t.rich(k, { b: (c) => <b>{c}</b> })}</li>)}
          </ul>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton boton-primario" disabled={leyendo} onClick={() => void actualizar()}>{leyendo ? t("leyendo") : t("actualizar")}</button>
          {datos?.ultimo && <span className="text-xs text-tenue">{t("ultimaLectura", { cuando: haceCuanto(datos.ultimo.cuando) })}</span>}
        </div>
      </header>
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      {error && !datos && <Aviso tipo="error">{error}</Aviso>}
      {!datos && !error && <Cargando />}
      {barra}
      {vacio}
      {/* El resumen de la semana junta todas las marcas. */}
      {datos && datos.grupos.length > 0 && todo && <ReporteSemana reporte={datos.reporte} />}
      {datos && datos.avisos.length > 0 && (
        <Aviso tipo="alerta">
          <ul className="space-y-1">
            {datos.avisos.map((a) => <li key={`${a.red}-${a.cuenta}`}><b>{a.cuenta}</b> ({a.red}): {a.texto}</li>)}
          </ul>
          <Link className="mt-1 inline-block underline" href="/cuentas">{t("irACuentas")}</Link>
        </Aviso>
      )}
      {datos && datos.grupos.length === 0 && (
        <Vacio dibujo="plot" texto={t("vacio")} accion={{ texto: t("vacioAccion"), href: "/" }} ejemplo={t("vacioEjemplo")} />
      )}
      {grupos.map((g) => (
        <section key={g.red} className="tarjeta p-4" aria-labelledby={`red-${g.red}`}>
          <h2 id={`red-${g.red}`} className="text-lg font-semibold">{g.nombre}</h2>
          <LoQueFunciono videos={g.videos} />
          <CompararRed red={g.red} nombre={g.nombre} videos={g.videos} />
          <ol className="mt-1">
            {g.videos.map((v, i) => <FilaVideo key={v.id} v={v} puesto={i + 1} alCambiar={() => void recargar()} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}
