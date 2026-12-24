/** Datos que la UI muestra de un proyecto (derivados de geeper.json + la base). */
import { existsSync } from "node:fs";
import path from "node:path";
import { descripcionClip, origenClip } from "./clips";
import { db } from "./db";
import { resumirConfianza, UMBRAL_DUDOSA } from "./confianza";
import { pistasLibres, validarProyecto, type Proyecto } from "./esquema";
import { encuadreDe, faltaAuto } from "./caras";
import { caracteresPorLinea, metricas } from "./formatos";
import { dirProyecto } from "./rutas";
import { duracionEscenas, escenasEnLinea, gruposDeEscena, opcionesDe, todosLosGrupos } from "./linea";
import { obtenerPlantilla } from "./plantillas";
import { cpsDeGrupos, escenasConSubtitulosRapidos, OBJETIVO } from "./qc";
import { lineas } from "./subtitulos";
import { KOKORO, listarGuardadas } from "./voces";
import { claveVoz, vocesDeEscenas } from "./ediciones";

/**
 * Nombre para la persona: el de Kokoro, el de una voz diseñada, o null si no se conoce. `id` viene ya
 * normalizado con claveVoz (UX-12: la misma cuenta que la revisión final, sin prefijo y en minúsculas).
 */
export function nombreDeVoz(id: string, guardadas: { id: string; nombre: string }[] = []): string | null {
  const k = claveVoz(id);
  for (const vs of Object.values(KOKORO)) {
    const x = vs.find((v) => claveVoz(v.voz) === k);
    if (x) return x.nombre;
  }
  return guardadas.find((g) => claveVoz(g.id) === k)?.nombre ?? null;
}

/**
 * Topes de lo que viaja en cada sondeo de la vista (SRV-05): las listas crecen con el uso y la vista se
 * pide cada pocos segundos. La UI muestra el historial más reciente; lo viejo sigue en la base.
 */
export const TOPES_VISTA = { versiones: 200, renders: 30, publicaciones: 50 } as const;

/** La versión actual del proyecto, o null si todavía no tiene. */
async function proyectoActual(id: string, versionActual: number): Promise<Proyecto | null> {
  if (versionActual <= 0) return null;
  const v = await db.version.findUniqueOrThrow({ where: { proyectoId_numero: { proyectoId: id, numero: versionActual } } });
  return validarProyecto(JSON.parse(v.json));
}

type Grupos = ReturnType<typeof todosLosGrupos>;
type EscenaEnLinea = ReturnType<typeof escenasEnLinea>[number];

/** Lo que se calcula una vez por proyecto y usan todas las escenas de la vista. */
interface ContextoEscenas {
  p: Proyecto;
  cpl: number;
  W: number;
  H: number;
  vozDe: Map<string, string | null>;
  todos: Grupos;
  cpsDe: Map<Grupos[number], number>;
}

/** Para la edición por texto: cada palabra con su confianza y si está recortada (y por qué). */
function detalleDePalabras(e: EscenaEnLinea) {
  return e.escena.palabras.map((w) => {
    const medio = (w.inicio + w.fin) / 2;
    const r = e.escena.recortes.find((x) => medio >= x.inicio && medio <= x.fin);
    return { texto: w.texto, inicio: w.inicio, fin: w.fin, confianza: w.confianza ?? null, dudosa: w.confianza !== undefined && w.confianza < UMBRAL_DUDOSA, recorte: r?.motivo ?? null };
  });
}

function gruposDeVista(c: ContextoEscenas, e: EscenaEnLinea) {
  return gruposDeEscena(c.p, e, c.todos).map((g) => {
    // Si el grupo cruza al corte siguiente, aquí se edita la parte de esta escena.
    const propias = g.fichas.filter((f) => f.escena === e.escena.id);
    const desde = Math.min(...propias.map((f) => f.origen[0]));
    const hasta = Math.max(...propias.map((f) => f.origen[1]));
    return {
      texto: g.texto,
      inicio: g.inicio,
      fin: g.fin,
      desde,
      hasta,
      oido: e.escena.palabras.slice(desde, hasta).map((w) => w.texto).join(" "),
      lineas: lineas(g.texto, c.cpl).length,
      cruza: propias.length < g.fichas.length,
      mostradoPropio: propias.map((f) => f.texto).join(" "),
      cps: Number((c.cpsDe.get(g) ?? 0).toFixed(1)),
    };
  });
}

