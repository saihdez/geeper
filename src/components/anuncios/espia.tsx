"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import { Concepto } from "@/lib/anuncios/esquema";
import { cifra, conTexto, MINIMO_PARA_HUECOS, NOMBRE_RED, ranking, REDES_PERFIL, type Espia as EspiaT, type PlantillaRanking, type RedPerfil, type VideoEspiado } from "@/lib/anuncios/espia";
import { archivo, Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "../comun";
import type { Ctx } from "./campana";
import { Chip, nuevoId } from "./ui";
import { GuardarIdea } from "../mis-ideas";
import { mostrarLugar, usePaginado } from "../ventanas";
import { Icono } from "../iconos-secciones";

interface Trabajo { id: string; tipo: string; estado: string; etapa: string | null; progreso: number; error: string | null }
interface Estado { espia: EspiaT | null; trabajo: Trabajo | null }

const EN_CURSO = new Set(["buscando", "plantillas"]);
const ACTIVO = new Set(["pendiente", "corriendo", "pausado"]);
const comparando = (t: Trabajo | null | undefined) => t?.tipo === "anuncios.huecos" && ACTIVO.has(t.estado);

/**
 * «Mira qué le funciona a otros»: perfiles de la competencia o del rubro → los videos que se dispararon,
 * cómo empiezan y su gancho como plantilla, para usarlo en una idea. Ver lib/anuncios/espia.ts.
 */
export function Espia({ ctx, abierto: abiertoInicial = false }: { ctx: Ctx; abierto?: boolean }) {
  const t = useTranslations("anuncios.espia");
  const fr = useFraseAnuncios();
  const [abierto, setAbierto] = useState(abiertoInicial);
  const { datos, recargar } = useSondeo<Estado>(`/api/anuncios/${ctx.id}/espia`, (d) => ((d?.espia && EN_CURSO.has(d.espia.estado)) || comparando(d?.trabajo) ? 3000 : Infinity));
  const espia = datos?.espia ?? null;
  const enCurso = Boolean(espia && EN_CURSO.has(espia.estado));
  const hay = Boolean(espia?.videos.length);

  function cabeceraEspia() {
    return (
      <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <span>
          <span id="espia-titulo" className="flex items-center gap-2 font-semibold"><Icono ruta="lupa" className="size-4" /> {t("titulo")}</span>
          <span className="block text-sm text-tenue max-sm:hidden">{t("descripcion")}</span>
        </span>
        <span className="text-sm text-tenue">{enCurso ? t("buscando") : hay ? t("nVideos", { n: espia!.videos.length }) : ""} {abierto ? "▲" : "▼"}</span>
      </button>
    );
  }

  return (
    <section className="tarjeta p-4" aria-labelledby="espia-titulo">
      {cabeceraEspia()}
      {abierto && (
        <div className="mt-4 space-y-4">
          {!enCurso && (espia && hay ? (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">{t("buscarGanchos")}</summary>
              <div className="mt-3"><Formulario ctx={ctx} previo={espia} alEnviar={() => void recargar()} /></div>
            </details>
          ) : <Formulario ctx={ctx} previo={espia} alEnviar={() => void recargar()} />)}
          {enCurso && espia && <EnCurso espia={espia} trabajo={datos?.trabajo ?? null} />}
          {espia?.estado === "fallo" && <Aviso tipo="error">{fr(espia.error) || t("noTermino")}</Aviso>}
          {espia && espia.cuentas.length > 0 && <Cuentas espia={espia} />}
          {espia?.estado === "listo" && <Ranking ctx={ctx} espia={espia} />}
          {espia?.estado === "listo" && conTexto(espia.videos).length >= MINIMO_PARA_HUECOS && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold">{t("nadieCuenta")}</summary>
              <div className="mt-2"><LoQueNadieCuenta ctx={ctx} espia={espia} trabajo={datos?.trabajo ?? null} alEnviar={() => void recargar()} /></div>
            </details>
          )}
          {espia && hay && !enCurso && <Videos ctx={ctx} videos={espia.videos} />}
        </div>
      )}
    </section>
  );
}

