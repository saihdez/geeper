"use client";
import { ModeloLigero } from "./modelo-ligero";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { libre, useTextoEspera } from "@/i18n/escenas";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
import { useModoAvanzado } from "./use-modo";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { leerDestinoWorkflow, type DestinoWorkflow } from "@/lib/destino-workflow";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, archivo, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { useMotorVivo } from "./motor";
import { ElegirDeGeeper } from "./elegir-de-geeper";
import type { TipoEntrada } from "@/servicios/medios-geeper";
import { coincideBusqueda, entradasSinArchivo, iconoDeTipo, LETRA, LIGERA, MARGEN_DISCO, NEGATIVO, textoGb, tipoMiniatura } from "@/lib/workflows-texto";
import { useDeNegocio } from "./de-negocio";
import { abrirReceta, OBJETIVOS, recetaDeObjetivo, type SeccionReceta } from "@/lib/workflows-objetivos";
import { ruta } from "@/lib/web";

interface WfV { id: string; titulo: string; original?: string | null; descripcion: string; categoria: string; tipo: string; etiquetas: string[]; modelos: string[]; tamano: number; local: boolean; bloqueo: string | null; aviso: string | null; comunidad: boolean; entradas: number; uso: number; fecha: string | null; miniaturas: string[] }
export interface CorridaV { negocioId?: string | null; id: string; workflow: string; titulo: string; creada: string; estado: "preparada" | "hecha" | "fallida"; salidas: { archivo: string; tipo: string }[]; segundos?: number; error?: string; trabajo: string | null; cancelada?: boolean }
export interface TrabajoV { id: string; estado: string; etapa: string; progreso: number; corrida: string | null; workflow: string | null }
interface Datos { comfy: { listo: boolean; falta: string | null; instalando: boolean; disponible: boolean; aMedias?: boolean; detalle?: string }; workflows: WfV[] }
interface Detalle {
  workflow: WfV & { miniaturas: string[] };
  textos: { nodo: string; indice: number; etiqueta: string; valor: string; experto?: boolean }[];
  notas: string[];
  modelos: { nombre: string; carpeta: string; listo: boolean }[];
  faltan: number;
  /** Bytes que faltan bajar (aprox.) y los libres en el disco (UX-36). */
  porBajar: number;
  libre: number | null;
  nodos: { id: string; nombre: string; version: string | null; autor: string; repo: string; licencia: string; megas: number; motivo: string | null; instalado: boolean; permitido: boolean }[];
  entradas: { nodo: number; tipo: string; archivo: string | null; medio: string; ejemplo: string | null; opcional?: boolean }[];
}

const gb = textoGb;

