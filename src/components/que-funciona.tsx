"use client";
/**
 * «Qué funciona»: la persona dice a quién mirar y Geeper mide qué tienen en común los videos que destacan ahí. Una
 * vista por pregunta: qué hacer, cuáles destacaron, qué pregunta la gente y a quién se sigue.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { negocioActivo } from "@/lib/negocios";
import type { Comprobacion, EstadoPatron, Medida, Patron, PreguntaGente, Referentes } from "@/lib/referentes";
import type { CuentaSugerida } from "@/servicios/referentes";
import { Campo } from "./anuncios/ui";
import { Aviso, Cargando, haceCuanto, numero, postJson, useSondeo } from "./comun";
import { useNegocios } from "./use-negocios";
import { Vacio } from "./vacio";
import { Secciones, usePaginado } from "./ventanas";

const API = "/api/que-funciona";
const REDES = ["youtube", "tiktok", "instagram"] as const;
const NOMBRE_RED: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };
const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface CuentaV { red: string; url: string; nombre: string; leida: string | null; error: string; videos: number; sirve: boolean }
interface Datos {
  negocio: { id: string; nombre: string };
  cuentas: CuentaV[];
  videos: number;
  propios: number;
  patrones: Patron[];
  destacan: Medida[];
  preguntas: PreguntaGente[];
  cambios: Referentes["cambios"];
  medido: string | null;
  leyendo: boolean;
}

function useForma() {
  const t = useTranslations("queFunciona");
  return (clave: string) => t(`formas.${clave}` as "formas.comienzo.pregunta");
}

// ── A quién mirar ───────────────────────────────────────────────────────────────────────────────────

function SumarCuenta({ negocio, siguiendo, alCambiar }: { negocio: string; siguiendo: string[]; alCambiar: () => Promise<unknown> }) {
  const t = useTranslations("queFunciona.sumar");
  const [red, setRed] = useState<(typeof REDES)[number]>("youtube");
  const [enlace, setEnlace] = useState("");
  const [consulta, setConsulta] = useState("");
  const [sugeridas, setSugeridas] = useState<CuentaSugerida[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function hacer(que: string, f: () => Promise<void>) {
    setOcupado(que);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(mensajeDe(e));
    }
    setOcupado(null);
  }
  const sumar = (e: string, r: string) => hacer(e, async () => {
    await postJson(API, { accion: "sumar", negocio, enlace: e, red: r });
    setEnlace("");
    await alCambiar();
  });
  const sigue = (s: CuentaSugerida) => siguiendo.some((u) => u.toLowerCase() === `${s.enlace}/shorts`.toLowerCase());

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form className="tarjeta space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (enlace.trim()) void sumar(enlace, red); }}>
        <Campo etiqueta={t("cuenta")} ayuda={t("cuentaAyuda")}>
          <input className="campo text-base sm:text-sm" value={enlace} maxLength={500} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={t("ejemplo")} onChange={(e) => setEnlace(e.target.value)} />
        </Campo>
        <div className="flex flex-wrap items-center gap-3">
          <div className="segmentado" role="group" aria-label={t("red")}>
            {REDES.map((r) => <button key={r} type="button" className="segmento" aria-pressed={red === r} onClick={() => setRed(r)}>{NOMBRE_RED[r]}</button>)}
          </div>
          <button type="submit" className="boton boton-primario" disabled={!enlace.trim() || ocupado !== null}>{ocupado === enlace && enlace ? t("sumando") : t("seguir")}</button>
        </div>
      </form>
      <form className="tarjeta space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (consulta.trim().length > 2) void hacer("buscar", async () => setSugeridas((await postJson<{ cuentas: CuentaSugerida[] }>(API, { accion: "buscar", consulta })).cuentas)); }}>
        <Campo etiqueta={t("tema")} ayuda={t("temaAyuda")}>
          <input className="campo text-base sm:text-sm" value={consulta} maxLength={80} placeholder={t("temaEjemplo")} onChange={(e) => setConsulta(e.target.value)} />
        </Campo>
        <button type="submit" className="boton" disabled={consulta.trim().length < 3 || ocupado !== null}>{ocupado === "buscar" ? t("buscando") : t("buscar")}</button>
        {sugeridas && (sugeridas.length ? (
          <ul className="divide-y divide-borde">
            {sugeridas.map((s) => (
              <li key={s.enlace} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <a className="block truncate text-sm font-medium hover:underline" href={s.enlace} target="_blank" rel="noreferrer">{s.nombre}</a>
                  <p className="truncate text-xs text-tenue">{s.ejemplo}</p>
                </div>
                <button type="button" className="boton shrink-0" aria-label={t("seguirA", { nombre: s.nombre })} disabled={ocupado !== null || sigue(s)} onClick={() => void sumar(s.enlace, "youtube")}>{sigue(s) ? t("siguiendo") : ocupado === s.enlace ? t("sumando") : t("seguir")}</button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-tenue" role="status">{t("nada")}</p>)}
      </form>
      {error && <div className="lg:col-span-2"><Aviso tipo="error">{error}</Aviso></div>}
    </div>
  );
}

function Cuentas({ d, alCambiar }: { d: Datos; alCambiar: () => Promise<unknown> }) {
  const t = useTranslations("queFunciona.cuentas");
  const [error, setError] = useState<string | null>(null);
  const quitar = (url: string) => postJson(API, { accion: "quitar", negocio: d.negocio.id, url }).then(() => { setError(null); return alCambiar(); }, (e: unknown) => setError(mensajeDe(e)));
  return (
    <>
      <ul className="tarjeta divide-y divide-borde">
        {d.cuentas.map((c) => (
          <li key={`${c.red}${c.url}`} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{c.nombre} <span className="font-normal text-tenue">{NOMBRE_RED[c.red]}</span></p>
              {c.error ? <p className="text-xs text-naranja">{t("noAbrio", { motivo: c.error })}</p>
                : <p className="text-xs text-tenue">{!c.leida ? t("leyendo") : c.sirve ? t("leida", { n: c.videos, cuando: haceCuanto(c.leida) }) : t("pocos", { n: c.videos })}</p>}
            </div>
            <button type="button" className="boton shrink-0" aria-label={t("quitarA", { nombre: c.nombre })} onClick={() => void quitar(c.url)}>{t("quitar")}</button>
          </li>
        ))}
      </ul>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <SumarCuenta negocio={d.negocio.id} siguiendo={d.cuentas.map((c) => c.url)} alCambiar={alCambiar} />
    </>
  );
}

// ── Qué hacer ───────────────────────────────────────────────────────────────────────────────────────

/** De cada 10 videos así, cuántos destacan; la marca es lo normal en esas cuentas. */
function Medidor({ p }: { p: Patron }) {
  const color = p.estado === "dejar" ? "bg-[#ff9f0a]" : "bg-[#30d158]";
  return (
    <div className="relative h-1.5 w-full rounded-full bg-white/10" aria-hidden>
      <div className={`h-full rounded-full ${color}`} style={{ width: `${p.deCada10 * 10}%` }} />
      <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-white/70" style={{ left: `${p.normal10 * 10}%` }} />
    </div>
  );
}

