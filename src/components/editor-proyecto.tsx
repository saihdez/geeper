"use client";
import Link from "next/link";
import { hayArreglo, type Arreglo } from "@/lib/qc-explicado";
import { PreguntaAlTerminar } from "./dialogo-opinion";
import { Plegado, SoloAvanzado } from "./solo-avanzado";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Aviso, Barra, BotonReintentar, Estado, archivo, fecha, haceCuanto, numero, pedir, postJson, segundos, useSondeo } from "./comun";
import { EnsayoProyecto } from "./ensayo-escena";
import { ACCEPT_IMAGEN, esVector } from "@/lib/formatos-vector";
import { useExplicarError, useFraseServidor } from "@/i18n/textos";
import { useFraseDatos } from "@/i18n/datos";
import { avisoMezclaVocesT, avisoSubtitulosRapidosT, explicarReglaT, porQueFallaT, resumirQcT } from "@/i18n/editor";
import { LIMITES_SUBTITULOS, type FraseQc, type SubtitulosRapidos } from "@/lib/qc-explicado";
import { VistaEnVivo, type IrA } from "./vista-en-vivo";
import { ListaTrabajos } from "./lista-trabajos";
import { ListaPublicaciones, PanelPublicar, type PublicacionV } from "./panel-publicar";
import { PanelAnimar, type OpcionesAnimar } from "./panel-animar";
import { RevisarDibujos } from "./revisar-dibujos";
import { PanelFirefly } from "./panel-firefly";
import { PanelImagenEscena } from "./panel-imagen-escena";
import { PanelPortada } from "./panel-portada";
import { InformeTraduccion, PanelTraducir, type InformeTraduccionV } from "./panel-traducir";
import { ElegirVoz, type MotorVoz } from "./elegir-voz";
import { PanelEfectosSonido } from "./panel-efectos-sonido";
import { PanelCreditos } from "./panel-creditos";
import { PanelMusica } from "./panel-musica";
import { BuscarLibre } from "./buscar-libre";
import { PanelFotosReales } from "./panel-fotos-reales";
import { PanelAnimados } from "./panel-animados";
import { PanelOnda } from "./panel-onda";
import { PanelPlanos } from "./panel-planos";
import { PanelPresentador } from "./panel-presentador";
import { PanelRehacer } from "./panel-rehacer";
import { PanelAvatarEscena, PanelAvatarVideo } from "./panel-avatar";
import { PanelEscena3d } from "./panel-escena3d";
import { EditarEnBlender } from "./editar-en-blender";
import { PanelAsistente, useAsistente } from "./panel-asistente";
import { PanelTodo3d } from "./panel-todo3d";
import { PanelCamara3d } from "./panel-camara3d";
import { SelectorEncuadre, type EncuadreV } from "./selector-encuadre";
import { PanelOtroEditor } from "./panel-otro-editor";
import { useAccionesProyecto } from "./acciones-proyecto";
import { FranjaAviso, type MensajeEditor } from "./franja-aviso";
import { AvisoRevisionVieja, repartoDeGrupos } from "./aviso-revision-vieja";
import { avisoGuardado, escenaDeEdicion, PASOS_EDITOR, siguientePaso, falloReciente, textoFalloCreacion, renderFallido, avisoRitmo, correccionesVacias, enLista, mensajeSinCambios, opcionesRitmo, versionParaDeshacer, errorSubtitulo, escenasConOtraVoz, estaActivo, idsConOtraVoz, estadoCreacion, mismoContenido, pasoRender, preguntaVozEscena, renderEnCurso, type TrabajoV, type VocesV } from "./editor-estado";
import { GrupoVentanas, ProveedorVentanas, useAnclaInicial, useVentana } from "./ventanas";
import { EdicionPorTexto, EfectosEscena, PanelAvanzado, PanelEstilo, type EfectosV, type EstiloV, type ExtrasV, type PalabraV } from "./edicion-avanzada";
import { ruta } from "@/lib/web";
import type { TraductorEditor } from "./editor-estado";
import { componiendo } from "@/lib/teclado";

/** Miniatura de una escena (la misma que su tarjeta). */
const miniatura = (slug: string, e: { visual: { ruta: string; inicio: number } }) =>
  `/api/miniatura?p=${slug}&ruta=${encodeURIComponent(e.visual.ruta)}&t=${(e.visual.inicio + 0.5).toFixed(1)}`;

interface Grupo {
  texto: string;
  inicio: number;
  fin: number;
  desde: number;
  hasta: number;
  oido: string;
  lineas: number;
  cruza: boolean;
  mostradoPropio: string;
  /** Letras por segundo con que pasa (la misma cuenta que la regla del QC). */
  cps: number;
}
interface EscenaV {
  id: string;
  indice: number;
  inicio: number;
  duracion: number;
  duracionOriginal: number;
  texto: string;
  detalle: PalabraV[];
  efectos: EfectosV;
  correcciones: { desde: number; hasta: number; texto: string }[];
  visual: { asset: string; ruta: string; source: string; licencia: string; tipo: string; inicio: number; ajuste: string; ancla: string; prompt: unknown; encuadre: EncuadreV };
  voz: { asset: string; source: string; ruta: string; voz?: string | null };
  grupos: Grupo[];
}
interface Regla { id: string; nombre: string; ok: boolean; aviso?: boolean; medido: unknown; objetivo: string; detalle?: string }
interface Render {
  id: string;
  versionNumero: number;
  perfil: string;
  ruta: string;
  estado: string;
  duracion: number | null;
  segundos: number | null;
  creado: string;
  /** UX-28: si existe su .srt (sólo se sabe del último render). */
  srt?: boolean;
  informeQc: { aprobado: boolean; reglas: Regla[]; hojaContacto?: string; fotogramas: { t: number; ruta: string; nota: string }[]; master?: string } | null;
}
interface Vista {
  fila: {
    id: string; slug: string; nombre: string; tema: string; formato: string; plantilla: string; estado: string; versionActual: number;
    versiones: { numero: number; nota: string; creado: string; hash?: string | null }[];
    renders: Render[];
    trabajos: TrabajoV[];
    lote: { nombre: string } | null;
    publicaciones: PublicacionV[];
  };
  p: { voz: { motor: string; voz: string; velocidad: number; idioma: string; acento?: "latino" }; origen?: { traduccion?: InformeTraduccionV }; mostrar: { de: string; a: string }[]; formato: string; plantilla: string; comercial: boolean; onda?: { posicion: "arriba" | "centro" | "abajo" } } | null;
  escenas: EscenaV[];
  total: number;
  extras: ExtrasV | null;
  /** Importado antes del reencuadre por cara: se analiza una vez al abrirlo. */
  carasPendientes: boolean;
  /** REN-04: escenas con subtítulos rápidos, sabido antes de renderizar. */
  subtitulosRapidos: SubtitulosRapidos | null;
  /** UX-12: la voz elegida y los nombres de las que suenan. */
  voces?: VocesV | null;
}

/** Mensaje de una subida: el de éxito más lo que VectorCraft avisó al convertir (p. ej. una fuente que faltaba). */
const conAvisos = (te: TraductorEditor, r: { avisos?: string[] }, ok: string) => (r.avisos?.length ? te("ojo", { ok, avisos: r.avisos.join(" · ") }) : ok);

/** El nombre de una forma o de un perfil: «vertical (9:16)», con los textos de «formas». */
function nombreFormaT(tf: ReturnType<typeof useTranslations<"formas">>, formatoOPerfil: string): string {
  const PERFILES: Record<string, "9:16" | "16:9" | "1:1"> = { "shorts-9x16": "9:16", "youtube-16x9": "16:9", "cuadrado-1x1": "1:1" };
  const f = (["9:16", "16:9", "1:1"].includes(formatoOPerfil) ? formatoOPerfil : PERFILES[formatoOPerfil]) as "9:16" | "16:9" | "1:1" | undefined;
  return f ? `${tf(`${f}.nombre`).toLocaleLowerCase()} (${f})` : formatoOPerfil;
}

/** A11-07: enlace para saltar, oculto hasta que llega el foco del teclado. */
const SALTO = "sr-only focus:not-sr-only focus:rounded focus:bg-panel focus:px-3 focus:py-2 focus:text-sm";

const t2 = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

function medido(te: TraductorEditor, v: unknown): string {
  if (typeof v === "number") return numero(v, 2);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return te("elementos", { n: v.length });
  if (v && typeof v === "object") return Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x !== "object").map(([k, x]) => `${k}: ${String(x)}`).join(", ");
  return String(v);
}

/** Imágenes borrosas que la regla de nitidez propone vectorizar (ver `reglaAmpliacion`). */
function vectorizables(g: Regla): { asset: string; donde: string }[] {
  const m = g.medido as { vectorizables?: { asset: string; donde: string }[] } | null;
  return g.id === "ampliacion" && !g.ok && Array.isArray(m?.vectorizables) ? m.vectorizables : [];
}

interface Vectorizar {
  hacer: (asset: string, donde: string) => void;
  /** La imagen sigue en el proyecto (el QC es del último render; puede haberse cambiado ya). */
  sigue: (asset: string) => boolean;
  ocupado: boolean;
}

type EscenaFrases = { id: string; indice: number; grupos: { texto: string; inicio?: number; fin?: number }[] };

/**
 * Escena donde está hoy una frase que marcó el QC (el informe puede ser de una versión anterior). Se busca
 * por texto; si la frase se repite en varias escenas, gana la que la tiene más cerca del segundo `t` del informe.
 */
export function escenaDeFrase(f: Pick<FraseQc, "texto"> & { t?: number }, escenas: EscenaFrases[]) {
  const lejos = (g: EscenaFrases["grupos"][number]) => {
    if (f.t === undefined || g.inicio === undefined) return 0;
    const fin = g.fin ?? g.inicio;
    return f.t < g.inicio ? g.inicio - f.t : f.t > fin ? f.t - fin : 0;
  };
  let mejor: { e: EscenaFrases; d: number } | null = null;
  for (const e of escenas) {
    for (const g of e.grupos) {
      if (g.texto !== f.texto) continue;
      const d = lejos(g);
      if (!mejor || d < mejor.d) mejor = { e, d };
    }
  }
  return mejor?.e ?? null;
}