function Formulario({ ctx, previo, alEnviar }: { ctx: Ctx; previo: EspiaT | null; alEnviar: () => void }) {
  const t = useTranslations("anuncios.espia");
  const [entradas, setEntradas] = useState(previo?.pedido.entradas ?? "");
  const [red, setRed] = useState<RedPerfil>(previo?.pedido.red ?? "instagram");
  const [max, setMax] = useState(previo?.pedido.max ?? 12);
  const [dias, setDias] = useState(previo?.pedido.dias ?? 30);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);

  async function buscar() {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/anuncios/${ctx.id}/espia`, { entradas, red, max, dias });
      setConfirmar(false);
      alEnviar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="etiqueta" htmlFor={`espia-${ctx.id}`}>{t("perfiles")}</label>
        <textarea id={`espia-${ctx.id}`} className="campo min-h-20 text-base" value={entradas} onChange={(e) => setEntradas(e.target.value)} placeholder={t("ejemplo")} maxLength={4000} />
      </div>
      <div className="space-y-1">
        <p className="etiqueta">{t("soloUsuario")}</p>
        <div className="flex flex-wrap gap-2">
          {REDES_PERFIL.map((r) => <Chip key={r} activo={red === r} onClick={() => setRed(r)}>{NOMBRE_RED[r]}</Chip>)}
        </div>
      </div>
      <div className="space-y-1">
        <p className="etiqueta">{t("cuantos")}</p>
        <div className="flex flex-wrap gap-2">
          {[6, 12, 20].map((n) => <Chip key={n} activo={max === n} onClick={() => setMax(n)}>{n}{n === 12 ? ` ${t("recomendado")}` : ""}</Chip>)}
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-tenue">{t("masOpciones")}</summary>
        <div className="mt-2 space-y-1">
          <p className="etiqueta">{t("ultimos")}</p>
          <div className="flex flex-wrap gap-2">
            {[30, 90, 365].map((n) => <Chip key={n} activo={dias === n} onClick={() => setDias(n)}>{n === 365 ? t("doceMeses") : t("nDias", { n })}</Chip>)}
          </div>
          <p className="text-xs text-tenue">{t("instagramNota")}</p>
        </div>
      </details>
      {!confirmar ? (
        <button className="boton boton-primario" disabled={!entradas.trim()} onClick={() => setConfirmar(true)}>{t("buscarGanchos")}</button>
      ) : (
        <div className="space-y-2 text-sm">
          <p>{t("bajo")}</p>
          <p className="text-tenue">{t("inspirarte")}</p>
          <AvisoTarjeta g={guarde}>{t("alFinal")}</AvisoTarjeta>
          <SelectorModelo tarea="anuncios" />
          <div className="flex flex-wrap gap-2">
            <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void buscar()}>{enviando ? t("empezando") : t("buscar")}</button>
            <button className="boton" onClick={() => setConfirmar(false)}>{t("cancelar")}</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

function EnCurso({ espia, trabajo }: { espia: EspiaT; trabajo: Trabajo | null }) {
  const t = useTranslations("anuncios.espia");
  const fr = useFraseAnuncios();
  const etapa = fr((trabajo?.estado === "corriendo" ? trabajo.etapa : null) || espia.etapa || "") || t("enLaFila");
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="text-sm">{etapa}</p>
      <Barra valor={trabajo?.estado === "corriendo" ? trabajo.progreso : 0} etiqueta={t("avance")} />
      {trabajo?.estado === "pendiente" && <p className="text-xs text-tenue">{t("esperaTurno")}</p>}
      {trabajo?.estado === "pausado" && <p className="text-xs text-tenue">{t("enPausa")}</p>}
    </div>
  );
}

function Cuentas({ espia }: { espia: EspiaT }) {
  const t = useTranslations("anuncios.espia");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  return (
    <ul className="space-y-1 text-sm" aria-label={t("revisados")}>
      {espia.cuentas.map((c) => (
        <li key={`${c.red}-${c.nombre}`} className={c.error ? "text-amber-300" : "text-tenue"}>
          <span className="font-medium text-white">{c.nombre}</span> ({c.red === "otra" ? cat.redOtra() : NOMBRE_RED[c.red]}):{" "}
          {c.error ? fr(c.error) : t("cuenta", { publicaciones: c.publicaciones, normal: cifra(c.mediana), metrica: cat.metrica(c.metrica), disparados: c.disparados })}
        </li>
      ))}
    </ul>
  );
}

/** Agrega una idea con el gancho (la plantilla, con lo de [CORCHETES] por llenar) y la abre. */
function usarGancho(ctx: Ctx, t: ReturnType<typeof useTranslations<"anuncios.espia">>, gancho: string, origen: string) {
  const c = Concepto.parse({
    id: nuevoId("c"),
    nombre: t("ganchoProbado", { n: ctx.datos.conceptos.length + 1 }).slice(0, 80),
    gancho: gancho.slice(0, 200),
    hipotesis: t("ganchoAdaptado", { origen }).slice(0, 400),
    principal: ctx.datos.brief.ubicaciones[0] ?? "youtube-shorts",
  });
  ctx.cambiar((d) => ({ ...d, conceptos: [...d.conceptos, c] }));
  ctx.irA("conceptos", c.id);
  mostrarLugar("#ideas-mias");
}

/** Una idea con el tema (no es un gancho: no pasa por las plantillas). */
function usarTema(ctx: Ctx, t: ReturnType<typeof useTranslations<"anuncios.espia">>, tema: string) {
  const c = Concepto.parse({
    id: nuevoId("c"),
    nombre: tema.slice(0, 80),
    hipotesis: t("temaNoAparecio", { tema }).slice(0, 400),
    principal: ctx.datos.brief.ubicaciones[0] ?? "youtube-shorts",
  });
  ctx.cambiar((d) => ({ ...d, conceptos: [...d.conceptos, c] }));
  ctx.irA("conceptos", c.id);
  mostrarLugar("#ideas-mias");
}

function Apoyo({ ids, videos }: { ids: string[]; videos: VideoEspiado[] }) {
  const t = useTranslations("anuncios.espia");
  const cat = useCatalogoAnuncios();
  return (
    <span className="block text-xs text-tenue">
      {t("meApoyo")}{" "}
      {ids.map((id, i) => {
        // El número es el del video (v3 → 3), no el lugar en esta lista.
        const v = videos.find((x) => x.id === id);
        if (!v) return null;
        const nombre = t("videoN", { cuenta: v.cuenta || (v.red === "otra" ? cat.redOtra() : NOMBRE_RED[v.red]), n: id.slice(1) });
        return <span key={id}>{i > 0 && ", "}{/^https?:\/\//i.test(v.url) ? <a className="underline" href={v.url} target="_blank" rel="noopener noreferrer">{nombre}</a> : nombre}</span>;
      })}
    </span>
  );
}

function LoQueNadieCuenta({ ctx, espia, trabajo, alEnviar }: { ctx: Ctx; espia: EspiaT; trabajo: Trabajo | null; alEnviar: () => void }) {
  const t = useTranslations("anuncios.espia");
  const fr = useFraseAnuncios();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const enMarcha = comparando(trabajo);
  const fallo = trabajo?.tipo === "anuncios.huecos" && !enMarcha && trabajo.estado !== "hecho" ? (fr(trabajo.error ?? "") || t("secorto")) : null;
  const lleno = ctx.datos.conceptos.length >= 30;
  const r = espia.huecos;

  async function pedir() {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/anuncios/${ctx.id}/espia/huecos`, {});
      alEnviar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-tenue">{t("segunComoEmpiezan")}</p>
      {r && r.huecos.length > 0 && (
        <ul className="space-y-2">
          {r.huecos.map((h) => (
            <li key={h.tema} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-borde bg-panel p-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium [overflow-wrap:anywhere]">{h.tema}</p>
                <p className="text-xs text-tenue">{t("noAparecio")}</p>
                <Apoyo ids={h.videos} videos={espia.videos} />
              </div>
              <button type="button" className="boton" disabled={lleno} title={lleno ? t("treinta") : undefined} onClick={() => usarTema(ctx, t, h.tema)}>{t("usarComoIdea")}</button>
              <GuardarIdea texto={h.tema} origen="competencia" />
            </li>
          ))}
        </ul>
      )}
      {r && r.temas.length > 0 && (
        <div>
          <p className="font-medium">{t("repiten")}</p>
          <ul className="list-disc space-y-1 pl-5">
            {r.temas.map((x) => <li key={x.tema}>{x.tema}<Apoyo ids={x.videos} videos={espia.videos} /></li>)}
          </ul>
        </div>
      )}
      {enMarcha ? (
        <p role="status">{trabajo!.estado === "corriendo" ? fr(trabajo!.etapa ?? "") : trabajo!.estado === "pausado" ? t("enPausa") : t("esperaTurno")}</p>
      ) : (
        <>
          <AvisoTarjeta g={guarde}>{t("iaUsa")}</AvisoTarjeta>
          <SelectorModelo tarea="anuncios" />
          <button type="button" className="boton" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void pedir()}>
            {enviando ? t("empezando") : r ? t("mirarOtra") : t("buscarFalta")}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </>
      )}
      {(error || fallo) && <Aviso tipo="error">{error || fallo}</Aviso>}
    </div>
  );
}