function escenaDeVista(c: ContextoEscenas, e: EscenaEnLinea) {
  const a = c.p.assets[e.visual.asset]!;
  const vozA = c.p.assets[e.voz.asset]!;
  const v = e.visual;
  return {
    id: e.escena.id,
    indice: e.indice,
    inicio: e.inicio,
    duracion: e.duracion,
    /** Duración sin los recortes de la edición por texto. */
    duracionOriginal: e.voz.rango.duracion,
    texto: e.escena.texto,
    palabras: e.escena.palabras.map((w) => w.texto),
    detalle: detalleDePalabras(e),
    recortes: e.escena.recortes,
    correcciones: e.escena.correcciones,
    efectos: { transicion: v.transicion ?? null, movimiento: v.movimiento ?? null, velocidad: v.velocidad ?? 1, color: v.color ?? null, efectos: v.efectos ?? null },
    visual: { asset: a.id, ruta: a.ruta, source: a.source, licencia: a.licencia, tipo: a.tipo, inicio: e.visual.rango.inicio, ajuste: e.visual.ajuste ?? "auto", ancla: e.visual.ancla ?? "centro", prompt: a.regenerar.prompt ?? null, encuadre: encuadreDe(e.visual, a, c.W, c.H), aspecto: a.ancho && a.alto ? a.ancho / a.alto : null },
    // UX-12: con qué voz suena hoy la escena (null en clips o audios propios), para avisar de mezclas.
    voz: { asset: vozA.id, source: vozA.source, ruta: vozA.ruta, inicio: e.voz.rango.inicio, voz: c.vozDe.get(e.escena.id) ?? null },
    grupos: gruposDeVista(c, e),
  };
}

/** REN-04: escenas con subtítulos de más de 17 car./s, sabido antes de renderizar. */
type SubtitulosRapidos = { limite: number; bloquea: boolean; escenas: { id: string; indice: number; cps: number }[] };

/** Escenas, duración total y ritmo de subtítulos de un proyecto que ya tiene versión. */
async function escenasDeVista(proyecto: Proyecto) {
  const p = proyecto;
  const plantilla = await obtenerPlantilla(p.plantilla).catch(() => null);
  const { W, H } = metricas(p.formato, opcionesDe(p));
  const es = escenasEnLinea(p);
  // UX-12: con qué voz suena cada escena, con la misma cuenta que ediciones.ts (null si es voz real).
  const vozDe = new Map(vocesDeEscenas(proyecto).map((x) => [x.escena, x.voz]));
  const todos = todosLosGrupos(p);
  const finSubs = duracionEscenas(p);
  // Mismas funciones puras que la regla «subtitulos» del QC (finSubs = inicio de la tarjeta final).
  const ritmo = cpsDeGrupos(todos, finSubs);
  const c: ContextoEscenas = { p, cpl: caracteresPorLinea(p.formato, opcionesDe(p)), W, H, vozDe, todos, cpsDe: new Map(todos.map((g, i) => [g, ritmo[i]!])) };
  const subtitulosRapidos: SubtitulosRapidos = {
    limite: OBJETIVO.maxCps,
    // En clips de material ajeno el ritmo sólo avisa (la voz original no se puede frenar).
    bloquea: origenClip(p) === null,
    escenas: escenasConSubtitulosRapidos(todos, finSubs).map((r) => ({ id: r.escena, indice: es.find((e) => e.escena.id === r.escena)?.indice ?? -1, cps: r.cps })),
  };
  return { escenas: es.map((e) => escenaDeVista(c, e)), total: finSubs + (plantilla?.datos.tarjetaFinal.duracion ?? 0), subtitulosRapidos };
}

function librePistas(p: Proyecto) {
  return pistasLibres(p).map((pi) => ({
    id: pi.id,
    tipo: pi.tipo,
    clips: pi.clips.map((c) => ({
      id: c.id, asset: c.asset, ruta: p.assets[c.asset]?.ruta ?? "", inicio: c.inicio ?? 0, duracion: c.rango.duracion / (c.velocidad ?? 1),
      desde: c.rango.inicio, tipoAsset: p.assets[c.asset]?.tipo ?? "video",
      fusion: c.fusion ?? null, efectos: c.efectos ?? null, transicion: c.transicion ?? null, opacidad: c.opacidad ?? 1,
    })),
  }));
}

