/**
 * Escenas 3D con Blender (sección «Escenas 3D» y «Escena 3D» en cada escena del editor). La persona elige una
 * plantilla (escenas3d-catalogo.ts) y la ajusta, o la describe y el modelo local elige la plantilla y sus
 * ajustes (nunca escribe código: decisión del dueño, 2026-11-25). El trabajo `escena3d.crear` arma la escena
 * con py/blender/escena3d.py, la renderiza con Cycles en la GPU (con el candado) y la pasa a MP4.
 *
 * Cada escena es una «corrida» en `<datos>/escenas-3d/<id>/`: corrida.json, entradas/ (la foto o el logo),
 * video.mp4 y portada.jpg.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describirAsset, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { asegurarHdri, binBlender, entornoBlender, HDRI, versionBlender } from "@/lib/blender";
import { asegurarFoto, asegurarLugar, asegurarModelo, asegurarTextura, type ArchivosTextura } from "@/lib/polyhaven";
import { ADORNOS_3D, FOTO_PH, ID_POLYHAVEN, SUPERFICIES_3D } from "@/lib/polyhaven-catalogo";
import { db } from "@/lib/db";
import { reemplazarVisual } from "@/lib/ediciones";
import {
  ACABADOS_3D, AMBIENTES_3D, COLORES_LOGO, CON_AMBIENTE_3D, CORTES_3D, DURACION_3D, ESCENARIOS_3D, ESTILOS_3D, FONDOS_3D, FONDOS_SALIDA_3D, FORMATOS_3D, INFO_PLANTILLAS, MAX_DATOS_3D, MAX_CAPAS_3D, MAX_DIALOGO, MAX_PUNTOS_3D, MAX_SEGUNDOS_PERSONAJE, MOVIMIENTOS_3D,
  APARATOS_3D, PILAS_3D, valorPorPieza, FORMATOS_PX_3D, OBJETOS_3D, PALETAS_3D, PERSONAJES_3D, PLANTILLAS_3D, SALIDAS_3D, TIPOS_DATOS_3D, type Colores3d, type Objeto3d, type Plantilla3d,
} from "@/lib/escenas3d-catalogo";
import { dibujarBlend } from "@/lib/blender-editar";
import { frasesConPuntos, frasesPorSilencios, PAUSA_FRASE, partirFrases, tiemposDeFrases, type Frase3d } from "@/lib/escenas3d-frases";
import { tomarGpu } from "@/lib/gpu";
import { formasDeBoca, type FormaBoca } from "@/lib/rhubarb";
import { armarObjeto, LICENCIA_SCULTA } from "@/lib/sculta";
import { probar } from "@/lib/media";
import { listarGuardadas, vozInstalada } from "@/lib/voces";
import { sintetizarLatina } from "@/lib/voz-latina";
import { decirVoz } from "./artcraft-motor/generar";
import { opcionesDeVoz, planDeAudio } from "./audio-estudio";
import { erroresDeFormato } from "./deepseek-harness";
import { llamaDisponible, preguntarLlama } from "./llama-local";
import { ggufElegido } from "./modelos-ia";
import { nemotronOpcional } from "./nemotron";
import { correr, type Registro } from "@/lib/proceso";
import { versionDeProyecto } from "@/lib/render";
import { dirDatos, dirProyecto, FFMPEG, RAIZ_REPO } from "@/lib/rutas";
import { anotarNegocio } from "@/lib/pertenencia";

const ids = <T extends readonly { id: string }[]>(xs: T) => xs.map((x) => x.id) as [T[number]["id"], ...T[number]["id"][]];
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const Dato3d = z.object({ etiqueta: z.string().max(18).default(""), valor: z.number().finite().min(-1e12).max(1e12) });
export type Dato3d = z.infer<typeof Dato3d>;

export const Pedido3d = z.object({
  plantilla: z.enum(PLANTILLAS_3D),
  texto: z.string().max(80).default(""),
  colores: z.object({ fondo: Hex, fondo2: Hex.nullable().default(null), principal: Hex, acento: Hex }),
  estilo: z.enum(ids(ESTILOS_3D)).default("brillante"),
  /** «Juego antiguo»: se dibuja chico y se amplía con pocos colores. */
  acabado: z.enum(ids(ACABADOS_3D)).default("normal"),
  movimiento: z.enum(ids(MOVIMIENTOS_3D)).default("entra"),
  estilo_fondo: z.enum(ids(FONDOS_3D)).default("burbujas"),
  colores_logo: z.enum(ids(COLORES_LOGO)).default("originales"),
  formato: z.enum(ids(FORMATOS_3D)).default("9:16"),
  // La página ofrece hasta DURACION_3D.max; el director pide lo que dure la escena (hasta un minuto).
  duracion: z.number().min(DURACION_3D.min).max(MAX_SEGUNDOS_PERSONAJE).default(DURACION_3D.porDefecto),
  calidad: z.enum(["rapida", "normal", "alta"]).default("normal"),
  /** Nombre del archivo subido (foto o logo) dentro de `entradas/`. */
  archivo: z.string().regex(/^[\w.-]+$/).nullable().default(null),
  /** Gráfico: tipo, cifras (hasta 6) y unidad («%», «$», «kg»). */
  tipo_datos: z.enum(ids(TIPOS_DATOS_3D)).default("barras"),
  datos: z.array(Dato3d).max(MAX_DATOS_3D).default([]),
  unidad: z.string().max(12).default(""),
  pila: z.enum(ids(PILAS_3D)).default("billetes"),
  /** «Tu pantalla en un aparato»: en cuál. La captura o el video va en `archivo`. */
  aparato: z.enum(ids(APARATOS_3D)).default("telefono"),
  /** «Frasco que se llena»: cuántas bolitas de 100 caen (y el número que se ve). */
  porcentaje: z.number().int().min(0).max(100).default(50),
  /** Video o una imagen fija. */
  salida: z.enum(ids(SALIDAS_3D)).default("video"),
  /**
   * Detrás: el color, una foto (`archivo_fondo` en `entradas/`, o `foto_lugar`: «<lugar>/<foto>» de Poly
   * Haven), un lugar de Poly Haven o transparente.
   */
  fondo_salida: z.enum(ids(FONDOS_SALIDA_3D)).default("color"),
  archivo_fondo: z.string().regex(/^[\w.-]+$/).nullable().default(null),
  foto_lugar: z.string().regex(FOTO_PH).nullable().default(null),
  /** «Tu producto»: de qué es el pedestal y qué objetos de Poly Haven van a los lados. */
  superficie: z.enum(ids(SUPERFICIES_3D)).default("color"),
  adornos: z.enum(ids(ADORNOS_3D)).default("ninguno"),
  /** Con `fondo_salida: "lugar"`: el id del HDRI de Poly Haven (se ve detrás y da la luz). */
  lugar: z.string().regex(ID_POLYHAVEN).nullable().default(null),
  /** Personaje que habla: cuál, qué dice y con qué voz (o una grabación subida, `archivo_voz`). */
  personaje: z.enum(ids(PERSONAJES_3D)).default("bolita"),
  dialogo: z.string().max(MAX_DIALOGO).default(""),
  /** Cualquiera de «Música y voz», con el id de OpcionVoz; sin motor («ef_dora») es una rápida, como se guardaba antes. */
  voz: z.string().max(140).regex(/^([a-z]{2}_[a-z]+|(kokoro|wan2gp|voxcpm):[\w:.~-]+)$/).default("ef_dora"),
  archivo_voz: z.string().regex(/^[\w.-]+$/).nullable().default(null),
  /** Dónde está el personaje (el patio sólo con fondo de color). */
  escenario: z.enum(ids(ESCENARIOS_3D)).default("liso"),
  /** Cielo y luz de otra hora, niebla o lluvia (con «ninguno», la escena de siempre). */
  ambiente: z.enum(ids(AMBIENTES_3D)).default("ninguno"),
  /** El personaje explica por puntos: salen en un cartel y se resalta el que está diciendo. */
  puntos: z.array(z.string().max(40)).max(MAX_PUNTOS_3D).default([]),
  /** «Por dentro»: las capas, de arriba hacia abajo, y cómo se muestran (con `objeto`, cuál se corta). */
  capas: z.array(z.object({ nombre: z.string().max(24), color: Hex })).max(MAX_CAPAS_3D).default([]),
  corte: z.enum(ids(CORTES_3D)).default("bloque"),
  /** «Un objeto en 3D»: cuál (lo arma Sculta, objetos3d.ts). */
  objeto: z.enum(ids(OBJETOS_3D)).default("taza"),
});
export type Pedido3d = z.infer<typeof Pedido3d>;