function Ranking({ ctx, espia }: { ctx: Ctx; espia: EspiaT }) {
  const t = useTranslations("anuncios.espia");
  const r = ranking(espia.videos).slice(0, 8);
  const { pagina, botones } = usePaginado(r, [4, 2]);
  if (!r.length) return <Aviso tipo="info">{t("sinGanchos")}</Aviso>;
  const lleno = ctx.datos.conceptos.length >= 30;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{t("mejores")}</h3>
      <p className="text-xs text-tenue">{t("primeroVarias")}</p>
      <ol className="space-y-2">
        {pagina.map((p) => <FilaRanking key={p.plantilla} p={p} n={r.indexOf(p) + 1} lleno={lleno} usar={() => usarGancho(ctx, t, p.plantilla, `${p.cuentas.join(", ") || t("otraCuenta")} (${cifra(p.total)} ${p.metrica})`)} />)}
      </ol>
      {botones}
    </div>
  );
}

function FilaRanking({ p, n, lleno, usar }: { p: PlantillaRanking; n: number; lleno: boolean; usar: () => void }) {
  const t = useTranslations("anuncios.espia");
  const cat = useCatalogoAnuncios();
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-borde bg-panel p-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-medium [overflow-wrap:anywhere]">{n}. {p.plantilla}</p>
        <p className="mt-0.5 text-xs text-tenue">
          {p.tipo && `${cat.tipoGancho(p.tipo)} · `}{p.cuentas.join(", ") || t("videoSuelto")} · {t("enVideos", { total: cifra(p.total), metrica: cat.metrica(p.metrica), n: p.videos })}
          {p.carrusel ? ` · ${t("carrusel")}` : ""}
        </p>
      </div>
      <button className="boton" onClick={usar} disabled={lleno} title={lleno ? t("treinta") : undefined}>{t("usarGancho")}</button>
    </li>
  );
}