function extrasDeVista(p: Proyecto) {
  const o = origenClip(p);
  const musica = p.pistas.find((x) => x.id === "musica");
  return {
    estilo: { efectos: p.estilo?.efectos ?? null, transicion: p.estilo?.transicion ?? null, curva: p.estilo?.curva ?? null },
    destino: { comercial: p.comercial, plataformas: p.plataformas, master: p.entrega.master, marca: p.marca },
    textos: p.textos,
    libres: librePistas(p),
    musica: musica ? { inicio: musica.clips[0]?.rango.inicio ?? 0, pulsos: p.marcadores.filter((m) => m.tipo === "pulso").length } : null,
    confianza: resumirConfianza(Object.values(p.escenas).map((e) => ({ id: e.id, palabras: e.palabras }))),
    clip: o ? { ...o, descripcion: descripcionClip(o) } : null,
  };
}

/** UX-12: nombres de la voz elegida y de las que suenan (las diseñadas sólo se leen si hacen falta). */
async function vocesDeVista(p: Proyecto, escenas: { voz: { voz: string | null } }[]) {
  const elegida = typeof p.voz.voz === "string" && p.voz.voz.trim() ? claveVoz(p.voz.voz) : null;
  const ids = [...new Set([elegida, ...escenas.map((e) => e.voz.voz)].filter((x): x is string => !!x))];
  let guardadas: { id: string; nombre: string }[] = [];
  if (ids.some((x) => !nombreDeVoz(x))) guardadas = await listarGuardadas().catch(() => []);
  return { elegida, nombres: Object.fromEntries(ids.map((x) => [x, nombreDeVoz(x, guardadas) ?? x])) as Record<string, string> };
}

export async function vistaProyecto(id: string) {
  const fila = await db.proyecto.findUnique({
    where: { id },
    include: {
      versiones: { orderBy: { numero: "desc" }, take: TOPES_VISTA.versiones, select: { numero: true, nota: true, creado: true, hash: true } },
      renders: { orderBy: { creado: "desc" }, take: TOPES_VISTA.renders },
      // Sin payload (la sesión de subida de una publicación no debe salir), resultado ni log.
      trabajos: { orderBy: { creado: "desc" }, take: 30, select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, usaGpu: true, creado: true, iniciado: true, terminado: true } },
      lote: { select: { id: true, nombre: true } },
      publicaciones: {
        orderBy: { creado: "desc" },
        take: TOPES_VISTA.publicaciones,
        include: { cuenta: { select: { id: true, red: true, usuario: true, alias: true } } },
      },
    },
  });
  if (!fila || fila.estado === "papelera") return null;
  const p = await proyectoActual(id, fila.versionActual);
  const { escenas, total, subtitulosRapidos } = p ? await escenasDeVista(p) : { escenas: [], total: 0, subtitulosRapidos: null };
  const extras = p ? extrasDeVista(p) : null;
  const voces = p ? await vocesDeVista(p, escenas) : null;
  // Proyectos importados antes del reencuadre por cara: la UI pide analizarlos una vez al abrir.
  const carasPendientes = p ? await faltaAuto(dirProyecto(fila.slug)) : false;
  // La vista viaja cada pocos segundos: el informe de QC sólo del último render (el que se muestra) y
  // del proyecto sólo lo liviano; lo pesado (assets, pistas, escenas) ya va digerido en `escenas`/`extras`.
  // UX-28: los videos de antes del 18 de noviembre no tienen .srt: el botón sólo sale si existe.
  // Una entrega histórica recién creada no desplaza a la de la edición actual.
  const actual = fila.renders.findIndex((r) => r.versionNumero === fila.versionActual);
  const renders = fila.renders.map((r, i) => (i === Math.max(actual, 0) ? { ...r, srt: tieneSrt(dirProyecto(fila.slug), r.ruta) } : { ...r, informeQc: null }));
  return { fila: { ...fila, renders }, p: p ? proyectoLiviano(p) : null, escenas, total, extras, carasPendientes, subtitulosRapidos, voces };
}

/** Los subtítulos (.srt) que se entregan junto al MP4 de un render. */
export const rutaSrt = (ruta: string) => ruta.replace(/\.mp4$/, ".srt");
export function tieneSrt(dir: string, ruta: string): boolean {
  return /\.mp4$/.test(ruta) && existsSync(path.join(dir, rutaSrt(ruta)));
}

/** El proyecto sin lo pesado (assets, pistas, escenas, marcadores ni el guion entero). */
export function proyectoLiviano(p: Proyecto) {
  const { assets: _a, pistas: _pi, escenas: _e, marcadores: _m, guion: _g, ...resto } = p;
  return resto;
}
