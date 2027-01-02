"use client";
/**
 * ShadyAI → Mapas de código: el mapa de Archify de cada repo (lo hace el servicio de Linux, scripts/shady/mapas.ts),
 * lo más importante para arreglar con «Pídeselo a ShadyAI», y diagramas que responden una pregunta sobre el repo.
 */
import { useEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { VISTAS, type VisorMapa } from "./shady-visor";
import { armarPedidoArreglo, IDEAS_DIAGRAMA, MAX_PREGUNTA, type CodigoRepetido, type DiagramaMapa, type EstadoMapas, type Hallazgo, type RepoMapa, type TamanoCodigo } from "@/servicios/shady/mapas";
import { Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";
import { AdministrarRepos } from "./shady-repos";
import type { Vista } from "./shady-historial";

const URL = "/api/shady/mapas";
const CLAVE_CAMBIO = "shady:cambio-preparado";

/** Deja listo un pedido para «Cambiar un repo»: lo toma el formulario al abrirse. */
export function prepararCambio(repo: string, pedido: string) {
  try { sessionStorage.setItem(CLAVE_CAMBIO, JSON.stringify({ repo, pedido })); } catch { /* sin almacenamiento */ }
}

/** El pedido preparado, si hay; se borra con `olvidarCambioPreparado` una vez montado el formulario. */
export function leerCambioPreparado(): { repo: string; pedido: string } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CLAVE_CAMBIO) ?? "null") as { repo?: unknown; pedido?: unknown } | null;
    return v && typeof v.repo === "string" && typeof v.pedido === "string" ? { repo: v.repo, pedido: v.pedido } : null;
  } catch {
    return null;
  }
}

export function olvidarCambioPreparado() {
  try { sessionStorage.removeItem(CLAVE_CAMBIO); } catch { /* sin almacenamiento */ }
}

/** La hora de ahora, al día cada medio minuto (para «hace 3 h» sin leer el reloj al pintar). */
function useAhora(): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(i);
  }, []);
  return ahora;
}

/** «Arreglar todo»: el panel lo pone ShadyAI (elegir modelo y empezar la tarea); aquí se arma el pedido. */
type Arreglar = (p: { repo: string; armarPedido: () => Promise<string>; cerrar: () => void }) => React.ReactNode;

type PedirCambio = (repo: string, pedido: string) => void;
type Abrir = (visor: VisorMapa) => void;

const ocupado = (d: EstadoMapas | null) => !!d?.repos.some((r) => r.trabajando || r.diagramas.some((x) => x.estado === "trabajando"));

