"use client";
/**
 * Asistente de clips para alguien que no sabe nada de video: 1) elige tu video, 2) elige un momento
 * (con vista previa), 3) ajusta y crea. El paso vive en la URL (?fuente=…&momento=…).
 */
import { Icono } from "./iconos-secciones";
import { guardarPermiso, leerPermiso } from "@/lib/permiso-canal";
import { SelectorModelo } from "@/components/selector-modelo";
import { valoresPara } from "@/lib/presets";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { usePerfil } from "./use-perfil";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AVISO_DESPERTANDO, Aviso, Barra, CIRCULO_PASO, CLASE_PASO, MotorApagado, archivo, numero, pedir, postJson, segundos, useSondeo, LineaFalta } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { SugerenciasBusqueda } from "./sugerencias-busqueda";
import { sugerirGlosario, sumarAlGlosario } from "@/lib/glosario";
import { useMemoria } from "./use-memoria";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
import { explicarError, ERROR_GENERICO } from "@/lib/textos";
import { useIrAlAncla } from "./ir-al-ancla";
import { usePaginado } from "./ventanas";

interface Vista { video: string; poster: string; desde: number; hasta: number }
interface Candidato { n: number; inicio: number; fin: number; puntaje: number; motivos: string[]; texto?: string; vista?: Vista }
interface Fuente {
  id: string;
  info: { url: string; src?: string; titulo: string; canal: string | null; plataforma: string | null; duracion: number };
  candidatos: Candidato[] | null;
  idioma: string | null;
  /** Con qué opciones se buscó (análisis viejos: sin el dato). */
  opciones?: { top: number; min: number; max: number } | null;
  /** Segundos que se revisaron (menos que la duración si el video pasa del tope). */
  revisado?: number;
  negocioId?: string | null;
}
interface TrabajoM {
  id: string; estado: string; etapa: string; progreso: number; error: string | null;
  payload: PedidoAnalisis; resultado: { fuente?: string } | null;
}
interface PedidoAnalisis { src?: string; idioma?: string; top?: number; min?: number; max?: number; maxMinutos?: number }
interface Datos { fuentes: Fuente[]; trabajos: TrabajoM[]; workerVivo: boolean; escritorio?: boolean }
interface Tendencia { url: string; titulo: string; canal: string; vistas: number; horas: number; vistasPorHora: number; minutos: number; loMasVisto: boolean; fueDirecto: boolean }

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Los motivos del puntaje, dichos como los diría una persona (el texto es «media.clips.motivos.<id>»). */
function motivoSimple(m: string): "grito" | "masVisto" | "chat" | "emocion" | "energia" {
  if (m.startsWith("pico de sonoridad")) return "grito";
  if (m.startsWith("lo más visto")) return "masVisto";
  if (m.startsWith("pico del chat")) return "chat";
  if (/palabras de emoción/.test(m)) return "emocion";
  return "energia";
}

function estrellas(c: Candidato, todos: Candidato[]): number {
  const orden = [...todos].sort((a, b) => b.puntaje - a.puntaje);
  const i = orden.findIndex((x) => x.n === c.n);
  return i < Math.ceil(orden.length / 3) ? 3 : i < Math.ceil((orden.length * 2) / 3) ? 2 : 1;
}

