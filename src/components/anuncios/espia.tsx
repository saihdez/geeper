"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useState } from "react";
import { Concepto } from "@/lib/anuncios/esquema";
import { cifra, conTexto, MINIMO_PARA_HUECOS, NOMBRE_RED, ranking, REDES_PERFIL, type Espia as EspiaT, type PlantillaRanking, type RedPerfil, type VideoEspiado } from "@/lib/anuncios/espia";
import { archivo, Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "../comun";
import type { Ctx } from "./campana";
import { Chip, nuevoId } from "./ui";
import { GuardarIdea } from "../mis-ideas";

interface Trabajo { id: string; tipo: string; estado: string; etapa: string | null; progreso: number; error: string | null }
interface Estado { espia: EspiaT | null; trabajo: Trabajo | null }

const EN_CURSO = new Set(["buscando", "plantillas"]);
const ACTIVO = new Set(["pendiente", "corriendo", "pausado"]);
const comparando = (t: Trabajo | null | undefined) => t?.tipo === "anuncios.huecos" && ACTIVO.has(t.estado);
const EJEMPLO = "instagram.com/cuenta_de_tu_rubro\ntiktok.com/@otra_cuenta\nyoutube.com/@canal\nhttps://www.instagram.com/reel/…  (un video suelto)";

/**
 * «Mira qué le funciona a otros»: perfiles de la competencia o del rubro → los videos que se dispararon,
 * cómo empiezan y su gancho como plantilla, para usarlo en una idea. Ver lib/anuncios/espia.ts.
 */
export function Espia({ ctx, abierto: abiertoInicial = false }: { ctx: Ctx; abierto?: boolean }) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const { datos, recargar } = useSondeo<Estado>(`/api/anuncios/${ctx.id}/espia`, (d) => ((d?.espia && EN_CURSO.has(d.espia.estado)) || comparando(d?.trabajo) ? 3000 : Infinity));
  const espia = datos?.espia ?? null;
  const enCurso = Boolean(espia && EN_CURSO.has(espia.estado));
  const hay = Boolean(espia?.videos.length);

  return (
    <section className="tarjeta p-4" aria-labelledby="espia-titulo">
      <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <span>
          <span id="espia-titulo" className="font-semibold"><span aria-hidden>🔍</span> Mira qué le funciona a otros</span>
          <span className="block text-sm text-tenue">Pega perfiles de tu competencia o de tu rubro: te muestro sus videos que se dispararon y cómo empiezan, listos para usar en tus ideas.</span>
        </span>
        <span className="text-sm text-tenue">{enCurso ? "Buscando…" : hay ? `${espia!.videos.length} videos` : ""} {abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && (
        <div className="mt-4 space-y-4">
          {!enCurso && <Formulario ctx={ctx} previo={espia} alEnviar={() => void recargar()} />}
          {enCurso && espia && <EnCurso espia={espia} trabajo={datos?.trabajo ?? null} />}
          {espia?.estado === "fallo" && <Aviso tipo="error">{espia.error || "La búsqueda no terminó."}</Aviso>}
          {espia && espia.cuentas.length > 0 && <Cuentas espia={espia} />}
          {espia?.estado === "listo" && <Ranking ctx={ctx} espia={espia} />}
          {espia?.estado === "listo" && conTexto(espia.videos).length >= MINIMO_PARA_HUECOS && <LoQueNadieCuenta ctx={ctx} espia={espia} trabajo={datos?.trabajo ?? null} alEnviar={() => void recargar()} />}
          {espia && hay && !enCurso && <Videos ctx={ctx} videos={espia.videos} />}
        </div>
      )}
    </section>
  );
}