/** Los momentos en negro o mudos que midió la revisión, para saber dónde mirar. */
const tramosDe = (g?: Regla) => (g && ["negro", "silencio"].includes(g.id) && Array.isArray(g.medido) ? (g.medido as { inicio: number; dur: number }[]) : []);
const minutos = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function InformeQc({ r, slug, vectorizar, escenas = [] }: { r: Render; slug: string; vectorizar?: Vectorizar; escenas?: EscenaFrases[] }) {
  const te = useTranslations("editor.editorProyecto");
  const fr = useFraseServidor();
  const inf = r.informeQc;
  if (!inf) return null;
  const res = resumirQcT(te, inf.reglas);
  const color = res.estado === "listo" ? "text-emerald-300" : res.estado === "con-avisos" ? "text-amber-200" : "text-red-300";
  return (
    <div className="space-y-3">
      <p className={`text-base font-medium ${color}`}>{res.estado === "listo" ? "✓ " : res.estado === "con-avisos" ? "! " : "✗ "}{res.titulo}</p>
      {[...res.bloquean.map((x) => ({ ...x, bloquea: true })), ...res.avisos.map((x) => ({ ...x, bloquea: false }))].map((x) => {
        const e = explicarReglaT(te, x);
        const tramos = tramosDe(inf.reglas.find((g) => g.id === x.id));
        return (
          <div key={x.id} className={`rounded-lg border p-3 text-sm ${x.bloquea ? "border-red-900 bg-red-950/30" : "border-amber-900 bg-amber-950/20"}`}>
            <p className="font-medium">{x.bloquea ? te("hayQueArreglar") : te("paraMirar")}{e.que}</p>
            {tramos.length > 0 && <p className="mt-1 tabular-nums">{te("enQueMomento", { lista: tramos.map((t) => `${minutos(t.inicio)} (${numero(t.dur, 1)} s)`).join(" · ") })}</p>}
            <p className="mt-1 text-tenue">{te("queHacer", { hacer: e.hacer })}</p>
            {e.frases.length > 0 && (
              <ul className="mt-2 space-y-1">
                {e.frases.map((f) => {
                  const esc = escenaDeFrase(f, escenas);
                  return (
                    <li key={`${f.t}-${f.texto}`}>
                      {te("fraseFalla", { texto: f.texto, porque: porQueFallaT(te, f) })}{" "}
                      {esc
                        ? <a className="text-acento underline" href={`#escena-${esc.id}`}>{te("irEscena", { n: esc.indice + 1 })}</a>
                        : <span className="text-tenue">{te("yaCambio")}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      <details>
        <summary className="cursor-pointer text-xs text-tenue">{te("detalleTecnico")}</summary>
      <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-0 table-fixed text-left text-xs">
        <thead className="text-tenue"><tr><th className="py-1 pr-2">{te("thRegla")}</th><th className="pr-2">{te("thMedido")}</th><th>{te("thObjetivo")}</th></tr></thead>
        <tbody>
          {inf.reglas.map((g) => (
            <tr key={g.id} className="border-t border-borde align-top">
              <td className="py-1 pr-2"><span aria-hidden>{g.ok ? "✓" : g.aviso ? "!" : "✗"}</span> <span className={g.ok ? "" : g.aviso ? "text-amber-300" : "text-red-300"}>{fr(g.nombre)}</span>
                {g.detalle && !g.ok && <pre className="mt-1 whitespace-pre-wrap text-xs text-tenue">{g.detalle}</pre>}
                {vectorizar && vectorizables(g).filter((x) => vectorizar.sigue(x.asset)).map((x) => (
                  <button key={x.asset} type="button" className="boton mt-1 mr-1 py-0.5 text-xs" disabled={vectorizar.ocupado}
                    title={te("vectorizarTitle")}
                    onClick={() => vectorizar.hacer(x.asset, x.donde)}>
                    {te("vectorizar", { donde: x.donde.toLowerCase() })}
                  </button>
                ))}</td>
              <td className="pr-2 break-words">{medido(te, g.medido)}</td>
              <td className="break-all text-tenue">{g.objetivo}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      </details>
      {inf.hojaContacto && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={archivo(`${slug}/${inf.hojaContacto}`)} alt={te("hojaAlt")} className="w-full rounded border border-borde" />
          <figcaption className="mt-1 text-xs text-tenue">{te("hojaPie", { lista: inf.fotogramas.map((f) => `${fr(f.nota)} (${numero(f.t, 1)} s)`).join(" · ") })}</figcaption>
        </figure>
      )}
    </div>
  );
}

/**
 * UX-12: en la revisión final, si el video suena con más de una voz se avisa (no bloquea: puede ser a
 * propósito). La cuenta es la de ediciones.ts, la misma que usa la vista.
 */
export function AvisoVocesMezcladas({ escenas, voces }: { escenas: { indice: number; voz: { voz?: string | null } }[]; voces: VocesV | null }) {
  const te = useTranslations("editor.editorProyecto");
  const idioma = useLocale();
  const aviso = avisoMezclaVocesT(te, escenas, voces, idioma);
  if (!aviso) return null;
  return (
    <div className="mb-3 rounded-lg border border-amber-900 bg-amber-950/20 p-3 text-sm" role="note">
      <p className="font-medium">{te("mezclaParaMirar", { aviso })}</p>
      <p className="mt-1 text-tenue">{te("mezclaHacer")}</p>
    </div>
  );
}

export function EditorGrupo({ g, onGuardar, onQuitar, corregido, repartido = false, completo, continuacion = false }: {
  g: Grupo; corregido: boolean;
  /** UX-16: el texto corregido quedó en dos subtítulos (éste es el primero). */
  repartido?: boolean;
  /** UX-16: el texto completo de la corrección repartida; la casilla edita ése, no sólo su parte. */
  completo?: string;
  /** UX-16: parte de una corrección repartida que se corrige en la casilla de arriba (sin casilla propia). */
  continuacion?: boolean;
  onGuardar: (texto: string) => Promise<boolean>; onQuitar: () => Promise<void>;
}) {
  const te = useTranslations("editor.editorProyecto");
  const ta = useTranslations("editor.avisoRevisionVieja");
  // UX-02: lo escrito es un borrador sobre lo guardado; al guardar bien (o con Esc) el campo vuelve a
  // mostrar lo que quedó en la fila, así «Guardar» no queda pegado.
  const [borrador, setBorrador] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const base = completo ?? g.mostradoPropio;
  const texto = borrador ?? base;
  const cambiado = borrador !== null && borrador.trim() !== base;
  const error = cambiado ? errorSubtitulo(te, texto) : null;
  const guardar = async () => {
    if (!cambiado || error || guardando) return;
    setGuardando(true);
    try {
      if (await onGuardar(texto.trim())) setBorrador(null);
    } finally {
      setGuardando(false);
    }
  };
  const idError = `error-sub-${g.desde}-${g.hasta}`;
  if (continuacion) return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-16 shrink-0 font-mono text-xs text-tenue">{numero(g.inicio, 2)} s</span>
      <span className="min-w-0 flex-1 px-3 py-1">{g.mostradoPropio}</span>
      <span className="w-full pl-[4.5rem] text-xs text-tenue">{ta("continuacion")}</span>
    </li>
  );
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-16 shrink-0 font-mono text-xs text-tenue">{numero(g.inicio, 2)} s</span>
      <input aria-label={te("subtituloEn", { s: numero(g.inicio, 2) })} className="campo min-w-0 flex-1 py-1" value={texto}
        aria-invalid={error ? true : undefined} aria-describedby={error ? idError : undefined}
        onChange={(e) => setBorrador(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !componiendo(e)) { e.preventDefault(); void guardar(); }
          if (e.key === "Escape") setBorrador(null);
        }} />
      {cambiado && (
        <button type="button" className="boton boton-primario py-1" disabled={guardando || !!error} title={te("guardarTitle")}
          onClick={() => void guardar()}>{guardando ? te("guardando") : te("guardar")}</button>
      )}
      {corregido && !cambiado && <button type="button" className="boton py-1" onClick={() => void onQuitar()} title={te("seOyeTitle", { oido: g.oido })}>{te("deshacer")}</button>}
      {g.cruza && <span className="text-xs text-tenue">{te("sigueSiguiente")}</span>}
      {error && <span id={idError} className="w-full pl-[4.5rem] text-xs text-red-300">{error}</span>}
      {!cambiado && g.cps > LIMITES_SUBTITULOS.maxCps && (
        <span className="w-full pl-[4.5rem] text-xs text-amber-200">{te("muyRapido", { cps: numero(g.cps, 1) })}</span>
      )}
      {repartido && !cambiado && <span className="w-full pl-[4.5rem] text-xs text-tenue">{ta("subtituloRepartido")}{completo !== undefined ? ` ${ta("editaCompleto")}` : ""}</span>}
      {g.oido !== base && <span className="w-full pl-[4.5rem] text-xs text-tenue">{te("seOye", { oido: g.oido })}</span>}
    </li>
  );
}

/** Lo que se usa menos, plegado: otra imagen, animarla, 3D, avatar… */
function MasDeEscena({ e, slug, proyectoId, ocupado, formato, animar }: {
  e: EscenaV; slug: string; proyectoId: string; ocupado: boolean; formato: string; animar: (escena: string, opciones: OpcionesAnimar) => Promise<void>;
}) {
  const te = useTranslations("editor.editorProyecto");
  return (
    <Plegado titulo={te("masEscena")}>
      <PanelImagenEscena proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} />
      <PanelFirefly proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} descripcion={e.visual.prompt} texto={e.texto} segundos={e.duracion} formato={formato}
        imagen={e.visual.tipo === "imagen" ? archivo(`${slug}/${e.visual.ruta}`, true) : null} />
      <PanelAnimar proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} animar={animar} />
      {(e.visual.tipo === "imagen" || e.visual.source === "mpt") && <PanelCamara3d proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} />}
      <PanelAvatarEscena proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} />
      <PanelEscena3d proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} formato={formato} duracion={e.duracion} />
      {e.visual.tipo === "video" && e.visual.source === "archivo" && <SoloAvanzado><EditarEnBlender proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} /></SoloAvanzado>}
      {e.visual.tipo === "video" && <PanelRehacer proyectoId={proyectoId} escena={e.id} numero={e.indice + 1} ocupado={ocupado} miniatura={miniatura(slug, e)} />}
    </Plegado>
  );
}

function TarjetaEscena({ e, anterior, slug, proyectoId, total, formato, estilo, editar, editarOk, subirClip, ponerFoto, comercial, regenerarVoz, reencuadrar, animar, ocupado, vozReal, preguntaVoz }: {
  e: EscenaV; anterior?: EscenaV;
  /** UX-12: si regenerar sólo esta escena deja el video con dos voces, qué preguntar antes. */
  preguntaVoz: string | null; slug: string; proyectoId: string; total: number; ocupado: boolean; formato: string; estilo: EstiloV | null;
  /** Clip de material largo: la voz es la del creador (la revisión de dudosas corrige texto). */
  vozReal: boolean;
  editar: (ed: object) => Promise<void>;
  /** Como `editar`, pero dice si se guardó (el campo del subtítulo sólo se limpia si salió bien). */
  editarOk: (ed: object) => Promise<boolean>;
  subirClip: (escena: string, f: File) => Promise<void>;
  /** Una foto libre de internet; si falla, lo dice la ventana donde se eligió. */
  ponerFoto: (escena: string, m: { busqueda: string; id: string }) => Promise<void>;
  /** Un anuncio: sólo fotos que no pidan nombrar al autor. */
  comercial: boolean;
  regenerarVoz: (escena: string | null) => Promise<void>;
  reencuadrar: (escena: string, layout: string) => Promise<void>;
  animar: (escena: string, opciones: OpcionesAnimar) => Promise<void>;
}) {
  const te = useTranslations("editor.editorProyecto");
  const tl = useTranslations("mediosLibres");
  const fr = useFraseServidor();
  const [preguntando, setPreguntando] = useState(false);
  const reparto = repartoDeGrupos(e.grupos, e.correcciones);
  return (
    <li id={`escena-${e.id}`} className="tarjeta flex scroll-mt-28 flex-col gap-3 p-3 md:flex-row">
      <div className="shrink-0">
        <SelectorEncuadre escena={e.id} numero={e.indice + 1} encuadre={{ ...e.visual.encuadre, opciones: e.visual.encuadre.opciones.map((o) => ({ ...o, etiqueta: fr(o.etiqueta), ayuda: fr(o.ayuda) })) }} ocupado={ocupado}
          src={ruta(`/api/miniatura?p=${slug}&ruta=${encodeURIComponent(e.visual.ruta)}&t=${(e.visual.inicio + 0.5).toFixed(1)}`)}
          elegir={(ajuste, ancla) => void editar({ tipo: "ajusteVisual", escena: e.id, ajuste, ancla })} />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{te("escena", { n: e.indice + 1 })}</h3>
          <span className="font-mono text-xs text-tenue">{t2(e.inicio)} – {t2(e.inicio + e.duracion)} ({numero(e.duracion, 2)} s)</span>
          <span className="text-xs text-tenue">{te("clipLinea", { source: e.visual.source, propio: e.visual.source === "archivo" ? te("propio") : "", voz: e.voz.source })}</span>
        </div>
        <EdicionPorTexto escena={e.id} audio={archivo(`${slug}/${e.voz.ruta}`)} palabras={e.detalle} duracion={e.duracion} duracionOriginal={e.duracionOriginal} editar={editar} ocupado={ocupado}
          vozReal={vozReal} correcciones={e.correcciones} />
        <ul className="space-y-1.5">
          {e.grupos.map((g, i) => (
            <EditorGrupo key={`${g.desde}-${g.hasta}-${g.mostradoPropio}`} g={g} repartido={reparto.get(i)?.primero ?? false}
              completo={reparto.get(i)?.completo} continuacion={reparto.get(i)?.primero === false}
              corregido={e.correcciones.some((c) => c.desde >= g.desde && c.hasta <= g.hasta)}
              onGuardar={(texto) => editarOk({ tipo: "corregirSubtitulo", escena: e.id, desde: g.desde, hasta: g.hasta, texto })}
              onQuitar={async () => { for (const c of e.correcciones.filter((c) => c.desde >= g.desde && c.hasta <= g.hasta)) await editar({ tipo: "quitarCorreccion", escena: e.id, desde: c.desde }); }} />
          ))}
        </ul>
        {correccionesVacias(e.detalle, e.correcciones).map((c) => (
          <p key={c.desde} className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
            {te("seOyeSinSub", { oido: c.oido })}
            <button type="button" className="boton py-0.5 text-xs" disabled={ocupado} onClick={() => void editar({ tipo: "quitarCorreccion", escena: e.id, desde: c.desde })}>{te("volverMostrar")}</button>
          </p>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className="boton" disabled={ocupado || e.indice === 0} onClick={() => void editar({ tipo: "moverEscena", escena: e.id, a: e.indice - 1 })} aria-label={te("subirAria", { n: e.indice + 1 })}>{te("subir")}</button>
          <button type="button" className="boton" disabled={ocupado || e.indice === total - 1} onClick={() => void editar({ tipo: "moverEscena", escena: e.id, a: e.indice + 1 })} aria-label={te("bajarAria", { n: e.indice + 1 })}>{te("bajar")}</button>
          <label className="boton cursor-pointer">
            {te("reemplazar")}
            <input type="file" accept={`video/*,${ACCEPT_IMAGEN}`} className="sr-only" disabled={ocupado}
              onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void subirClip(e.id, f); ev.target.value = ""; }} />
          </label>
          <BuscarLibre tipo="imagen" texto={tl("enEscena")} usar={tl("usarFoto")} ocupado={ocupado} sinCredito={comercial} sugerida={e.visual.source === "mpt" && typeof e.visual.prompt === "string" ? e.visual.prompt : ""}
            elegir={(m) => ponerFoto(e.id, m)} />
          {e.visual.tipo === "video" && (
            // A11-09: dos botones (antes, un menú que ya encolaba el trabajo al moverse con las flechas).
            <span role="group" aria-label={te("pantallaDividida")} className="flex flex-wrap gap-2">
              <button type="button" className="boton" disabled={ocupado} onClick={() => void reencuadrar(e.id, "react")}>{te("caraArriba")}</button>
              <button type="button" className="boton" disabled={ocupado} onClick={() => void reencuadrar(e.id, "cara")}>{te("caraAltura")}</button>
            </span>
          )}
          {e.voz.source !== "archivo" && (
            <button type="button" className="boton" disabled={ocupado} onClick={() => { if (preguntaVoz) setPreguntando(true); else void regenerarVoz(e.id); }}>{te("regenerarEscena")}</button>
          )}
          <button type="button" className="boton boton-peligro" disabled={ocupado || total <= 1}
            onClick={() => { if (confirm(te("confirmarQuitarEscena", { n: e.indice + 1 }))) void editar({ tipo: "quitarEscena", escena: e.id }); }}>{te("quitar")}</button>
        </div>
        {preguntando && preguntaVoz && (
          <div className="rounded-lg border border-amber-700 bg-amber-950/40 p-3 text-sm" role="group" aria-label={te("cambiarVozTodo")}>
            <p>{te("cambiarVozPregunta", { pregunta: preguntaVoz })}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="boton boton-primario py-1" disabled={ocupado} onClick={() => { setPreguntando(false); void regenerarVoz(null); }}>{te("cambiarTodas")}</button>
              <button type="button" className="boton py-1" disabled={ocupado} onClick={() => { setPreguntando(false); void regenerarVoz(e.id); }}>{te("soloEsta")}</button>
              <button type="button" className="boton py-1" onClick={() => setPreguntando(false)}>{te("cancelar")}</button>
            </div>
          </div>
        )}
        <EfectosEscena escena={e.id} indice={e.indice} efectos={e.efectos} estilo={estilo} formato={formato}
          imgA={anterior ? miniatura(slug, anterior) : undefined} imgB={miniatura(slug, e)} editar={editar} ocupado={ocupado} />
        <MasDeEscena e={e} slug={slug} proyectoId={proyectoId} ocupado={ocupado} formato={formato} animar={animar} />
      </div>
    </li>
  );
}

/** El editor, con sus pasos y partes en ventanas (src/components/ventanas.tsx). */
export function EditorProyecto({ id }: { id: string }) {
  return <ProveedorVentanas><EditorVentanas id={id} /></ProveedorVentanas>;
}

type CarasAviso = { fase: "buscando" } | { fase: "listo"; escenas: { id: string; numero: number }[] } | null;

/** Lo que las partes de la página del editor comparten (todo sale de EditorVentanas; las partes no guardan estado). */
interface CtxEditor {
  id: string;
  te: TraductorEditor;
  tf: ReturnType<typeof useTranslations<"formas">>;
  idioma: string;
  fr: ReturnType<typeof useFraseServidor>;
  frd: ReturnType<typeof useFraseDatos>;
  explicarError: ReturnType<typeof useExplicarError>;
  v: Vista;
  pl: { plantillas: { slug: string; nombre: string }[]; papelera?: { slug: string; nombre: string }[] } | null;
  ocupado: boolean;
  caras: CarasAviso;
  setCaras: (c: CarasAviso) => void;
  dejarComoEstaba: (escenas: string[]) => Promise<void>;
  mostrarTxt: string | null;
  setMostrarTxt: (t: string | null) => void;
  setPestana: (p: "vivo" | "render") => void;
  pasoActivo: string;
  irPaso: (id: string) => void;
  paso: ReturnType<typeof siguientePaso>;
  modo: "vivo" | "render";
  irA: IrA | undefined;
  fila: Vista["fila"];
  p: Vista["p"];
  escenas: EscenaV[];
  render: Render | undefined;
  renderAlDia: boolean;
  enCurso: TrabajoV | null;
  fallo: TrabajoV | null;
  otroActivo: TrabajoV | null;
  activos: TrabajoV[];
  deshacer: ReturnType<typeof versionParaDeshacer>;
  notaActual: string;
  volverA: (numero: number, pregunta: string) => void;
  qc: ReturnType<typeof resumirQcT> | null;
  avisoRapidos: ReturnType<typeof avisoSubtitulosRapidosT>;
  otraVoz: number[];
  textoMostrar: string;
  asistente: ReturnType<typeof useAsistente>;
  recargar: () => Promise<unknown>;
  hacer: (fn: () => Promise<unknown>, ok: string | Omit<MensajeEditor, "tipo">) => Promise<void>;
  editar: (ed: object) => Promise<void>;
  editarOk: (ed: object, ok?: string | Omit<MensajeEditor, "tipo">) => Promise<boolean>;
  editarVarias: (eds: object[]) => Promise<void>;
  renderizar: () => Promise<void>;
  usarVoz: (motor: MotorVoz, voz: string, nombre: string) => Promise<void>;
  regenerarVoz: (escena: string | null) => Promise<void>;
  rehacerVoces: (ids: string[], numeros: number[]) => Promise<void>;
  alinearMusica: () => Promise<void>;
  ponerSonidos: () => Promise<void>;
  arreglarTodo: () => Promise<void>;
  vectorizarImagen: (asset: string, donde: string) => Promise<void>;
  subirLibre: (f: File, pista: string, inicio: number, licencia: string) => Promise<void>;
  subirClip: (escena: string, f: File) => Promise<void>;
  ponerFoto: (escena: string, m: { busqueda: string; id: string }) => Promise<void>;
  reencuadrar: (escena: string, layout: string) => Promise<void>;
  animar: (escena: string, opciones: OpcionesAnimar) => Promise<void>;
  alDia: (numero: number) => boolean;
}

function EditorVentanas({ id }: { id: string }) {
  const te = useTranslations("editor.editorProyecto");
  const tf = useTranslations("formas");
  const idioma = useLocale();
  const fr = useFraseServidor();
  const frd = useFraseDatos();
  const explicarError = useExplicarError();
  const { datos: v, error, recargar } = useSondeo<Vista>(`/api/proyectos/${id}`, 3000, [`proyecto:${id}`, `trabajos:${id}`], { recordar: true });
  const { datos: pl } = useSondeo<{ plantillas: { slug: string; nombre: string }[]; papelera?: { slug: string; nombre: string }[] }>("/api/plantillas", 60_000, undefined, { recordar: true });
  const asistente = useAsistente(id, v?.fila.versionActual);
  const [msg, setMsg] = useState<MensajeEditor | null>(null);
  const cerrarMsg = useCallback(() => setMsg(null), []);
  const [ocupado, setOcupado] = useState(false);
  // Reencuadre por cara en proyectos viejos: se pide una sola vez al abrir; el aviso deja deshacerlo.
  const [caras, setCaras] = useState<{ fase: "buscando" } | { fase: "listo"; escenas: { id: string; numero: number }[] } | null>(null);
  const pedidoCaras = useRef(false);
  const pendientes = v?.carasPendientes ?? false;
  useEffect(() => {
    if (!pendientes || pedidoCaras.current) return;
    pedidoCaras.current = true;
    setCaras({ fase: "buscando" });
    postJson<{ escenas: { id: string; numero: number }[] }>(`/api/proyectos/${id}/caras`, { accion: "auto" })
      .then((r) => { setCaras(r.escenas.length ? { fase: "listo", escenas: r.escenas } : null); return recargar(); })
      .catch(() => setCaras(null)); // sin caras o sin OpenCV: el encuadre queda como estaba, sin molestar
  }, [pendientes, id, recargar]);
  const dejarComoEstaba = (escenas: string[]) => hacer(async () => {
    await postJson(`/api/proyectos/${id}/caras`, { accion: "deshacer", escenas });
    setCaras(null);
  }, te("caraListo"));
  const [mostrarTxt, setMostrarTxt] = useState<string | null>(null);
  const [pestana, setPestana] = useState<"vivo" | "render" | null>(null);
  /** null: la persona no la tocó (se abre sola mientras hay algo en marcha). */
  /** UX-08: el historial va plegado; el botón «Historial» de arriba lo abre. */
  /** La vista más reciente, para lo que se pulsa desde un aviso armado antes (UX-19). */
  const vistaAlDia = useRef<Vista | null>(null);
  useEffect(() => { vistaAlDia.current = v ?? null; }, [v]);
  // UX-37: tras guardar un cambio de una escena, la vista en vivo salta a esa escena y la muestra 3 s.
  // El segundo se toma de la vista ya recargada (al mover una escena cambia dónde empieza).
  const [salto, setSalto] = useState<{ escena: string; vez: number } | null>(null);
  const inicioSalto = salto ? v?.escenas.find((e) => e.id === salto.escena)?.inicio : undefined;
  const irA = useMemo<IrA | undefined>(() => (salto && inicioSalto !== undefined ? { segundo: inicioSalto, vez: salto.vez } : undefined), [salto, inicioSalto]);

  /**
   * Si `fn` devuelve un texto, ése es el mensaje de éxito (p. ej. con avisos); si no, `ok`. Devuelve si
   * salió bien, para que quien llama no siga como si hubiera guardado (UX-02, UX-26).
   */
  async function intentar(fn: () => Promise<unknown>, ok: string | Omit<MensajeEditor, "tipo">): Promise<boolean> {
    setOcupado(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ tipo: "ok", ...(typeof r === "string" ? { texto: r } : typeof ok === "string" ? { texto: ok } : ok) });
      await recargar();
      return true;
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setOcupado(false);
    }
  }
  const hacer = async (fn: () => Promise<unknown>, ok: string | Omit<MensajeEditor, "tipo">) => { await intentar(fn, ok); };
  // UX-19: el aviso sale abajo, junto a lo que se edita, con el paso siguiente al lado.
  // Se arma al guardar: si ya se está creando un video, no se ofrece pedir otro encima.
  const guardado = (): Omit<MensajeEditor, "tipo"> => {
    const a = avisoGuardado(te, v?.fila.trabajos ?? []);
    return a.ofrecerCrear ? { texto: a.texto, accion: { texto: te("crearBtn"), hacer: () => void renderizar() } } : { texto: a.texto };
  };
  /** Guarda una edición y dice si salió bien. */
  // UX-18: si nada cambió, se dice eso (sin «Guardado» ni «Crear el video»).
  const guardar = async (eds: object[]) => {
    const r = await postJson(`/api/proyectos/${id}/editar`, { version: v?.fila.versionActual, ediciones: eds });
    const nada = mensajeSinCambios(te, eds as { tipo?: unknown }[], r);
    return nada ?? r; // un texto reemplaza al «Guardado» (y a su «Crear el video»)
  };
  const editarOk = async (ed: object, ok: string | Omit<MensajeEditor, "tipo"> = guardado()) => {
    const bien = await intentar(() => guardar([ed]), ok);
    const escena = escenaDeEdicion(ed);
    if (bien && escena) setSalto((s) => ({ escena, vez: (s?.vez ?? 0) + 1 }));
    return bien;
  };
  const editar = async (ed: object) => { await editarOk(ed); };
  const editarVarias = (eds: object[]) => hacer(() => guardar(eds), guardado());
  const ponerFoto = async (escena: string, m: { busqueda: string; id: string }) => {
    await postJson(`/api/proyectos/${id}/medios-libres`, { busqueda: m.busqueda, medio: m.id, escena });
    await hacer(() => Promise.resolve(), guardado());
    setSalto((s) => ({ escena, vez: (s?.vez ?? 0) + 1 }));
  };
  const subirClip = (escena: string, f: File) => hacer(async () => {
    const fd = new FormData();
    fd.set("escena", escena);
    fd.set("archivo", f);
    return conAvisos(te, await pedir(`/api/proyectos/${id}/clip`, { method: "POST", body: fd }), te(esVector(f.name) ? "clipReemplazadoSvg" : "clipReemplazado", { nombre: f.name }));
  }, te("clipReemplazado", { nombre: f.name }));
  const reencuadrar = (escena: string, layout: string) => hacer(() => postJson(`/api/proyectos/${id}/reencuadre`, { escena, layout }),
    te("reencuadreCola"));
  const animar = (escena: string, opciones: OpcionesAnimar) => hacer(() => postJson(`/api/proyectos/${id}/plano`, { escena, opciones }),
    te("animacionCola"));
  const regenerarVoz = (escena: string | null) => hacer(() => postJson(`/api/proyectos/${id}/voz`, { escena }),
    te("vozCola"));
  /** GPU-07: varias escenas en UN solo trabajo de voz y un solo video al final. */
  const rehacerVoces = (ids: string[], numeros: number[]) => hacer(() => postJson(`/api/proyectos/${id}/voz`, { escenas: ids }),
    te("vocesCola", { n: numeros.length, lista: enLista(numeros, idioma) }));
  /** Cambia la voz del proyecto y ofrece ponerla ya en el video (regenerar el guion completo). */
  const usarVoz = async (motor: MotorVoz, voz: string, nombre: string) => {
    // UX-26: si no se pudo guardar la voz elegida, no se ofrece decir el guion (saldría con la anterior).
    if (!(await editarOk({ tipo: "cambiarVoz", motor, voz }))) return;
    if (confirm(te("preguntaUsarVoz", { nombre }))) await regenerarVoz(null);
  };
  const renderizar = async () => {
    // UX-19: el botón de la franja puede pulsarse después de que empezó otro render (la vista es la del aviso).
    if (renderEnCurso(vistaAlDia.current?.fila.trabajos ?? [])) {
      setMsg({ tipo: "ok", texto: te("yaCreando") });
      return;
    }
    // REN-04: si el QC lo va a rechazar por subtítulos rápidos, se pregunta antes de esperar el render.
    const aviso = avisoSubtitulosRapidosT(te, v?.subtitulosRapidos, idioma);
    if (aviso?.confirmar && !confirm(aviso.confirmar)) return;
    await hacer(() => postJson(`/api/proyectos/${id}/render`, {}), te("enCola"));
  };
  const alinearMusica = () => hacer(async () => {
    const r = await postJson<{ cambio: boolean; motivo?: string }>(`/api/proyectos/${id}/musica`, {});
    if (!r.cambio) throw new Error(r.motivo ?? te("musicaNo"));
  }, te("musicaAlineada"));
  const ponerSonidos = () => hacer(() => postJson(`/api/proyectos/${id}/sonidos-solos`, {}), te("sonidosPuestos"));
  /** Corrige de una vez lo que marcó la revisión y vuelve a crear el video. */
  const arreglarTodo = () => hacer(async () => {
    const { hecho, quedan } = await postJson<{ hecho: Arreglo[]; quedan: string[] }>(`/api/proyectos/${id}/arreglar`, {});
    if (!hecho.length) throw new Error(te("arreglar.nada"));
    const lista = new Intl.ListFormat(idioma).format([...new Set(hecho)].map((h) => te(`arreglar.hecho.${h}`)));
    return te("arreglar.listo", { lista }) + (quedan.length ? ` ${te("arreglar.quedan", { n: quedan.length })}` : "");
  }, te("enCola"));
  const vectorizarImagen = (asset: string, donde: string) => hacer(async () =>
    conAvisos(te, await postJson(`/api/proyectos/${id}/vectorizar`, { asset }), te("vectorizada", { donde })),
  te("vectorizadaCorto"));
  const subirLibre = (f: File, pista: string, inicio: number, licencia: string) => hacer(async () => {
    const fd = new FormData();
    fd.set("pista", pista);
    fd.set("inicio", String(inicio));
    fd.set("licencia", licencia);
    fd.set("archivo", f);
    return conAvisos(te, await pedir(`/api/proyectos/${id}/clip`, { method: "POST", body: fd }), te(esVector(f.name) ? "agregadoEnSvg" : "agregadoEn", { nombre: f.name, s: numero(inicio, 1) }));
  }, te("agregadoEn", { nombre: f.name, s: numero(inicio, 1) }));

  useAccionesProyecto(v?.p ? {
    id, slug: v.fila.slug, formato: v.p.formato, plantilla: v.p.plantilla, plantillas: pl?.plantillas ?? [],
    renderAprobado: v.fila.renders.find((r) => r.versionNumero === v.fila.versionActual && r.estado === "aprobado")?.ruta ?? null,
    hayMusica: !!v.extras?.musica, dudosas: v.extras?.confianza.dudosas ?? 0,
    versionAnterior: versionParaDeshacer(v.fila.versiones, v.fila.versionActual)?.numero ?? null,
    ocupado, editar, renderizar, alinearMusica, regenerarVoz,
    volverA: (numero) => hacer(() => postJson(`/api/proyectos/${id}/version`, { numero }), te("volviste", { n: numero })),
  } : null);

  const [pasoVisto, elegirPaso] = useVentana("paso", "paso-1");
  useAnclaInicial(!!v?.p && asistente.listo);
  if (error && !v) return <Aviso tipo="error">{error}</Aviso>;
  // Se espera también al asistente (se piden a la vez y tarda lo mismo): si entrara después, empujaría
  // toda la página hacia abajo.
  if (!v || !asistente.listo) return <p className="text-tenue">{te("cargando")}</p>;
  const { fila, p, escenas } = v;

  function estadoDelEditor(vista: Vista) {
    const render = fila.renders.find((r) => r.versionNumero === fila.versionActual) ?? fila.renders[0];
    // UX-21: «al día» por contenido (hash), no por número de versión.
    const alDia = (numero: number) => mismoContenido(fila.versiones, numero, fila.versionActual);
    const renderAlDia = !!render && render.versionNumero === fila.versionActual;
    // Por defecto: el render si está al día; si hay cambios sin renderizar, la vista en vivo.
    const modo = pestana ?? (renderAlDia ? "render" : "vivo");
    const activos = fila.trabajos.filter(estaActivo);
    const enCurso = renderEnCurso(fila.trabajos);
    const fallo = enCurso ? null : renderFallido(fila.trabajos, render);
    /** Otro trabajo en marcha que no es el render (ése ya tiene su franja). */
    const otroActivo = activos.find((t) => t !== enCurso) ?? null;
    const deshacer = versionParaDeshacer(fila.versiones, fila.versionActual);
    const notaActual = frd(fila.versiones.find((x) => x.numero === fila.versionActual)?.nota ?? "") || te("ultimoCambio");
    const otraVoz = vista.extras?.clip ? [] : escenasConOtraVoz(escenas, vista.voces?.elegida ?? null);
    const qc = render?.informeQc ? resumirQcT(te, render.informeQc.reglas) : null;
    const avisoRapidos = avisoSubtitulosRapidosT(te, vista.subtitulosRapidos, idioma);
    const textoMostrar = mostrarTxt ?? (p?.mostrar ?? []).map((m) => `${m.de}=${m.a}`).join("\n");
    // Mientras se crea el primer video sólo existe el paso 4 (con sus trabajos).
    const pasoActivo = p ? pasoVisto : "paso-4";
    const paso = siguientePaso(te, { creando: !!enCurso, fallo: !!fallo, hayVideo: !!render, alDia: renderAlDia, qc: qc?.estado ?? null, aprobado: render?.estado === "aprobado" });
    return {
      render, alDia, renderAlDia, modo, activos, enCurso, fallo, otroActivo, deshacer, notaActual,
      otraVoz, qc, avisoRapidos, textoMostrar, pasoActivo, paso,
    };
  }
  const {
    render, alDia, renderAlDia, modo, activos, enCurso, fallo, otroActivo, deshacer, notaActual,
    otraVoz, qc, avisoRapidos, textoMostrar, pasoActivo, paso,
  } = estadoDelEditor(v);

  const volverA = (numero: number, pregunta: string) => {
    if (confirm(pregunta)) void hacer(() => postJson(`/api/proyectos/${id}/version`, { numero }), te("volviste", { n: numero }));
  };
  const irPaso = (id: string) => {
    elegirPaso(id);
    requestAnimationFrame(() => {
      const s = document.getElementById(id);
      if (s && s.getBoundingClientRect().top < 0) s.scrollIntoView({ block: "start" });
    });
  };

  const c: CtxEditor = {
    id, te, tf, idioma, fr, frd, explicarError, v, pl, ocupado, caras, setCaras, dejarComoEstaba, mostrarTxt, setMostrarTxt, setPestana,
    pasoActivo, irPaso, paso, modo, irA, fila, p, escenas, render, renderAlDia, enCurso, fallo, otroActivo, activos, deshacer, notaActual,
    volverA, qc, avisoRapidos, otraVoz, textoMostrar, asistente, recargar, hacer, editar, editarOk, editarVarias, renderizar, usarVoz,
    regenerarVoz, rehacerVoces, alinearMusica, ponerSonidos, arreglarTodo, vectorizarImagen, subirLibre, subirClip, ponerFoto, reencuadrar, animar, alDia,
  };

  return (
    <div className={`space-y-6 ${msg ? "pb-24" : ""}`}>
      <FranjaAviso msg={msg} cerrar={cerrarMsg} />
      {/* A11-07: con teclado, saltar las decenas de controles de arriba. Se ven sólo al llegar con Tab. */}
      <nav aria-label={te("saltarA")} className="flex gap-2">
        {escenas.length > 0 && <a href="#escenas" className={SALTO}>{te("irEscenas")}</a>}
        <a href="#historial" className={SALTO}>{te("irHistorial")}</a>
      </nav>
      <EncabezadoEditor c={c} />
      <EstadoRender c={c} />
      <AvisoSubtitulosRapidos c={c} />
      <AvisoCaras c={c} />
      <AvisoOtroTrabajo c={c} />
      <AvisoCreacion c={c} />
      <RevisarDibujos id={id} escenas={escenas.map((e) => ({ id: e.id, indice: e.indice, texto: e.texto, imagen: miniatura(c.fila.slug, e) }))} ocupado={ocupado} hacer={hacer} />
      <NavPasos c={c} />
      <PasoVistaPrevia c={c} />
      <PasoEscenas c={c} />
      <PasoAjustes c={c} />
      <PasoFinal c={c} />
    </div>
  );
}

function EncabezadoEditor({ c }: { c: CtxEditor }) {
  const { te, v, ocupado, fila, p, escenas, render, renderAlDia, enCurso, activos, deshacer, notaActual, volverA, renderizar } = c;
  return (
      <header id="arriba" className="flex scroll-mt-4 flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">{fila.nombre}</h1>
          {/* Un tema pegado entero (puede ser un texto largo) no empuja el editor hacia abajo: dos líneas y el resto al pasar el ratón. */}
          {fila.tema !== fila.nombre && <p className="line-clamp-2 text-sm text-tenue" title={fila.tema}>{fila.tema}</p>}
          <p className="text-sm text-tenue">{te("versionLinea", { v: fila.versionActual, escenas: escenas.length, dur: segundos(v.total) })}{fila.lote ? ` · ${fila.lote.nombre}` : ""}</p>
          {v.extras?.clip && (
            <p className="text-xs text-tenue">
              {te("clipDe")}<a className="hover:underline" href={v.extras.clip.url} target="_blank" rel="noreferrer">{v.extras.clip.titulo}</a>
              {v.extras.clip.canal ? ` (${v.extras.clip.canal})` : ""}{te("clipEncuadre", { a: Math.floor(v.extras.clip.inicio), b: Math.ceil(v.extras.clip.fin), encuadre: v.extras.clip.encuadre })}
              {v.extras.clip.reencuadre ? ` · ${v.extras.clip.reencuadre}` : ""}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* UX-38: deshacer a la vista, sin bajar al historial. Con un trabajo en marcha podría pisar su resultado. */}
          {deshacer && (
            <button type="button" className="boton" disabled={ocupado || activos.length > 0}
              title={activos.length > 0 ? te("esperaTermine") : te("vuelveAntes", { nota: notaActual })}
              onClick={() => volverA(deshacer.numero, te("confirmarDeshacer", { nota: notaActual, n: deshacer.numero }))}>{te("deshacerBtn")}</button>
          )}
          <a className="boton" href="#historial">{te("historial")}</a>
          {p && <Link className="boton" href={`/proyectos/${c.id}/filmcraft`} title={te("vOtroEditorDet")}>{te("abrirFilmcraft")}</Link>}
          {fila.estado === "entregado" && render && !renderAlDia
            ? <span className="inline-block rounded-full bg-amber-800 px-2 py-0.5 text-xs font-medium text-amber-100">{te("conCambiosSinExportar")}</span>
            : <Estado valor={fila.estado} />}
          <button type="button" className="boton boton-primario" disabled={ocupado || !p || !!enCurso} onClick={() => void renderizar()}>{enCurso ? te("creandoBtn") : te("crearBtnLargo")}</button>
        </div>
      </header>
  );
}

/** «Arreglar todo»: sólo si la revisión marcó algo que Geeper sabe corregir. */
function BotonArreglar({ c: { te, render, ocupado, activos, arreglarTodo } }: { c: CtxEditor }) {
  if (!hayArreglo(render?.informeQc?.reglas ?? [])) return null;
  return (
    <button type="button" className="boton boton-primario py-1" disabled={ocupado || activos.length > 0} title={te("arreglar.ayuda")} onClick={() => void arreglarTodo()}>
      {ocupado ? te("arreglar.arreglando") : te("arreglar.boton")}
    </button>
  );
}

function EstadoRender({ c }: { c: CtxEditor }) {
  const { te, explicarError, ocupado, fila, render, renderAlDia, enCurso, fallo, qc, hacer } = c;
  return (
    <>
      {enCurso ? (
        <div className="tarjeta space-y-2 p-3 text-sm" role="status">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 font-medium">{te("creandoTu", { paso: pasoRender(te, enCurso) })}</p>
            <button type="button" className="boton py-1" disabled={ocupado}
              onClick={() => { if (confirm(te("dejarDeCrear"))) void hacer(() => postJson(`/api/trabajos/${enCurso.id}`, { accion: "cancelar" }), te("dejeCrear")); }}>{te("cancelar")}</button>
          </div>
          <Barra valor={enCurso.progreso ?? 0} etiqueta={te("avanceVideo")} />
          {render?.segundos ? <p className="text-xs text-tenue">{te("ultimaVez", { dur: segundos(render.segundos) })}</p> : null}
        </div>
      ) : fallo ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-900 bg-red-950/30 px-3 py-2 text-sm" role="alert">
          <p className="min-w-0 flex-1">{te("noSePudoCrear", { explicacion: explicarError(fallo.error).simple })}</p>
          <BotonReintentar className="boton py-1" disabled={ocupado} usaGpu={fallo.usaGpu}
            onClick={() => void hacer(() => postJson(`/api/trabajos/${fallo.id}`, { accion: "relanzar" }), te("reintentando"))} />
        </div>
      ) : render && renderAlDia && qc ? (
        <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${qc.estado === "falta" ? "border-red-900 bg-red-950/30" : "border-emerald-800 bg-emerald-950/40"}`}>
          {qc.estado === "falta" ? (
            <>
              <p className="min-w-0 flex-1">{qc.titulo}.</p>
              <a className="boton py-1" href="#listo">{te("verQueFalta")}</a>
              <BotonArreglar c={c} />
            </>
          ) : (
            <>
              <p className="min-w-0 flex-1">{te("tuVideoListo")}</p>
              {render.estado === "aprobado" && <a className="boton py-1" href={archivo(`${fila.slug}/${render.ruta}`, true)}>{te("descargar")}</a>}
              <div className="basis-full"><PreguntaAlTerminar videoId={render.id} /></div>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}

function AvisoSubtitulosRapidos({ c }: { c: CtxEditor }) {
  const { te, v, avisoRapidos } = c;
  return (
    <>
      {avisoRapidos && (
        <Aviso tipo={v.subtitulosRapidos?.bloquea ? "alerta" : "info"}>
          <p>{avisoRapidos.texto}</p>
          <p className="mt-1 flex flex-wrap gap-2">
            {v.subtitulosRapidos!.escenas.filter((e) => e.indice >= 0).map((e) => (
              <a key={e.id} className="text-acento hover:underline" href={`#escena-${e.id}`}>{te("irEscena", { n: e.indice + 1 })}</a>
            ))}
          </p>
        </Aviso>
      )}
    </>
  );
}