export function PaginaClips() {
  const tr = useTranslations("media.clips");
  const router = useRouter();
  const ruta = usePathname();
  const q = useSearchParams();
  const fuenteId = q.get("fuente");
  const momento = q.get("momento") ? Number(q.get("momento")) : null;
  const trabajoPedido = q.get("trabajo"); // el análisis que el paso 1 sigue al volver de «Revisar todo»
  const { datos, recargar } = useSondeo<Datos>("/api/clips", 3000, ["trabajos", "motor"]);
  const ir = (f: string | null, m: number | null = null, trabajo: string | null = null) => {
    const p = new URLSearchParams();
    if (f) p.set("fuente", f);
    if (m) p.set("momento", String(m));
    if (trabajo) p.set("trabajo", trabajo);
    router.push(p.size ? `${ruta}?${p}` : ruta);
  };
  const fuente = datos?.fuentes.find((f) => f.id === fuenteId) ?? null;
  const cand = fuente?.candidatos?.find((c) => c.n === momento) ?? null;
  const paso = cand ? 3 : fuente ? 2 : 1;

  function seleccionMomento() {
    return (
      datos && paso === 3 && fuente && cand && <Paso3 f={fuente} c={cand} volver={() => ir(fuente.id)} />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <p className="text-sm text-tenue">{tr("texto")}</p>
      </div>
      <Pasos actual={paso} ir={(n) => (n === 1 ? ir(null) : n === 2 && fuente ? ir(fuente.id) : undefined)} />
      {datos && !datos.workerVivo && <MotorApagado escritorio={datos.escritorio} />}
      {!datos && <p className="text-tenue">{tr("cargando")}</p>}
      {datos && paso === 1 && <Paso1 datos={datos} recargar={recargar} elegir={(id) => ir(id)} trabajoInicial={trabajoPedido} />}
      {datos && paso === 2 && fuente && <Paso2 f={fuente} elegir={(n) => ir(fuente.id, n)} volver={(trabajo) => ir(null, null, trabajo ?? null)} />}
      {seleccionMomento()}
      {datos && fuenteId && !fuente && <Aviso tipo="error">{tr.rich("noEncuentro", { volver: (c) => <button className="underline" onClick={() => ir(null)}>{c}</button> })}</Aviso>}
    </div>
  );
}

function Pasos({ actual, ir }: { actual: number; ir: (n: number) => void }) {
  const tr = useTranslations("media.clips");
  const nombres = [tr("pasos.uno"), tr("pasos.dos"), tr("pasos.tres")];
  return (
    <ol className="flex flex-wrap gap-2 text-sm" aria-label={tr("pasos.etiqueta")}>
      {nombres.map((n, i) => {
        const k = i + 1;
        const hecho = k < actual;
        return (
          <li key={k}>
            <button type="button" disabled={!hecho} onClick={() => ir(k)} aria-current={k === actual ? "step" : undefined}
              className={`flex items-center gap-2 rounded-full px-2 py-1 ${CLASE_PASO[k === actual ? "actual" : hecho ? "hecho" : "pendiente"]}`}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${CIRCULO_PASO[k === actual ? "actual" : hecho ? "hecho" : "pendiente"]}`}>{hecho ? "✓" : k}</span>{n}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Paso 1 ---------------------------------------------------------------------------------------

export function Paso1({ datos, recargar, elegir, trabajoInicial = null }: { datos: Datos; recargar: () => Promise<void>; elegir: (id: string) => void; trabajoInicial?: string | null }) {
  const tr = useTranslations("media.clips");
  useIrAlAncla(datos.fuentes.length > 0);
  const [modo, setModo] = useState<"enlace" | "archivo">("enlace");
  const [url, setUrl] = useState("");
  const [idioma, setIdioma] = useState("es");
  const { perfil } = usePerfil();
  const idiomaNegocio = perfil && valoresPara(perfil, "clips").idioma;
  const [min, setMin] = useState(15);
  const [max, setMax] = useState(40);
  const [subida, setSubida] = useState<number | null>(null);
  // UX-24: al volver de «Revisar todo el video» sigue ese análisis (avance, ir a los momentos o el fallo).
  const [esperando, setEsperando] = useState<string | null>(trabajoInicial);
  const [error, setError] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const trabajo = datos.trabajos.find((t) => t.id === esperando);
  // UX-03: si el análisis falla o se cancela, los botones vuelven a funcionar sin recargar.
  const ocupado = Boolean(esperando) && (!trabajo || trabajo.estado === "pendiente" || trabajo.estado === "corriendo");
  useEffect(() => {
    // Al pasar al paso 2 este componente se desmonta: basta con navegar.
    if (trabajo?.estado === "hecho" && trabajo.resultado?.fuente) elegir(trabajo.resultado.fuente);
  }, [trabajo, elegir]);

  async function buscarEnlace(e?: React.FormEvent, u?: string) {
    e?.preventDefault();
    setError(null);
    try {
      await analizar({ src: (u ?? url).trim(), idioma, min, max });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function analizar(pedido: PedidoAnalisis & { src: string }) {
    const r = await postJson<{ trabajo: string }>("/api/clips/momentos", pedido);
    setEsperando(r.trabajo);
    void recargar();
  }

  /** «Volver a intentar» con lo mismo que se pidió (sirve también para un archivo ya subido). */
  async function reintentar(t: TrabajoM) {
    setError(null);
    try {
      if (!t.payload.src) throw new Error(tr("noSeCual"));
      await analizar({ src: t.payload.src, idioma: t.payload.idioma, top: t.payload.top, min: t.payload.min, max: t.payload.max, maxMinutos: t.payload.maxMinutos });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function subir(f: File) {
    setError(null);
    setSubida(0);
    const x = new XMLHttpRequest();
    x.open("POST", `/api/clips/subir?${new URLSearchParams({ nombre: f.name, idioma, min: String(min), max: String(max) })}`);
    x.upload.onprogress = (ev) => ev.lengthComputable && setSubida(ev.loaded / ev.total);
    x.onload = () => {
      setSubida(null);
      try {
        const r = JSON.parse(x.responseText) as { trabajo?: string; error?: string };
        if (x.status >= 400 || !r.trabajo) setError(r.error ?? tr("noPudeRecibir"));
        else {
          setEsperando(r.trabajo);
          void recargar();
        }
      } catch {
        setError(x.status === 413 ? tr("demasiadoGrande") : tr("noPudeRecibir"));
      }
    };
    x.onerror = () => {
      setSubida(null);
      setError(tr("subidaCortada"));
    };
    x.send(f);
  }

  const enCurso = datos.trabajos.filter((t) => t.estado === "pendiente" || t.estado === "corriendo");
  const fallo = trabajo && ["fallido", "interrumpido", "cancelado"].includes(trabajo.estado) ? trabajo : null;
  const conMomentos = datos.fuentes.filter((f) => f.candidatos?.length);
  const { visibles: anteriores = [], barra, vacio } = useDeNegocio(conMomentos);
  const { pagina, botones } = usePaginado(anteriores, [10, 6], "", (f) => `fuente-${f.id}`, "geeper:por-ventana:clips");

  function clipsAnteriores() {
    return (
      conMomentos.length > 0 && (
        <details className="space-y-3">
          <summary className="cursor-pointer font-medium">{tr("verAnteriores", { n: anteriores.length })}</summary>
          {barra}
          {vacio}
          <ul className="grid gap-3 sm:grid-cols-2">
            {pagina.map((f) => {
              const poster = f.candidatos!.find((c) => c.vista)?.vista?.poster;
              return (
                <li key={f.id} id={`fuente-${f.id}`}>
                  <button type="button" onClick={() => elegir(f.id)} className="tarjeta flex w-full items-center gap-3 p-3 text-left hover:border-cyan-700">
                    {poster
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={archivo(poster)} alt="" className="h-16 w-28 shrink-0 rounded object-cover" />
                      : <span className="grid h-16 w-28 shrink-0 place-items-center rounded bg-fondo text-tenue" aria-hidden><Icono ruta="/clips" className="h-6 w-6" /></span>}
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{f.info.titulo}</span>
                      <span className="block text-xs text-tenue">{f.info.canal ?? tr("videoTuyo")} · {tr("momentos", { n: f.candidatos!.length })}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {botones}
        </details>
      )
    );
  }

  function ajustes() {
    return (
      <details className="rounded-lg border border-borde p-3 text-sm">
        <summary className="cursor-pointer text-tenue">{tr("ajustes")}</summary>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <div>
            <label className="etiqueta" htmlFor="idioma">{tr("idiomaPregunta")}</label>
            <select id="idioma" className="campo" value={idioma} onChange={(e) => setIdioma(e.target.value)}>
              <option value="es">{tr("idiomas.es")}</option><option value="en">{tr("idiomas.en")}</option><option value="pt">{tr("idiomas.pt")}</option>
            </select>
            {perfil && idiomaNegocio && idiomaNegocio !== idioma && <button type="button" className="text-xs text-enlace underline" onClick={() => setIdioma(idiomaNegocio)}>{perfil.nombre} · {idiomaNegocio.toUpperCase()}</button>}
          </div>
          <div><label className="etiqueta" htmlFor="min">{tr("clipCorto")}</label><input id="min" type="number" className="campo w-24" value={min} min={3} max={120} onChange={(e) => setMin(Number(e.target.value))} /></div>
          <div><label className="etiqueta" htmlFor="max">{tr("clipLargo")}</label><input id="max" type="number" className="campo w-24" value={max} min={3} max={180} onChange={(e) => setMax(Number(e.target.value))} /></div>
        </div>
      </details>
    );
  }

  return (
    <div className="space-y-6">
      <section className="tarjeta space-y-4 p-5">
        <div className="flex gap-2" role="radiogroup" aria-label={tr("deDonde")}>
          {(["enlace", "archivo"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => setModo(m)} className="opcion">
              {m === "enlace" ? tr("pegarEnlace") : tr("subirVideo")}
            </button>
          ))}
        </div>
        {modo === "enlace" ? (
          <form onSubmit={buscarEnlace} className="space-y-2">
            <label className="etiqueta" htmlFor="url">{tr("enlaceDelVideo")}</label>
            <input id="url" className="campo" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" required />
            <p className="text-xs text-tenue">{tr("tieneQueSerPublicado")}</p>
            <button className="boton boton-primario" disabled={!url.trim() || ocupado} aria-describedby={url.trim() ? undefined : "clips-falta"}>{tr("buscarMomentos")}</button>
            <LineaFalta id="clips-falta" faltan={url.trim() ? [] : [tr("faltaEnlace")]} />
          </form>
        ) : (
          <div
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastrando(false); const f = e.dataTransfer.files[0]; if (f) subir(f); }}
            className={`grid place-items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center ${arrastrando ? "border-cyan-500 bg-cyan-950/30" : "border-borde"}`}>
            <p className="text-base">{tr("arrastra")}</p>
            <p className="text-sm text-tenue">{tr("o")}</p>
            <button type="button" className="boton boton-primario" disabled={subida !== null || ocupado} onClick={() => entrada.current?.click()}>{tr("elegirArchivo")}</button>
            <input ref={entrada} type="file" accept="video/*" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} />
            <p className="text-xs text-tenue">{tr("grabacionTuya")}</p>
          </div>
        )}
        {subida !== null && (
          <div className="space-y-1 text-sm"><p>{tr("subiendo", { n: Math.round(subida * 100) })}</p><Barra valor={subida} /></div>
        )}
        {ajustes()}
        {error && <Aviso tipo="error">{error}</Aviso>}
        {fallo && <FalloAnalisis t={fallo} reintentar={() => void reintentar(fallo)} ocupado={ocupado} />}
      </section>

      {enCurso.map((t) => <TarjetaAnalisis key={t.id} t={t} fuentes={datos.fuentes} mio={t.id === esperando} />)}

      {clipsAnteriores()}

      <Radar alElegir={(u) => { setModo("enlace"); setUrl(u); void buscarEnlace(undefined, u); }} />
    </div>
  );
}

/** UX-03: por qué no se pudo, en palabras simples, con «Volver a intentar» y el detalle plegado. */
export function FalloAnalisis({ t, reintentar, ocupado = false }: { t: Pick<TrabajoM, "estado" | "error">; reintentar: () => void; ocupado?: boolean }) {
  const tr = useTranslations("media.clips");
  const fr = useFraseServidor();
  const { simple, detalle } = explicarError(t.error);
  const texto = t.estado === "cancelado"
    ? tr("analisisCancelado")
    : t.estado === "interrumpido"
      ? tr("analisisCortado")
      : simple === ERROR_GENERICO ? tr("noPudeAbrir") : fr(simple, true);
  return (
    <Aviso tipo="error">
      <p>{texto}</p>
      <button type="button" className="boton mt-2" disabled={ocupado} onClick={reintentar}>{tr("volverAIntentar")}</button>
      {detalle && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-tenue">{tr("verDetalles")}</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all">{detalle}</pre>
        </details>
      )}
    </Aviso>
  );
}

/** Nombre del video que se está analizando: su título si ya se sabe, si no el archivo o el enlace. */
export function nombreAnalisis(src: string | undefined, fuentes: Pick<Fuente, "info">[], sinNombre = ""): string {
  if (!src) return sinNombre;
  const f = fuentes.find((x) => x.info.src === src || x.info.url === src);
  if (f?.info.titulo) return f.info.titulo;
  if (!/^https?:\/\//i.test(src)) return (src.split(/[\\/]/).pop() ?? src).replace(/^[a-f0-9]{8,}-/, "");
  return src.replace(/^https?:\/\/(www\.)?/i, "");
}

/** El traductor de «media.clips.etapa» (en las pruebas, uno creado con los mensajes). */
export type TraductorEtapaClip = ReturnType<typeof useTranslations<"media.clips.etapa">>;

/** UX-34: el paso en curso en palabras simples; con un archivo subido nunca dice «Bajando». */
export function etapaClip(etapa: string, estado: string, src: string | undefined, t: TraductorEtapaClip, etapaSimple: (etapa: string, estado?: string) => string): string {
  if (estado === "pendiente") return t("enFila");
  const archivoPropio = Boolean(src) && !/^https?:\/\//i.test(src!);
  // Trabajos de antes de que el worker avisara cada paso.
  if (/^Trayendo la fuente/i.test(etapa)) return archivoPropio ? t("midiendoArchivo") : t("bajandoYMidiendo");
  if (archivoPropio && /^Bajando/i.test(etapa)) return t("abriendo");
  return etapaSimple(etapa, estado);
}

function TarjetaAnalisis({ t, fuentes, mio }: { t: TrabajoM; fuentes: Fuente[]; mio: boolean }) {
  const tr = useTranslations("media.clips");
  const te = useTranslations("media.clips.etapa");
  const etapaSimple = useEtapaSimple();
  const archivoPropio = Boolean(t.payload.src) && !/^https?:\/\//i.test(t.payload.src!);
  return (
    <section className="tarjeta space-y-2 p-4" aria-live="polite">
      <p className="font-medium">{tr("analizando", { nombre: nombreAnalisis(t.payload.src, fuentes, tr("tuVideo")), mio: mio ? "si" : "no" })}</p>
      <p className="text-sm text-tenue">{etapaClip(t.etapa, t.estado, t.payload.src, te, etapaSimple)}</p>
      <Barra valor={Math.max(0.03, t.progreso)} etiqueta={tr("avanceAnalisis")} />
      <p className="text-xs text-tenue">
        {tr("puedeTardar", { archivo: archivoPropio ? "si" : "no" })}
      </p>
    </section>
  );
}

function Radar({ alElegir }: { alElegir: (url: string) => void }) {
  const tr = useTranslations("media.clips");
  const [q, setQ] = useState("gta 6");
  const [res, setRes] = useState<Tendencia[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function buscar(consulta: string) {
    setCargando(true);
    setError(null);
    try {
      setRes((await pedir<{ videos: Tendencia[] }>(`/api/clips/tendencias?q=${encodeURIComponent(consulta)}&horas=24`)).videos);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCargando(false);
    }
  }
  function medir(e: React.FormEvent) {
    e.preventDefault();
    void buscar(q);
  }
  function elegirSugerencia(s: string) {
    setQ(s);
    if (!cargando) void buscar(s);
  }
  return (
    <details className="tarjeta p-4">
      <summary className="cursor-pointer font-medium">{tr("radarTitulo")}</summary>
      <form onSubmit={medir} className="mt-3 flex flex-wrap items-end gap-3">
        <div className="grow"><label className="etiqueta" htmlFor="q">{tr("tema")}</label><input id="q" className="campo" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="boton" disabled={cargando || !q.trim()}>{cargando ? tr("buscando") : tr("buscarYoutube")}</button>
      </form>
      {!cargando && <SugerenciasBusqueda consulta={q} alElegir={elegirSugerencia} texto={tr("tocaUna")} />}
      {error && <div className="mt-3"><Aviso tipo="error">{error}</Aviso></div>}
      {res && (
        <div className="mt-3 space-y-2">
          {res.length === 0 && <p className="text-sm text-tenue">{tr("sinVideos24")}</p>}
          <ul className="space-y-2">
            {res.map((v) => (
              <li key={v.url} className="flex flex-wrap items-center gap-3 rounded-lg border border-borde p-2 text-sm">
                <span className="min-w-0 grow">
                  <a className="hover:underline" href={v.url} target="_blank" rel="noreferrer">{v.titulo}</a>
                  <span className="block text-xs text-tenue">{tr("vistaDeVideo", { canal: v.canal, vistas: numero(v.vistasPorHora), horas: v.horas, duracion: segundos(v.minutos * 60) })}</span>
                </span>
                <button type="button" className="boton" onClick={() => alElegir(v.url)}>{tr("usarEsteVideo")}</button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-tenue">{tr("modaNoPermiso")}</p>
        </div>
      )}
    </details>
  );
}

// ---- Paso 2 ---------------------------------------------------------------------------------------

function Paso2({ f, elegir, volver }: { f: Fuente; elegir: (n: number) => void; volver: (trabajo?: string) => void }) {
  const tr = useTranslations("media.clips");
  const cands = f.candidatos ?? [];
  const orden = [...cands].sort((a, b) => b.puntaje - a.puntaje);
  const sinVista = cands.some((c) => !c.vista);
  const [reanalizando, setReanalizando] = useState(false);
  const [errorTodo, setErrorTodo] = useState<string | null>(null);
  const corto = revisadoParcial(f);
  async function revisarTodo() {
    setReanalizando(true);
    setErrorTodo(null);
    try {
      const r = await postJson<{ trabajo: string }>("/api/clips/momentos", pedidoOtraVez(f, Math.min(600, Math.ceil(f.info.duracion / 60) + 1)));
      volver(r.trabajo); // el paso 1 enseña el avance de ese trabajo
    } catch (err) {
      setErrorTodo(err instanceof Error ? err.message : String(err));
      setReanalizando(false);
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="text-lg font-medium">{f.info.titulo}</h2>
        <span className="text-sm text-tenue">{f.info.canal ?? tr("videoTuyo")} · {segundos(f.info.duracion)}</span>
        <button type="button" className="boton ml-auto" onClick={() => volver()}>{tr("elegirOtroVideo")}</button>
      </div>
      {corto && (
        <Aviso tipo="info">
          <p>{tr("revisadoSolo", { duracion: segundos(f.info.duracion), parte: corto.tipo, tiempo: corto.tipo === "primeros" ? segundos(corto.segundos) : "" })}</p>
          <button type="button" className="boton mt-2" disabled={reanalizando} onClick={() => void revisarTodo()}>
            {reanalizando ? tr("pidiendo") : tr("revisarTodo")}
          </button>
          {errorTodo && <p className="mt-1 text-red-300">{errorTodo}</p>}
        </Aviso>
      )}
      {cands.length === 0 ? (
        <Aviso tipo="alerta">{tr("sinMomentos")}</Aviso>
      ) : (
        <p className="text-sm text-tenue">{tr("encontre", { n: cands.length })}</p>
      )}
      {sinVista && (
        <Aviso tipo="info">
          {tr("antesDeVistas")}{" "}
          <button type="button" className="underline" disabled={reanalizando} onClick={() => { setReanalizando(true); void postJson("/api/clips/momentos", pedidoOtraVez(f)); }}>
            {reanalizando ? tr("analizandoOtraVez") : tr("analizarOtraVez")}
          </button>
        </Aviso>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {orden.map((c) => (
          <li key={c.n} className="tarjeta overflow-hidden">
            <VistaMomento c={c} />
            <div className="space-y-2 p-3">
              <div className="flex items-center gap-2">
                <span aria-label={tr("estrellas", { n: estrellas(c, cands) })} className="text-amber-300">{"★".repeat(estrellas(c, cands))}<span className="text-[#3a4255]">{"★".repeat(3 - estrellas(c, cands))}</span></span>
                <span className="text-xs text-tenue">{tr("enElMinuto", { minuto: mmss(c.inicio), duracion: segundos(c.fin - c.inicio) })}</span>
              </div>
              <ul className="text-sm">{[...new Set(c.motivos.map(motivoSimple))].map((m) => <li key={m}>• {tr(`motivos.${m}`)}</li>)}</ul>
              {c.texto && <p className="line-clamp-3 text-sm text-tenue">«{c.texto}»</p>}
              <button type="button" className="boton boton-primario w-full justify-center" onClick={() => elegir(c.n)}>{tr("usarMomento")}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * UX-24: pedir otra vez el análisis de una fuente con lo mismo de antes: lo que pegó la persona (no la
 * `webpage_url`, que daría otra fuente), su idioma y sus duraciones de clip.
 */
export function pedidoOtraVez(f: Pick<Fuente, "info" | "idioma" | "opciones">, maxMinutos?: number): PedidoAnalisis & { src: string } {
  return {
    src: f.info.src ?? f.info.url,
    idioma: f.idioma ?? "es",
    ...(f.opciones ? { top: f.opciones.top, min: f.opciones.min, max: f.opciones.max } : {}),
    ...(maxMinutos ? { maxMinutos } : {}),
  };
}

/** UX-24: si de un video largo se revisó sólo una parte, cuál (la primera hora y media, o los primeros N segundos); si no, null. */
export function revisadoParcial(f: Pick<Fuente, "info" | "revisado">): { tipo: "hora" } | { tipo: "primeros"; segundos: number } | null {
  const revisado = f.revisado ?? Math.min(f.info.duracion, 90 * 60);
  if (f.info.duracion - revisado < 60) return null;
  if (Math.abs(revisado - 5400) < 30) return { tipo: "hora" };
  return { tipo: "primeros", segundos: revisado };
}

/** Miniatura que, al darle play, reproduce sólo el momento (dentro de la vista previa con aire). */
function VistaMomento({ c }: { c: Candidato }) {
  const tr = useTranslations("media.clips");
  const ref = useRef<HTMLVideoElement>(null);
  if (!c.vista) return <div className="grid aspect-video place-items-center bg-fondo text-sm text-tenue">{tr("sinVistaPrevia")}</div>;
  const v = c.vista;
  return (
    <video ref={ref} src={archivo(v.video)} poster={archivo(v.poster)} controls preload="none" className="aspect-video w-full bg-black"
      onPlay={(e) => { const t = e.currentTarget; if (t.currentTime < c.inicio - v.desde - 0.5 || t.currentTime >= c.fin - v.desde) t.currentTime = c.inicio - v.desde; }}
      onTimeUpdate={(e) => { const t = e.currentTarget; if (t.currentTime >= c.fin - v.desde) t.pause(); }} />
  );
}

// ---- Paso 3 ---------------------------------------------------------------------------------------

/** El nombre y para quién es cada estilo: «media.clips.estilos.<id>». */
const ESTILOS = ["react", "cara", "contener"] as const;

function Dibujo({ id }: { id: string }) {
  const caja = "mx-auto grid h-24 w-14 overflow-hidden rounded border border-borde bg-fondo";
  if (id === "react") return <span className={`${caja} grid-rows-[38%_62%]`} aria-hidden><span className="grid place-items-center bg-[#334155] text-white"><Icono ruta="cara" className="size-5" /></span><span className="bg-gradient-to-br from-emerald-700 to-cyan-800" /></span>;
  if (id === "cara") return <span className={`${caja} place-items-center bg-[#334155] text-white`} aria-hidden><Icono ruta="cara" className="size-7" /></span>;
  if (id === "contener") return <span className={`${caja} place-items-center bg-gradient-to-b from-[#1e293b] to-[#0f172a]`} aria-hidden><span className="h-7 w-full bg-gradient-to-br from-emerald-700 to-cyan-800" /></span>;
  return <span className={`${caja} place-items-center bg-gradient-to-br from-emerald-700 to-cyan-800`} aria-hidden />;
}

/** El texto de cada permiso: «media.clips.permisos.<id>». */
const PERMISOS = ["campania", "escrito", "propio"] as const;

function Paso3({ f, c, volver }: { f: Fuente; c: Candidato; volver: () => void }) {
  const tr = useTranslations("media.clips");
  const idioma = useLocale();
  const { perfil } = usePerfil();
  const [conMarca, setConMarca] = useState(false);
  const tNuevo = useTranslations("nuevo");
  const router = useRouter();
  const ref = useRef<HTMLVideoElement>(null);
  const v = c.vista;
  const desde = v?.desde ?? c.inicio;
  const hasta = v?.hasta ?? c.fin;
  const [inicio, setInicio] = useState(c.inicio);
  const [fin, setFin] = useState(c.fin);
  const [estilo, setEstilo] = useState<string>("react");
  const [formato, setFormato] = useState("9:16");
  const [gancho, setGancho] = useState("");
  const [titulo, setTitulo] = useState("");
  const [ideas, setIdeas] = useState<{ ganchos: string[]; titulo: string | null } | null>(null);
  const [pensando, setPensando] = useState(false);
  const [errorIdeas, setErrorIdeas] = useState<string | null>(null);
  // Quien ya dijo que tiene permiso de un canal no lo repite en cada clip de ese canal.
  const [recordado] = useState(() => leerPermiso(f.info.canal));
  const [tienePermiso, setTienePermiso] = useState(!!recordado || f.info.plataforma === "archivo");
  const [tipoPermiso, setTipoPermiso] = useState<string>(recordado?.tipo ?? (f.info.plataforma === "archivo" ? "propio" : "campania"));
  const [detallePermiso, setDetallePermiso] = useState(recordado?.detalle ?? "");
  // Arranca con las «Palabras que se escriben así» del negocio, hasta que la persona escriba.
  const { datos: delNegocio } = useMemoria();
  const [glosarioEscrito, setGlosario] = useState<string | null>(null);
  const glosario = glosarioEscrito ?? (conMarca ? (delNegocio?.memoria.palabras ?? []).reduce(sumarAlGlosario, "") : "");
  const [mejorarVoz, setMejorarVoz] = useState(true);
  const [prueba, setPrueba] = useState<{ antes: string; despues: string; clave: string } | null>(null);
  const [probando, setProbando] = useState(false);
  const [errorPrueba, setErrorPrueba] = useState<string | null>(null);
  const clavePrueba = `${inicio.toFixed(1)}-${fin.toFixed(1)}`;
  async function escucharPrueba() {
    setProbando(true);
    setErrorPrueba(null);
    try {
      const r = await postJson<{ antes: string; despues: string }>("/api/clips/voz-prueba", { fuenteId: f.id, inicio, fin });
      setPrueba({ ...r, clave: clavePrueba });
    } catch (err) {
      setErrorPrueba(err instanceof Error ? err.message : String(err));
    } finally {
      setProbando(false);
    }
  }
  const sugeridos = sugerirGlosario(f.info.titulo, f.info.canal).filter((s) => !glosario.toLocaleLowerCase(idioma).split(",").map((x) => x.trim()).includes(s.toLocaleLowerCase(idioma)));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dur = fin - inicio;
  const ahora = () => (ref.current ? desde + ref.current.currentTime : inicio);

  function verRecorte() {
    const el = ref.current;
    if (!el) return;
    el.currentTime = inicio - desde;
    void el.play();
  }

  async function sugerir() {
    setPensando(true);
    setErrorIdeas(null);
    try {
      const r = await postJson<{ ganchos: string[]; titulo: string | null }>("/api/clips/ganchos", { fuenteId: f.id, momento: c.n, react: estilo === "react" });
      setIdeas(r);
      if (!gancho && r.ganchos[0]) setGancho(r.ganchos[0]);
    } catch (err) {
      setErrorIdeas(err instanceof Error ? err.message : String(err));
    } finally {
      setPensando(false);
    }
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const permiso = tienePermiso ? `${tr(`permisos.${tipoPermiso as (typeof PERMISOS)[number]}`).toLocaleLowerCase(idioma)}${detallePermiso.trim() ? ` (${detallePermiso.trim()})` : ""}` : undefined;
    try {
      const r = await postJson<{ proyecto: { id: string } }>("/api/clips", {
        fuenteId: f.id, inicio: Math.round(inicio * 10) / 10, fin: Math.round(fin * 10) / 10, encuadre: estilo, formato,
        idioma: f.idioma ?? "es", plantilla: conMarca && perfil ? valoresPara(perfil, "clips").estilo : VIDEO_LIBRE, gancho, titulo: estilo === "react" ? titulo : "", permiso, glosario: glosario.trim() || undefined, mejorarVoz,
      });
      guardarPermiso(f.info.canal, tienePermiso ? { tipo: tipoPermiso, detalle: detallePermiso.trim() } : null);
      router.push(`/proyectos/${r.proyecto.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  function recorteYVoz() {
    return (
      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-medium">{tr("p3.uno")}</h3>
        {v ? (
          <video ref={ref} src={archivo(v.video)} poster={archivo(v.poster)} controls className="w-full rounded bg-black"
            onLoadedMetadata={(e) => { e.currentTarget.currentTime = inicio - desde; }}
            onTimeUpdate={(e) => { if (desde + e.currentTarget.currentTime >= fin) e.currentTarget.pause(); }} />
        ) : <Aviso tipo="info">{tr("p3.sinVista")}</Aviso>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="etiqueta" htmlFor="ini">{tr("p3.empieza", { t: mmss(inicio) })}</label>
            <input id="ini" type="range" className="w-full accent-cyan-500" min={desde} max={hasta} step={0.1} value={inicio}
              onChange={(e) => { const x = Math.min(Number(e.target.value), fin - 3); setInicio(x); if (ref.current) ref.current.currentTime = x - desde; }} />
            {v && <button type="button" className="boton mt-1" onClick={() => setInicio(Math.min(ahora(), fin - 3))}>{tr("p3.empezarAqui")}</button>}
          </div>
          <div>
            <label className="etiqueta" htmlFor="fin">{tr("p3.termina", { t: mmss(fin) })}</label>
            <input id="fin" type="range" className="w-full accent-cyan-500" min={desde} max={hasta} step={0.1} value={fin}
              onChange={(e) => { const x = Math.max(Number(e.target.value), inicio + 3); setFin(x); if (ref.current) ref.current.currentTime = Math.max(0, x - desde - 2); }} />
            {v && <button type="button" className="boton mt-1" onClick={() => setFin(Math.max(ahora(), inicio + 3))}>{tr("p3.terminarAqui")}</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {v && <button type="button" className="boton" onClick={verRecorte}>{tr("p3.verRecorte")}</button>}
          <span className={`text-sm ${dur < 7 || dur > 60 ? "text-amber-300" : "text-tenue"}`}>
            {tr("p3.dura", { tiempo: segundos(dur), nivel: dur < 7 ? "corto" : dur > 60 ? "largo" : "bien" })}
          </span>
        </div>
        <div className="space-y-2 border-t border-borde pt-3">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={mejorarVoz} onChange={(e) => setMejorarVoz(e.target.checked)} />
            <span>{tr("p3.mejorarVoz")}
              <span className="block text-xs text-tenue">{tr("p3.mejorarVozAyuda")}</span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton" disabled={probando} onClick={() => void escucharPrueba()}>
              {probando ? tr("p3.preparando") : prueba && prueba.clave === clavePrueba ? tr("p3.volverAPreparar") : tr("p3.escuchar")}
            </button>
            {prueba && prueba.clave !== clavePrueba && <span className="text-xs text-tenue">{tr("p3.cambiasteRecorte")}</span>}
          </div>
          {errorPrueba && <Aviso tipo="alerta">{tr("p3.noPrueba", { error: errorPrueba })}</Aviso>}
          {prueba && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="etiqueta">{tr("p3.antes")}</span>
                <audio controls preload="none" src={archivo(prueba.antes)} className="w-full" />
              </div>
              <div>
                <span className="etiqueta">{tr("p3.despues")}</span>
                <audio controls preload="none" src={archivo(prueba.despues)} className="w-full" />
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  function ganchoDelClip() {
    return (
      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-medium">{tr("p3.tres")}</h3>
        <p className="text-sm text-tenue">{tr("p3.fraseAyuda")}</p>
        <div className="flex flex-wrap gap-2">
          <input aria-label={tr("p3.gancho")} className="campo grow" value={gancho} maxLength={160} onChange={(e) => setGancho(e.target.value)} placeholder={tr("p3.ganchoEj")} />
          <SelectorModelo tarea="ganchos" />
          <button type="button" className="boton" disabled={pensando || !c.texto} onClick={() => void sugerir()} title={!c.texto ? tr("p3.sinPalabras") : undefined}>
            {pensando ? tr("p3.pensando") : tr("p3.sugerir")}
          </button>
          {pensando && <span className="self-center text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>}
        </div>
        {errorIdeas && <Aviso tipo="alerta">{errorIdeas}</Aviso>}
        {ideas && ideas.ganchos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {ideas.ganchos.map((g) => (
              <button key={g} type="button" aria-pressed={gancho === g} onClick={() => setGancho(g)} className="opcion rounded-full">{g}</button>
            ))}
          </div>
        )}
        {estilo === "react" && (
          <div>
            <label className="etiqueta" htmlFor="titulo">{tr("p3.tituloFijo")}</label>
            <div className="flex flex-wrap gap-2">
              <input id="titulo" className="campo grow" value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} placeholder={tr("p3.tituloEj")} />
              {ideas?.titulo && <button type="button" className="boton" onClick={() => setTitulo(ideas.titulo!)}>{tr("p3.usar", { titulo: ideas.titulo })}</button>}
            </div>
          </div>
        )}
        <p className="text-xs text-tenue">{tr("p3.describe")}</p>
      </section>
    );
  }

  return (
    <form onSubmit={crear} className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-medium">{tr("ajustaTuClip")}</h2>
        <button type="button" className="boton ml-auto" onClick={volver}>{tr("elegirOtroMomento")}</button>
      </div>

      {perfil && <label className="flex gap-2 text-sm"><input type="checkbox" checked={conMarca} onChange={e => { setGlosario(null); setConMarca(e.target.checked); }} />{tNuevo("conNegocio", { nombre: perfil.nombre || tNuevo("miNegocio") })}</label>}
      {recorteYVoz()}

      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-medium">{tr("p3.dos")}</h3>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label={tr("p3.estilo")}>
          {ESTILOS.map((s) => (
            <label key={s} className="opcion-tarjeta p-3 text-center">
              <input type="radio" name="estilo" value={s} checked={estilo === s} onChange={() => setEstilo(s)} className="sr-only" />
              <Dibujo id={s} />
              <span className="mt-2 block font-medium">{tr(`estilos.${s}.nombre`)}</span>
              <span className="block text-xs text-tenue">{tr(`estilos.${s}.para`)}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-tenue">{tr("p3.siNoCara")}</p>
      </section>

      {ganchoDelClip()}

      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-medium">{tr("p3.cuatro")}</h3>
        <p className="text-sm">{tr("p3.tienesPermiso")}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={tienePermiso} onChange={(e) => setTienePermiso(e.target.checked)} />
          {tr("p3.siPermiso")}
        </label>
        {tienePermiso ? (
          <div className="space-y-2 pl-6">
            {PERMISOS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="radio" name="permiso" checked={tipoPermiso === p} onChange={() => setTipoPermiso(p)} /> {tr(`permisos.${p}`)}
              </label>
            ))}
            {tipoPermiso !== "propio" && (
              <input aria-label={tr("p3.dondePermiso")} className="campo" value={detallePermiso} maxLength={200} onChange={(e) => setDetallePermiso(e.target.value)}
                placeholder={tipoPermiso === "campania" ? tr("p3.campania") : tr("p3.dondeAutorizo")} />
            )}
          </div>
        ) : (
          <Aviso tipo="alerta">
            {tr("p3.sinPermiso")}
          </Aviso>
        )}

      <details className="border-t border-borde pt-3">
        <summary className="cursor-pointer font-medium">{tr("p3.nombresDificiles")} <span className="font-normal text-tenue">{tr("p3.opcional")}</span></summary>
        <div className="mt-3 space-y-3">
        <p className="text-sm text-tenue">
          {tr("p3.nombresAyuda")}
        </p>
        <input aria-label={tr("p3.nombresEtiqueta")} className="campo w-full" value={glosario} maxLength={400}
          onChange={(e) => setGlosario(e.target.value)} placeholder={tr("p3.nombresEj")} />
        {sugeridos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-tenue">{tr("p3.delVideo")}</span>
            {sugeridos.map((s) => (
              <button key={s} type="button" className="rounded-full border border-borde px-3 py-1 hover:border-cyan-700"
                onClick={() => setGlosario(sumarAlGlosario(glosario, s))} aria-label={tr("p3.agregar", { nombre: s })}>+ {s}</button>
            ))}
          </div>
        )}
        </div>
      </details>
      </section>

      <details className="text-sm">
        <summary className="cursor-pointer text-tenue">{tr("p3.masOpciones")}</summary>
        <div className="mt-2 flex flex-wrap gap-4">
          <div>
            <label className="etiqueta" htmlFor="formato">{tr("p3.forma")}</label>
            <select id="formato" className="campo" value={formato} onChange={(e) => setFormato(e.target.value)}>
              <option value="9:16">{tr("p3.vertical")}</option><option value="1:1">{tr("p3.cuadrado")}</option><option value="16:9">{tr("p3.horizontal")}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 self-end">
            <input type="radio" name="estilo" checked={estilo === "cubrir"} onChange={() => setEstilo("cubrir")} /> {tr("p3.recortarCentro")}
          </label>
        </div>
      </details>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="boton boton-primario px-5 py-2 text-base" disabled={enviando || dur < 3} aria-describedby={dur < 3 ? "clip-falta" : undefined}>{enviando ? tr("p3.creando") : tr("p3.crear")}</button>
        <LineaFalta id="clip-falta" faltan={dur < 3 ? [tr("p3.faltaTres")] : []} />
        <span className="text-xs text-tenue">{tr("p3.tarda")}</span>
      </div>
    </form>
  );
}