function Formulario({ ctx, previo, alEnviar }: { ctx: Ctx; previo: EspiaT | null; alEnviar: () => void }) {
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
        <label className="etiqueta" htmlFor={`espia-${ctx.id}`}>Perfiles o videos (uno por línea, hasta 10)</label>
        <textarea id={`espia-${ctx.id}`} className="campo min-h-28 text-base" value={entradas} onChange={(e) => setEntradas(e.target.value)} placeholder={EJEMPLO} maxLength={4000} />
      </div>
      <div className="space-y-1">
        <p className="etiqueta">Si escribes sólo @usuario, es de</p>
        <div className="flex flex-wrap gap-2">
          {REDES_PERFIL.map((r) => <Chip key={r} activo={red === r} onClick={() => setRed(r)}>{NOMBRE_RED[r]}</Chip>)}
        </div>
      </div>
      <div className="space-y-1">
        <p className="etiqueta">Cuántos videos escuchar</p>
        <div className="flex flex-wrap gap-2">
          {[6, 12, 20].map((n) => <Chip key={n} activo={max === n} onClick={() => setMax(n)}>{n}{n === 12 ? " (recomendado)" : ""}</Chip>)}
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-tenue">Más opciones</summary>
        <div className="mt-2 space-y-1">
          <p className="etiqueta">Videos de los últimos</p>
          <div className="flex flex-wrap gap-2">
            {[30, 90, 365].map((n) => <Chip key={n} activo={dias === n} onClick={() => setDias(n)}>{n === 365 ? "12 meses" : `${n} días`}</Chip>)}
          </div>
          <p className="text-xs text-tenue">En Instagram, sin iniciar sesión, no se ven las vistas: se mide con los «me gusta».</p>
        </div>
      </details>
      {!confirmar ? (
        <button className="boton boton-primario" disabled={!entradas.trim()} onClick={() => setConfirmar(true)}>Buscar sus mejores ganchos</button>
      ) : (
        <div className="space-y-2 text-sm">
          <p>Bajo cada video un momento para escuchar cómo empieza y lo borro enseguida. Tarda unos minutos, en esta PC y sin costo.</p>
          <p className="text-tenue">Sirve para inspirarte en la estructura del gancho. No copies las palabras, la imagen ni el video de otros.</p>
          <AvisoTarjeta g={guarde}>Al final, la IA usa la tarjeta cerca de un minuto para leer los ganchos.</AvisoTarjeta>
          <SelectorModelo tarea="anuncios" />
          <div className="flex flex-wrap gap-2">
            <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void buscar()}>{enviando ? "Empezando…" : "Buscar"}</button>
            <button className="boton" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

function EnCurso({ espia, trabajo }: { espia: EspiaT; trabajo: Trabajo | null }) {
  const etapa = (trabajo?.estado === "corriendo" ? trabajo.etapa : null) || espia.etapa || "En la fila";
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="text-sm">{etapa}</p>
      <Barra valor={trabajo?.estado === "corriendo" ? trabajo.progreso : 0} etiqueta="Avance de la búsqueda" />
      {trabajo?.estado === "pendiente" && <p className="text-xs text-tenue">Espera su turno en la fila de trabajos.</p>}
      {trabajo?.estado === "pausado" && <p className="text-xs text-tenue">Está en pausa: reanúdalo en Trabajos.</p>}
    </div>
  );
}

function Cuentas({ espia }: { espia: EspiaT }) {
  return (
    <ul className="space-y-1 text-sm" aria-label="Perfiles revisados">
      {espia.cuentas.map((c) => (
        <li key={`${c.red}-${c.nombre}`} className={c.error ? "text-amber-300" : "text-tenue"}>
          <span className="font-medium text-white">{c.nombre}</span> ({NOMBRE_RED[c.red]}):{" "}
          {c.error ? c.error : `${c.publicaciones} publicaciones, lo normal son ${cifra(c.mediana)} ${c.metrica}; ${c.disparados ? `${c.disparados} se dispararon` : "ninguno se disparó (te muestro sus mejores)"}`}
        </li>
      ))}
    </ul>
  );
}

/** Agrega una idea con el gancho (la plantilla, con lo de [CORCHETES] por llenar) y la abre. */
function usarGancho(ctx: Ctx, gancho: string, origen: string) {
  const c = Concepto.parse({
    id: nuevoId("c"),
    nombre: `Gancho probado ${ctx.datos.conceptos.length + 1}`.slice(0, 80),
    gancho: gancho.slice(0, 200),
    hipotesis: `Gancho adaptado de ${origen}. Cambia lo que está [ENTRE CORCHETES] por lo tuyo.`.slice(0, 400),
    principal: ctx.datos.brief.ubicaciones[0] ?? "youtube-shorts",
  });
  ctx.cambiar((d) => ({ ...d, conceptos: [...d.conceptos, c] }));
  ctx.irA("conceptos", c.id);
}

/** Una idea con el tema (no es un gancho: no pasa por las plantillas). */
function usarTema(ctx: Ctx, tema: string) {
  const c = Concepto.parse({
    id: nuevoId("c"),
    nombre: tema.slice(0, 80),
    hipotesis: `Tema que no apareció en los videos que miré: «${tema}».`.slice(0, 400),
    principal: ctx.datos.brief.ubicaciones[0] ?? "youtube-shorts",
  });
  ctx.cambiar((d) => ({ ...d, conceptos: [...d.conceptos, c] }));
  ctx.irA("conceptos", c.id);
}

function Apoyo({ ids, videos }: { ids: string[]; videos: VideoEspiado[] }) {
  return (
    <span className="block text-xs text-tenue">
      Me apoyo en:{" "}
      {ids.map((id, i) => {
        // El número es el del video (v3 → 3), no el lugar en esta lista.
        const v = videos.find((x) => x.id === id);
        if (!v) return null;
        const nombre = `${v.cuenta || NOMBRE_RED[v.red]} (video ${id.slice(1)})`;
        return <span key={id}>{i > 0 && ", "}{/^https?:\/\//i.test(v.url) ? <a className="underline" href={v.url} target="_blank" rel="noopener noreferrer">{nombre}</a> : nombre}</span>;
      })}
    </span>
  );
}

function LoQueNadieCuenta({ ctx, espia, trabajo, alEnviar }: { ctx: Ctx; espia: EspiaT; trabajo: Trabajo | null; alEnviar: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const enMarcha = comparando(trabajo);
  const fallo = trabajo?.tipo === "anuncios.huecos" && !enMarcha && trabajo.estado !== "hecho" ? (trabajo.error ?? "Se cortó: pídelo otra vez.") : null;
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
      <h3 className="text-base font-semibold">Lo que nadie está contando</h3>
      <p className="text-xs text-tenue">Según cómo empiezan sus videos: no es todo lo que dicen ni todo tu mercado.</p>
      {r && r.huecos.length > 0 && (
        <ul className="space-y-2">
          {r.huecos.map((h) => (
            <li key={h.tema} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-borde bg-panel p-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium [overflow-wrap:anywhere]">{h.tema}</p>
                <p className="text-xs text-tenue">No apareció en lo que miré.</p>
                <Apoyo ids={h.videos} videos={espia.videos} />
              </div>
              <button type="button" className="boton" disabled={lleno} title={lleno ? "La campaña ya tiene 30 ideas" : undefined} onClick={() => usarTema(ctx, h.tema)}>Usar como idea</button>
              <GuardarIdea texto={h.tema} origen="competencia" />
            </li>
          ))}
        </ul>
      )}
      {r && r.temas.length > 0 && (
        <div>
          <p className="font-medium">Lo que ellos repiten</p>
          <ul className="list-disc space-y-1 pl-5">
            {r.temas.map((t) => <li key={t.tema}>{t.tema}<Apoyo ids={t.videos} videos={espia.videos} /></li>)}
          </ul>
        </div>
      )}
      {enMarcha ? (
        <p role="status">{trabajo!.estado === "corriendo" ? trabajo!.etapa : trabajo!.estado === "pausado" ? "Está en pausa: reanúdalo en Trabajos." : "Espera su turno en la fila de trabajos."}</p>
      ) : (
        <>
          <AvisoTarjeta g={guarde}>La IA usa la tarjeta cerca de un minuto.</AvisoTarjeta>
          <SelectorModelo tarea="anuncios" />
          <button type="button" className="boton" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void pedir()}>
            {enviando ? "Empezando…" : r ? "Mirar otra vez" : "Buscar lo que falta"}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </>
      )}
      {(error || fallo) && <Aviso tipo="error">{error || fallo}</Aviso>}
    </div>
  );
}

function Ranking({ ctx, espia }: { ctx: Ctx; espia: EspiaT }) {
  const r = ranking(espia.videos);
  if (!r.length) return <Aviso tipo="info">No encontré ganchos claros en esos videos. Prueba con otros perfiles.</Aviso>;
  const lleno = ctx.datos.conceptos.length >= 30;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Los ganchos que mejor les funcionaron</h3>
      <p className="text-xs text-tenue">Primero los que usan varias cuentas. «Propónme ideas» también los tiene en cuenta.</p>
      <ol className="space-y-2">
        {r.slice(0, 8).map((p, i) => <FilaRanking key={p.plantilla} p={p} n={i + 1} lleno={lleno} usar={() => usarGancho(ctx, p.plantilla, `${p.cuentas.join(", ") || "otra cuenta"} (${cifra(p.total)} ${p.metrica})`)} />)}
      </ol>
    </div>
  );
}