/** La miniatura del archivo elegido (subido o de Geeper), para ver qué va a usar la receta. */
function VistaArchivo({ archivo: f }: { archivo: File }) {
  const url = useMemo(() => URL.createObjectURL(f), [f]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return f.type.startsWith("video/")
    ? <video src={url} muted preload="metadata" className="h-16 w-16 rounded bg-black/30 object-cover" />
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={url} alt={f.name} className="h-16 w-16 rounded object-cover" />;
}
/** Lo que hay que subir, por tipo de entrada; el texto es «workflows.medio.<tipo>» y «workflows.tuArchivo.<tipo>». */
const MEDIOS = ["image", "video", "audio"];
const ACEPTA: Record<string, string> = { image: ".png,.jpg,.jpeg,.webp", video: ".mp4,.mov,.webm", audio: ".wav,.mp3,.flac,.m4a,.ogg" };
type Filtro = "ligeras" | "local" | "todos" | "pago";
/** Corre en esta PC y baja menos de 10 GB: con lo que se abre la galería (UX-36). */
const esLigera = (w: { local: boolean; tamano: number }) => w.local && w.tamano < LIGERA;
const enFiltro = (w: { local: boolean; tamano: number }, f: Filtro) => (f === "ligeras" ? esLigera(w) : f === "local" ? w.local : f === "pago" ? !w.local : true);

/** El nombre de una categoría de receta (llega en español del catálogo): «workflows.categoria.<nombre>»; las que no están, como vienen. */
function useNombreCategoria() {
  const dic = libre(useTranslations("escenas.workflows"));
  return useCallback((c: string) => (dic.tiene(`categoria.${c}`) ? dic(`categoria.${c}`) : c), [dic]);
}

/** Qué decir antes de «Crear» por lo que hay que bajar, como `avisoDescarga` de workflows-texto.ts (UX-36). */
function useAvisoDescarga() {
  const tr = useTranslations("escenas.workflows");
  return useCallback((bytes: number, libre: number | null): { bloqueo?: string; pregunta?: string } => {
    if (bytes <= 0) return {};
    if (libre != null && bytes + MARGEN_DISCO > libre) return { bloqueo: tr("sinEspacio", { bajar: gb(bytes), libre: gb(libre) }) };
    if (bytes > LIGERA) return { pregunta: tr("preguntaDescarga", { bajar: gb(bytes), hayLibre: libre == null ? "no" : "si", libre: libre == null ? "" : gb(libre) }) };
    return {};
  }, [tr]);
}

/** El video y la escena de donde se llegó (desde «Más formas de hacerlo»): ahí se pone lo que salga. */
export const DestinoCtx = createContext<DestinoWorkflow>({});

function useFiltros(datos: Datos | null, destino: DestinoWorkflow) {
  const [buscar, setBuscar] = useState("");
  const [categoria, setCategoria] = useState(destino.categoria ?? "Todas");
  const [filtro, setFiltro] = useState<Filtro>(destino.categoria ? "local" : "ligeras");
  const [cuantos, setCuantos] = useState(48);
  const lista = useMemo(() => {
    return (datos?.workflows ?? [])
      .filter((w) => enFiltro(w, filtro))
      .filter((w) => categoria === "Todas" || w.categoria === categoria)
      .filter((w) => coincideBusqueda(w, buscar))
      // En «Ligeras», las más livianas primero; en las demás, las más usadas.
      .sort((a, b) => Number(!!a.bloqueo) - Number(!!b.bloqueo) || Number(!!a.aviso) - Number(!!b.aviso) || (filtro === "ligeras" ? a.tamano - b.tamano : 0) || b.uso - a.uso);
  }, [datos, buscar, categoria, filtro]);
  const categorias = useMemo(() => {
    const c = new Map<string, number>();
    for (const w of datos?.workflows ?? []) if (enFiltro(w, filtro)) c.set(w.categoria, (c.get(w.categoria) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [datos, filtro]);
  return { buscar, setBuscar, categoria, setCategoria, filtro, setFiltro, cuantos, setCuantos, lista, categorias };
}

/** `objetivo`: se llegó por «¿Qué quieres hacer?»: el formulario corto, con lo técnico guardado en «Más opciones». */
interface Seleccion { id: string; desde?: string; objetivo?: string }

/** «¿Qué quieres hacer?»: eliges lo que quieres y Geeper pone la receta. */
function Objetivos({ workflows, destino }: { workflows: WfV[]; destino: DestinoWorkflow }) {
  const tr = useTranslations("escenas.workflows");
  const dic = libre(tr);
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{tr("queQuieres")}</h2>
      <div className="rejilla-miniaturas gap-2">
        {OBJETIVOS.map((o) => {
          const receta = recetaDeObjetivo(workflows, o.id);
          const href = o.enlace ?? (receta && abrirReceta(receta, destino, o.id));
          if (!href) return null;
          const dentro = (
            <>
              <span aria-hidden className="block text-2xl">{o.icono}</span>
              <span className="block text-sm font-medium">{dic(`objetivo.${o.id}.titulo`)}</span>
              <span className="hidden text-xs text-tenue sm:block">{dic(`objetivo.${o.id}.texto`)}</span>
            </>
          );
          return <Link key={o.id} href={href} className="opcion-tarjeta flex flex-col gap-1 p-3">{dentro}</Link>;
        })}
      </div>
    </section>
  );
}

function Galeria({ datos, destino, filtros, avanzado }: {
  datos: Datos; destino: DestinoWorkflow; filtros: ReturnType<typeof useFiltros>; avanzado: boolean;
}) {
  const tr = useTranslations("escenas.workflows");
  const nombreCategoria = useNombreCategoria();
  const { buscar, setBuscar, categoria, setCategoria, filtro, setFiltro, cuantos, setCuantos, lista, categorias } = filtros;
  const total = datos.workflows.length;
  const locales = datos.workflows.filter((w) => w.local).length;
  const ligeras = datos.workflows.filter(esLigera).length;
  return (
    <details className="space-y-3" open={!!destino.categoria || undefined}>
      <summary className="cursor-pointer font-medium">{destino.categoria && destino.categoria !== "Imágenes" ? tr("workflowsDe", { categoria: nombreCategoria(destino.categoria).toLocaleLowerCase() }) : tr("masTipos")}</summary>
      <div className="flex flex-wrap items-center gap-2">
        <input className="campo max-w-sm" type="search" placeholder={tr("buscarEjemplo")} value={buscar} onChange={(ev) => { setBuscar(ev.target.value); setCuantos(48); }} aria-label={tr("buscarEtiqueta")} />
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={tr("queTipos")}>
          {([["ligeras", tr("filtroLigeras", { n: ligeras })], ["local", tr("filtroLocal", { n: locales })], ...(avanzado ? ([["todos", tr("filtroTodos", { n: total })], ["pago", tr("filtroPago", { n: total - locales })]] as const) : [])] as const).map(([id, n]) => (
            <button key={id} role="radio" aria-checked={filtro === id} type="button" className="opcion text-xs" onClick={() => { setFiltro(id); setCategoria("Todas"); setCuantos(48); }}>{n}</button>
          ))}
        </div>
      </div>
      {filtro === "ligeras" && <p className="text-xs text-tenue">{tr("ligerasExplica")}</p>}
      {(filtro === "todos" || filtro === "pago") && <p className="text-xs text-tenue">{tr("pagoExplica")}</p>}
      <div className="flex flex-wrap gap-1">
        {[["Todas", lista.length] as const, ...categorias].map(([c, n]) => (
          <button key={c} type="button" aria-pressed={categoria === c} className="opcion rounded-full text-xs" onClick={() => { setCategoria(c); setCuantos(48); }}>
            {c === "Todas" ? tr("todas") : `${nombreCategoria(c)} · ${n}`}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="text-sm text-tenue">{tr("nadaBusqueda")}</p>
      ) : (
        <div className="rejilla-miniaturas gap-3">
          {lista.slice(0, cuantos).map((w) => (
            <Link key={w.id} href={abrirReceta(w, destino)} prefetch={false} className="opcion-tarjeta overflow-hidden">
              <FichaReceta w={w} />
            </Link>
          ))}
        </div>
      )}
      {lista.length > cuantos && <button className="boton" onClick={() => setCuantos((n) => n + 48)}>{tr("verMas", { n: lista.length - cuantos })}</button>}
      <Editor />
    </details>
  );
}

function FichaReceta({ w }: { w: WfV }) {
  const tr = useTranslations("escenas.workflows");
  const nombreCategoria = useNombreCategoria();
  function descripcion() {
    if (!w.local) return tr("nubePago");
    if (w.bloqueo) return tr("codigoNoDisponible");
    if (w.aviso) return tr("experimental");
    if (w.comunidad) return tr("usaCodigo", { categoria: nombreCategoria(w.categoria) });
    return `${nombreCategoria(w.categoria)}${w.tamano ? ` · ${tr("baja", { gb: gb(w.tamano) })}` : ""}`;
  }

  return (
    <>
      <div className="relative aspect-video bg-slate-800">
        <Miniatura key={w.id} urls={w.miniaturas} tipo={w.tipo} apagada={!!w.bloqueo} />
        {!w.local && <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-xs">{tr("dePago")}</span>}
      </div>
      <div className="space-y-1 p-2">
        <p className="line-clamp-2 text-sm font-medium">{w.titulo}</p>
        {w.original && <p className="line-clamp-1 text-xs text-tenue" lang="en">{w.original}</p>}
        <p className="text-xs text-tenue">{descripcion()}</p>
      </div>
    </>
  );
}

/** Workflows: el catálogo de recetas de ComfyUI, para usar sin saber de nodos. */
export function PaginaWorkflows() {
  const tr = useTranslations("escenas.workflows");
  const { datos, error, recargar } = useSondeo<Datos>("/api/workflows?catalogo=1", 30000);
  // Llegar desde una escena o una sección: el tipo ya filtrado (entre todos los de la PC, para que esté).
  const params = useSearchParams();
  const destino = useMemo<DestinoWorkflow>(() => leerDestinoWorkflow(params.toString()), [params]);
  const filtros = useFiltros(datos, destino);
  const [avanzado] = useModoAvanzado();
  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <p className="text-tenue">{tr("cargando")}</p>;
  return (
    <DestinoCtx.Provider value={destino}>
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <p className="text-sm text-tenue">
          {tr("intro")}
        </p>
      </header>
      {destino.proyecto && (
        <Aviso tipo="info">
          {tr("destinoInfo")}{" "}
          <a className="underline" href={ruta(`/proyectos/${destino.proyecto}`)}>{tr("volverVideo")}</a>
        </Aviso>
      )}

      <Objetivos workflows={datos.workflows} destino={destino} />
      {!datos.comfy.listo
        ? <Instalar comfy={datos.comfy} alTerminar={() => void recargar()} />
        : <Galeria datos={datos} destino={destino} filtros={filtros} avanzado={avanzado} />}
    </div>
    </DestinoCtx.Provider>
  );
}

/** En la sección de destino se usa un solo formulario. El historial sigue
 * disponible al volver desde la barra lateral sin parámetros. */
export function useRecetasSeccion(seccion: SeccionReceta, alCrear?: () => void, leerReceta = true) {
  const tr = useTranslations("escenas.workflows");
  const dic = libre(tr);
  const params = useSearchParams();
  const destino = leerDestinoWorkflow(params.toString());
  const receta = leerReceta ? params.get("receta") : null;
  const objetivo = OBJETIVOS.find(o => o.id === params.get("objetivo") && receta && o.recetas?.includes(receta))?.id;
  const [editando, editar] = useState<Seleccion | null>(null);
  const seleccion = editando ?? (receta ? { id: receta, objetivo } : null);
  const { datos, error, recargar } = useSondeo<{ corridas: CorridaV[]; trabajos: TrabajoV[] }>(
    `/api/workflows/corridas?seccion=${seccion}`, d => d?.trabajos.length ? 3000 : 30000, ["trabajos"]);
  const detalle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editando) detalle.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editando]);
  const formulario = seleccion ? (
    <div ref={detalle} className="space-y-4">
      <Link href={`/${seccion}`} className="text-sm text-acento underline" onClick={() => editar(null)}>← {dic(`secciones.${seccion}`)}</Link>
      <h1 className="titulo-pagina">{seleccion.objetivo ? dic(`objetivo.${seleccion.objetivo}.titulo`) : dic(`secciones.${seccion}`)}</h1>
      {destino.proyecto && <Link className="text-sm text-acento underline" href={`/proyectos/${destino.proyecto}`}>{tr("volverVideo")}</Link>}
      <Detalle key={JSON.stringify(seleccion)} {...seleccion} cerrar={editando ? () => editar(null) : undefined} creado={() => { alCrear?.(); void recargar(); }} />
    </div>
  ) : null;
  return { destino, formulario, datos, error, recargar, editar: (c: CorridaV | null) => editar(c && { id: c.workflow, desde: c.id }) };
}

export function SeccionWorkflows({ seccion, children }: { seccion: SeccionReceta; children?: React.ReactNode }) {
  const { destino, formulario, datos, error, recargar, editar } = useRecetasSeccion(seccion);
  const { visibles, barra } = useDeNegocio(datos?.corridas);
  return (
    <DestinoCtx.Provider value={destino}>
      {formulario ?? children}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {datos && !!datos.corridas.length && <div className="mt-6 space-y-3">
        {barra}
        <Resultados corridas={visibles ?? []} trabajos={datos.trabajos} cambio={() => void recargar()} editar={editar} />
      </div>}
    </DestinoCtx.Provider>
  );
}

/**
 * La miniatura de una tarjeta: prueba cada archivo en orden y, si ninguno carga, muestra un dibujo por el
 * tipo de receta en vez de un cuadro vacío (UX-25).
 */
function Miniatura({ urls, tipo, apagada }: { urls: string[]; tipo: string; apagada: boolean }) {
  const [i, setI] = useState(0);
  const url = urls[i];
  const clase = `h-full w-full object-cover ${apagada ? "opacity-50" : ""}`;
  if (!url) return <span aria-hidden className="flex h-full w-full items-center justify-center text-4xl opacity-60">{iconoDeTipo(tipo)}</span>;
  if (tipoMiniatura(decodeURIComponent(url)) === "video") return <video src={url} muted loop playsInline preload="metadata" className={clase} onError={() => setI((n) => n + 1)} onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" className={clase} onError={() => setI((n) => n + 1)} />;
}

/** El ejemplo de resultado en el detalle: la primera imagen o video que cargue y, si la receta trae, su audio (UX-25). */
function Ejemplo({ urls }: { urls: string[] }) {
  const tr = useTranslations("escenas.workflows");
  const [malas, setMalas] = useState<string[]>([]);
  const vista = urls.find((u) => !malas.includes(u) && tipoMiniatura(decodeURIComponent(u)) !== "audio");
  const audio = urls.find((u) => !malas.includes(u) && tipoMiniatura(decodeURIComponent(u)) === "audio");
  const fallo = (u: string) => () => setMalas((m) => [...m, u]);
  if (!vista && !audio) return null;
  return (
    <div className="w-full max-w-sm space-y-2 sm:w-auto">
      {vista && (tipoMiniatura(decodeURIComponent(vista)) === "video" ? (
        <video key={vista} src={vista} controls muted playsInline preload="metadata" className="max-h-56 w-full rounded object-contain" onError={fallo(vista)} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={vista} src={vista} alt={tr("ejemploResultado")} className="max-h-56 w-full rounded object-contain sm:w-auto" onError={fallo(vista)} />
      ))}
      {audio && (
        <label className="block space-y-1 text-xs text-tenue">
          <span>{tr("escuchaEjemplo")}</span>
          <audio key={audio} src={audio} controls preload="none" className="w-full" onError={fallo(audio)} />
        </label>
      )}
    </div>
  );
}

interface Instalacion {
  corriendo: boolean; falta: string | null; error: string | null;
  pasos: { id: string; nombre: string; estado: string }[]; registro: string[];
}

function AvanceInstalacion({ e, error }: { e: Instalacion | null; error: string | null }) {
  const tr = useTranslations("escenas.workflows");
  const fr = useFraseServidor();
  return (
    <>
      {e && (e.corriendo || e.error) && (
        <ol className="space-y-0.5 text-xs" aria-live="polite">
          {e.pasos.map((p) => <li key={p.id} className={p.estado === "listo" ? "text-emerald-300" : p.estado === "error" ? "text-red-300" : p.estado === "trabajando" ? "text-sky-300" : "text-tenue"}>{p.estado === "listo" ? "✓" : p.estado === "error" ? "✗" : p.estado === "trabajando" ? "…" : "○"} {fr(p.nombre)}</li>)}
        </ol>
      )}
      {e?.corriendo && <p className="text-xs text-tenue">{tr("puedesCerrar", { ultimo: e.registro.at(-1) ?? tr("empezando") })}</p>}
      {e?.error && <Aviso tipo="error">{tr("noInstalo", { error: fr(e.error, true) })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {e && e.registro.length > 0 && (
        <details className="text-xs"><summary className="cursor-pointer text-tenue">{tr("verRegistro")}</summary>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-black/40 p-2 font-mono">{e.registro.slice(-80).join("\n")}</pre>
        </details>
      )}
    </>
  );
}

function Instalar({ comfy, alTerminar }: { comfy: Datos["comfy"]; alTerminar: () => void }) {
  const tr = useTranslations("escenas.workflows");
  const [activo, setActivo] = useState(comfy.instalando);
  const { datos: e, recargar } = useSondeo<Instalacion>("/api/sistema/comfyui", activo ? 1500 : 30_000);
  const [error, setError] = useState<string | null>(null);
  const listo = e && !e.falta && !e.corriendo;
  const avisado = useRef(false);
  useEffect(() => {
    if (listo && !avisado.current) {
      avisado.current = true;
      alTerminar();
    }
  }, [listo, alTerminar]);
  if (!comfy.disponible) return <Aviso tipo="info">{tr("necesitaNvidia")}</Aviso>;
  return (
    <section className="tarjeta space-y-3 p-4">
      <h2 className="font-semibold">{comfy.aMedias ? tr("terminarInstalar") : tr("instalarUnaVez")}</h2>
      <p className="text-sm text-tenue">{comfy.aMedias ? tr("aMedias") : tr("comfyExplica")}</p>
      {comfy.detalle && !e?.corriendo && !e?.error && (
        <details className="text-xs"><summary className="cursor-pointer text-tenue">{tr("quePaso")}</summary><p className="mt-1 font-mono">{comfy.detalle}</p></details>
      )}
      {!e?.corriendo && (
        <button className="boton boton-primario" onClick={async () => {
          setError(null);
          setActivo(true);
          try {
            await postJson("/api/sistema/comfyui", {});
            await recargar();
          } catch (x) {
            setError((x as Error).message);
          }
        }}>{e?.error ? tr("volverIntentar") : comfy.aMedias ? tr("repararBoton") : tr("instalarClic")}</button>
      )}
      <AvanceInstalacion e={e} error={error} />
    </section>
  );
}

interface PedidoAnterior { textos: { nodo: string; indice: number; valor: string }[]; archivos: { nodo: number; nombre: string }[] }

/** El texto que hay que escribir en el formulario corto: el primero que no es de expertos, la letra ni «lo que no quieres». */
const textoPrincipal = (d: Detalle) => d.textos.find((t) => !t.experto && t.etiqueta !== NEGATIVO && t.etiqueta !== LETRA);
const claveTexto = (t: { nodo: string; indice: number }) => `${t.nodo}/${t.indice}`;

function usePedido({ id, desde, objetivo }: Seleccion, creado: () => void) {
  const avisoDescarga = useAvisoDescarga();
  const [d, setD] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [archivos, setArchivos] = useState<Record<number, File | null>>({});
  /** Con «Editar»: los archivos que se subieron la vez anterior (se vuelven a usar si no subes otros). */
  const [previos, setPrevios] = useState<PedidoAnterior["archivos"]>([]);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  const [preguntado, setPreguntado] = useState(false);
  const [permiso, setPermiso] = useState(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      pedir<Detalle>(`/api/workflows/${encodeURIComponent(id)}`),
      desde ? pedir<PedidoAnterior>(`/api/workflows/corridas/${encodeURIComponent(desde)}`) : Promise.resolve(null),
    ])
      .then(([x, antes]) => {
        if (!vivo) return;
        setD(x);
        setTextos({
          // En el formulario corto se empieza en blanco: el texto de ejemplo del autor no es lo que la persona quiere.
          ...Object.fromEntries(x.textos.map((t) => [claveTexto(t), objetivo && !t.experto && t.etiqueta !== NEGATIVO ? "" : t.valor])),
          ...Object.fromEntries((antes?.textos ?? []).map((t) => [`${t.nodo}/${t.indice}`, t.valor])),
        });
        setPrevios(antes?.archivos ?? []);
        setArchivos({});
        setListo(false);
        setPermiso(false);
        setError(null);
      })
      .catch((e: Error) => vivo && setError(e.message));
    return () => {
      vivo = false;
    };
  }, [id, desde, objetivo]);

  function valorDe(t: Detalle["textos"][number]) {
    const escrito = textos[claveTexto(t)] ?? t.valor;
    if (!objetivo || escrito.trim()) return escrito;
    // Sin letra, la canción sale instrumental; otro cuadro vacío queda como lo dejó el autor.
    return t.etiqueta === LETRA ? "[Instrumental]" : t.valor;
  }

  async function crear() {
    if (!d) return;
    // Antes de bajar más de 10 GB se pregunta, una vez (UX-36). Las de «¿Qué quieres hacer?» ya caben y lo dicen junto al botón.
    const descarga = avisoDescarga(d.porBajar, d.libre);
    if (descarga.pregunta && !objetivo && !preguntado && !confirm(descarga.pregunta)) return;
    setPreguntado(true);
    setError(null);
    setListo(false);
    setEnviando(true);
    try {
      const f = new FormData();
      // Sólo lo que cambió: lo demás queda como lo dejó el autor (y unas instrucciones largas no pasan el tope).
      f.set("textos", JSON.stringify(d.textos.map((t) => ({ nodo: t.nodo, indice: t.indice, valor: valorDe(t) })).filter((t, i) => t.valor !== d.textos[i]!.valor)));
      for (const [nodo, a] of Object.entries(archivos)) if (a) f.set(`archivo-${nodo}`, a);
      if (permiso) f.set("permitirNodos", "1");
      if (desde && previos.length) f.set("reusar", desde);
      await pedir(`/api/workflows/${encodeURIComponent(id)}`, { method: "POST", body: f });
      setListo(true);
      creado();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const previo = (nodo: number) => (desde ? previos.find((p) => p.nodo === nodo) : undefined);
  return { d, error, textos, setTextos, archivos, setArchivos, previo, enviando, listo, permiso, setPermiso, crear, avisoDescarga };
}

type Pedido = ReturnType<typeof usePedido>;

function VistaEntrada({ entrada: e, elegido, antes, desde }: {
  entrada: Detalle["entradas"][number]; elegido: File | null | undefined;
  antes: PedidoAnterior["archivos"][number] | undefined; desde?: string;
}) {
  const tr = useTranslations("escenas.workflows");
  if (elegido && (e.medio === "image" || e.medio === "video")) return <VistaArchivo archivo={elegido} />;
  if (e.medio !== "image") return null;
  if (antes && !elegido) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={archivo(`workflows/${desde}/entradas/${antes.nombre}`)} alt={tr("archivoAnterior")} className="h-16 w-16 rounded object-cover" />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return e.ejemplo && <img src={e.ejemplo} alt={tr("ejemplo")} className="h-16 w-16 rounded object-cover" />;
}

function ArchivosReceta({ d, pedido, desde, objetivo, tuArchivo }: {
  d: Detalle; pedido: Pedido; desde?: string; objetivo?: string; tuArchivo: (medio: string) => string;
}) {
  const { previo, archivos, setArchivos } = pedido;
  const tr = useTranslations("escenas.workflows");
  const dic = libre(tr);
  return (
    <fieldset className="space-y-3">
      <legend className="font-medium">
        {tr(objetivo ? "tuArchivoCorto" : "tusArchivos")}{" "}
        {!objetivo && d.entradas.every((e) => e.ejemplo) && <span className="text-xs font-normal text-tenue">{tr("usaEjemplo")}</span>}
      </legend>
      {d.entradas.map((e, i) => {
        const antes = previo(e.nodo);
        return (
          <div key={e.nodo} className="flex flex-wrap items-center gap-3">
            <VistaEntrada entrada={objetivo ? { ...e, ejemplo: null } : e} elegido={archivos[e.nodo]} antes={antes} desde={desde} />
            <label className="boton cursor-pointer">
              {archivos[e.nodo] || antes ? tr("cambiar") : `${dic(`subir.${MEDIOS.includes(e.medio) ? e.medio : "otro"}`)}${d.entradas.length > 1 ? ` (${i + 1})` : ""}`}
              <input type="file" className="sr-only" accept={ACEPTA[e.medio] ?? ""} onChange={(ev) => setArchivos((x) => ({ ...x, [e.nodo]: ev.target.files?.[0] ?? null }))} />
            </label>
            {MEDIOS.includes(e.medio) && (
              <ElegirDeGeeper tipo={e.medio as TipoEntrada} elegir={(f) => setArchivos((x) => ({ ...x, [e.nodo]: f }))} />
            )}
            {(!objetivo || archivos[e.nodo]) && (
              <span className={`min-w-0 break-all text-xs ${!archivos[e.nodo] && !e.ejemplo && !antes && !e.opcional ? "text-amber-300" : "text-tenue"}`}>
                {archivos[e.nodo]?.name ?? (antes ? tr("mismoAnterior") : e.ejemplo ? tr("ejemploReceta") : e.opcional ? tr("opcional") : tr("subeTu", { archivo: tuArchivo(e.medio) }))}
              </span>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** El formulario corto: lo que quiere la persona, en blanco y con un ejemplo de qué escribir. */
function TextosObjetivo({ d, pedido, objetivo }: { d: Detalle; pedido: Pedido; objetivo: string }) {
  const tr = useTranslations("escenas.workflows");
  const dic = libre(tr);
  const { textos, setTextos } = pedido;
  const principal = textoPrincipal(d);
  const letra = d.textos.find((t) => t.etiqueta === LETRA);
  return [principal, letra].map((t) => t && (
    <label key={claveTexto(t)} className="block space-y-1">
      <span className="font-medium">{t === letra ? tr("letra") : dic(`objetivo.${objetivo}.pregunta`)}</span>
      <textarea className="campo min-h-20" maxLength={5000} value={textos[claveTexto(t)] ?? ""} placeholder={t === letra ? tr("letraEjemplo") : dic(`objetivo.${objetivo}.ejemplo`)}
        onChange={(ev) => setTextos((x) => ({ ...x, [claveTexto(t)]: ev.target.value }))} />
    </label>
  ));
}

function TextosReceta({ d, pedido }: { d: Detalle; pedido: Pedido }) {
  const tr = useTranslations("escenas.workflows");
  const { textos, setTextos } = pedido;
  return (
    <>
      {d.textos.some((t) => !t.experto) && (
        <fieldset className="space-y-3">
          <legend className="font-medium">{tr(d.entradas.length ? "loQueQuieres2" : "loQueQuieres1")} <span className="text-xs font-normal text-tenue">{tr("enTuIdioma")}</span></legend>
          {d.textos.filter((t) => !t.experto).map((t) => (
            <label key={`${t.nodo}/${t.indice}`} className="block space-y-1">
              <span className="text-xs text-tenue">{t.etiqueta}</span>
              <textarea className="campo min-h-20" maxLength={5000} value={textos[`${t.nodo}/${t.indice}`] ?? ""} onChange={(ev) => setTextos((x) => ({ ...x, [`${t.nodo}/${t.indice}`]: ev.target.value }))} />
            </label>
          ))}
        </fieldset>
      )}
      {d.textos.some((t) => t.experto) && (
        <details className="text-sm">
          <summary className="cursor-pointer text-tenue">{tr("expertosInstrucciones")}</summary>
          <div className="mt-2 space-y-3">
            {d.textos.filter((t) => t.experto).map((t) => (
              <textarea key={`${t.nodo}/${t.indice}`} aria-label={t.etiqueta} className="campo min-h-20 text-xs" maxLength={5000} value={textos[`${t.nodo}/${t.indice}`] ?? ""} onChange={(ev) => setTextos((x) => ({ ...x, [`${t.nodo}/${t.indice}`]: ev.target.value }))} />
            ))}
          </div>
        </details>
      )}
      {!d.textos.some((t) => !t.experto) && d.entradas.length === 0 && (
        <Aviso tipo="info">{tr("noDejaEscribir")}</Aviso>
      )}
    </>
  );
}

function RequisitosReceta({ d, pedido }: { d: Detalle; pedido: Pedido }) {
  const tr = useTranslations("escenas.workflows");
  const { permiso, setPermiso } = pedido;
  return (
    <>
      <div className="space-y-1 text-xs text-tenue">
        <p>
          {d.faltan
            ? tr("primeraVez", { n: d.faltan, hayBajar: d.porBajar ? "si" : "no", bajar: gb(d.porBajar), hayLibre: d.libre != null ? "si" : "no", libre: d.libre != null ? gb(d.libre) : "" })
            : tr("modelosListos")}
        </p>
        {d.notas.length > 0 && (
          <details><summary className="cursor-pointer">{tr("notasAutor")}</summary>
            <div className="mt-1 max-h-48 space-y-2 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2">{d.notas.map((n, i) => <p key={i}>{n}</p>)}</div>
          </details>
        )}
      </div>
      {d.nodos.length > 0 && (
        <fieldset className="space-y-2 rounded border border-amber-400/30 p-3 text-sm">
          <legend className="px-1 font-medium">{tr("codigoComunidad")}</legend>
          <p className="text-xs text-tenue">
            {tr("codigoExplica")}
          </p>
          <ul className="space-y-1 text-xs">
            {d.nodos.map((n) => (
              <li key={n.id}>
                <span className="font-medium">{n.nombre}</span> {n.version && <span className="text-tenue">{tr("version", { v: n.version })}</span>}
                {n.autor && <span className="text-tenue"> · {tr("de", { autor: n.autor })}</span>}
                {n.repo && <> · <a href={n.repo} target="_blank" rel="noreferrer" className="text-acento hover:underline">{tr("verCodigo")}</a></>}
                <span className="text-tenue"> · {n.instalado ? tr("yaInstalado") : tr("bajaMb", { n: n.megas })}</span>
              </li>
            ))}
          </ul>
          {d.nodos.every((n) => n.permitido) ? (
            <p className="text-xs text-emerald-300">{tr("yaPermitiste")}</p>
          ) : (
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />
              <span>{tr("permito")}</span>
            </label>
          )}
        </fieldset>
      )}
    </>
  );
}

function CrearReceta({ d, pedido, guarde, objetivo, tuArchivo }: {
  d: Detalle; pedido: Pedido; objetivo?: string; guarde: ReturnType<typeof useGuardeAntes>; tuArchivo: (medio: string) => string;
}) {
  const tr = useTranslations("escenas.workflows");
  const { textos, archivos, previo, avisoDescarga, error, listo, enviando, permiso, crear } = pedido;
  const formato = useFormatter();
  const sinArchivo = entradasSinArchivo(d.entradas, Object.keys(archivos).filter((n) => archivos[Number(n)]), (e) => (objetivo ? false : !!e.ejemplo || !!e.opcional) || !!previo(e.nodo));
  const principal = objetivo ? textoPrincipal(d) : undefined;
  const sinTexto = !!principal && !textos[claveTexto(principal)]?.trim();
  const descarga = avisoDescarga(d.porBajar, d.libre);
  const faltaGuardar = faltanConGuardar(guarde);
  return (
    <>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {listo && (
        <Aviso tipo="ok">{tr("listoCamino")}</Aviso>
      )}
      <AvisoTarjeta g={guarde}>{tr("avisoTarjeta")}</AvisoTarjeta>
      <div className="space-y-1">
        {descarga.bloqueo && <Aviso tipo="alerta">{descarga.bloqueo}</Aviso>}
        <button className="boton boton-primario" disabled={enviando || !!descarga.bloqueo || sinTexto || sinArchivo.length > 0 || (d.nodos.some((n) => !n.permitido) && !permiso) || faltaGuardar.length > 0}
          aria-describedby={faltaGuardar.length ? guarde.idFalta : undefined} onClick={() => void crear()}>{enviando ? tr("enviando") : listo ? tr("crearOtra") : tr("crear")}</button>
        {sinArchivo.length > 0 && <p className="text-xs text-amber-300">{tr("faltaSubir", { lista: formato.list([...new Set(sinArchivo.map((e) => tuArchivo(e.medio)))], { type: "conjunction" }) })}</p>}
        <LineaFalta id={guarde.idFalta} faltan={faltaGuardar} />
        {objetivo && d.faltan > 0 && <p className="text-xs text-tenue">{tr("primeraVezCorto", { hayBajar: d.porBajar ? "si" : "no", bajar: gb(d.porBajar) })}</p>}
      </div>
    </>
  );
}

function Detalle({ id, desde, objetivo, cerrar, creado }: Seleccion & { cerrar?: () => void; creado: () => void }) {
  const tr = useTranslations("escenas.workflows");
  const nombreCategoria = useNombreCategoria();
  const dic = libre(tr);
  const tuArchivo = (medio: string) => (MEDIOS.includes(medio) ? dic(`tuArchivo.${medio}`) : tr("tuArchivo.otro"));
  const pedido = usePedido({ id, desde, objetivo }, creado);
  const { d, error } = pedido;
  const guarde = useGuardeAntes();
  if (error && !d) return <Aviso tipo="error">{error}</Aviso>;
  if (!d) return <p className="text-sm text-tenue">{tr("cargandoReceta")}</p>;
  const w = d.workflow;
  if (objetivo && !w.bloqueo) {
    return (
      <section className="tarjeta space-y-4 p-4" aria-label={dic(`objetivo.${objetivo}.titulo`)}>
        {d.entradas.length > 0 && <ArchivosReceta d={d} pedido={pedido} objetivo={objetivo} tuArchivo={tuArchivo} />}
        <TextosObjetivo d={d} pedido={pedido} objetivo={objetivo} />
        {d.nodos.some(n => !n.permitido) && <RequisitosReceta d={d} pedido={pedido} />}
        <CrearReceta d={d} pedido={pedido} guarde={guarde} objetivo={objetivo} tuArchivo={tuArchivo} />
      </section>
    );
  }
  return (
    <section className="tarjeta space-y-4 p-4" aria-label={tr("receta", { titulo: w.titulo })}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{w.titulo}</h2>
          {w.original && <p className="text-xs text-tenue">{tr.rich("nombreOriginal", { original: w.original, o: (c) => <span lang="en">{c}</span> })}</p>}
          <p className="text-xs text-tenue">{nombreCategoria(w.categoria)}{w.modelos.length ? ` · ${w.modelos.join(", ")}` : ""}</p>
        </div>
        {cerrar && <button className="boton" onClick={cerrar}>{tr("cerrar")}</button>}
      </div>
      {desde && <Aviso tipo="info">{tr("editando")}</Aviso>}
      <div className="flex flex-wrap gap-4">
        <Ejemplo urls={w.miniaturas} />
        <p className="min-w-0 flex-1 text-sm">{w.descripcion}</p>
      </div>

      {w.aviso && !w.bloqueo && <Aviso tipo="alerta">{w.aviso}</Aviso>}
      {w.bloqueo ? (
        <Aviso tipo="info">{w.bloqueo}</Aviso>
      ) : (
        <>
          {d.entradas.length > 0 && <ArchivosReceta d={d} pedido={pedido} desde={desde} tuArchivo={tuArchivo} />}
          <TextosReceta d={d} pedido={pedido} />
          <RequisitosReceta d={d} pedido={pedido} />
          <CrearReceta d={d} pedido={pedido} guarde={guarde} tuArchivo={tuArchivo} />
        </>
      )}
    </section>
  );
}

export function TarjetaCorrida({ c, t, cambio, editar }: { c: CorridaV; t?: TrabajoV; cambio: () => void; editar: (c: CorridaV) => void }) {
  const tr = useTranslations("escenas.workflows");
  const fr = useFraseServidor();
  const etapaSimple = useEtapaSimple();
  const textoEspera = useTextoEspera();
  const motorVivo = useMotorVivo();
  const sinPermiso = !c.cancelada && /falta tu permiso para instalar/i.test(c.error ?? "");
  return (
    <article key={c.id} className="tarjeta space-y-2 p-3">
      <p className="text-sm font-medium">{c.titulo}</p>
      {t ? (
        <div className="space-y-1">
          <p className="text-xs">{t.estado === "pendiente" ? textoEspera(motorVivo) : etapaSimple(t.etapa, t.estado) || tr("trabajando")}</p>
          <Barra valor={t.progreso} etiqueta={tr("avanceDe", { titulo: c.titulo })} />
          <button className="boton text-xs" onClick={async () => { if (confirm(tr("confirmarCancelar"))) { await postJson(`/api/trabajos/${t.id}`, { accion: "cancelar" }).catch(() => {}); cambio(); } }}>{tr("cancelar")}</button>
        </div>
      ) : c.estado !== "hecha" ? (
        <div className="space-y-2">
          {c.cancelada ? (
            <Aviso tipo="info">{tr("cancelaste")}</Aviso>
          ) : (
            <Aviso tipo="error">{c.estado === "preparada" ? tr("secorto") : fr(c.error?.split("\n")[0] ?? "", true) || tr("noCreo")}</Aviso>
          )}
          {c.trabajo && !sinPermiso && <Reintentar trabajo={c.trabajo} cambio={cambio} />}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton text-xs" onClick={() => editar(c)}>{sinPermiso ? tr("revisarPermiso") : tr("editar")}</button>
            <Eliminar corrida={c} cambio={cambio} />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {c.salidas.map((s) => {
            const src = archivo(`workflows/${c.id}/${s.archivo}`);
            return (
              <div key={s.archivo} className="space-y-1">
                {s.tipo === "imagen" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" className="max-h-64 w-full rounded object-contain" />
                ) : s.tipo === "video" ? (
                  <video src={src} controls className="max-h-64 w-full rounded" />
                ) : s.tipo === "audio" ? (
                  <audio src={src} controls className="w-full" />
                ) : null}
                <div className="flex flex-wrap items-center gap-3">
                  <a className="text-xs text-acento underline" href={archivo(`workflows/${c.id}/${s.archivo}`, true)}>{tr("descargar")}</a>
                  {(s.tipo === "imagen" || s.tipo === "video") && <UsarEnVideo corrida={c.id} archivo={s.archivo} />}
                  {/\.glb$/i.test(s.archivo) && <ModeloLigero origen={src} />}
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
            <button type="button" className="boton text-xs" onClick={() => editar(c)} title={tr("editarTitulo")}>{tr("editar")}</button>
            <Eliminar corrida={c} cambio={cambio} />
            {c.segundos !== undefined && <span className="ml-auto text-xs text-tenue">{tr("tardo", { tiempo: c.segundos >= 60 ? tr("minutos", { n: Math.round(c.segundos / 60) }) : tr("segundos", { n: c.segundos }) })}</span>}
          </div>
        </div>
      )}
    </article>
  );
}

function Resultados({ corridas, trabajos, cambio, editar }: { corridas: CorridaV[]; trabajos: TrabajoV[]; cambio: () => void; editar: (c: CorridaV) => void }) {
  const tr = useTranslations("escenas.workflows");
  // Una corrida «preparada» sin trabajo en marcha pero con uno cortado (se apagó la PC…) también se ve: se puede reintentar.
  const [limite, ampliar] = useState(12);
  const historial = corridas.filter((c) => c.estado !== "preparada" || trabajos.some((t) => t.corrida === c.id) || c.trabajo);
  const visibles = historial.slice(0, limite);
  if (!visibles.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{tr("loQueCreas")}</h2>
      <div className="rejilla-tarjetas gap-3">
        {visibles.map(c => <TarjetaCorrida key={c.id} c={c} t={trabajos.find(x => x.corrida === c.id)} cambio={cambio} editar={editar} />)}
      </div>
      {historial.length > limite && <button type="button" className="boton" onClick={() => ampliar(limite + 12)}>{tr("verMas", { n: historial.length - limite })}</button>}
    </section>
  );
}

/** Borra un resultado de la lista (y su archivo). Lo que ya se puso en un video sigue en el video. */
export function Eliminar({ corrida: c, cambio }: { corrida: CorridaV; cambio: () => void }) {
  const tr = useTranslations("escenas.workflows");
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="boton text-xs" disabled={borrando} onClick={async () => {
        if (c.estado === "hecha" && !confirm(tr("confirmarEliminar", { titulo: c.titulo }))) return;
        setError(null);
        setBorrando(true);
        try {
          await pedir(`/api/workflows/corridas/${encodeURIComponent(c.id)}`, { method: "DELETE" });
          cambio();
        } catch (e) {
          setError((e as Error).message);
          setBorrando(false);
        }
      }}>{borrando ? tr("eliminando") : tr("eliminar")}</button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </>
  );
}

/** Relanza el mismo pedido (mismos textos y archivos) con el trabajo que falló o se cortó. */
function Reintentar({ trabajo, cambio }: { trabajo: string; cambio: () => void }) {
  const tr = useTranslations("escenas.workflows");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      <button className="boton text-xs" disabled={enviando} onClick={async () => {
        setError(null);
        setEnviando(true);
        try {
          await postJson(`/api/trabajos/${trabajo}`, { accion: "relanzar" });
          cambio();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setEnviando(false);
        }
      }}>{enviando ? tr("enviando") : tr("volverIntentar")}</button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

interface ProyectoV { id: string; nombre: string; versionActual: number }
interface EscenaV { id: string; indice: number; texto: string }

/** Pone un resultado como imagen o video de una escena: elige el video y la escena. */
export function UsarEnVideo({ corrida, archivo: nombre }: { corrida: string; archivo: string }) {
  const tr = useTranslations("escenas.workflows");
  const destino = useContext(DestinoCtx);
  const [directo, setDirecto] = useState<"" | "enviando" | "listo">("");
  const [abierto, setAbierto] = useState(false);
  const [proyectos, setProyectos] = useState<ProyectoV[] | null>(null);
  const [proyecto, setProyecto] = useState("");
  const [escenas, setEscenas] = useState<EscenaV[] | null>(null);
  const [escena, setEscena] = useState("");
  const [estado, setEstado] = useState<"" | "enviando" | "listo">("");
  const [error, setError] = useState<string | null>(null);

  async function abrir() {
    setAbierto(true);
    setError(null);
    if (!proyectos) {
      try {
        const r = await pedir<{ proyectos: ProyectoV[] }>("/api/proyectos");
        setProyectos(r.proyectos.filter((x) => x.versionActual > 0));
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }
  async function elegirProyecto(id: string) {
    setProyecto(id);
    setEscena("");
    setEscenas(null);
    if (!id) return;
    try {
      const v = await pedir<{ escenas: EscenaV[] }>(`/api/proyectos/${id}`);
      setEscenas(v.escenas);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function poner() {
    setError(null);
    setEstado("enviando");
    try {
      await postJson("/api/workflows/usar", { corrida, archivo: nombre, proyecto, escena });
      setEstado("listo");
    } catch (e) {
      setError((e as Error).message);
      setEstado("");
    }
  }

  async function ponerDirecto() {
    if (!destino.proyecto || !destino.escena) return;
    setError(null);
    setDirecto("enviando");
    try {
      await postJson("/api/workflows/usar", { corrida, archivo: nombre, proyecto: destino.proyecto, escena: destino.escena });
      setDirecto("listo");
    } catch (e) {
      setError((e as Error).message);
      setDirecto("");
    }
  }

  // Se llegó desde una escena: un botón la pone ahí sin elegir nada.
  if (destino.proyecto && !abierto) {
    if (directo === "listo") return <Aviso tipo="ok">{tr("yaEnEscena")} <a className="underline" href={ruta(`/proyectos/${destino.proyecto}`)}>{tr("volverVideo")}</a></Aviso>;
    return (
      <span className="flex flex-wrap gap-2">
        <button className="boton boton-primario text-xs" disabled={directo === "enviando"} onClick={() => void ponerDirecto()}>{directo === "enviando" ? tr("poniendo") : tr("ponerEnEscena")}</button>
        <button className="boton text-xs" onClick={() => void abrir()}>{tr("enOtroVideo")}</button>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </span>
    );
  }
  if (!abierto) return <button className="boton text-xs" onClick={() => void abrir()}>{tr("usarEnVideo")}</button>;
  return (
    <div className="w-full space-y-2 rounded border border-white/10 p-2 text-xs">
      {estado === "listo" ? (
        <Aviso tipo="ok">{tr("yaEnLaEscena")} <a className="underline" href={ruta(`/proyectos/${proyecto}`)}>{tr("abrirVideo")}</a></Aviso>
      ) : (
        <>
          <label className="block space-y-1">
            <span>{tr("enQueVideo")}</span>
            <select className="campo" value={proyecto} onChange={(e) => void elegirProyecto(e.target.value)}>
              <option value="">{tr("eligeVideo")}</option>
              {proyectos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          {proyectos?.length === 0 && <p className="text-tenue">{tr("sinVideos")}</p>}
          {escenas && (
            <label className="block space-y-1">
              <span>{tr("enQueEscena")}</span>
              <select className="campo" value={escena} onChange={(e) => setEscena(e.target.value)}>
                <option value="">{tr("eligeEscena")}</option>
                {escenas.map((e) => <option key={e.id} value={e.id}>{`${e.indice + 1}. ${e.texto.slice(0, 70)}${e.texto.length > 70 ? "…" : ""}`}</option>)}
              </select>
            </label>
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="flex gap-2">
            <button className="boton boton-primario" disabled={!escena || estado === "enviando"} onClick={() => void poner()}>{estado === "enviando" ? tr("poniendo") : tr("ponerAqui")}</button>
            <button className="boton" onClick={() => setAbierto(false)}>{tr("cancelar")}</button>
          </div>
          <p className="text-tenue">{tr("deshacer")}</p>
        </>
      )}
    </div>
  );
}

/** Para los workflows que Geeper no corre solo: abrir el editor completo de ComfyUI. */
function Editor() {
  const tr = useTranslations("escenas.workflows");
  const { datos, recargar } = useSondeo<{ abierto: boolean; arrancando: boolean; url: string | null }>("/api/workflows/editor", 10_000);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const accion = async (a: "abrir" | "cerrar") => {
    setError(null);
    setOcupado(true);
    try {
      const r = await postJson<{ url?: string }>("/api/workflows/editor", { accion: a });
      if (r.url) window.open(r.url, "_blank", "noopener");
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <details className="tarjeta p-4 text-sm">
      <summary className="cursor-pointer font-medium">{tr("editorExpertos")}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">{tr("editorExplica")}</p>
        {datos?.abierto ? (
          <div className="flex flex-wrap gap-2">
            <a className="boton boton-primario" href={datos.url ?? "#"} target="_blank" rel="noopener">{tr("irEditor")}</a>
            <button className="boton" disabled={ocupado} onClick={() => void accion("cerrar")}>{tr("cerrarEditor")}</button>
          </div>
        ) : (
          <button className="boton" disabled={ocupado || datos?.arrancando} onClick={() => void accion("abrir")}>{ocupado || datos?.arrancando ? tr("abriendoEditor") : tr("abrirEditor")}</button>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </details>
  );
}