function Videos({ ctx, videos }: { ctx: Ctx; videos: VideoEspiado[] }) {
  const t = useTranslations("anuncios.espia");
  const { pagina, botones } = usePaginado(videos, [4, 2]);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t("verCada", { n: videos.length })}</summary>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {pagina.map((v) => <TarjetaVideo key={v.id} ctx={ctx} v={v} />)}
      </ul>
      <div className="mt-3">{botones}</div>
    </details>
  );
}

function TarjetaVideo({ ctx, v }: { ctx: Ctx; v: VideoEspiado }) {
  const t = useTranslations("anuncios.espia");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const gancho = v.plantillas?.dicho || v.plantillas?.pantalla || "";
  return (
    <li className="flex gap-3 rounded-lg border border-borde bg-panel p-3">
      {v.imagen ? (
        // eslint-disable-next-line @next/next/no-img-element -- cuadro local servido por /api/archivos
        <img src={archivo(v.imagen)} alt={v.pantalla ? t("primerSegundoCon", { pantalla: v.pantalla }) : t("primerSegundo")} className="h-32 w-20 shrink-0 rounded object-cover" loading="lazy" />
      ) : (
        <div className="flex h-32 w-20 shrink-0 items-center justify-center rounded bg-slate-800 text-xs text-tenue">{t("sinImagen")}</div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs text-tenue">
          {v.cuenta || (v.red === "otra" ? cat.redOtra() : NOMBRE_RED[v.red])} · {cifra(v.valor)} {cat.metrica(v.metrica)}
          {v.veces ? ` · ${t("vecesNormal", { n: String(v.veces).replace(".", ",") })}` : ""}
          {v.motivo === "top" ? ` · ${t("deSusMejores")}` : ""}
        </p>
        {v.error ? (
          <p className="text-amber-300">{fr(v.error)}</p>
        ) : (
          <>
            {v.dicho && <p><span className="text-tenue">{t("dice")}</span> «{v.dicho}»</p>}
            {v.pantalla && <p><span className="text-tenue">{t("enPantalla")}</span> «{v.pantalla}»</p>}
            {v.textoPublicacion && <p className="line-clamp-2"><span className="text-tenue">{t("texto")}</span> «{v.textoPublicacion}»</p>}
            {gancho && <p className="font-medium [overflow-wrap:anywhere]">{t("plantilla", { gancho })}</p>}
            {v.porque && <p className="text-xs text-tenue">{t("porQue", { porque: v.porque })}</p>}
          </>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {gancho && <button className="boton text-xs" onClick={() => usarGancho(ctx, t, gancho, `${v.cuenta || NOMBRE_RED[v.red]} (${cifra(v.valor)} ${v.metrica})`)} disabled={ctx.datos.conceptos.length >= 30}>{t("usarGancho")}</button>}
          {/^https?:\/\//i.test(v.url) && <a className="boton text-xs" href={v.url} target="_blank" rel="noopener noreferrer">{t("verOriginal")}</a>}
        </div>
      </div>
    </li>
  );
}
