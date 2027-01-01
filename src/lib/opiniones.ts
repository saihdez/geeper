/**
 * «Cuéntanos»: lo que la persona le dice a Geeper (algo no funcionó, una idea, una duda) y la cola local
 * donde espera hasta enviarse (docs/OPINIONES.md).
 *
 * - `Opinion` es lo único que sale de la PC. El esquema es estricto: un campo de más se rechaza.
 * - `limpiar()` quita de un texto lo que identifica a la persona o a su contenido (carpetas, archivos,
 *   correos, teléfonos, enlaces con parámetros, claves). Se aplica siempre al texto y al error del trabajo.
 * - La cola es un JSON en la carpeta de datos (`opiniones.json`), sin tabla en la base.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "./archivos";
import { ESCRITORIO, esWsl, SISTEMA } from "./plataforma";
import { dirDatos, RAIZ_REPO } from "./rutas";

export const MAX_TEXTO = 4000;
export const MAX_CONTACTO = 200;
export const MAX_ERROR = 600;
export const MAX_MENSAJES = 200;
/** Lo que cabe del archivo adjunto, ya limpio (el issue de GitHub acepta 65.536 caracteres en total). */
export const MAX_ADJUNTO = 20_000;

/**
 * Archivos de texto que se pueden adjuntar: un plan, una lista de pasos, un registro. Se leen en el
 * navegador y viajan como texto limpio; el nombre del archivo nunca sale, sólo su tipo.
 */
export const FORMATOS_ADJUNTO = ["md", "txt", "json", "csv", "yaml", "toml", "xml", "html", "log"] as const;

export const TIPOS_OPINION = ["error", "idea", "duda", "gusto", "voto", "uso"] as const;

const TrabajoFallido = z.strictObject({
  tipo: z.string().max(80),
  motor: z.string().max(80),
  etapa: z.string().max(200),
  error: z.string().max(MAX_ERROR),
});

const Contexto = z.strictObject({
  version: z.string().min(1).max(40),
  plataforma: z.enum(["windows", "mac", "linux", "wsl"]),
  modo: z.enum(["escritorio", "web", "dev"]),
  /** Patrón de la pantalla («/proyectos/[id]»), nunca la dirección real. */
  pantalla: z.string().max(200).optional(),
  /** Modelo y memoria de la tarjeta: «RTX 5080 16 GB». */
  tarjeta: z.string().max(80).optional(),
  trabajo: TrabajoFallido.optional(),
  valoracion: z.enum(["bien", "mal"]).optional(),
  uso: z.record(z.string().max(80), z.strictObject({ hechos: z.number().int().min(0), fallidos: z.number().int().min(0), etapa: z.string().max(200).optional() })).optional(),
});
export type ContextoOpinion = z.infer<typeof Contexto>;

export const Opinion = z
  .strictObject({
    v: z.literal(1),
    tipo: z.enum(TIPOS_OPINION),
    texto: z.string().max(MAX_TEXTO),
    /** Sólo si la persona lo escribe. Nunca se publica. */
    contacto: z.string().max(MAX_CONTACTO).optional(),
    /** Identificador al azar creado en esta PC: no dice quién es la persona. */
    instalacion: z.uuid(),
    /** En un «voto»: el número de la idea pública. */
    ref: z.number().int().positive().optional(),
    /** Un archivo de texto que la persona sumó (un plan, una especificación, un registro), ya limpio. */
    adjunto: z.strictObject({ formato: z.enum(FORMATOS_ADJUNTO), texto: z.string().min(1).max(MAX_ADJUNTO) }).optional(),
    contexto: Contexto,
  })
  .superRefine((o, ctx) => {
    if ((o.tipo === "voto" || o.tipo === "uso") && o.texto !== "") ctx.addIssue({ code: "custom", path: ["texto"], message: "va vacío en un voto y en los conteos" });
    if (o.tipo === "voto" && o.ref === undefined) ctx.addIssue({ code: "custom", path: ["ref"], message: "un voto dice a qué idea va" });
    if (o.tipo !== "voto" && o.ref !== undefined) ctx.addIssue({ code: "custom", path: ["ref"], message: "sólo va en un voto" });
    if (o.adjunto && o.tipo !== "error" && o.tipo !== "idea" && o.tipo !== "duda") ctx.addIssue({ code: "custom", path: ["adjunto"], message: "sólo va con un fallo, una idea o una duda" });
    if (o.tipo === "uso" && !o.contexto.uso) ctx.addIssue({ code: "custom", path: ["contexto", "uso"], message: "faltan los conteos" });
    if (o.tipo !== "uso" && o.contexto.uso) ctx.addIssue({ code: "custom", path: ["contexto", "uso"], message: "sólo va en los conteos" });
  });