export function VistaMapas({ id, ir, pedirCambio, arreglar, alCambiarRepos }: { alCambiarRepos: () => void; id?: string; ir: (v: Vista) => void; pedirCambio: PedirCambio; arreglar?: Arreglar }) {
  const t = useTranslations("shadyMapas");
  const { datos, error, recargar } = useSondeo<EstadoMapas>(URL, (d) => (ocupado(d) ? 3000 : 30_000));
  const [administrando, setAdministrando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const abrir = (visor: VisorMapa) => ir({ tipo: "mapas", id, visor });
  const repo = id ? datos?.repos.find((r) => r.repo === id) : undefined;

  async function actualizar(nombre: string) {
    setFallo(null);
    try { await postJson(`${URL}/${encodeURIComponent(nombre)}`, {}); } catch (e) { setFallo(e instanceof Error ? e.message : String(e)); }
    void recargar();
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-6">
      <header className="space-y-1">
        {id && <button type="button" className="pastilla-sutil mb-2" onClick={() => ir({ tipo: "mapas" })}>← {t("volver")}</button>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{id ?? t("titulo")}</h2>
          <button type="button" className="boton text-sm" aria-expanded={administrando} onClick={() => setAdministrando(!administrando)}>
            {t("administrar")}
          </button>
        </div>
        {!id && <p className="text-sm text-tenue">{t("pronto")}</p>}
      </header>
      {administrando && <AdministrarRepos cerrar={() => setAdministrando(false)} alCambiar={() => {
        alCambiarRepos();
        void recargar();
      }} />}
      <Avisos datos={datos} error={error} fallo={fallo} />
      {datos && !repo && <p className="text-sm text-tenue">{t("seleccion")}</p>}
      {datos && !id && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {datos.repos.map((r) => (
            <TarjetaRepo key={r.repo} r={r} instalado={datos.instalado} ir={ir} abrir={abrir} actualizar={() => void actualizar(r.repo)} />
          ))}
        </ul>
      )}
      {datos && id && repo && <DetalleRepo abrir={abrir} r={repo} instalado={datos.instalado} actualizar={() => void actualizar(repo.repo)} recargar={() => void recargar()} pedirCambio={pedirCambio} arreglar={arreglar} />}
    </div>
  );
}

function Avisos({ datos, error, fallo }: { datos: EstadoMapas | null; error: string | null; fallo: string | null }) {
  const t = useTranslations("shadyMapas");
  return (
    <>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {datos && !datos.instalado && <Aviso tipo="alerta">{t("falta")}</Aviso>}
      {!datos && !error && <Cargando>{t("actualizando")}</Cargando>}
    </>
  );
}

function TarjetaRepo({ r, instalado, ir, abrir, actualizar }: { r: RepoMapa; instalado: boolean; ir: (v: Vista) => void; abrir: Abrir; actualizar: () => void }) {
  const t = useTranslations("shadyMapas");
  return (
    <li className="tarjeta flex flex-col gap-2 p-3">
      <button type="button" className="text-left" onClick={() => ir({ tipo: "mapas", id: r.repo })}>
        <p className="truncate font-medium">{r.repo}</p>
        <Estado r={r} />
      </button>
      <Conteos r={r} />
      <div className="mt-auto flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" onClick={() => ir({ tipo: "mapas", id: r.repo })}>{t("abrir")}</button>
        {r.pagina && <button type="button" className="boton" onClick={() => abrir({ repo: r.repo, vista: "completo" })}>{t("verMapaCorto")}</button>}
        <button type="button" className="boton" disabled={r.trabajando || !instalado} onClick={actualizar}>
          {r.trabajando ? t("actualizando") : t("actualizar")}
        </button>
      </div>
    </li>
  );
}

function Estado({ r }: { r: RepoMapa }) {
  const t = useTranslations("shadyMapas");
  const f = useFormatter();
  const ahora = useAhora();
  if (r.trabajando) return <p className="text-xs text-tenue" aria-live="polite">{t("actualizando")}</p>;
  if (r.error) return <p className="break-words text-xs text-red-300">{r.error}</p>;
  if (!r.mapa) return <p className="text-xs text-tenue">{t("sinMapa")}</p>;
  const fecha = new Date(r.mapa.fecha);
  // «Ahora» se mueve cada medio minuto: un mapa recién hecho puede ser de después.
  return <p className="text-xs text-tenue"><time dateTime={r.mapa.fecha}>
    {t("hecho", { fecha: f.relativeTime(fecha, Math.max(ahora, fecha.getTime())) })} · {f.dateTime(fecha, { hour: "2-digit", minute: "2-digit" })}
  </time></p>;
}

function Conteos({ r }: { r: RepoMapa }) {
  const t = useTranslations("shadyMapas");
  if (!r.mapa) return null;
  const { error, warning } = r.mapa.conteos;
  if (!error && !warning) return <p className="text-sm text-emerald-300">{t("todoBien")}</p>;
  return (
    <p className="flex flex-wrap gap-1.5 text-xs">
      {error > 0 && <span className="rounded-full bg-red-900/60 px-2 py-0.5 text-red-100">{t("paraArreglar", { n: error })}</span>}
      {warning > 0 && <span className="rounded-full bg-amber-900/50 px-2 py-0.5 text-amber-100">{t("paraRevisar", { n: warning })}</span>}
    </p>
  );
}

/** Los valores que usan los textos de un hallazgo (todos presentes, para que ningún texto quede a medias). */
function valores(h: Hallazgo): Record<string, string | number> {
  const r = h.ruta?.length ? [...h.ruta, h.ruta[0]].join(" → ") : "";
  return {
    ruta: r, archivo: h.archivo ?? "", linea: h.linea ?? "", funcion: h.funcion ?? "", modulo: h.modulo ?? h.archivo ?? "",
    complejidad: h.complejidad ?? "", lineas: h.lineas ?? "", dependientes: h.dependientes ?? "", dependencias: h.dependencias ?? "", texto: h.texto,
  };
}

type Textos = ReturnType<typeof useTranslations<"shadyMapas">>;

/** Todo lo pendiente (pedido al servicio, no sólo lo que se ve) en un pedido para una sola tarea. */
async function armarPedido(r: RepoMapa, t: Textos): Promise<string> {
  // Si el servidor aún no conoce la lista completa (corre código de antes), basta con lo más importante:
  // el pedido le dice al agente cómo sacar el resto con archify-mapa.
  const lista = await pedir<{ pendientes: Hallazgo[] }>(`${URL}/${encodeURIComponent(r.repo)}/pendientes`)
    .then((d) => d.pendientes)
    .catch(() => (r.mapa?.principales ?? []).filter((h) => h.nivel !== "info"));
  const total = r.mapa ? r.mapa.conteos.error + r.mapa.conteos.warning : lista.length;
  const errores = r.mapa?.conteos.error ?? lista.filter((h) => h.nivel === "error").length;
  const lineas = lista.map((h) => {
    const detalle = t(`detalle.${h.tipo}`, valores(h));
    const donde = h.archivo && !detalle.includes(h.archivo) ? ` (${h.archivo}${h.linea ? `:${h.linea}` : ""})` : "";
    return `- [${t(`nivel.${h.nivel}`)}] ${t(`tipo.${h.tipo}`)}${detalle ? `: ${detalle}` : ""}${donde}`;
  });
  // Los que no vinieron (sólo llegó lo más importante) se suman al aviso del final.
  return armarPedidoArreglo(t("arreglarPedido", { repo: r.repo, total, errores, avisos: total - errores }), lineas,
    (n) => t("arreglarResto", { n, repo: r.repo }), undefined, Math.max(0, total - lineas.length));
}

function FilaHallazgo({ repo, h, pedirCambio }: { repo: string; h: Hallazgo; pedirCambio: PedirCambio }) {
  const t = useTranslations("shadyMapas");
  const v = valores(h);
  const detalle = t(`detalle.${h.tipo}`, v);
  return (
    <li className="tarjeta space-y-1.5 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium">
            <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] ${h.nivel === "error" ? "bg-red-900/60 text-red-100" : "bg-amber-900/50 text-amber-100"}`}>{t(`nivel.${h.nivel}`)}</span>
            {t(`tipo.${h.tipo}`)}
          </p>
          {detalle && <p className="break-words text-sm text-tenue">{detalle}</p>}
          {h.archivo && <p className="break-all font-mono text-xs text-tenue">{h.archivo}{h.linea ? `:${h.linea}` : ""}</p>}
        </div>
        <button type="button" className="boton shrink-0 text-sm" onClick={() => pedirCambio(repo, t(`pedido.${h.tipo}`, v))}>{t("pedirlo")}</button>
      </div>
      <details className="text-xs text-tenue">
        <summary className="cursor-pointer">{t("original")}</summary>
        <p className="mt-1 break-words">{h.texto}</p>
      </details>
    </li>
  );
}

function Principales({ repo, hallazgos, pedirCambio }: { repo: string; hallazgos: Hallazgo[]; pedirCambio: PedirCambio }) {
  const t = useTranslations("shadyMapas");
  return (
    <section aria-labelledby="mapas-principales" className="space-y-3">
      <h3 id="mapas-principales" className="text-sm font-medium">{t("principales")}</h3>
      {!hallazgos.length && <p className="text-sm text-tenue">{t("sinHallazgos")}</p>}
      <ul className="space-y-2">
        {hallazgos.map((h) => <FilaHallazgo key={h.id} repo={repo} h={h} pedirCambio={pedirCambio} />)}
      </ul>
    </section>
  );
}

function AccionesRepo({ r, instalado, abrir, actualizar, arreglable, arreglando, arreglar }: {
  r: RepoMapa; instalado: boolean; abrir: Abrir; actualizar: () => void; arreglable: boolean; arreglando: boolean; arreglar: () => void;
}) {
  const t = useTranslations("shadyMapas");
  return (
    <div className="flex flex-wrap gap-2">
      {arreglable && !arreglando && <button type="button" className="boton boton-primario" disabled={r.trabajando} onClick={arreglar}>{t("arreglarTodo")}</button>}
      {r.pagina && VISTAS.map(vista => (
        <button type="button" key={vista} className={`boton ${vista === "completo" && !arreglable ? "boton-primario" : ""}`}
          onClick={() => abrir({ repo: r.repo, vista })}>
          {t(vista === "completo" ? "verMapa" : vista)}
        </button>
      ))}
      <button type="button" className="boton" disabled={r.trabajando || !instalado} onClick={actualizar}>{r.trabajando ? t("actualizando") : t("actualizar")}</button>
    </div>
  );
}

function DetalleRepo({ abrir, r, instalado, actualizar, recargar, pedirCambio, arreglar }: {
  abrir: Abrir; r: RepoMapa; instalado: boolean; actualizar: () => void; recargar: () => void; pedirCambio: PedirCambio; arreglar?: Arreglar;
}) {
  const t = useTranslations("shadyMapas");
  const [arreglando, setArreglando] = useState(false);
  const pendientes = r.mapa ? r.mapa.conteos.error + r.mapa.conteos.warning : 0;

  // Un repo que todavía no tiene mapa se mapea solo al abrirlo (una vez).
  const pedido = useRef(false);
  const sinMapa = instalado && !r.mapa && !r.trabajando && !r.error;
  useEffect(() => {
    if (sinMapa && !pedido.current) { pedido.current = true; actualizar(); }
  }, [sinMapa, actualizar]);
  return (
    <div className="space-y-6">
      <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="space-y-1">
          <Estado r={r} />
          <Conteos r={r} />
        </div>
        <AccionesRepo r={r} instalado={instalado} abrir={abrir} actualizar={actualizar} arreglable={!!arreglar && pendientes > 0} arreglando={arreglando} arreglar={() => setArreglando(true)} />
      </div>

      {arreglando && arreglar?.({ repo: r.repo, armarPedido: () => armarPedido(r, t), cerrar: () => setArreglando(false) })}

      {r.mapa && <Principales repo={r.repo} hallazgos={r.mapa.principales} pedirCambio={pedirCambio} />}

      {r.tamano && <Tamano repo={r.repo} m={r.tamano} pedirCambio={pedirCambio} />}

      {!!r.repetido?.grupos && <Repetido repo={r.repo} m={r.repetido} pedirCambio={pedirCambio} />}

      <Diagramas abrir={abrir} r={r} instalado={instalado} recargar={recargar} />
    </div>
  );
}

/** Cuánto código tiene el repo y cuánto creció; «Simplificar» deja preparado el pedido, no lo empieza. */
function Tamano({ repo, m, pedirCambio }: { repo: string; m: TamanoCodigo; pedirCambio: PedirCambio }) {
  const t = useTranslations("shadyMapas");
  const f = useFormatter();
  const cambio = m.antes ? (m.tokens - m.antes.tokens) / m.antes.tokens : null;
  return (
    <section aria-labelledby="mapas-tamano" className="tarjeta space-y-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h3 id="mapas-tamano" className="text-sm font-medium">{t("tamanoTitulo")}</h3>
          <p className="text-sm text-tenue">
            {t("tamano", { n: f.number(m.tokens, { notation: "compact", maximumFractionDigits: 1 }) })}
            {m.antes && cambio !== null && ` · ${t("tamanoCambio", {
              cambio: f.number(cambio, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }),
              fecha: f.dateTime(new Date(`${m.antes.fecha}T12:00:00`), { day: "numeric", month: "long" }),
            })}`}
          </p>
          <p className="text-xs text-tenue">{t("tamanoPronto")}</p>
        </div>
        {m.mayores.length > 0 && <button type="button" className="boton shrink-0 text-sm"
          onClick={() => pedirCambio(repo, t("simplificarPedido", { archivos: m.mayores.slice(0, 5).map(([a]) => `- ${a}`).join("\n") }))}>{t("simplificar")}</button>}
      </div>
      {m.mayores.length > 0 && <details className="text-xs text-tenue">
        <summary className="cursor-pointer">{t("mayores")}</summary>
        <ul className="mt-1 space-y-0.5">
          {m.mayores.map(([archivo, n]) => <li key={archivo} className="flex justify-between gap-3"><span className="min-w-0 break-all font-mono">{archivo}</span><span className="shrink-0 tabular-nums">{f.number(n)}</span></li>)}
        </ul>
      </details>}
    </section>
  );
}

/** Funciones casi iguales en varios sitios; «Juntar» deja preparado el pedido, no lo empieza. */
function Repetido({ repo, m, pedirCambio }: { repo: string; m: CodigoRepetido; pedirCambio: PedirCambio }) {
  const t = useTranslations("shadyMapas");
  const grupos = m.repetidos.slice(0, 5).map((g) => g.lugares.slice(0, 8).map((l) => `${l.archivo}:${l.desde}-${l.hasta}`));
  return (
    <section aria-labelledby="mapas-repetido" className="tarjeta space-y-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h3 id="mapas-repetido" className="text-sm font-medium">{t("repetidoTitulo")}</h3>
          <p className="text-sm text-tenue">{t("repetido", { grupos: m.grupos, lineas: m.lineas })}</p>
          <p className="text-xs text-tenue">{t("repetidoPronto")}</p>
        </div>
        <button type="button" className="boton shrink-0 text-sm"
          onClick={() => pedirCambio(repo, t("juntarPedido", { grupos: grupos.map((g) => `- ${g.join(", ")}`).join("\n") }))}>{t("juntar")}</button>
      </div>
      <details className="text-xs text-tenue">
        <summary className="cursor-pointer">{t("repetidoDonde")}</summary>
        <ul className="mt-1 space-y-2">
          {grupos.map((g) => <li key={g[0]} className="break-all font-mono">{g.map((l) => <span key={l} className="block">{l}</span>)}</li>)}
        </ul>
      </details>
    </section>
  );
}

function FilaDiagrama({ repo, d, ahora, abrir }: { repo: string; d: DiagramaMapa; ahora: number; abrir: Abrir }) {
  const t = useTranslations("shadyMapas");
  const f = useFormatter();
  return (
    <li className="tarjeta space-y-1.5 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 break-words text-sm font-medium">{d.pregunta}</p>
        {d.estado === "listo"
          ? <button type="button" className="boton boton-primario shrink-0 text-sm" onClick={() => abrir({ repo, vista: "completo", diagrama: d.id })}>{t("verDiagrama")}</button>
          : <span className={`shrink-0 text-xs ${d.estado === "error" ? "text-red-300" : "text-tenue"}`} aria-live="polite">{t(`estadoDiagrama.${d.estado}`)}</span>}
      </div>
      {d.estado === "trabajando" && <p className="text-xs text-tenue">{t("desde", { hora: f.relativeTime(new Date(d.creado), ahora) })}</p>}
      {d.resumen && <p className="whitespace-pre-line text-sm text-tenue">{d.resumen}</p>}
      {d.error && <p className="break-words text-xs text-red-300">{d.error}</p>}
    </li>
  );
}

function Diagramas({ abrir, r, instalado, recargar }: { abrir: Abrir; r: RepoMapa; instalado: boolean; recargar: () => void }) {
  const t = useTranslations("shadyMapas");
  const idioma = useLocale() === "en" ? "en" : "es";
  const ahora = useAhora();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const haciendo = r.diagramas.some((d) => d.estado === "trabajando");

  async function pedirDiagrama(e?: React.FormEvent) {
    e?.preventDefault();
    if (enviando || texto.trim().length < 3) return;
    setEnviando(true);
    setFallo(null);
    try {
      await postJson<DiagramaMapa>(`${URL}/${encodeURIComponent(r.repo)}/diagramas`, { pregunta: texto.trim(), idioma });
      setTexto("");
      recargar();
    } catch (err) {
      setFallo(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="mapas-diagramas" className="space-y-3">
      <form onSubmit={pedirDiagrama} className="tarjeta space-y-3 p-3 sm:p-4">
        <div className="space-y-1">
          <h3 id="mapas-diagramas" className="text-sm font-medium">{t("diagramaTitulo")}</h3>
          <p className="text-xs text-tenue">{t("diagramaPronto")}</p>
        </div>
        <label htmlFor="mapas-pregunta" className="sr-only">{t("diagramaEtiqueta")}</label>
        <textarea ref={campo} id="mapas-pregunta" className="campo" rows={2} maxLength={MAX_PREGUNTA} value={texto} disabled={enviando}
          placeholder={t("diagramaEjemplo")} onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void pedirDiagrama(); }} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ul className="flex flex-wrap gap-1.5" aria-label={t("ideas")}>
            {IDEAS_DIAGRAMA.map((i) => (
              <li key={i}>
                <button type="button" className="pastilla-sutil" disabled={enviando} onClick={() => { setTexto(t(`idea.${i}`)); campo.current?.focus(); }}>{t(`ideaNombre.${i}`)}</button>
              </li>
            ))}
          </ul>
          <button type="submit" className="boton boton-primario" disabled={enviando || haciendo || !instalado || texto.trim().length < 3}>
            {enviando ? t("diagramaPidiendo") : t("diagramaHacer")}
          </button>
        </div>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      </form>

      {r.diagramas.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("tusDiagramas")}</h3>
          <ul className="space-y-2">
            {r.diagramas.map((d) => (
              <FilaDiagrama key={d.id} repo={r.repo} d={d} ahora={ahora} abrir={abrir} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** El formulario de «Cambiar un repo» toma el pedido preparado al montarse (y lo olvida después). */
export function useCambioPreparado(): { repo: string; pedido: string } | null {
  const [preparado] = useState(leerCambioPreparado);
  useEffect(() => { if (preparado) olvidarCambioPreparado(); }, [preparado]);
  return preparado;
}