function FilaRanking({ p, n, lleno, usar }: { p: PlantillaRanking; n: number; lleno: boolean; usar: () => void }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-borde bg-panel p-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-medium [overflow-wrap:anywhere]">{n}. {p.plantilla}</p>
        <p className="mt-0.5 text-xs text-tenue">
          {p.tipo && `${p.tipo} · `}{p.cuentas.join(", ") || "video suelto"} · {cifra(p.total)} {p.metrica} en {p.videos} {p.videos === 1 ? "video" : "videos"}
          {p.carrusel ? " · sirve también para carrusel" : ""}
        </p>
      </div>
      <button className="boton" onClick={usar} disabled={lleno} title={lleno ? "La campaña ya tiene 30 ideas" : undefined}>Usar este gancho</button>
    </li>
  );
}

function Videos({ ctx, videos }: { ctx: Ctx; videos: VideoEspiado[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">Ver cada video ({videos.length})</summary>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {videos.map((v) => <TarjetaVideo key={v.id} ctx={ctx} v={v} />)}
      </ul>
    </details>
  );
}

function TarjetaVideo({ ctx, v }: { ctx: Ctx; v: VideoEspiado }) {
  const gancho = v.plantillas?.dicho || v.plantillas?.pantalla || "";
  return (
    <li className="flex gap-3 rounded-lg border border-borde bg-panel p-3">
      {v.imagen ? (
        // eslint-disable-next-line @next/next/no-img-element -- cuadro local servido por /api/archivos
        <img src={archivo(v.imagen)} alt={v.pantalla ? `Primer segundo: «${v.pantalla}»` : "Primer segundo del video"} className="h-32 w-20 shrink-0 rounded object-cover" loading="lazy" />
      ) : (
        <div className="flex h-32 w-20 shrink-0 items-center justify-center rounded bg-slate-800 text-xs text-tenue">sin imagen</div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs text-tenue">
          {v.cuenta || NOMBRE_RED[v.red]} · {cifra(v.valor)} {v.metrica}
          {v.veces ? ` · ${String(v.veces).replace(".", ",")} veces lo normal` : ""}
          {v.motivo === "top" ? " · de sus mejores" : ""}
        </p>
        {v.error ? (
          <p className="text-amber-300">{v.error}</p>
        ) : (
          <>
            {v.dicho && <p><span className="text-tenue">Dice:</span> «{v.dicho}»</p>}
            {v.pantalla && <p><span className="text-tenue">En pantalla:</span> «{v.pantalla}»</p>}
            {v.textoPublicacion && <p className="line-clamp-2"><span className="text-tenue">Texto:</span> «{v.textoPublicacion}»</p>}
            {gancho && <p className="font-medium [overflow-wrap:anywhere]">Plantilla: {gancho}</p>}
            {v.porque && <p className="text-xs text-tenue">Por qué funciona: {v.porque}</p>}
          </>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {gancho && <button className="boton text-xs" onClick={() => usarGancho(ctx, gancho, `${v.cuenta || NOMBRE_RED[v.red]} (${cifra(v.valor)} ${v.metrica})`)} disabled={ctx.datos.conceptos.length >= 30}>Usar este gancho</button>}
          {/^https?:\/\//i.test(v.url) && <a className="boton text-xs" href={v.url} target="_blank" rel="noopener noreferrer">Ver el original</a>}
        </div>
      </div>
    </li>
  );
}