export const Corrida3d = z.object({
  id: z.string(),
  titulo: z.string(),
  creada: z.string(),
  estado: z.enum(["preparada", "hecha", "fallida"]),
  pedido: Pedido3d,
  segundos: z.number().optional(),
  dispositivo: z.string().optional(),
  /** Hecha por el director de «Todo en 3D» para este proyecto: no se muestra en «Tus escenas 3D». */
  deVideo: z.string().optional(),
  /** La escena de ese proyecto (id) para la que el director la hizo: así se retoma si se cortó a mitad. */
  deEscena: z.string().optional(),
  /** Se volvió a dibujar desde su .blend cambiado a mano en Blender. */
  editadaEnBlender: z.boolean().optional(),
  error: z.string().optional(),
});
export type Corrida3d = z.infer<typeof Corrida3d>;

export const dirEscenas3d = () => path.join(dirDatos(), "escenas-3d");
export const dirCorrida3d = (id: string) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Escena inválida");
  return path.join(dirEscenas3d(), id);
};
/** Rutas relativas a la carpeta de datos (para /api/archivos). */
export const rutaVideo3d = (id: string) => `escenas-3d/${id}/video.mp4`;
export const rutaPortada3d = (id: string) => `escenas-3d/${id}/portada.jpg`;

/**
 * Lo que deja una corrida hecha (función pura; rutas para /api/archivos):
 * - video: MP4 (con un fondo; si se pidió transparente, sobre el color de fondo, para usarlo como escena).
 * - transparente: WebM VP9 con alfa (video) o el PNG con alfa (imagen), para poner encima de otra cosa.
 * - imagen: PNG del cuadro (salida «imagen»).
 */
export function archivosCorrida3d(c: Corrida3d): { video: string | null; transparente: string | null; imagen: string | null; portada: string | null } {
  if (c.estado !== "hecha") return { video: null, transparente: null, imagen: null, portada: null };
  const base = `escenas-3d/${c.id}`;
  const alfa = c.pedido.fondo_salida === "transparente";
  if (c.pedido.salida === "imagen") return { video: null, transparente: null, imagen: `${base}/imagen.png`, portada: `${base}/portada.jpg` };
  return { video: `${base}/video.mp4`, transparente: alfa ? `${base}/video-transparente.webm` : null, imagen: null, portada: `${base}/portada.jpg` };
}

export function nuevaCorrida3d(plantilla: Plantilla3d) {
  return `${new Date().toISOString().slice(0, 10)}-${plantilla}-${randomBytes(3).toString("hex")}`;
}

/** Nombre corto para la lista (función pura). */
export function tituloDe(p: Pedido3d): string {
  const nombre = p.plantilla === "personaje"
    ? `${PERSONAJES_3D.find((x) => x.id === p.personaje)!.titulo} que habla`
    : p.plantilla === "objeto"
      ? `${OBJETOS_3D.find((x) => x.id === p.objeto)!.titulo} en 3D`
      : INFO_PLANTILLAS[p.plantilla].nombre;
  const t = (p.plantilla === "personaje" ? p.dialogo : p.texto).trim().replace(/\s+/g, " ");
  return t ? `${nombre}: «${t.length > 40 ? `${t.slice(0, 39)}…` : t}»` : nombre;
}

function errorDeArchivo3d(p: Pedido3d): string | null {
  if (!p.archivo) return null;
  if (p.plantilla === "pantalla" && !/\.(png|jpe?g|webp|mp4|webm|mov)$/i.test(p.archivo)) return "Sube una imagen (PNG, JPG o WebP) o un video (MP4, WebM o MOV).";
  if (p.plantilla !== "logo" && p.plantilla !== "pantalla" && !/\.(png|jpe?g|webp)$/i.test(p.archivo)) return "La foto tiene que ser PNG, JPG o WebP.";
  if (p.plantilla === "logo" && !/\.(svg|png)$/i.test(p.archivo)) return "El logo tiene que ser SVG o PNG.";
  return null;
}

function errorDeDatos3d(p: Pedido3d): string | null {
  const n = p.datos.length;
  if (!n) return "Escribe al menos un número.";
  if (p.tipo_datos === "pastel" && n < 2) return "Para el anillo hacen falta al menos dos partes.";
  if (p.tipo_datos === "pastel" && p.datos.some((d) => d.valor < 0)) return "En el anillo los números no pueden ser negativos.";
  if (p.tipo_datos === "barras" && p.datos.every((d) => d.valor <= 0)) return "Para las barras hace falta al menos un número mayor que cero.";
  if (p.tipo_datos === "pilas" && p.datos.some((d) => d.valor < 0)) return "En las pilas los números no pueden ser negativos.";
  if (p.tipo_datos === "pilas" && p.datos.every((d) => d.valor <= 0)) return "Para las pilas hace falta al menos un número mayor que cero.";
  return null;
}

function errorDeVozOFondo(p: Pedido3d): string | null {
  if (p.plantilla === "personaje" && !p.dialogo.trim() && !p.archivo_voz) return "Escribe lo que dice el personaje (o sube tu grabación).";
  if (p.archivo_voz && !/\.(mp3|wav|m4a|ogg|webm)$/i.test(p.archivo_voz)) return "La grabación tiene que ser MP3, WAV, M4A u OGG.";
  if (p.fondo_salida === "foto" && !p.archivo_fondo && !p.foto_lugar) return "Sube la foto de fondo o elige una de un lugar real (o elige otro fondo).";
  if (p.fondo_salida === "lugar" && !p.lugar) return "Elige el lugar (o elige otro fondo).";
  if (p.archivo_fondo && !/\.(png|jpe?g|webp)$/i.test(p.archivo_fondo)) return "La foto de fondo tiene que ser PNG, JPG o WebP.";
  return null;
}

/** Qué falta para poder crearla (función pura; null si está todo). */
export function faltaEnPedido(p: Pedido3d): string | null {
  const info = INFO_PLANTILLAS[p.plantilla];
  if (info.obligatorios.includes("texto") && !p.texto.trim()) return "Escribe el texto.";
  if (info.obligatorios.includes("imagen") && !p.archivo) return "Sube la foto de tu producto.";
  if (info.obligatorios.includes("logo") && !p.archivo) return "Sube tu logo (SVG o PNG).";
  if (info.obligatorios.includes("pantalla") && !p.archivo) return "Sube la captura o el video que se verá en la pantalla.";
  const errorArchivo = errorDeArchivo3d(p);
  if (errorArchivo) return errorArchivo;
  if (info.obligatorios.includes("datos")) {
    const errorDatos = errorDeDatos3d(p);
    if (errorDatos) return errorDatos;
  }
  if (info.obligatorios.includes("capas") && p.capas.filter((c) => c.nombre.trim()).length < 2) return "Escribe al menos dos capas.";
  return errorDeVozOFondo(p);
}