function AvisoCaras({ c }: { c: CtxEditor }) {
  const { te, idioma, ocupado, caras, setCaras, dejarComoEstaba } = c;
  return (
    <>
      {caras?.fase === "buscando" && <p className="text-sm text-tenue" role="status">{te("buscandoCaras")}</p>}
      {caras?.fase === "listo" && (
        <Aviso tipo="ok">
          <p>{te("carasEncontramos", { n: caras.escenas.length, n2: caras.escenas.length, lista: enLista(caras.escenas.map((e) => e.numero), idioma) })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a className="boton" href={`#escena-${caras.escenas[0]!.id}`}>{te("verEscena", { n: caras.escenas.length, primera: caras.escenas[0]!.numero })}</a>
            <button type="button" className="boton" disabled={ocupado} onClick={() => void dejarComoEstaba(caras.escenas.map((e) => e.id))}>{te("dejarComoEstaba")}</button>
            <button type="button" className="boton" onClick={() => setCaras(null)}>{te("entendido")}</button>
          </div>
        </Aviso>
      )}
    </>
  );
}

function AvisoOtroTrabajo({ c }: { c: CtxEditor }) {
  const { te, p, otroActivo } = c;
  return (
    <>
      {p && otroActivo && (
        <Aviso tipo="info">{te("trabajandoAqui", { etapa: otroActivo.etapa ? te("etapaAhora", { etapa: otroActivo.etapa }) : "" })}</Aviso>
      )}
    </>
  );
}

function AvisoCreacion({ c }: { c: CtxEditor }) {
  const { te, ocupado, fila, p, activos, hacer } = c;
  return (
    <>
      {!p && (() => {
        // UX-29: sin jerga, con cuánto tarda, y si falló no se dice que «se está generando».
        const c = estadoCreacion(fila.trabajos);
        if (c.fase === "fallo") return (
          <Aviso tipo={c.trabajo?.estado === "cancelado" ? "info" : "error"}>
            <p>{textoFalloCreacion(te, c.trabajo)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <BotonReintentar className="boton py-1" disabled={ocupado} usaGpu={c.trabajo?.usaGpu} onClick={() => void hacer(() => postJson(`/api/trabajos/${c.trabajo!.id}`, { accion: "relanzar" }), te("reintentando"))} />
              {c.trabajo?.error && <details className="text-xs"><summary className="cursor-pointer text-tenue">{te("verError")}</summary><p className="mt-1 whitespace-pre-wrap break-words">{c.trabajo.error}</p></details>}
            </div>
          </Aviso>
        );
        if (c.fase === "pausa") return <Aviso tipo="info">{te("pausaCreacion")}</Aviso>;
        if (activos.some((t) => t.tipo === "proyecto.traducir")) return <Aviso tipo="info">{te("traduciendo")}</Aviso>;
        return (
          <>
            <Aviso tipo="info">
              {te("haciendoTu", { ahora: c.trabajo?.etapa && c.fase === "en-curso" ? te("ahoraEtapa", { etapa: c.trabajo.etapa }) : "" })}
            </Aviso>
            {activos.some((x) => x.tipo === "accion.crear") && <EnsayoProyecto id={fila.id} />}
          </>
        );
      })()}
    </>
  );
}

function NavPasos({ c }: { c: CtxEditor }) {
  const { te, pasoActivo, irPaso, paso, p } = c;
  return (
    <>
      {p && (
        <nav aria-label={te("pasosVideo")} className="sticky top-0 z-20 -mx-4 space-y-1.5 border-b border-borde bg-fondo/85 px-4 py-2 backdrop-blur-xl md:top-[3.5rem] md:mx-0 md:rounded-2xl md:border md:bg-panel/80 md:px-3">
          <div className="segmentado max-w-full flex-nowrap! overflow-x-auto" role="tablist" aria-label={te("pasosVideo")}>
            {PASOS_EDITOR.map((x, i) => (
              <button key={x.id} type="button" role="tab" id={`${x.id}-tab`} aria-controls={x.id} aria-selected={pasoActivo === x.id} tabIndex={pasoActivo === x.id ? 0 : -1}
                className="segmento shrink-0 whitespace-nowrap text-sm" onClick={() => irPaso(x.id)}
                onKeyDown={(e) => {
                  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!d) return;
                  const otro = PASOS_EDITOR[(i + d + PASOS_EDITOR.length) % PASOS_EDITOR.length]!;
                  irPaso(otro.id);
                  document.getElementById(`${otro.id}-tab`)?.focus();
                }}>
                {i + 1}. {te(`estado.pasos.${x.id}`)}
              </button>
            ))}
          </div>
          <p className="text-xs" role="status"><span className="text-tenue">{te("siguientePaso")}</span> <a className="text-acento underline" href={paso.ir}>{paso.texto}</a></p>
        </nav>
      )}
    </>
  );
}

function PasoVistaPrevia({ c }: { c: CtxEditor }) {
  const { id, te, tf, v, ocupado, setPestana, pasoActivo, modo, irA, fila, p, escenas, render, renderAlDia, enCurso, asistente, recargar, hacer, editarVarias, renderizar, alinearMusica, ponerSonidos, vectorizarImagen } = c;

  /** El último video creado, con cómo salió y lo que se puede descargar. */
  function ultimoVideo(render: NonNullable<CtxEditor["render"]>) {
    return (
      <>
        <video key={render.id} src={archivo(`${fila.slug}/${render.ruta}`)} controls preload="metadata" aria-label={te("videoCreado", { v: render.versionNumero })}
          className={`mx-auto max-h-[70vh] w-full rounded bg-black ${render.perfil === "shorts-9x16" ? "max-w-sm" : ""}`} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Estado valor={render.estado} />
          <span className="text-tenue">{te("videoLinea", { v: render.versionNumero, forma: nombreFormaT(tf, render.perfil), dur: segundos(render.duracion), seg: segundos(render.segundos) })}</span>
          {!renderAlDia && <span className="text-amber-300">{te("hayCambiosSinCrear")}</span>}
          {render.estado === "aprobado"
            ? <>
                <a className="boton ml-auto" href={archivo(`${fila.slug}/${render.ruta}`, true)}>{te("descargarMp4")}</a>
                {render.srt && <a className="boton" title={te("subtitulosAparteTitle")}
                  href={archivo(`${fila.slug}/${render.ruta.replace(/\.mp4$/, ".srt")}`, true)}>{te("subtitulosAparte")}</a>}
                {render.informeQc?.master && <a className="boton" href={archivo(`${fila.slug}/${render.informeQc.master}`, true)}>{te("master")}</a>}
              </>
            : <span className="ml-auto text-xs text-red-300">{te("noDescarga")}</span>}
        </div>
      </>
    );
  }

  return (
    <>
      {p && (
        <section id="paso-1" role="tabpanel" aria-labelledby="titulo-paso-1" data-ventana="paso:paso-1" hidden={pasoActivo !== "paso-1"} className="scroll-mt-28 space-y-3">
          <h2 id="titulo-paso-1" className="text-lg font-semibold">{te("p1")}</h2>
          <div className={`grid gap-4 ${render?.informeQc ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" : ""}`}>
            <div className="tarjeta space-y-3 p-4">
              <div className="flex items-center gap-2">
                <h3 className="font-medium">{te("vistaPrevia")}</h3>
                <div className="ml-auto flex gap-1 text-sm" role="tablist" aria-label={te("queVer")}>
                  {(["vivo", "render"] as const).map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={modo === m}
                      className={`rounded px-2 py-1 ${modo === m ? "bg-white/15" : "text-tenue hover:bg-white/5"}`}
                      onClick={() => setPestana(m)}>
                      {m === "vivo" ? te("enVivo") : te("ultimoVideo")}
                    </button>
                  ))}
                </div>
              </div>
              {modo === "vivo" ? (
                <>
                  <VistaEnVivo proyectoId={id} version={fila.versionActual} irA={irA} />
                  {/* UX-28: con cambios sin exportar se abre «En vivo»; la descarga del último video queda a mano. */}
                  {render?.estado === "aprobado" && (
                    <p className="text-sm">
                      <a className="text-acento hover:underline" href={archivo(`${fila.slug}/${render.ruta}`, true)}>{te("descargarUltimo", { v: render.versionNumero })}</a>
                      {!renderAlDia && <span className="text-tenue">{te("sinUltimosCambios")}</span>}
                    </p>
                  )}
                </>
              ) : null}
              {modo !== "vivo" && render && ultimoVideo(render)}
              {modo !== "vivo" && !render && <p className="text-sm text-tenue">{te("todaviaNo")}</p>}
            </div>
            {render?.informeQc && (
              <section id="listo" className="tarjeta scroll-mt-28 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">{te(renderAlDia ? "listoPublicar" : "hayCambiosSinCrear")}</h3>
                  {renderAlDia && c.qc?.estado === "con-avisos" && <BotonArreglar c={c} />}
                </div>
                {/* UX-16: si cambió algo después de este video, la revisión es de antes (al día por contenido, UX-21). */}
                <AvisoRevisionVieja versionRevisada={render.versionNumero} versionActual={renderAlDia ? render.versionNumero : fila.versionActual}
                  ocupado={ocupado || !!enCurso} alCrear={() => void renderizar()} />
                <AvisoVocesMezcladas escenas={escenas} voces={v.voces ?? null} />
                {renderAlDia && <InformeQc r={render} slug={fila.slug} escenas={escenas} vectorizar={{ hacer: vectorizarImagen, sigue: (a) => !!v && (v.escenas.some((e) => e.visual.asset === a) || !!v.extras?.libres.some((pi) => pi.clips.some((c) => c.asset === a))), ocupado }} />}
              </section>
            )}
          </div>
          <PanelTodo3d proyectoId={id} alCambiar={() => void recargar()} />
          <PanelAsistente proyectoId={id} datos={asistente.datos} version={fila.versionActual} ocupado={ocupado} editarVarias={editarVarias} renderizar={renderizar} alinearMusica={alinearMusica} ponerSonidos={ponerSonidos}
            volverA={(numero) => hacer(() => postJson(`/api/proyectos/${id}/version`, { numero }), te("volvisteAntes", { n: numero }))} />
          {p?.origen?.traduccion && <InformeTraduccion informe={p.origen.traduccion} escenas={escenas.map((e) => ({ id: e.id, numero: e.indice + 1 }))} />}
        </section>
      )}
    </>
  );
}