function GrupoPatrones({ estado, lista }: { estado: "oportunidad" | "comun" | "dejar"; lista: Patron[] }) {
  const t = useTranslations("queFunciona.hacer");
  const forma = useForma();
  if (!lista.length) return null;
  return (
    <section className="tarjeta p-4">
      <h2 className="font-semibold">{t(`${estado}.titulo`)}</h2>
      <p className="mt-0.5 text-sm text-tenue">{t(`${estado}.que`)}</p>
      <ul className="mt-3 space-y-4">
        {lista.slice(0, 3).map((p) => (
          <li key={`${p.rasgo}.${p.valor}`} className="space-y-1.5">
            <p className="text-sm font-medium">{forma(`${p.rasgo}.${p.valor}`)}</p>
            <Medidor p={p} />
            <p className="text-xs text-tenue">{t("cifra", { n: p.deCada10, normal: p.normal10 })} {t("base", { videos: p.videos, cuentas: p.cuentas })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Comprobar({ negocio }: { negocio: string }) {
  const t = useTranslations("queFunciona.comprobar");
  const forma = useForma();
  const [texto, setTexto] = useState("");
  const [segundos, setSegundos] = useState("");
  const [r, setR] = useState<Comprobacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function ver() {
    setOcupado(true);
    setError(null);
    try {
      setR(await postJson<Comprobacion>(API, { accion: "comprobar", negocio, texto, segundos: Number(segundos) || null }));
    } catch (e) {
      setError(mensajeDe(e));
    }
    setOcupado(false);
  }
  return (
    <section className="tarjeta space-y-3 p-4">
      <div>
        <h2 className="font-semibold">{t("titulo")}</h2>
        <p className="mt-0.5 text-sm text-tenue">{t("que")}</p>
      </div>
      <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]" onSubmit={(e) => { e.preventDefault(); void ver(); }}>
        <Campo etiqueta={t("comienzo")}><input className="campo text-base sm:text-sm" value={texto} maxLength={300} placeholder={t("ejemplo")} onChange={(e) => { setTexto(e.target.value); setR(null); }} /></Campo>
        <Campo etiqueta={t("segundos")}><input className="campo text-base sm:text-sm" inputMode="numeric" value={segundos} maxLength={4} placeholder="30" onChange={(e) => { setSegundos(e.target.value.replace(/\D/g, "")); setR(null); }} /></Campo>
        <button type="submit" className="boton boton-primario" disabled={ocupado || texto.trim().length < 3}>{t("ver")}</button>
      </form>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div role="status" className="space-y-2 text-sm">
        {r && <>
          <p className="font-medium">{t(`nivel.${r.nivel}`)}</p>
          {r.apoyo.length > 0 && <ul className="list-disc space-y-1 pl-5 text-tenue">{r.apoyo.map((p) => <li key={`${p.rasgo}.${p.valor}`}>{t("apoyo", { forma: forma(`${p.rasgo}.${p.valor}`), destacan: p.destacan, videos: p.videos })}</li>)}</ul>}
          {r.copia && <p className="text-naranja">{t.rich("copia", { a: (c) => <a className="underline" href={r.copia!.url} target="_blank" rel="noreferrer">{c}</a> })}</p>}
          {r.ejemplos.length > 0 && <p className="text-tenue">{t("ejemplos")} {r.ejemplos.map((e, i) => <span key={e.url}>{i > 0 && " · "}<a className="underline" href={e.url} target="_blank" rel="noreferrer">{e.texto.slice(0, 60)}</a></span>)}</p>}
          <p className="text-xs text-tenue">{t("nota")}</p>
        </>}
      </div>
    </section>
  );
}

function Hacer({ d }: { d: Datos }) {
  const t = useTranslations("queFunciona.hacer");
  const forma = useForma();
  const de = (e: EstadoPatron) => d.patrones.filter((p) => p.estado === e);
  const probado = d.patrones.some((p) => ["oportunidad", "comun", "dejar"].includes(p.estado));
  const parejos = de("parejo");
  const pocos = de("pocos");
  const cambio = (lista: string[]) => lista.map(forma).join(", ");
  return (
    <>
      {d.cambios && (
        <Aviso tipo="info">
          {d.cambios.suben.length > 0 && <p>{t("suben", { que: cambio(d.cambios.suben) })}</p>}
          {d.cambios.bajan.length > 0 && <p>{t("bajan", { que: cambio(d.cambios.bajan) })}</p>}
        </Aviso>
      )}
      {probado ? (
        <div className="grid items-start gap-4 lg:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
          <GrupoPatrones estado="oportunidad" lista={de("oportunidad")} />
          <GrupoPatrones estado="comun" lista={de("comun")} />
          <GrupoPatrones estado="dejar" lista={de("dejar")} />
        </div>
      ) : (
        <div className="tarjeta p-4 text-sm">
          <p className="font-medium">{t("nada")}</p>
          <p className="mt-1 text-tenue">{t("nadaQue", { n: d.videos })}</p>
        </div>
      )}
      <details className="text-sm text-tenue">
        <summary className="cursor-pointer">{t("comoSeMide")}</summary>
        <div className="mt-2 max-w-3xl space-y-2">
          <p>{t("medida", { videos: d.videos, propios: d.propios })}</p>
          {parejos.length > 0 && <p>{t("parejo", { que: cambio(parejos.map((p) => `${p.rasgo}.${p.valor}`)) })}</p>}
          {pocos.length > 0 && <p>{t("pocos", { que: cambio(pocos.map((p) => `${p.rasgo}.${p.valor}`)) })}</p>}
          <p>{t("noSeSabe")}</p>
        </div>
      </details>
    </>
  );
}

// ── Los que destacaron y lo que pregunta la gente ───────────────────────────────────────────────────

function Destacan({ lista }: { lista: Medida[] }) {
  const t = useTranslations("queFunciona.destacan");
  const forma = useForma();
  const { pagina, botones } = usePaginado(lista, [6, 4]);
  if (!lista.length) return <p className="tarjeta p-4 text-sm text-tenue">{t("vacio")}</p>;
  return (
    <>
      <p className="text-sm text-tenue">{t("que")}</p>
      <ul className="tarjeta divide-y divide-borde">
        {pagina.map((m) => (
          <li key={m.url} className="flex items-start gap-4 px-4 py-3">
            <p className="w-16 shrink-0 text-lg font-semibold tabular-nums" title={t("vecesTitulo")}>{numero(m.veces, m.veces < 10 ? 1 : 0)}×</p>
            <div className="min-w-0 flex-1">
              <a className="line-clamp-2 break-words text-sm font-medium hover:underline" href={m.url} target="_blank" rel="noreferrer">{m.texto || t("sinTexto")}</a>
              <p className="mt-0.5 text-xs text-tenue">{[m.propia ? t("tuyo") : m.cuenta, m.rasgos.comienzo && forma(`comienzo.${m.rasgos.comienzo}`)].filter(Boolean).join(" · ")}</p>
            </div>
          </li>
        ))}
      </ul>
      {botones}
    </>
  );
}

function Preguntas({ lista, negocio }: { lista: PreguntaGente[]; negocio: string }) {
  const t = useTranslations("queFunciona.preguntas");
  const [guardadas, setGuardadas] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const { pagina, botones } = usePaginado(lista, [6, 4]);
  if (!lista.length) return <p className="tarjeta p-4 text-sm text-tenue">{t("vacio")}</p>;
  const guardar = (texto: string) => postJson("/api/memoria", { negocio, cambio: { accion: "idea", texto: texto.slice(0, 200), origen: "competencia" } })
    .then(() => { setError(null); setGuardadas((g) => new Set(g).add(texto)); }, (e: unknown) => setError(mensajeDe(e)));
  return (
    <>
      <p className="text-sm text-tenue">{t("que")}</p>
      <ul className="tarjeta divide-y divide-borde">
        {pagina.map((p) => (
          <li key={p.texto} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm">{p.texto}</p>
              <p className="mt-0.5 text-xs text-tenue">{t(`tipo.${p.tipo}`)} · {t("apoyo", { n: p.meGusta })} · <a className="underline" href={p.url} target="_blank" rel="noreferrer">{t("video")}</a></p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" className="boton" disabled={guardadas.has(p.texto)} onClick={() => void guardar(p.texto)}><span aria-live="polite">{guardadas.has(p.texto) ? t("guardada") : t("guardar")}</span></button>
              <Link className="boton boton-primario" href={`/nuevo?tema=${encodeURIComponent(p.texto)}`}>{t("hacer")}</Link>
            </div>
          </li>
        ))}
      </ul>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {botones}
    </>
  );
}

// ── La página ───────────────────────────────────────────────────────────────────────────────────────

export function QueFunciona() {
  const t = useTranslations("queFunciona");
  const { lista, error: errorNegocios } = useNegocios();
  const negocio = lista ? negocioActivo(lista) : null;
  return (
    <div className="space-y-6">
      {!lista && <><Cabecera />{errorNegocios ? <Aviso tipo="error">{errorNegocios}</Aviso> : <Cargando />}</>}
      {lista && !negocio && <><Cabecera /><Vacio texto={t("sinNegocio")} accion={{ texto: t("crearNegocio"), href: "/negocios" }} ejemplo={t("ejemplo")} /></>}
      {negocio && <DeNegocio key={negocio.id} id={negocio.id} />}
    </div>
  );
}

function Cabecera({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("queFunciona");
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p>{t("intro")}</p>
      </div>
      {children}
    </header>
  );
}

function DeNegocio({ id }: { id: string }) {
  const t = useTranslations("queFunciona");
  const { datos: d, error, recargar } = useSondeo<Datos>(`${API}?negocio=${encodeURIComponent(id)}`, (x) => (x?.leyendo ? 2500 : 60_000));
  const [fallo, setFallo] = useState<string | null>(null);
  const leer = () => postJson(API, { accion: "leer", negocio: id }).then(() => { setFallo(null); return recargar(); }, (e: unknown) => setFallo(mensajeDe(e)));
  return (
    <>
      <Cabecera>
        {d && d.cuentas.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-tenue" role="status">{d.leyendo ? t("leyendo") : d.medido ? t("alDia", { cuando: haceCuanto(d.medido) }) : ""}</span>
            <button type="button" className="boton" disabled={d.leyendo} onClick={() => void leer()}>{t("actualizar")}</button>
          </div>
        )}
      </Cabecera>
      {(fallo || (error && !d)) && <Aviso tipo="error">{fallo ?? error}</Aviso>}
      {!d && !error && <Cargando />}
      {d && (d.cuentas.length ? <ConCuentas d={d} alCambiar={recargar} /> : (
        <>
          <p className="max-w-2xl text-sm">{t("empezar", { nombre: d.negocio.nombre })}</p>
          <SumarCuenta negocio={id} siguiendo={[]} alCambiar={recargar} />
        </>
      ))}
    </>
  );
}

function ConCuentas({ d, alCambiar }: { d: Datos; alCambiar: () => Promise<unknown> }) {
  const t = useTranslations("queFunciona");
  return (
    <>
      {!d.videos && d.leyendo && <Cargando>{t("primeraVez")}</Cargando>}
      <Secciones grupo="funciona" etiqueta={t("titulo")} porDefecto={d.videos ? "hacer" : "cuentas"} items={[
        { id: "hacer", titulo: t("pestanas.hacer"), contenido: <Hacer d={d} /> },
        { id: "comprobar", titulo: t("pestanas.comprobar"), contenido: <Comprobar negocio={d.negocio.id} /> },
        { id: "destacan", titulo: t("pestanas.destacan"), contenido: <Destacan lista={d.destacan} /> },
        { id: "preguntas", titulo: t("pestanas.preguntas"), contenido: <Preguntas lista={d.preguntas} negocio={d.negocio.id} /> },
        { id: "cuentas", titulo: t("pestanas.cuentas"), aviso: d.cuentas.some((c) => c.error), contenido: <Cuentas d={d} alCambiar={alCambiar} /> },
      ]} />
    </>
  );
}