export async function escribirCorrida3d(c: Corrida3d) {
  const dir = dirCorrida3d(c.id);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `corrida.json.${process.pid}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(Corrida3d.parse(c), null, 2));
  await fs.rename(tmp, path.join(dir, "corrida.json"));
}

export async function leerCorrida3d(id: string): Promise<Corrida3d | null> {
  try {
    return Corrida3d.parse(JSON.parse(await fs.readFile(path.join(dirCorrida3d(id), "corrida.json"), "utf8")));
  } catch {
    return null;
  }
}

export async function listarCorridas3d(): Promise<Corrida3d[]> {
  let nombres: string[] = [];
  try {
    nombres = await fs.readdir(dirEscenas3d());
  } catch {
    return [];
  }
  const out: Corrida3d[] = [];
  for (const n of nombres) {
    if (!/^[a-z0-9-]+$/.test(n)) continue;
    const c = await leerCorrida3d(n);
    if (c) out.push(c);
  }
  return out.sort((a, b) => b.creada.localeCompare(a.creada));
}

/** El pedido sin los nombres de archivo (que cambian en cada corrida), para comparar dos pedidos (función pura). */
const sinArchivos = (p: Pedido3d) => JSON.stringify({ ...p, archivo: null, archivo_fondo: null, archivo_voz: null });

/**
 * Una escena del director que quedó a medias (se canceló, se pausó o falló) para esta misma escena del video
 * y con el mismo pedido: se retoma en vez de empezar otra (función pura). La más nueva si hay varias.
 */
export function corridaParaRetomar(corridas: Corrida3d[], q: { proyecto: string; escena: string; pedido: Pedido3d }): Corrida3d | null {
  const clave = sinArchivos(q.pedido);
  return corridas
    .filter((c) => c.deVideo === q.proyecto && c.deEscena === q.escena && c.estado !== "hecha" && sinArchivos(c.pedido) === clave)
    .sort((a, b) => b.creada.localeCompare(a.creada))[0] ?? null;
}

/** Cuadros ya dibujados de una corrida (los que quedaron al cortarse). */
export async function cuadrosDibujados(id: string): Promise<number> {
  return (await fs.readdir(path.join(dirCorrida3d(id), "cuadros")).catch(() => [])).filter((n) => /^c_\d+\.png$/.test(n)).length;
}

export async function borrarCorrida3d(id: string) {
  await fs.rm(dirCorrida3d(id), { recursive: true, force: true });
}

/** Guarda el pedido (y la foto o logo) como corrida «preparada». El trabajo la renderiza. */
export async function prepararCorrida3d(pedido: Pedido3d, archivo?: { nombre: string; datos: Buffer }, fondo?: { nombre: string; datos: Buffer }, voz?: { nombre: string; datos: Buffer }, op: { deVideo?: string; deEscena?: string } = {}): Promise<Corrida3d> {
  const id = nuevaCorrida3d(pedido.plantilla);
  const dir = dirCorrida3d(id);
  let p: Pedido3d = { ...pedido, archivo: null, archivo_fondo: null, archivo_voz: null };
  const guardar = async (a: { nombre: string; datos: Buffer }, base: string) => {
    const ext = path.extname(a.nombre).toLowerCase().replace(/[^.a-z0-9]/g, "");
    await fs.mkdir(path.join(dir, "entradas"), { recursive: true });
    await fs.writeFile(path.join(dir, "entradas", `${base}${ext}`), a.datos);
    return `${base}${ext}`;
  };
  if (archivo) p = { ...p, archivo: await guardar(archivo, "entrada") };
  if (fondo && p.fondo_salida === "foto") p = { ...p, archivo_fondo: await guardar(fondo, "fondo") };
  if (voz && p.plantilla === "personaje") p = { ...p, archivo_voz: await guardar(voz, "voz-subida") };
  try {
    const falta = faltaEnPedido(p);
    if (falta) throw new Error(falta);
    // Una voz que ya se borró se dice ahora, no al rato en la fila.
    if (p.plantilla === "personaje" && !p.archivo_voz) await planDeVoz3d(p);
  } catch (e) {
    await fs.rm(dir, { recursive: true, force: true });
    throw e;
  }
  const c: Corrida3d = { id, titulo: tituloDe(p), creada: new Date().toISOString(), estado: "preparada", pedido: p, ...(op.deVideo ? { deVideo: op.deVideo } : {}), ...(op.deEscena ? { deEscena: op.deEscena } : {}) };
  await escribirCorrida3d(c);
  if (!c.deVideo) anotarNegocio(`3d:${id}`);
  return c;
}

/** Lo de Poly Haven que usa una escena, ya bajado (rutas en este equipo). */
export interface RecursosPh3d {
  foto?: string;
  superficie?: ArchivosTextura;
  adornos?: { gltf: string; alto: number }[];
}

/** Qué recursos de Poly Haven (fuera del lugar) pide la escena: ids de la foto, la textura y los modelos (función pura). */
export function recursosPhDe(p: Pedido3d): { foto: string | null; textura: string | null; modelos: { ph: string; alto: number }[] } {
  const producto = p.plantilla === "producto";
  return {
    foto: p.fondo_salida === "foto" && !p.archivo_fondo ? p.foto_lugar : null,
    textura: producto ? (SUPERFICIES_3D.find((x) => x.id === p.superficie)?.ph ?? null) : null,
    modelos: producto ? [...(ADORNOS_3D.find((x) => x.id === p.adornos)?.modelos ?? [])] : [],
  };
}

/** Baja (si faltan) la foto, la textura y los modelos de Poly Haven de la escena. */
async function prepararPh(p: Pedido3d, op: { log: Registro; signal?: AbortSignal }): Promise<RecursosPh3d> {
  const r = recursosPhDe(p);
  const ph: RecursosPh3d = {};
  if (r.foto) ph.foto = await asegurarFoto(r.foto, op);
  if (r.textura) ph.superficie = await asegurarTextura(r.textura, op);
  if (r.modelos.length) {
    ph.adornos = [];
    for (const m of r.modelos) ph.adornos.push({ gltf: await asegurarModelo(m.ph, op), alto: m.alto });
  }
  return ph;
}

/** Lo que se usó de Poly Haven, para la licencia del asset (función pura). */
export function creditoPh(p: Pedido3d): string | null {
  const r = recursosPhDe(p);
  const partes = [
    ...(p.fondo_salida === "lugar" && p.lugar ? [`lugar «${p.lugar}»`] : []),
    ...(r.foto ? [`foto «${r.foto}»`] : []),
    ...(r.textura ? [`textura «${r.textura}»`] : []),
    ...r.modelos.map((m) => `modelo «${m.ph}»`),
  ];
  return partes.length ? `${partes.join(", ")} de Poly Haven (CC0)` : null;
}

/** El JSON que lee py/blender/escena3d.py (función pura). */
export function pedidoParaBlender(p: Pedido3d, op: { dir: string; cuadros: string; hdri: string | null; dispositivo: "gpu" | "cpu"; voz?: { wav: string; boca: FormaBoca[]; segundos: number; frases?: Frase3d[] }; ph?: RecursosPh3d; modelo?: string }) {
  const entrada = p.archivo ? path.join(op.dir, "entradas", p.archivo) : null;
  return {
    plantilla: p.plantilla,
    texto: p.texto,
    colores: p.colores,
    estilo: p.estilo,
    acabado: p.acabado,
    ambiente: ambienteDe(p),
    movimiento: p.movimiento,
    estilo_fondo: p.estilo_fondo,
    colores_logo: p.colores_logo,
    formato: p.formato,
    duracion: p.duracion,
    calidad: p.calidad,
    dispositivo: op.dispositivo,
    imagen: p.plantilla === "logo" ? null : entrada,
    logo: p.plantilla === "logo" ? entrada : null,
    tipo_datos: p.tipo_datos,
    datos: p.datos,
    unidad: p.unidad,
    pila: p.pila,
    por_pieza: p.plantilla === "datos" && p.tipo_datos === "pilas" ? valorPorPieza(p.datos.map((d) => d.valor)) : 0,
    aparato: p.aparato,
    porcentaje: p.porcentaje,
    salida: p.salida,
    transparente: p.fondo_salida === "transparente",
    fondo_imagen: p.fondo_salida !== "foto" ? null : p.archivo_fondo ? path.join(op.dir, "entradas", p.archivo_fondo) : (op.ph?.foto ?? null),
    // «Tu producto»: textura del pedestal y objetos a los lados (de Poly Haven, ya bajados).
    superficie: p.plantilla === "producto" ? (op.ph?.superficie ?? null) : null,
    adornos: p.plantilla === "producto" ? (op.ph?.adornos ?? []) : [],
    personaje: p.personaje,
    escenario: p.plantilla === "personaje" && p.fondo_salida === "color" ? p.escenario : "liso",
    puntos: p.plantilla === "personaje" ? p.puntos.map((x) => x.trim()).filter(Boolean) : [],
    frases: op.voz?.frases ?? [],
    capas: p.plantilla === "capas" ? p.capas.filter((c) => c.nombre.trim()).map((c) => ({ nombre: c.nombre.trim(), color: c.color })) : [],
    corte: p.corte,
    // «Un objeto en 3D»: el GLB que armó Sculta.
    objeto: p.objeto,
    modelo: op.modelo ?? null,
    hdri: op.hdri,
    // El lugar se ve detrás (y la cámara lo desenfoca); si no, el HDRI sólo da la luz.
    hdri_visible: p.fondo_salida === "lugar" && !!op.hdri,
    cuadros: op.cuadros,
    // El .blend editable de «Abrir en Blender» (blender-editar.ts).
    guardar_blend: path.join(op.dir, "escena.blend"),
    // Personaje: la voz (WAV), sus formas de boca y cuánto dura (la voz y medio segundo más).
    ...(op.voz ? { audio: op.voz.wav, boca: op.voz.boca, duracion: Math.min(MAX_SEGUNDOS_PERSONAJE, op.voz.segundos + 0.5) } : {}),
  };
}

/** «GEEPER_CUADRO 12 150» → {n: 12, total: 150} (función pura). */
export function leerCuadro(linea: string): { n: number; total: number } | null {
  const m = /GEEPER_CUADRO (\d+) (\d+)/.exec(linea);
  return m ? { n: Number(m[1]), total: Number(m[2]) } : null;
}

export interface Avance3d {
  etapa: string;
  avance: number;
}
export interface Contexto3d {
  log: Registro;
  signal?: AbortSignal;
  avanzar?: (a: Avance3d) => void;
}

/** Arma y renderiza la escena. Deja video.mp4 y portada.jpg en la carpeta de la corrida. */
export async function crearEscena3d(ctx: Contexto3d, id: string, op: { desdeBlend?: boolean; reanudar?: boolean } = {}): Promise<Corrida3d> {
  const c = await leerCorrida3d(id);
  if (!c) throw new Error("Esa escena 3D ya no existe.");
  if (!(await versionBlender())) throw new Error("Falta Blender: instálalo con un clic en la página «Escenas 3D».");
  const dir = dirCorrida3d(id);
  const avanzar = (etapa: string, avance: number) => ctx.avanzar?.({ etapa, avance });
  const t0 = Date.now();
  const cuadros = path.join(dir, "cuadros");
  try {
    if (op.desdeBlend) {
      // «Poner mis cambios»: se dibuja el .blend tal como lo dejó la persona en Blender.
      const blend = path.join(dir, "escena.blend");
      if (!existsSync(blend)) throw new Error("Esta escena no tiene su archivo de Blender (es de antes): créala de nuevo.");
      const pngs = await dibujarBlend(blend, cuadros, { log: ctx.log, signal: ctx.signal, avanzar, imagen: c.pedido.salida === "imagen" });
      await guardarSalidas3d(c.pedido, dir, cuadros, pngs, { log: ctx.log, signal: ctx.signal, avanzar, audio: vozOriginal(c.pedido, dir) });
      const hecha: Corrida3d = { ...c, estado: "hecha", segundos: Math.round((Date.now() - t0) / 1000), error: undefined, editadaEnBlender: true };
      await escribirCorrida3d(hecha);
      await fs.rm(cuadros, { recursive: true, force: true }).catch(() => {});
      return hecha;
    }
    async function prepararEscena(c: Corrida3d) {
      const lugar = c.pedido.fondo_salida === "lugar" ? c.pedido.lugar : null;
      avanzar(lugar ? "Bajando el lugar de Poly Haven" : "Preparando la luz de estudio", 0.01);
      const hdri = lugar ? await asegurarLugar(lugar, { log: ctx.log, signal: ctx.signal }) : await asegurarHdri(ctx.log);
      // Al retomar, los cuadros ya dibujados se quedan (Blender salta esos); el último puede haber quedado a
      // medio escribir cuando se cortó, así que ése se dibuja otra vez.
      const retomar = !!op.reanudar && (await cuadrosDibujados(id)) > 0;
      if (retomar) {
        const pngs = (await fs.readdir(cuadros)).filter((n) => /^c_\d+\.png$/.test(n)).sort();
        await fs.rm(path.join(cuadros, pngs.at(-1)!), { force: true });
        ctx.log(`Retomo la escena: ya hay ${pngs.length - 1} cuadros dibujados.`);
      } else {
        await fs.rm(cuadros, { recursive: true, force: true });
      }
      const voz = c.pedido.plantilla === "personaje" ? await prepararVoz3d(c.pedido, dir, { log: ctx.log, signal: ctx.signal, avanzar }) : undefined;
      let modelo: string | undefined;
      if (c.pedido.plantilla === "objeto" || (c.pedido.plantilla === "capas" && c.pedido.corte === "objeto")) {
        // En el procesador y en menos de un segundo: no espera la tarjeta.
        avanzar("Armando la forma del objeto", 0.01);
        modelo = await armarObjeto(c.pedido.objeto, c.pedido.colores, path.join(dir, "entradas"), { log: ctx.log, signal: ctx.signal });
      }
      const pidePh = recursosPhDe(c.pedido);
      if (pidePh.foto || pidePh.textura || pidePh.modelos.length) avanzar("Bajando lo de Poly Haven", 0.015);
      const ph = await prepararPh(c.pedido, { log: ctx.log, signal: ctx.signal });
      const archivoPedido = path.join(dir, "blender.json");
      // GEEPER_BLENDER_DISPOSITIVO=cpu y GEEPER_BLENDER_ESCALA (por ciento): pruebas sin tarjeta de video.
      const dispositivoPedido = process.env.GEEPER_BLENDER_DISPOSITIVO === "cpu" ? "cpu" : "gpu";
      const escala = Number(process.env.GEEPER_BLENDER_ESCALA) || undefined;
      await fs.writeFile(archivoPedido, JSON.stringify({ ...pedidoParaBlender(c.pedido, { dir, cuadros, hdri, dispositivo: dispositivoPedido, voz, ph, modelo }), ...(escala ? { escala } : {}), ...(retomar ? { reanudar: true } : {}) }, null, 2));
      return { voz, archivoPedido };
    }
    const { voz, archivoPedido } = await prepararEscena(c);
    avanzar("Esperando la tarjeta de video", 0.02);
    const candado = await tomarGpu(`escena 3D ${id}`, { esperar: true, signal: ctx.signal, alEsperar: (q) => avanzar(`Esperando la tarjeta de video (la usa ${q})`, 0.02) });
    let dispositivo = "";
    let error = "";
    function registrarAvance(l: string) {
      const q = leerCuadro(l);
      if (q) {
        avanzar(`Dibujando: cuadro ${q.n} de ${q.total}`, 0.05 + 0.85 * (q.n / q.total));
        return;
      }
      if (l.startsWith("GEEPER_DISPOSITIVO ")) dispositivo = l.slice(19).trim();
      if (l.startsWith("GEEPER_ERROR ")) error = l.slice(13).trim();
      if (!/^Fra:|\| (Rendering|Synchronizing|Updating|Sample|Path Tracing)/.test(l)) ctx.log(l);
    }

    try {
      avanzar("Armando la escena en Blender", 0.04);
      const r = await correr(binBlender(), ["-b", "--factory-startup", "--python", path.join(RAIZ_REPO, "py", "blender", "escena3d.py"), "--", archivoPedido], {
        env: entornoBlender(),
        signal: ctx.signal,
        timeout: 3 * 60 * 60_000,
        permitirFallo: true,
        log: registrarAvance,
      });
      if (ctx.signal?.aborted) throw new Error("Cancelado");
      if (error) throw new Error(error);
      if (r.codigo !== 0) throw new Error(/CUDA|OptiX|out of memory/i.test(r.stdout + r.stderr) ? "La tarjeta de video falló al dibujar (¿sin memoria?). Prueba con calidad «Rápida» o vuelve a intentar." : `Blender se cerró con un error (código ${r.codigo}). Mira el registro.`);
    } finally {
      candado?.liberar();
    }
    const pngs = (await fs.readdir(cuadros).catch(() => [])).filter((n) => /^c_\d+\.png$/.test(n)).sort();
    if (!pngs.length) throw new Error("Blender terminó pero no dejó cuadros.");
    await guardarSalidas3d(c.pedido, dir, cuadros, pngs, { log: ctx.log, signal: ctx.signal, avanzar, audio: voz?.original });
    const hecha: Corrida3d = { ...c, estado: "hecha", segundos: Math.round((Date.now() - t0) / 1000), dispositivo: dispositivo || undefined, error: undefined };
    await escribirCorrida3d(hecha);
    await fs.rm(cuadros, { recursive: true, force: true }).catch(() => {});
    return hecha;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await escribirCorrida3d({ ...c, estado: "fallida", error: msg.split("\n")[0]!.slice(0, 300) }).catch(() => {});
    // Los cuadros dibujados se quedan sólo en las escenas del director (se retoman al continuar el video);
    // en las sueltas, «Volver a crear» empieza de cero y no tiene sentido ocupar el disco.
    if (!c.deEscena) await fs.rm(cuadros, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}

/**
 * La voz del personaje: la grabación subida o la voz elegida diciendo el diálogo, pasada a WAV
 * mono de 16 kHz, y sus formas de boca con Rhubarb.
 */
/** La voz con la que se hizo un personaje (para volver a ponerla al redibujarlo), o undefined. */
function vozOriginal(p: Pedido3d, dir: string): string | undefined {
  if (p.plantilla !== "personaje") return undefined;
  const ruta = path.join(dir, "entradas", p.archivo_voz ?? "voz-kokoro.wav");
  return existsSync(ruta) ? ruta : undefined;
}

/** El plan de «Música y voz» para lo que dice el personaje, con la voz elegida. Lanza si esa voz ya no está. */
export async function planDeVoz3d(p: Pick<Pedido3d, "dialogo" | "voz">) {
  const voz = p.voz.includes(":") ? p.voz : `kokoro:${p.voz}`;
  return planDeAudio({ modo: "voz", texto: p.dialogo.trim(), voz, velocidad: 1, clave: "" }, opcionesDeVoz(await listarGuardadas(), { voxcpm: vozInstalada() }));
}

async function prepararVoz3d(p: Pedido3d, dir: string, ctx: { log: Registro; signal?: AbortSignal; avanzar: (etapa: string, avance: number) => void }): Promise<{ wav: string; original: string; boca: FormaBoca[]; segundos: number; frases: Frase3d[] }> {
  const entradas = path.join(dir, "entradas");
  await fs.mkdir(entradas, { recursive: true });
  const puntos = p.puntos.map((x) => x.trim()).filter(Boolean);
  const textos = puntos.length && !p.archivo_voz ? partirFrases(p.dialogo) : [];
  let tiempos: { inicio: number; fin: number }[] | null = null;
  let origen: string;
  if (p.archivo_voz) origen = path.join(entradas, p.archivo_voz);
  else {
    ctx.avanzar("Poniéndole voz al personaje", 0.01);
    origen = path.join(entradas, "voz-kokoro.wav");
    const plan = await planDeVoz3d(p);
    // Las que usan la tarjeta dicen todo de una vez (cargan su modelo una sola vez); los puntos salen de los silencios.
    if (textos.length > 1 && plan.motorVoz === "kokoro") tiempos = await vozPorFrases(textos, plan.voz!, origen, ctx);
    else await decirVoz({ dir, log: ctx.log, signal: ctx.signal, alAvanzar: (a) => { if (a.fase === "esperando") ctx.avanzar(`Esperando la tarjeta de video${a.quien ? ` (la usa ${a.quien})` : ""}`, 0.01); } }, plan, origen);
  }
  const wav = path.join(dir, "voz.wav");
  await correr(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", origen, "-t", String(MAX_SEGUNDOS_PERSONAJE), "-ac", "1", "-ar", "16000", wav], { log: ctx.log, signal: ctx.signal, timeout: 120_000 });
  const segundos = (await probar(wav)).duracion;
  if (!(segundos > 0.2)) throw new Error("La voz salió vacía: revisa la grabación o el texto.");
  ctx.avanzar("Leyendo la voz para mover la boca", 0.02);
  const boca = await formasDeBoca(wav, path.join(dir, "boca.json"), ctx.log, ctx.signal);
  const frases = puntos.length ? frasesConPuntos(puntos, tiempos ?? frasesPorSilencios(boca, segundos), tiempos ? textos : null) : [];
  return { wav, original: origen, boca, segundos, frases };
}

/** Cada frase por separado con Kokoro y todas unidas con una pausa: así se sabe cuándo empieza cada una. */
async function vozPorFrases(textos: string[], voz: string, salida: string, ctx: { log: Registro; signal?: AbortSignal }) {
  const partes: string[] = [];
  const duraciones: number[] = [];
  for (const [i, t] of textos.entries()) {
    const parte = salida.replace(/\.wav$/, `-${i}.wav`);
    await sintetizarLatina(t, voz, 1, parte, ctx.log);
    partes.push(parte);
    duraciones.push((await probar(parte)).duracion);
  }
  const filtro = `${partes.map((_, i) => `[${i}:a]apad=pad_dur=${PAUSA_FRASE}[a${i}]`).join(";")};${partes.map((_, i) => `[a${i}]`).join("")}concat=n=${partes.length}:v=0:a=1[a]`;
  await correr(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...partes.flatMap((x) => ["-i", x]), "-filter_complex", filtro, "-map", "[a]", salida], { log: ctx.log, signal: ctx.signal, timeout: 120_000 });
  await Promise.all(partes.map((x) => fs.rm(x, { force: true })));
  return tiemposDeFrases(duraciones);
}

/** El ambiente que de verdad se usa: sólo en las plantillas que lo ofrecen (función pura). */
export function ambienteDe(p: Pedido3d): Pedido3d["ambiente"] {
  return CON_AMBIENTE_3D.includes(p.plantilla) ? p.ambiente : "ninguno";
}

/**
 * El resplandor y la viñeta del ambiente (función pura; "" si no lleva). Con fondo transparente no: taparían
 * lo que va debajo.
 */
export function filtroAmbiente(p: Pedido3d): string {
  const a = ambienteDe(p);
  if (p.fondo_salida === "transparente" || a === "ninguno") return "";
  const brillo = { atardecer: 0.28, noche: 0.4, niebla: 0.2, lluvia: 0 }[a];
  const vineta = a === "niebla" ? "" : "vignette=angle=PI/5";
  const resplandor = brillo ? `split[x][y];[y]gblur=sigma=22[g];[x][g]blend=all_mode=screen:all_opacity=${brillo}` : "";
  return ["format=gbrp", resplandor, vineta].filter(Boolean).join(",");
}

/** El tamaño final al que se amplía una escena de «Juego antiguo», que se dibuja a un cuarto. */
export interface Ampliar3d {
  ancho: number;
  alto: number;
  /** Pocos colores con tramado (no con fondo transparente: ahí sólo se amplía). */
  tramar: boolean;
}

/** El paso que convierte el cuadro chico en el final (función pura): pocos colores y píxeles enteros. */
export function filtroRetro(a: Ampliar3d): string {
  const ampliar = `scale=${a.ancho}:${a.alto}:flags=neighbor`;
  return a.tramar ? `split[p][q];[p]palettegen=max_colors=48[pal];[q][pal]paletteuse=dither=bayer:bayer_scale=3,${ampliar}` : ampliar;
}

/** Cómo se amplía lo de este pedido, o null si no hace falta (función pura). */
export function ampliarDe(p: Pedido3d): Ampliar3d | null {
  if (p.acabado !== "retro") return null;
  const { ancho, alto } = FORMATOS_PX_3D[p.formato];
  return { ancho, alto, tramar: p.fondo_salida !== "transparente" };
}

/**
 * Argumentos de ffmpeg para el MP4 (función pura): los cuadros, aplanados sobre `fondo` si traen alfa, y la
 * voz si hay (el personaje). Con `retro`, se amplían con pocos colores.
 */
export function argsVideo3d(entrada: string[], fondo: string | null, audio: string | null, salida: string, retro: Ampliar3d | null = null, efectos = ""): string[] {
  const apoyar = fondo ? `format=rgba,split[a][b];[a]drawbox=x=0:y=0:w=iw:h=ih:color=${fondo.replace("#", "0x")}@1:t=fill[f];[f][b]overlay=format=auto` : "";
  const filtro = [apoyar, efectos, retro ? filtroRetro(retro) : ""].filter(Boolean).join(",");
  const v = filtro
    ? ["-filter_complex", `[0:v]${filtro},format=yuv420p[v]`, "-map", "[v]"]
    : ["-map", "0:v", "-pix_fmt", "yuv420p"];
  const a = audio ? ["-map", "1:a", "-c:a", "aac", "-b:a", "160k"] : [];
  return [...entrada, ...(audio ? ["-i", audio] : []), ...v, ...a, "-c:v", "libx264", "-crf", "18", "-preset", "medium", ...(retro ? ["-tune", "animation"] : []), "-movflags", "+faststart", salida];
}

/**
 * Pasa los cuadros a lo que se entrega (archivosCorrida3d): MP4, WebM con alfa, PNG y la portada. Con
 * fondo transparente, el MP4 y la portada van sobre el color de fondo (sirven como escena de un video).
 */
export async function guardarSalidas3d(p: Pedido3d, dir: string, cuadros: string, pngs: string[], ctx: { log: Registro; signal?: AbortSignal; avanzar?: (etapa: string, avance: number) => void; audio?: string }) {
  const ff = (args: string[], timeout = 30 * 60_000) => correr(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { log: ctx.log, signal: ctx.signal, timeout });
  const alfa = p.fondo_salida === "transparente";
  const retro = ampliarDe(p);
  const efectos = filtroAmbiente(p);
  // Con alfa, se apoya sobre el color de fondo para lo que no puede llevar transparencia (MP4, JPG).
  const apoyar = `format=rgba,split[a][b];[a]drawbox=x=0:y=0:w=iw:h=ih:color=${p.colores.fondo.replace("#", "0x")}@1:t=fill[f];[f][b]overlay=format=auto`;
  const filtro = (...partes: (string | false)[]) => {
    const f = partes.filter(Boolean).join(",");
    return f ? ["-filter_complex", `[0:v]${f}`] : [];
  };
  const fija = filtro(alfa && apoyar, efectos, !!retro && filtroRetro(retro), (alfa || !!efectos) && "format=yuv420p");
  if (p.salida === "imagen") {
    ctx.avanzar?.("Guardando la imagen", 0.95);
    const imagen = path.join(dir, "imagen.png");
    if (retro || efectos) await ff(["-i", path.join(cuadros, pngs[0]!), ...filtro(efectos, !!retro && filtroRetro(retro), "format=rgb24"), "-frames:v", "1", imagen], 60_000);
    else await fs.copyFile(path.join(cuadros, pngs[0]!), imagen);
    await ff(["-i", path.join(cuadros, pngs[0]!), ...fija, "-frames:v", "1", "-q:v", "3", path.join(dir, "portada.jpg")], 60_000);
    return;
  }
  ctx.avanzar?.("Guardando el video", 0.93);
  const entrada = ["-framerate", "30", "-start_number", String(Number(pngs[0]!.slice(2, -4))), "-i", path.join(cuadros, "c_%04d.png")];
  const video = path.join(dir, "video.mp4");
  await ff(argsVideo3d(entrada, alfa ? p.colores.fondo : null, ctx.audio ?? null, `${video}.tmp.mp4`, retro, efectos));
  await fs.rename(`${video}.tmp.mp4`, video);
  if (alfa) {
    ctx.avanzar?.("Guardando el video transparente", 0.96);
    const webm = path.join(dir, "video-transparente.webm");
    await ff([...entrada, ...(retro ? ["-vf", filtroRetro(retro)] : []), "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-auto-alt-ref", "0", `${webm}.tmp.webm`]);
    await fs.rename(`${webm}.tmp.webm`, webm);
  }
  const medio = pngs[Math.floor(pngs.length * 0.6)]!;
  await ff(["-i", path.join(cuadros, medio), ...fija, "-frames:v", "1", "-q:v", "3", path.join(dir, "portada.jpg")], 60_000);
}

/** Pone el video de una escena 3D como el visual de una escena de un proyecto. Devuelve la versión nueva. */
export async function usarEscena3d(corrida: string, proyectoId: string, escena: string): Promise<number> {
  const c = await leerCorrida3d(corrida);
  const esImagen = c?.pedido.salida === "imagen";
  const origen = path.join(dirCorrida3d(corrida), esImagen ? "imagen.png" : "video.mp4");
  if (!c || c.estado !== "hecha" || !existsSync(origen)) throw new Error("Esa escena 3D todavía no está lista.");
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: proyectoId } });
  const dir = dirProyecto(fila.slug);
  const datos = await fs.readFile(origen);
  const assetId = `escena3d-${createHash("sha256").update(datos).digest("hex").slice(0, 12)}`;
  const ruta = `assets/${assetId}.${esImagen ? "png" : "mp4"}`;
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  await fs.writeFile(path.join(dir, `${ruta}.tmp`), datos);
  await fs.rename(path.join(dir, `${ruta}.tmp`), path.join(dir, ruta));
  const asset = await describirAsset(dir, ruta, {
    id: assetId,
    tipo: esImagen ? "imagen" : "video",
    source: "archivo",
    licencia: `Hecho en esta PC con Blender (plantilla de Geeper «${INFO_PLANTILLAS[c.pedido.plantilla].nombre}»)${c.pedido.plantilla === "objeto" ? `; forma armada con Sculta (${LICENCIA_SCULTA}; lo que sale es tuyo)` : ""}; ${c.pedido.fondo_salida === "lugar" && c.pedido.lugar ? "" : `luz de estudio ${HDRI.licencia}; `}${creditoPh(c.pedido) ?? ""}. Las fotos o logos que subiste son tuyos.`.replace("; .", "."),
    regenerar: { escena3d: c.id, blend: `escenas-3d/${c.id}/escena.blend` },
  });
  const { p } = await versionDeProyecto(proyectoId);
  if (!p.escenas[escena]) throw new Error("Esa escena ya no existe en el video.");
  const nuevo = reemplazarVisual(p, escena, asset);
  const n = await guardarProyecto(proyectoId, nuevo, `Escena 3D «${c.titulo}» en ${escena}`);
  await registrarAssetsEnDb(proyectoId, nuevo);
  return n;
}

// ---------------------------------------------------------------- «Descríbelo y lo armo»

export interface Sugerencia3d {
  plantilla: Plantilla3d;
  texto: string;
  tipo_datos: Pedido3d["tipo_datos"];
  datos: Dato3d[];
  unidad: string;
  estilo: Pedido3d["estilo"];
  movimiento: Pedido3d["movimiento"];
  estilo_fondo: Pedido3d["estilo_fondo"];
  objeto: Objeto3d;
  colores: Colores3d;
  /** Qué entendió, en una frase, para mostrar a la persona. */
  aparato: Pedido3d["aparato"];
  porcentaje: Pedido3d["porcentaje"];
  pila: Pedido3d["pila"];
  /** «Personaje que habla»: cuál y qué dice (vacío en las demás). */
  personaje: Pedido3d["personaje"];
  dialogo: string;
  explicacion: string;
  /** Quién la armó: el modelo local o las palabras clave. */
  origen: "ia" | "palabras";
}

const COLORES_NOMBRE: Record<string, string> = {
  rojo: "#e63946", roja: "#e63946", azul: "#1d4ed8", celeste: "#38bdf8", turquesa: "#14b8a6", verde: "#16a34a", amarillo: "#facc15", amarilla: "#facc15",
  naranja: "#f97316", morado: "#7c3aed", morada: "#7c3aed", violeta: "#8b5cf6", lila: "#c084fc", rosa: "#ec4899", rosado: "#f472b6", fucsia: "#d946ef",
  negro: "#0a0a0a", negra: "#0a0a0a", blanco: "#ffffff", blanca: "#ffffff", gris: "#6b7280", dorado: "#d4a017", dorada: "#d4a017", plateado: "#c0c0c0",
  plateada: "#c0c0c0", cafe: "#7c4a1e", marron: "#7c4a1e", beige: "#e8d5b7",
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Saca el texto entre comillas o después de «que diga…» (función pura). */
export function textoCitado(d: string): string {
  const comillas = /[«"“']([^»"”']{1,80})[»"”']/.exec(d);
  if (comillas) return comillas[1]!.trim();
  const diga = /(?:que diga|que dice|con el texto|con la frase|diciendo)\s*:?\s*(.{1,80})$/i.exec(d.trim());
  return diga ? diga[1]!.replace(/[.\s]+$/, "").trim() : "";
}

/**
 * Cifras escritas en la descripción (función pura): «enero 120, febrero 340», «87%», «$1,200 en ventas».
 * Devuelve hasta 6, con su etiqueta (las palabras justo antes) y la unidad si es la misma en todas.
 */
export function cifrasDe(d: string): { datos: Dato3d[]; unidad: string } {
  const datos: Dato3d[] = [];
  const unidades = new Set<string>();
  const re = /([\p{L}][\p{L} ]{0,17}?)?\s*[:=]?\s*(US\$|\$|€|S\/)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(%|por ?ciento|kg|km|millones|mil|personas|usuarios)?/giu;
  for (const m of d.matchAll(re)) {
    let n = m[3]!;
    // 1,200 / 1.200 con grupos de tres: miles. 3,5 / 3.5: decimal.
    n = /^\d{1,3}([.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, "") : n.replace(",", ".");
    const valor = Number(n);
    if (!Number.isFinite(valor)) continue;
    const sobra = "de|del|en|con|y|e|el|la|los|las|un|una|que|diga";
    const etiqueta = (m[1] ?? "").trim().replace(new RegExp(`^((${sobra})\\s+)+`, "i"), "").replace(new RegExp(`(^|\\s)(${sobra})$`, "i"), "").trim();
    const unidad = m[2] ?? (m[4] ? (/^por/i.test(m[4]) ? "%" : m[4]) : "");
    unidades.add(unidad);
    datos.push({ etiqueta: etiqueta.slice(0, 18), valor });
    if (datos.length === 6) break;
  }
  return { datos, unidad: unidades.size === 1 ? [...unidades][0]! : "" };
}

const PALABRAS_OBJETO: Record<Objeto3d, string[]> = {
  taza: ["taza", "tazon"], botella: ["botella"], trofeo: ["trofeo", "copa", "premio"], moneda: ["moneda"],
  letrero: ["letrero", "cartel", "senal"], estrella: ["estrella"], corazon: ["corazon"], engranaje: ["engranaje", "engrane", "tuerca"],
};

/** El objeto del catálogo que nombra la descripción (ya sin tildes y en minúsculas), o null (función pura). */
export function objetoNombrado(d: string): Objeto3d | null {
  for (const o of OBJETOS_3D) if (PALABRAS_OBJETO[o.id].some((p) => new RegExp(`\\b${p}`).test(d))) return o.id;
  return null;
}

type TienePalabra = (...palabras: string[]) => boolean;

// Varias plantillas pueden coincidir. El orden determina cuál se propone.
function plantillaPorPalabras(tiene: TienePalabra, pistas: {
  pantalla: boolean; pilas: boolean; cifras: number; objeto: Objeto3d | null;
}): Plantilla3d {
  if (tiene("personaje", "robot", "mapache")) return "personaje";
  if (tiene("domino")) return "domino";
  if (tiene("torre", "derrumb")) return "torre";
  if (tiene("frasco", "jarra", "bolitas")) return "frasco";
  if (tiene("por dentro", "capas")) return "capas";
  if (pistas.pantalla) return "pantalla";
  if (pistas.pilas && pistas.cifras > 0) return "datos";
  if (tiene("grafic", "barras", "estadistic", "porcentaje", "datos", "cifras", "dona", "pastel", "anillo")) return "datos";
  if (pistas.cifras >= 2 && !tiene("precio")) return "datos";
  if (tiene("logo", "marca", "isotipo")) return "logo";
  if (tiene("caja", "regalo", "sorpresa", "revel", "unboxing", "abre")) return "caja";
  if (pistas.objeto && !tiene("producto", "pedestal", "precio", "foto")) return "objeto";
  if (tiene("producto", "pedestal", "precio", "foto de", "botella", "zapat", "perfume", "articulo")) return "producto";
  if (tiene("fondo", "burbuja", "particula", "abstracto", "loop", "bucle", "lava")) return "fondo";
  return "texto";
}

function tipoDeDatosPorPalabras(tiene: TienePalabra, pilas: boolean, cifras: number): Pedido3d["tipo_datos"] {
  if (pilas) return "pilas";
  if (tiene("pastel", "dona", "anillo", "reparte", "partes")) return "pastel";
  if (cifras === 1 || tiene("numero grande", "un dato")) return "numero";
  return "barras";
}

function paletaPorPalabras(tiene: TienePalabra) {
  if (tiene("neon", "gamer", "cyber")) return "neon";
  if (tiene("pastel", "suave", "tierno")) return "pastel";
  if (tiene("fuego", "intenso", "picante")) return "fuego";
  if (tiene("limpio", "minimal", "blanco y negro")) return "limpio";
  if (tiene("fresco", "natural", "verde")) return "fresco";
  return "noche";
}

function coloresPorPalabras(d: string, tiene: TienePalabra): Colores3d {
  const paleta = paletaPorPalabras(tiene);
  const base = PALETAS_3D.find((p) => p.id === paleta)!.colores;
  const colores = { ...base };
  const nombres = [...d.matchAll(/\b(fondo\s+)?([a-z]+)\b/g)].filter((m) => COLORES_NOMBRE[m[2]!]);
  for (const m of nombres) {
    if (m[1]) colores.fondo = COLORES_NOMBRE[m[2]!]!;
    else if (colores.principal === base.principal) colores.principal = COLORES_NOMBRE[m[2]!]!;
    else colores.acento = COLORES_NOMBRE[m[2]!]!;
  }
  if (nombres.some((m) => m[1])) colores.fondo2 = null;
  return colores;
}

/**
 * Elige plantilla y ajustes por palabras clave (función pura). Es lo que se usa sin el modelo local y la
 * base que el modelo puede mejorar.
 */
export function adivinarEscena(descripcion: string): Sugerencia3d {
  const d = sinTildes(descripcion);
  const tiene = (...ps: string[]) => ps.some((p) => new RegExp(`\\b${p}`).test(d));
  const cifras = cifrasDe(descripcion.replace(/[«"“][^»"”]*[»"”]/g, " "));
  const objeto = objetoNombrado(d);
  const pantalla = tiene("pantalla", "mi app", "la app", "captura") || /\b(en|dentro de) (un|una|el|la|mi) (telefono|celular|movil|reloj|portatil|computadora|laptop)\b/.test(d);
  const pilas = tiene("billete", "fajo", "pilas", "monedas");
  const aparato: Pedido3d["aparato"] = tiene("reloj") ? "reloj" : tiene("portatil", "computadora", "laptop", "pagina web", "sitio") ? "portatil" : "telefono";
  const dicho = /(\d{1,3})\s*(%|por ?ciento)/.exec(d)?.[1];
  const plantilla = plantillaPorPalabras(tiene, { pantalla, pilas, cifras: cifras.datos.length, objeto });
  const colores = coloresPorPalabras(d, tiene);
  const estilo = tiene("metal", "cromad", "dorad", "platead", "oro") ? "metal" : tiene("mate", "suave") ? "mate" : "brillante";
  const movimiento = tiene("rebot", "cae", "salta") ? "rebota" : tiene("balance", "suave", "tranquil", "flota") ? "gira" : "entra";
  const estilo_fondo = tiene("atardecer", "retrowave", "synthwave", "ochent") ? "atardecer" : tiene("particula", "luces", "brillo", "estrella", "polvo") ? "particulas" : "burbujas";
  const dialogo = plantilla === "personaje" ? (/[«"“]([^»"”]+)[»"”]/.exec(descripcion)?.[1]?.trim() ?? textoCitado(descripcion)).slice(0, MAX_DIALOGO) : "";
  const texto = plantilla === "personaje" ? "" : textoCitado(descripcion);
  const nombre = plantilla === "objeto" && objeto ? `${OBJETOS_3D.find((o) => o.id === objeto)!.titulo} en 3D` : INFO_PLANTILLAS[plantilla].nombre;
  const material = ESTILOS_3D.find((x) => x.id === estilo)!.titulo.toLowerCase();
  const tipo_datos = tipoDeDatosPorPalabras(tiene, pilas, cifras.datos.length);
  return {
    plantilla, texto, estilo, movimiento, estilo_fondo, colores, origen: "palabras", objeto: objeto ?? "taza",
    tipo_datos, datos: plantilla === "datos" ? cifras.datos : [], unidad: plantilla === "datos" ? cifras.unidad : "",
    porcentaje: dicho ? Math.min(100, Number(dicho)) : 50,
    aparato, pila: tiene("moneda") ? "monedas" : "billetes",
    personaje: tiene("robot") ? "robot" : tiene("mapache") ? "mapache" : "bolita", dialogo,
    explicacion: `Entendí: «${nombre}»${texto ? ` que dice «${texto}»` : ""}, ${material}.`,
  };
}

export function promptEscena(descripcion: string): string {
  const plantillas = PLANTILLAS_3D.map((id) => `- ${id}: ${INFO_PLANTILLAS[id].para}`).join("\n");
  return [
    "Eres asistente de una app de video para gente sin conocimientos de 3D. Escribe en español neutro.",
    "La persona describió la escena 3D que quiere. Elige UNA plantilla y sus ajustes. No escribas código.",
    "Plantillas:",
    plantillas,
    "Devuelve SOLO un JSON con estas claves:",
    `{"plantilla": una de [${PLANTILLAS_3D.join(", ")}], "texto": texto en pantalla de hasta 40 letras (vacío si no corresponde),`,
    ` "estilo": una de [${ESTILOS_3D.map((e) => e.id).join(", ")}], "movimiento": una de [${MOVIMIENTOS_3D.map((e) => e.id).join(", ")}],`,
    ` "estilo_fondo": una de [${FONDOS_3D.map((e) => e.id).join(", ")}],`,
    ` "objeto": una de [${OBJETOS_3D.map((o) => o.id).join(", ")}] (sólo para objeto),`,
    ` "aparato": una de [${APARATOS_3D.map((e) => e.id).join(", ")}] (sólo para pantalla), "pila": una de [${PILAS_3D.map((e) => e.id).join(", ")}] (sólo para datos con pilas),`,
    ` "personaje": una de [${PERSONAJES_3D.map((e) => e.id).join(", ")}] y "dialogo": lo que dice en voz alta, hasta ${MAX_DIALOGO} letras (sólo para personaje),`,
    ' "colores": {"fondo": "#RRGGBB", "fondo2": "#RRGGBB" o null, "principal": "#RRGGBB", "acento": "#RRGGBB"},',
    ` "tipo_datos": una de [${TIPOS_DATOS_3D.map((e) => e.id).join(", ")}] (sólo para datos),`,
    ' "datos": [{"etiqueta": hasta 18 letras, "valor": número}] hasta 6 (sólo para datos, y sólo cifras que la persona escribió), "unidad": "%", "$", "kg" o vacío,',
    ' "explicacion": una frase corta que empiece con «Entendí:» y diga qué vas a hacer}',
    "Reglas: el texto sólo lo que la persona pidió que diga (no inventes precios ni datos); colores con buen contraste entre fondo y principal.",
    `Descripción: """${descripcion.slice(0, 600)}"""`,
  ].join("\n");
}

/** Toma la respuesta del modelo y la deja válida; lo que falte o no sirva sale de las palabras clave (función pura). */
export function normalizarSugerencia(crudo: string, base: Sugerencia3d): Sugerencia3d {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(crudo.slice(crudo.indexOf("{"), crudo.lastIndexOf("}") + 1)) as Record<string, unknown>;
  } catch {
    return base;
  }
  const de = <T extends string>(v: unknown, validos: readonly T[], porDefecto: T): T => (validos.includes(v as T) ? (v as T) : porDefecto);
  const hex = (v: unknown, porDefecto: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : porDefecto);
  const c = (j.colores ?? {}) as Record<string, unknown>;
  const texto = typeof j.texto === "string" ? j.texto.trim().slice(0, 80) : base.texto;
  // Las cifras sólo si son las que la persona escribió: el modelo no inventa datos.
  const escritas = new Set(base.datos.map((d) => d.valor));
  const datosIa = Array.isArray(j.datos)
    ? (j.datos as unknown[]).map((x) => Dato3d.safeParse({ etiqueta: String((x as { etiqueta?: unknown })?.etiqueta ?? "").slice(0, 18), valor: Number((x as { valor?: unknown })?.valor) })).flatMap((r) => (r.success ? [r.data] : [])).slice(0, MAX_DATOS_3D)
    : [];
  const datos = datosIa.length && datosIa.every((d) => escritas.has(d.valor)) ? datosIa : base.datos;
  return {
    tipo_datos: de(j.tipo_datos, TIPOS_DATOS_3D.map((e) => e.id), base.tipo_datos),
    datos,
    unidad: typeof j.unidad === "string" && j.unidad.length <= 12 && (base.unidad ? j.unidad === base.unidad : true) ? j.unidad.trim() : base.unidad,
    plantilla: de(j.plantilla, PLANTILLAS_3D, base.plantilla),
    // Lo que la persona puso entre comillas manda sobre lo que proponga el modelo.
    texto: base.texto || texto,
    estilo: de(j.estilo, ESTILOS_3D.map((e) => e.id), base.estilo),
    movimiento: de(j.movimiento, MOVIMIENTOS_3D.map((e) => e.id), base.movimiento),
    estilo_fondo: de(j.estilo_fondo, FONDOS_3D.map((e) => e.id), base.estilo_fondo),
    objeto: de(j.objeto, OBJETOS_3D.map((o) => o.id), base.objeto),
    // El porcentaje sólo sale de lo que la persona escribió.
    porcentaje: base.porcentaje,
    aparato: de(j.aparato, APARATOS_3D.map((e) => e.id), base.aparato),
    pila: de(j.pila, PILAS_3D.map((e) => e.id), base.pila),
    personaje: de(j.personaje, PERSONAJES_3D.map((e) => e.id), base.personaje),
    dialogo: base.dialogo || (j.plantilla === "personaje" && typeof j.dialogo === "string" ? j.dialogo.trim().slice(0, MAX_DIALOGO) : ""),
    colores: {
      fondo: hex(c.fondo, base.colores.fondo),
      fondo2: c.fondo2 === null ? null : hex(c.fondo2, base.colores.fondo2 ?? base.colores.fondo),
      principal: hex(c.principal, base.colores.principal),
      acento: hex(c.acento, base.colores.acento),
    },
    explicacion: typeof j.explicacion === "string" && j.explicacion.trim() ? j.explicacion.trim().slice(0, 200) : base.explicacion,
    origen: "ia",
  };
}

/**
 * «Descríbelo y lo armo»: el modelo local (llama.cpp) si está y la tarjeta está libre; si no, las palabras
 * clave. Nunca bloquea: si el modelo no responde, sigue con lo que ya entendió.
 */
export async function interpretarDescripcion(descripcion: string, log: Registro = () => {}): Promise<Sugerencia3d> {
  const base = adivinarEscena(descripcion);
  const nube = await nemotronOpcional(promptEscena(descripcion), "rapido", log, { json: true });
  if (nube) return normalizarSugerencia(nube, base);
  if (!llamaDisponible()) return base;
  const candado = await tomarGpu("escena 3D: entender la descripción", { esperar: false }).catch(() => null);
  if (!candado) return base;
  try {
    const r = await preguntarLlama(promptEscena(descripcion), {
      timeout: 120_000, log, modelo: await ggufElegido("escenas"),
      erroresJson: erroresDeFormato(z.object({ plantilla: z.enum(PLANTILLAS_3D) }), true),
    });
    return r ? normalizarSugerencia(r, base) : base;
  } catch (e) {
    log(`El modelo local no respondió (${e instanceof Error ? e.message : String(e)}); uso las palabras clave.`);
    return base;
  } finally {
    candado.liberar();
  }
}