function PasoEscenas({ c }: { c: CtxEditor }) {
  const { id, te, v, ocupado, pasoActivo, fila, p, escenas, editar, editarOk, regenerarVoz, subirClip, ponerFoto, reencuadrar, animar } = c;
  return (
    <>
      {escenas.length > 0 && (
        <section id="paso-2" role="tabpanel" aria-labelledby="titulo-paso-2" data-ventana="paso:paso-2" hidden={pasoActivo !== "paso-2"} className="scroll-mt-28">
          <h2 id="titulo-paso-2" className="mb-1 text-lg font-semibold">{te("p2")}</h2>
          <p className="mb-3 text-sm text-tenue">{te("p2Ayuda")}</p>
          <div id="escenas" className="scroll-mt-28">
            <GrupoVentanas grupo="escena" etiqueta={te("escenasEtiqueta")} pasoAPaso anchoLista="16rem"
              items={escenas.map((e, i) => ({
                id: e.id,
                titulo: te("escena", { n: e.indice + 1 }),
                detalle: e.texto,
                imagen: miniatura(fila.slug, e),
                contenido: (
                  <ul className="list-none" aria-label={te("escena", { n: e.indice + 1 })}>
                    <TarjetaEscena e={e} anterior={escenas[i - 1]} slug={fila.slug} total={escenas.length} formato={p?.formato ?? fila.formato}
                      estilo={v.extras?.estilo ?? null} editar={editar} editarOk={editarOk} subirClip={subirClip} ponerFoto={ponerFoto} comercial={p?.comercial ?? false} regenerarVoz={regenerarVoz} reencuadrar={reencuadrar} animar={animar} proyectoId={id} ocupado={ocupado}
                      vozReal={Boolean(v.extras?.clip)} preguntaVoz={preguntaVozEscena(te, e.id, escenas, v.voces ?? null)} />
                  </ul>
                ),
              }))} />
          </div>
        </section>
      )}
    </>
  );
}