export type Opinion = z.infer<typeof Opinion>;

// ── Limpieza ────────────────────────────────────────────────────────────────────────────────────

export const TAPADO = "‹…›";

/** Enlaces con parámetros o con usuario dentro: pueden llevar claves o datos de la persona. */
const ENLACE_SENSIBLE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'«»<>]*[?@][^\s"'«»<>]*/gi;
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/**
 * Carpetas y archivos con su ruta: «C:\Users\ana\…», «\\servidor\…», «/home/ana/…», «/mnt/c/…», «~/…».
 * Una carpeta puede llevar espacios («Mis Videos»); el último tramo se corta en el primer espacio y lo
 * que quede («video.mp4») lo tapan las reglas de abajo.
 */
const TRAMO = String.raw`[^\s"'«»<>|*?\\/:;,()]+(?: [^\s"'«»<>|*?\\/:;,()]+)*`;
const RUTA_WINDOWS = new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:[A-Za-z]:[\\/]|\\\\)(?:${TRAMO}[\\/])*[^\s"'«»<>|*?\\/:;,()]*`, "gu");
const RUTA_UNIX = new RegExp(String.raw`(?<![\p{L}\p{N}_:/.~‹›])~?/(?:${TRAMO}/)+[^\s"'«»<>|*?\\/:;,()]*`, "gu");
const RUTA_CASA = /(?<![\p{L}\p{N}_/.])~\/[^\s"'«»<>:;,()]*/gu;
/** Una carpeta relativa que termina en un archivo: «mi-video/renders/final.mp4». */
const RUTA_RELATIVA = /(?<![\p{L}\p{N}_:/.‹›[])[\p{L}\p{N}_.-]*[\p{L}\p{N}_-](?:[\\/][\p{L}\p{N}_ .[\]-]+)+\.[\p{L}\p{N}]{1,11}(?![\p{L}\p{N}_/])/gu;
/** Archivos de la persona nombrados sin carpeta (videos, fotos, audios, documentos). */
const ARCHIVO_PROPIO = /(?<![\w/\\‹›])[^\s"'«»<>/\\:;,()]+\.(?:mp4|mov|mkv|webm|avi|m4v|m4a|wav|mp3|flac|ogg|aac|png|jpe?g|webp|gif|heic|svg|psd|ai|pdf|srt|vtt|ass|txt|docx?|xlsx?|pptx?|csv|blend|glb|gltf|fbx|obj|zip|rar|7z|iso)(?![\w])/gi;
/** Claves con prefijo conocido, aunque sean cortas. */
const CLAVE_CONOCIDA = /\b(?:gh[pousr]_|github_pat_|sk-|xox[abp]-|AIza|AKIA|ya29\.)[A-Za-z0-9_\-.]{8,}/g;
/** Cadenas largas sin espacios (hex o base64). Se tapan sólo las que parecen una clave (ver `pareceClave`). */
const CADENA_LARGA = /(?<![A-Za-z0-9+/_-])[A-Za-z0-9+/_-]{24,}={0,2}(?![A-Za-z0-9+/_=-])/g;
const TELEFONO = /(?<![\w.‹›])\+?\(?\d[\d\s().-]{6,24}\d(?![\w])/g;
/** Direcciones IP de la casa o la oficina (10.x, 172.16–31.x, 192.168.x, 100.64–127.x de Tailscale). */
const IP_PRIVADA = /(?<![\d.])(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d{1,3}\.\d{1,3}(?![\d.])/g;

/**
 * Rutas del código de Geeper («src/lib/cola.ts», «docs/OPINIONES.md»): son públicas y un plan sin ellas no
 * sirve. Pasan sólo si empiezan en una carpeta del repo, no tienen espacios (las carpetas personales suelen
 * tenerlos), terminan en un archivo de código y, en docs/, en uno de sus nombres en mayúsculas.
 */
const CARPETAS_CODIGO = new Set(["src", "scripts", "py", "tests", "prisma", "escritorio", "buzon", "worker", "public", "packages", ".claude", ".github", "docs"]);
const EXT_CODIGO = /\.(?:tsx?|mts|cts|jsx?|mjs|cjs|py|json|md|css|prisma|sh|ya?ml|toml|html|sql)$/i;
export function esRutaDeCodigo(ruta: string): boolean {
  const partes = ruta.split("/");
  if (partes.length < 2 || !CARPETAS_CODIGO.has(partes[0]!) || !EXT_CODIGO.test(ruta)) return false;
  if (!partes.every((p) => /^[A-Za-z0-9_.@()[\]-]+$/.test(p) && p !== "..")) return false;
  return partes[0] !== "docs" || /^[A-Z0-9_-]+\.md$/.test(partes.at(-1)!);
}

/**
 * Una ruta relativa puede juntar varias separadas por espacios («src/a.ts y src/b.ts»). Si alguna es del
 * código, se miran por separado: pasan las del código y se tapa todo trozo que parezca carpeta o archivo.
 * Si ninguna lo es, se tapa entera, como siempre (una carpeta personal con espacios no deja ver su nombre).
 */
function conRutasDeCodigo(m: string): string {
  const trozos = m.split(/(\s+)/);
  if (!trozos.some(esRutaDeCodigo)) return TAPADO;
  return trozos.map((t) => (esRutaDeCodigo(t) || /^\s*$/.test(t) || !/[\\/]|\.[\p{L}\p{N}]{1,11}$/u.test(t) ? t : TAPADO)).join("");
}

/** Hex de 24 o más, o una mezcla de letras y números sin palabras separadas por guiones. */
function pareceClave(s: string): boolean {
  if (/^[0-9a-f]+$/i.test(s)) return true;
  return /\d/.test(s) && /[A-Za-z]/.test(s);
}

/** Entre 9 y 19 cifras (teléfonos y tarjetas) y sin forma de fecha u hora («2026-12-14 10»). */
function pareceTelefono(s: string): boolean {
  const cifras = s.replace(/\D/g, "").length;
  if (cifras < 9 || cifras > 19) return false;
  return !/^\(?\d{4}-\d{1,2}-\d{1,2}/.test(s) && !/^\d{1,2}[-.]\d{1,2}[-.]\d{4}/.test(s);
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Quita de un texto lo que identifica a la persona o a su contenido y lo cambia por «‹…›». Pura: lo mismo
 * entra, lo mismo sale. `ocultar` son palabras de esta PC que tampoco deben salir (el nombre de usuario).
 */
export function limpiar(texto: string, ocultar: readonly string[] = []): string {
  let t = texto
    .replace(ENLACE_SENSIBLE, TAPADO)
    .replace(CORREO, TAPADO)
    .replace(RUTA_WINDOWS, TAPADO)
    .replace(RUTA_UNIX, TAPADO)
    .replace(RUTA_CASA, TAPADO)
    .replace(RUTA_RELATIVA, conRutasDeCodigo)
    .replace(ARCHIVO_PROPIO, TAPADO)
    .replace(CLAVE_CONOCIDA, TAPADO)
    .replace(CADENA_LARGA, (m) => (pareceClave(m) ? TAPADO : m))
    .replace(IP_PRIVADA, TAPADO)
    .replace(TELEFONO, (m) => (pareceTelefono(m) ? TAPADO : m));
  for (const palabra of ocultar) {
    if (palabra.trim().length < 3) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapar(palabra.trim())}(?![\\p{L}\\p{N}])`, "giu"), TAPADO);
  }
  // Varias seguidas («‹…›\‹…›») dicen lo mismo que una.
  return t.replace(/‹…›(?:[\\/\s]*‹…›)+/g, TAPADO);
}

/** Palabras de esta PC que no deben salir en un mensaje: el usuario, el nombre del equipo y la carpeta personal. */
export function palabrasDeEstaPc(): string[] {
  try {
    return [...new Set([os.userInfo().username, os.hostname().split(".")[0] ?? "", path.basename(os.homedir())])].filter(Boolean);
  } catch {
    return [];
  }
}

/** Limpia y recorta a `max` (el corte se marca con «…»). */
export function limpiarYCortar(texto: string, max: number, ocultar: readonly string[] = palabrasDeEstaPc()): string {
  // Se recorta antes de limpiar: un texto enorme haría lentas las reglas de rutas.
  const t = limpiar(texto.slice(0, max * 2), ocultar).trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * Partes fijas de las direcciones de Geeper. Lo demás (el id de un video, el nombre de una invitación)
 * se cambia por «[id]». tests/opiniones.test.ts comprueba que estén todas las carpetas de src/app.
 */
export const PARTES_FIJAS = new Set([
  "a-mano", "angulos", "anuncios", "archify", "audio", "avatares", "biblioteca", "calendario", "clips", "configuracion", "consola", "craft", "cuentas", "diagnostico", "disenar", "editar", "escenas-3d", "filmcraft", "fondo", "fotos-de-video", "foto", "foto-a-3d", "grabar", "imagen", "lugar-3d", "modelos-3d", "ayuda", "invitaciones", "juegos", "marketing", "media", "musica",
  "elementos", "foto-a-video", "negocios", "nueva", "nuevo", "one-shot", "opiniones", "pc", "plantillas", "portada", "programa-chat", "programas", "proyectos", "que-funciona", "reporte", "resultados", "semana", "shady", "sistema", "tablero", "tele", "textos", "trabajos", "tv", "varias-fotos", "video", "video-modelo", "videos", "web",
  "webs", "workflows",
]);

/** De «/proyectos/abc123» a «/proyectos/[id]»: dice en qué pantalla estaba, no en qué video. */
export function patronDeRuta(ruta: string): string {
  const camino = (ruta.split(/[?#]/)[0] ?? "").slice(0, 400);
  const partes = camino.split("/").filter(Boolean).slice(0, 8);
  return `/${partes.map((p) => (PARTES_FIJAS.has(p) ? p : "[id]")).join("/")}`;
}

// ── Cola local ──────────────────────────────────────────────────────────────────────────────────

export const ESTADOS_MENSAJE = ["pendiente", "recibida", "en-lista", "hecha", "descartada"] as const;
export type EstadoMensaje = (typeof ESTADOS_MENSAJE)[number];
const CERRADOS: readonly EstadoMensaje[] = ["hecha", "descartada"];
export const estaCerrado = (e: EstadoMensaje) => CERRADOS.includes(e);

const Mensaje = z.object({
  clave: z.string(),
  creado: z.string(),
  opinion: Opinion,
  /** Lo da el buzón al recibirlo: «<número>.<firma>». */
  id: z.string().optional(),
  estado: z.enum(ESTADOS_MENSAJE),
  /** Número de la idea pública a la que se sumó. */
  publico: z.number().int().optional(),
  version: z.string().optional(),
  motivo: z.string().optional(),
  /** Ya se mostró «Lo que pediste ya está». */
  avisado: z.boolean().optional(),
});
export type Mensaje = z.infer<typeof Mensaje>;

const Ajustes = z.object({
  preguntarAlTerminar: z.boolean().default(true),
  conteos: z.boolean().default(false),
  videosDesdePregunta: z.number().int().min(0).default(0),
});

const Cola = z.object({
  instalacion: z.uuid(),
  ajustes: Ajustes.default({ preguntarAlTerminar: true, conteos: false, videosDesdePregunta: 0 }),
  mensajes: z.array(Mensaje).default([]),
  /** Ideas públicas que esta instalación ya apoyó. */
  votos: z.array(z.number().int()).default([]),
  /** Última vez que se preguntó el estado al buzón. */
  revisado: z.string().optional(),
  /** Último intento de enviar lo pendiente. */
  reintentado: z.string().optional(),
  /** El último video terminado que se contó para «¿Quedó como querías?». */
  ultimoVideo: z.string().optional(),
});
export type Cola = z.infer<typeof Cola>;

export const rutaCola = () => path.join(dirDatos(), "opiniones.json");

export function colaNueva(): Cola {
  return { instalacion: randomUUID(), ajustes: { preguntarAlTerminar: true, conteos: false, videosDesdePregunta: 0 }, mensajes: [], votos: [] };
}

/** Tope de 200: se quitan primero los más viejos ya cerrados; si aun así sobran, los más viejos. */
export function recortar(mensajes: Mensaje[], max = MAX_MENSAJES): Mensaje[] {
  let sobran = mensajes.length - max;
  if (sobran <= 0) return mensajes;
  const quitar = new Set<Mensaje>();
  for (const m of mensajes) {
    if (sobran === 0) break;
    if (estaCerrado(m.estado)) {
      quitar.add(m);
      sobran--;
    }
  }
  for (const m of mensajes) {
    if (sobran === 0) break;
    if (!quitar.has(m)) {
      quitar.add(m);
      sobran--;
    }
  }
  return mensajes.filter((m) => !quitar.has(m));
}

/** Lee la cola. Si no existe, una nueva (sin escribirla). Si está dañada, se aparta y se empieza otra. */
export async function leerCola(archivo = rutaCola()): Promise<Cola> {
  let crudo: string;
  try {
    crudo = await fs.readFile(archivo, "utf8");
  } catch {
    return colaNueva();
  }
  try {
    return Cola.parse(JSON.parse(crudo));
  } catch {
    await fs.rename(archivo, `${archivo}.roto`).catch(() => undefined);
    return colaNueva();
  }
}

const g = globalThis as unknown as { __colaOpiniones?: Promise<unknown> };

/**
 * Lee la cola, deja que `fn` la cambie y la guarda. Los cambios van de a uno (el servidor atiende varios
 * pedidos a la vez): así dos envíos no se pisan ni se manda dos veces el mismo mensaje.
 */
export function cambiarCola<T>(fn: (cola: Cola) => T | Promise<T>, archivo = rutaCola()): Promise<T> {
  const turno = (g.__colaOpiniones ?? Promise.resolve()).catch(() => undefined).then(async () => {
    const cola = await leerCola(archivo);
    const resultado = await fn(cola);
    cola.mensajes = recortar(cola.mensajes);
    await escribirAtomico(archivo, `${JSON.stringify(cola, null, 2)}\n`);
    return resultado;
  });
  g.__colaOpiniones = turno;
  return turno;
}

/** Suma un mensaje a la cola (sin enviarlo). */
export function agregarMensaje(cola: Cola, opinion: Opinion, ahora = new Date()): Mensaje {
  const m: Mensaje = { clave: randomUUID(), creado: ahora.toISOString(), opinion, estado: "pendiente" };
  cola.mensajes.push(m);
  return m;
}

// ── Contexto ────────────────────────────────────────────────────────────────────────────────────

/** «NVIDIA GeForce RTX 5080, 16303» (nombre y MiB de nvidia-smi) → «RTX 5080 16 GB». */
export function nombreTarjeta(linea: string): string | undefined {
  const [nombre, mib] = linea.split("\n")[0]!.split(",").map((s) => s.trim());
  if (!nombre) return undefined;
  const corto = nombre.replace(/^NVIDIA\s+/i, "").replace(/^GeForce\s+/i, "").slice(0, 60);
  const gb = Math.round(Number(mib) / 1024);
  return Number.isFinite(gb) && gb > 0 ? `${corto} ${gb} GB` : corto;
}

/** La versión de Geeper: la del paquete; en desarrollo, con los 7 primeros caracteres del commit. */
export async function versionDeGeeper(raiz = RAIZ_REPO, escritorio = ESCRITORIO): Promise<string> {
  let version = "0.0.0";
  try {
    const paquete = JSON.parse(await fs.readFile(path.join(raiz, "package.json"), "utf8")) as { version?: unknown };
    if (typeof paquete.version === "string" && paquete.version) version = paquete.version;
  } catch {
    // Sin package.json a mano: queda 0.0.0.
  }
  if (escritorio) return version.slice(0, 40);
  try {
    const cabeza = (await fs.readFile(path.join(raiz, ".git", "HEAD"), "utf8")).trim();
    const ref = /^ref: (.+)$/.exec(cabeza)?.[1];
    const commit = ref ? (await fs.readFile(path.join(raiz, ".git", ref), "utf8")).trim() : cabeza;
    if (/^[0-9a-f]{7,40}$/.test(commit)) version = `${version}+${commit.slice(0, 7)}`;
  } catch {
    // Sin git (o la rama está empaquetada en packed-refs): sólo el número.
  }
  return version.slice(0, 40);
}

export interface FuentesContexto {
  /** El pedido llegó por la web (geeper.vercel.app), no por la ventana de la PC. */
  web?: boolean;
  /** Para las pruebas: la línea de nvidia-smi («nombre, MiB»), o null si no hay tarjeta. */
  tarjeta?: () => Promise<string | null>;
  version?: () => Promise<string>;
}

/** Lo que acompaña a todo mensaje: versión, sistema, cómo corre Geeper y la tarjeta. Nada de la persona. */
export async function contextoBase(f: FuentesContexto = {}): Promise<ContextoOpinion> {
  const [version, linea] = await Promise.all([(f.version ?? versionDeGeeper)(), (f.tarjeta ?? (async () => null))().catch(() => null)]);
  const tarjeta = linea ? nombreTarjeta(linea) : undefined;
  return {
    version,
    plataforma: esWsl() ? "wsl" : SISTEMA,
    modo: f.web ? "web" : ESCRITORIO ? "escritorio" : "dev",
    ...(tarjeta ? { tarjeta } : {}),
  };
}