function PasoAjustes({ c }: { c: CtxEditor }) {
  const tIdentidad = useTranslations("editor.plantillas");
  const { id, te, tf, idioma, fr, v, pl, ocupado, mostrarTxt, setMostrarTxt, pasoActivo, fila, p, escenas, otroActivo, otraVoz, textoMostrar, recargar, editar, editarOk, editarVarias, usarVoz, regenerarVoz, rehacerVoces, alinearMusica, subirLibre } = c;

  function eleccionVoz(p: NonNullable<CtxEditor["p"]>) {
    return (
      !v.extras?.clip && (
        <div className="border-t border-borde pt-3">
          <ElegirVoz actual={p.voz} idioma={p.voz.idioma} usar={usarVoz} ocupado={ocupado} />
          {otraVoz.length > 0 && v.voces?.elegida && (
            // UX-12: mientras la voz elegida no sea la que suena, se dice y se ofrece ponerla.
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2 text-sm" role="status">
              <p className="min-w-0 flex-1">
                {te("elegisteVoz", { voz: v.voces.nombres[v.voces.elegida] ?? v.voces.elegida, suena: otraVoz.length === escenas.length ? te("suenaTodo") : te("suenaEscenas", { n: otraVoz.length, lista: enLista(otraVoz, idioma) }) })}
              </p>
              <button type="button" className="boton py-1" disabled={ocupado || !!otroActivo}
                onClick={() => { if (confirm(te("confirmarVozTodo"))) void regenerarVoz(null); }}>{te("ponerTodo")}</button>
              {otraVoz.length < escenas.length && (
                <button type="button" className="boton py-1" disabled={ocupado || !!otroActivo}
                  onClick={() => void rehacerVoces(idsConOtraVoz(escenas, v.voces?.elegida ?? null), otraVoz)}>{te("rehacerCambiadas")}</button>
              )}
            </div>
          )}
        </div>
      )
    );
  }

  return (
    <>
      {p && (
        <section id="paso-3" role="tabpanel" aria-labelledby="titulo-paso-3" data-ventana="paso:paso-3" hidden={pasoActivo !== "paso-3"} className="scroll-mt-28 space-y-4">
          <h2 id="titulo-paso-3" className="text-lg font-semibold">{te("p3")}</h2>
          <GrupoVentanas grupo="ajuste" etiqueta={te("qAjustar")} items={[
            { id: "forma", titulo: te("vForma"), detalle: te("vFormaDet"), contenido: (
          <div className="tarjeta space-y-4 p-4">
            <h3 className="font-medium">{te("formaVoz")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="etiqueta" htmlFor="formato">{te("formaDelVideo")}</label>
                <select id="formato" className="campo" value={p.formato} disabled={ocupado} onChange={(e) => void editar({ tipo: "cambiarFormato", formato: e.target.value })}>
                  {(["9:16", "16:9", "1:1"] as const).map((f) => <option key={f} value={f}>{nombreFormaT(tf, f)} · {tf(`${f}.para`)}</option>)}
                </select>
              </div>
              <div>
                <label className="etiqueta" htmlFor="plant">{te("estiloCanal")}</label>
                <select id="plant" className="campo" value={p.plantilla} disabled={ocupado} onChange={(e) => void editar({ tipo: "cambiarPlantilla", plantilla: e.target.value })}>
                  {pl?.papelera?.filter(x => x.slug === p.plantilla).map(x => (
                    <option key={x.slug} value={x.slug} disabled>{tIdentidad("enPapelera", { nombre: fr(x.nombre) })}</option>
                  ))}
                  {pl?.plantillas.map((x) => <option key={x.slug} value={x.slug}>{fr(x.nombre)}</option>)}
                </select>
              </div>
            </div>
            <Plegado titulo={te("otraCosa")}>
            <div>
              <label className="etiqueta" htmlFor="mostrar">{te.rich("mostrarEtiqueta", { code: (c) => <code>{c}</code> })}</label>
              <textarea id="mostrar" className="campo min-h-16 font-mono" value={textoMostrar} onChange={(e) => setMostrarTxt(e.target.value)} />
              {mostrarTxt !== null && (
                <button type="button" className="boton mt-2" disabled={ocupado} onClick={() => void editar({
                  tipo: "cambiarMostrar",
                  mostrar: mostrarTxt.split("\n").map((l) => l.split("=")).filter((x) => x.length === 2 && x[0]!.trim() && x[1]!.trim()).map(([de, a]) => ({ de: de!.trim(), a: a!.trim() })),
                }).then(() => setMostrarTxt(null))}>{te("guardarReglas")}</button>
              )}
            </div>
            </Plegado>
            {eleccionVoz(p)}
            {/* UX-27: en un clip la voz es la del creador: ni ritmo ni regenerar. */}
            {!v.extras?.clip && (
              <div className="flex flex-wrap items-end gap-2 border-t border-borde pt-3">
                <div>
                  <label className="etiqueta" htmlFor="vel">{te("ritmoVoz")}</label>
                  <select id="vel" className="campo w-auto" value={String(p.voz.velocidad)} disabled={ocupado} aria-describedby={avisoRitmo(te, p.voz.velocidad) ? "aviso-ritmo" : undefined}
                    onChange={(e) => void editarOk({ tipo: "cambiarVoz", velocidad: Number(e.target.value) }, te("estado.ritmoGuardado"))}>
                    {opcionesRitmo(te, p.voz.velocidad).map((x) => <option key={x.valor} value={String(x.valor)}>{x.nombre}</option>)}
                  </select>
                </div>
                <button type="button" className="boton" disabled={ocupado} onClick={() => { if (confirm(te("confirmarRegenerarTodo"))) void regenerarVoz(null); }}>
                  {te("regenerarTodo")}
                </button>
                {avisoRitmo(te, p.voz.velocidad) && <p id="aviso-ritmo" className="w-full text-xs text-amber-200">{avisoRitmo(te, p.voz.velocidad)}</p>}
              </div>
            )}
          </div>
            ) },
            v.extras && { id: "estilo", titulo: te("vEstilo"), detalle: te("vEstiloDet"), contenido: (
              <PanelEstilo estilo={v.extras.estilo} escenas={escenas} formato={p.formato} imgs={escenas.slice(0, 2).map((e) => miniatura(fila.slug, e))}
                editar={editar} editarVarias={editarVarias} ocupado={ocupado} />
            ) },
            (escenas.some((e) => e.visual.source === "mpt" || (e.visual.source === "wan" && e.visual.tipo === "imagen") || e.visual.asset.startsWith("libre-"))) && { id: "fotos", titulo: te("vFotos"), detalle: te("vFotosDet"), contenido: <PanelFotosReales proyectoId={id} ocupado={ocupado} /> },
            v.extras && { id: "musica", titulo: te("vMusica"), detalle: te("vMusicaDet"), contenido: <PanelMusica proyectoId={id} ocupado={ocupado} alCambiar={() => void recargar()} /> },
            v.extras && { id: "sonidos", titulo: te("vSonidos"), detalle: te("vSonidosDet"), contenido: (
              <>
                <PanelEfectosSonido proyectoId={id} escenas={escenas.map((e) => ({ numero: e.indice + 1, inicio: e.inicio }))} total={v.total} comercial={p.comercial} ocupado={ocupado} alCambiar={() => void recargar()} />
                <PanelOnda proyectoId={id} posicion={p.onda?.posicion ?? null} ocupado={ocupado} alCambiar={() => void recargar()} />
              </>
            ) },
            v.extras && { id: "animados", titulo: te("vAnimados"), detalle: te("vAnimadosDet"), contenido: (
              <PanelAnimados proyectoId={id} escenas={escenas.map((e) => ({ numero: e.indice + 1, inicio: e.inicio }))} formato={p.formato} ocupado={ocupado} alCambiar={() => void recargar()} />
            ) },
            v.extras && { id: "planos", titulo: te("vPlanos"), detalle: te("vPlanosDet"), contenido: (
              <PanelPlanos proyectoId={id} escenas={escenas.map((e) => ({ numero: e.indice + 1, inicio: e.inicio, duracion: e.duracion }))} ocupado={ocupado} alCambiar={() => void recargar()} />
            ) },
            { id: "avatar", titulo: te("vAvatar"), detalle: te("vAvatarDet"), contenido: (
              <>
                <PanelAvatarVideo proyectoId={id} ocupado={ocupado} />
                {!v.extras?.clip && <PanelPresentador proyectoId={id} escenas={escenas.map((e) => ({ id: e.id, numero: e.indice + 1, texto: e.texto }))} ocupado={ocupado} alCambiar={() => void recargar()} usarVoz={usarVoz} />}
              </>
            ) },
            v.extras && { id: "mas", titulo: te("vMas"), detalle: te("vMasDet"), contenido: (
              <div className="tarjeta p-4">
                <PanelAvanzado extras={v.extras} formato={p.formato} total={v.total} escenas={escenas.map((e) => ({ numero: e.indice + 1, inicio: e.inicio, duracion: e.duracion }))} editar={editar} alinearMusica={alinearMusica} subirLibre={subirLibre} ocupado={ocupado} slug={fila.slug} />
              </div>
            ) },
          ]} />
        </section>
      )}
    </>
  );
}

function PasoFinal({ c }: { c: CtxEditor }) {
  const { id, te, tf, frd, v, ocupado, pasoActivo, fila, p, render, renderAlDia, enCurso, activos, volverA, recargar, renderizar, alDia } = c;
  return (
      <section id="paso-4" role="tabpanel" aria-labelledby="titulo-paso-4" data-ventana="paso:paso-4" hidden={pasoActivo !== "paso-4"} className="scroll-mt-28 space-y-4">
        <h2 id="titulo-paso-4" className="text-lg font-semibold">{te("p4")}</h2>
        <GrupoVentanas grupo="final" etiqueta={te("qHacer")} porDefecto={p ? "crear" : "trabajos"} items={[
          p && { id: "crear", titulo: te("vCrear"), detalle: te("vCrearDet"), contenido: (
            <>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton boton-primario" disabled={ocupado || !p || !!enCurso} onClick={() => void renderizar()}>{enCurso ? te("creandoBtn") : te("crearBtn")}</button>
          {render?.estado === "aprobado" && renderAlDia && <a className="boton" href={archivo(`${fila.slug}/${render.ruta}`, true)}>{te("descargar")}</a>}
          <p className="min-w-0 flex-1 text-sm text-tenue">{te("crearAyuda")}</p>
        </div>
        {render?.estado === "aprobado" && renderAlDia ? (
          <>
            <PanelCreditos proyectoId={id} />
            <PanelPublicar proyectoId={id} render={render} nombre={fila.nombre} tema={v.extras?.clip?.descripcion || fila.tema} publicaciones={fila.publicaciones} alCambiar={() => void recargar()} />
          </>
        ) : fila.publicaciones.length > 0 && (
          <section className="tarjeta space-y-2 p-4">
            <h2 className="font-medium">{te("publicacionesTitulo")}</h2>
            <p className="text-xs text-tenue">{te("noAprobado")}</p>
            <ListaPublicaciones publicaciones={fila.publicaciones} alCambiar={() => void recargar()} />
          </section>
        )}
            </>
          ) },
          p && { id: "portada", titulo: te("vPortada"), detalle: te("vPortadaDet"), perezoso: true, contenido: (
            <div className="tarjeta p-4"><PanelPortada proyectoId={id} nombre={fila.nombre} version={fila.versionActual} vertical={fila.formato === "9:16"} alDia={alDia} /></div>
          ) },
          p && !v.extras?.clip && { id: "idioma", titulo: te("vIdioma"), detalle: te("vIdiomaDet"), perezoso: true, contenido: (
            <div className="tarjeta p-4"><PanelTraducir proyectoId={id} idiomaActual={p.voz.idioma} ocupado={ocupado} /></div>
          ) },
          p && { id: "otro-editor", titulo: te("vOtroEditor"), detalle: te("vOtroEditorDet"), perezoso: true, contenido: (
            <PanelOtroEditor proyectoId={id} version={fila.versionActual} />
          ) },
          { id: "historial", titulo: te("vHistorial"), detalle: te("vHistorialDet"), ancla: "historial", contenido: (
            <div className="tarjeta p-4">
            <ul className="max-h-80 space-y-1 overflow-auto text-sm">
              {fila.versiones.map((x) => (
                <li key={x.numero} className="flex items-center gap-2">
                  <span className="w-10 font-mono text-tenue">v{x.numero}</span>
                  <span className="flex-1">{frd(x.nota)}</span>
                  <span className="text-xs text-tenue" title={fecha(x.creado)}>{haceCuanto(x.creado)}</span>
                  {x.numero !== fila.versionActual && (
                    <button type="button" className="boton py-0.5 text-xs" disabled={ocupado}
                      onClick={() => volverA(x.numero, te("confirmarVolver", { n: x.numero, nota: frd(x.nota) }))}>{te("volverEsta")}</button>
                  )}
                </li>
              ))}
            </ul>
            {fila.renders.length > 1 && (
              <>
                <h3 className="mb-1 mt-4 text-sm font-medium">{te("videosAnteriores")}</h3>
                <ul className="space-y-1 text-sm">
                  {fila.renders.slice(1).map((r) => (
                    <li key={r.id} className="flex items-center gap-2">
                      <Estado valor={r.estado} /><span className="text-tenue">v{r.versionNumero} · {nombreFormaT(tf, r.perfil)}</span>
                      <a className="ml-auto text-acento hover:underline" href={archivo(`${fila.slug}/${r.ruta}`)}>{te("ver")}</a>
                    </li>
                  ))}
                </ul>
              </>
            )}
            </div>
          ) },
          { id: "trabajos", titulo: te("vTrabajos"), detalle: te("vTrabajosDet"), aviso: activos.length > 0 || !!falloReciente(fila.trabajos), ancla: "trabajos", perezoso: true, contenido: (
            <div className="tarjeta p-4"><ListaTrabajos proyectoId={id} /></div>
          ) },
        ]} />
      </section>
  );
}

