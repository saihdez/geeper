/**
 * El relevo de «Cuéntanos». Recibe un mensaje de Geeper, lo valida y lo deja como issue en un repo
 * PRIVADO de GitHub (el buzón); y le dice a la app en qué estado va cada mensaje suyo.
 *
 *   POST /api/opinion          → { id }                     id = "<número>.<firma>"
 *   GET  /api/estado?ids=a,b   → [{ id, estado, publico, version, motivo }]
 *
 * Reglas:
 * - No depende de Vercel ni de ningún paquete: `fetch`, el entorno y el reloj llegan por `deps`.
 * - Nunca devuelve texto de un issue ni registra el cuerpo de un pedido.
 * - Sin CORS: lo llama el motor de Geeper desde la PC, no un navegador.
 * - Los límites por instalación y por IP viven en memoria: son «lo mejor posible», porque cada copia
 *   de la función tiene la suya. El tope global sí se le pregunta a GitHub.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { validar, type OpinionRecibida } from "./validar.js";

export interface Memoria {
  /** Pedidos recientes por clave (instalación o IP, las dos como huella): sus horas. */
  usos: Map<string, number[]>;
  /** Última respuesta del tope global. */
  tope: { cuando: number; lleno: boolean } | null;
}
export const memoriaNueva = (): Memoria => ({ usos: new Map(), tope: null });
const MEMORIA = memoriaNueva();

export interface Deps {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  ahora: () => number;
  /** Para las pruebas; por defecto, la de este proceso. */
  memoria?: Memoria;
}

/** Alcanza para el mensaje y un archivo adjunto de 20.000 caracteres aunque todos sean de 4 bytes en UTF-8. */
export const MAX_CUERPO = 128 * 1024;
export const MAX_POR_DIA = 10;
export const MAX_ESTADOS_POR_DIA = 60;
export const TOPE_GLOBAL = 300;
export const MAX_IDS = 20;
const UN_DIA = 24 * 60 * 60 * 1000;
const TOPE_VALE_MS = 60_000;
const MAX_CLAVES = 20_000;

const CABECERAS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const responder = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(cuerpo), { status, headers: { ...CABECERAS, ...extra } });
const fallo = (status: number, error: string, extra?: Record<string, string>) => responder({ error }, status, extra);

interface Config {
  token: string;
  repo: string;
  secreto: string;
}

function configuracion(env: Deps["env"]): Config | null {
  const token = env.BUZON_GITHUB_TOKEN?.trim();
  const repo = env.BUZON_REPO?.trim();
  const secreto = env.BUZON_SECRETO?.trim();
  if (!token || !repo || !secreto || secreto.length < 32) return null;
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo)) return null;
  return { token, repo, secreto };
}

// ── Firma del id ────────────────────────────────────────────────────────────────────────────────

const firma = (secreto: string, numero: number) => createHmac("sha256", secreto).update(`opinion:${numero}`).digest("base64url");

export const idDe = (secreto: string, numero: number) => `${numero}.${firma(secreto, numero)}`;

/** El número del issue si la firma es la nuestra; si no, null. Compara en tiempo constante. */
export function numeroDe(secreto: string, id: string): number | null {
  const m = /^([1-9]\d{0,8})\.([A-Za-z0-9_-]{43})$/.exec(id);
  if (!m) return null;
  const numero = Number(m[1]);
  const esperada = Buffer.from(firma(secreto, numero));
  const recibida = Buffer.from(m[2]!);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  return numero;
}

// ── Límites en memoria ──────────────────────────────────────────────────────────────────────────

const huella = (secreto: string, que: string, valor: string) => createHash("sha256").update(`${secreto}\n${que}\n${valor}`).digest("base64url").slice(0, 22);

/** ¿Esta clave ya llegó a su tope de hoy? (No lo cuenta: eso lo hace `anotar`.) */
function alTope(mem: Memoria, clave: string, max: number, ahora: number): boolean {
  const recientes = (mem.usos.get(clave) ?? []).filter((t) => ahora - t < UN_DIA);
  if (recientes.length) mem.usos.set(clave, recientes);
  else mem.usos.delete(clave);
  return recientes.length >= max;
}

function anotar(mem: Memoria, clave: string, ahora: number) {
  // Si alguien manda desde miles de direcciones, la memoria no crece sin fin: se empieza de nuevo.
  if (mem.usos.size >= MAX_CLAVES) mem.usos.clear();
  mem.usos.set(clave, [...(mem.usos.get(clave) ?? []), ahora]);
}

/** La dirección de quien llama, sólo para contar pedidos (se guarda como huella, en memoria). */
function ipDe(req: Request): string {
  // Vercel pone x-real-ip y reescribe x-forwarded-for: lo que mande el cliente no cuenta.
  return (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim().slice(0, 64) || "sin-ip";
}

// ── GitHub ──────────────────────────────────────────────────────────────────────────────────────

class GitHubFallo extends Error {
  constructor(readonly status: number) {
    super(`GitHub respondió ${status}`);
  }
}

async function github(deps: Deps, cfg: Config, ruta: string, init: { method?: string; cuerpo?: unknown } = {}): Promise<unknown> {
  const r = await deps.fetch(`https://api.github.com/repos/${cfg.repo}${ruta}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${cfg.token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "geeper-buzon",
      ...(init.cuerpo === undefined ? {} : { "content-type": "application/json" }),
    },
    body: init.cuerpo === undefined ? undefined : JSON.stringify(init.cuerpo),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new GitHubFallo(r.status);
  return r.json();
}

/**
 * ¿El buzón ya recibió 300 issues en 24 h? Una sola consulta: el issue número 300 contando desde el
 * más nuevo; si existe y tiene menos de un día, está lleno. La respuesta vale 60 s.
 */
async function buzonLleno(deps: Deps, cfg: Config, mem: Memoria): Promise<boolean> {
  const ahora = deps.ahora();
  if (mem.tope && ahora - mem.tope.cuando < TOPE_VALE_MS) return mem.tope.lleno;
  const lista = (await github(deps, cfg, `/issues?state=all&sort=created&direction=desc&per_page=1&page=${TOPE_GLOBAL}`)) as { created_at?: string }[];
  const creado = Array.isArray(lista) && lista[0]?.created_at ? Date.parse(lista[0].created_at) : NaN;
  const lleno = Number.isFinite(creado) && ahora - creado < UN_DIA;
  mem.tope = { cuando: ahora, lleno };
  return lleno;
}

// ── El issue ────────────────────────────────────────────────────────────────────────────────────

export const MARCA_INSTALACION = "<!-- geeper:instalacion=";

/** Lo que escribió la persona no puede cerrar un comentario ni fingir una marca del triaje. */
const sinMarcas = (t: string) => t.replace(/<!--/g, "<\u200b!--").replace(/-->/g, "--\u200b>");
/** «@alguien» avisaría a esa cuenta de GitHub; un correo (ana@ejemplo.com) se deja como está. */
const sinMenciones = (t: string) => t.replace(/(^|[^\w.+-])@(?=[\w-])/g, "$1@\u200b");

/**
 * Texto del público dentro del issue: sin marcas, sin imágenes remotas (avisarían a otro sitio cuando
 * alguien lo abre), sin menciones ni referencias a otros issues, y citado para que no parezca del triaje.
 */
export function citado(t: string): string {
  const limpio = sinMenciones(sinMarcas(t))
    .replace(/!\[/g, "!\u200b[")
    .replace(/<img\b/gi, "<\u200bimg")
    .replace(/(^|[^\w&])#(?=\d)/g, "$1#\u200b");
  return limpio.split("\n").map((l) => `> ${l}`).join("\n");
}

export function tituloDe(o: OpinionRecibida): string {
  const resumen =
    o.tipo === "voto" ? `#${o.ref}` : o.tipo === "uso" ? "conteos" : o.texto.replace(/\s+/g, " ").trim().slice(0, 70) || (o.contexto.valoracion === "bien" ? "quedó bien" : o.contexto.valoracion === "mal" ? "no quedó bien" : "(sin texto)");
  return `[${o.tipo}] ${sinMenciones(sinMarcas(resumen))}`;
}

/**
 * Cuerpo del issue: el texto, el contacto (si lo dio), el contexto en un bloque JSON y la huella de la
 * instalación. Todo lo que el triaje agregue después va debajo de esa última línea.
 */
/** Título del bloque del archivo adjunto; el triaje lo busca para leerlo aparte del mensaje. */
export const MARCA_ADJUNTO = "Archivo adjunto: .";

export function cuerpoDe(o: OpinionRecibida): string {
  const datos = { tipo: o.tipo, ...(o.ref === undefined ? {} : { ref: o.ref }), contexto: o.contexto };
  const partes = [
    o.texto ? citado(o.texto) : "_(sin texto)_",
    ...(o.contacto ? [`**Contacto (no publicar):** ${citado(o.contacto).slice(2)}`] : []),
    `\`\`\`json\n${JSON.stringify(datos, null, 2).replace(/```/g, "`\u200b``")}\n\`\`\``,
    ...(o.adjunto ? [`<details><summary>${MARCA_ADJUNTO}${o.adjunto.formato} (${o.adjunto.texto.length} caracteres)</summary>\n\n${citado(o.adjunto.texto)}\n\n</details>`] : []),
    `${MARCA_INSTALACION}${createHash("sha256").update(o.instalacion.toLowerCase()).digest("hex")} -->`,
  ];
  return partes.join("\n\n");
}

export const ESTADOS = ["recibida", "en-lista", "hecha", "descartada"] as const;
export type Estado = (typeof ESTADOS)[number];

export interface EstadoDeMensaje {
  id: string;
  estado: Estado;
  publico: number | null;
  version: string | null;
  motivo: string | null;
}

interface IssueGh {
  body?: string | null;
  labels?: (string | { name?: string })[];
  pull_request?: unknown;
}

/**
 * El estado sale de las etiquetas (`estado:*`, `version:x.y.z`) y de las marcas que pone el triaje
 * DESPUÉS de la huella de la instalación (`<!-- geeper:publico=N -->`, `<!-- geeper:motivo=… -->`).
 * Lo que está antes es de la persona y no se mira.
 */
export function estadoDe(id: string, issue: IssueGh): EstadoDeMensaje {
  const etiquetas = (issue.labels ?? []).map((l) => (typeof l === "string" ? l : (l.name ?? "")));
  const con = (prefijo: string) => etiquetas.find((e) => e.startsWith(prefijo))?.slice(prefijo.length) ?? null;
  const dicho = con("estado:");
  const estado = (ESTADOS as readonly string[]).includes(dicho ?? "") ? (dicho as Estado) : "recibida";
  const version = con("version:");
  const cuerpo = issue.body ?? "";
  const desde = cuerpo.lastIndexOf(MARCA_INSTALACION);
  const cola = desde < 0 ? "" : cuerpo.slice(desde);
  const publico = /<!-- geeper:publico=(\d{1,9}) -->/.exec(cola)?.[1];
  const motivo = /<!-- geeper:motivo=([^\n<>]{1,200}?) -->/.exec(cola)?.[1]?.trim();
  return {
    id,
    estado,
    publico: publico ? Number(publico) : null,
    version: version && /^\d+\.\d+\.\d+$/.test(version) ? version : null,
    motivo: motivo || null,
  };
}

// ── Rutas ───────────────────────────────────────────────────────────────────────────────────────

/** Lee el cuerpo sin pasar del tope, aunque no venga `content-length`. */
async function leerCuerpo(req: Request): Promise<string | null> {
  const declarado = Number(req.headers.get("content-length") ?? "0");
  if (declarado > MAX_CUERPO) return null;
  if (!req.body) return "";
  const lector = req.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_CUERPO) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos).toString("utf8");
}

async function recibir(req: Request, deps: Deps, cfg: Config, mem: Memoria): Promise<Response> {
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return fallo(415, "sólo JSON");
  const crudo = await leerCuerpo(req);
  if (crudo === null) return fallo(413, "mensaje demasiado grande");
  let dato: unknown;
  try {
    dato = JSON.parse(crudo);
  } catch {
    return fallo(400, "no es JSON");
  }
  const v = validar(dato);
  if (!v.ok) return fallo(400, v.motivo);

  const ahora = deps.ahora();
  const claves = [huella(cfg.secreto, "instalacion", v.opinion.instalacion.toLowerCase()), huella(cfg.secreto, "ip", ipDe(req))];
  if (claves.some((c) => alTope(mem, c, MAX_POR_DIA, ahora))) return fallo(429, "demasiados mensajes por hoy", { "retry-after": "86400" });
  // Se anota antes de esperar a GitHub: varios pedidos a la vez no pasan todos el mismo chequeo.
  for (const c of claves) anotar(mem, c, ahora);
  if (await buzonLleno(deps, cfg, mem)) return fallo(429, "el buzón está lleno por hoy", { "retry-after": "3600" });

  const creado = (await github(deps, cfg, "/issues", {
    method: "POST",
    cuerpo: { title: tituloDe(v.opinion), body: cuerpoDe(v.opinion), labels: ["nuevo", `tipo:${v.opinion.tipo}`, "estado:recibida"] },
  })) as { number?: unknown };
  if (typeof creado.number !== "number" || !Number.isSafeInteger(creado.number) || creado.number < 1) throw new GitHubFallo(502);
  return responder({ id: idDe(cfg.secreto, creado.number) }, 201);
}

async function estados(req: Request, deps: Deps, cfg: Config, mem: Memoria): Promise<Response> {
  const pedido = new URL(req.url).searchParams.get("ids") ?? "";
  const ids = pedido.split(",").filter(Boolean);
  if (!ids.length || ids.length > MAX_IDS || pedido.length > MAX_IDS * 64) return fallo(400, `entre 1 y ${MAX_IDS} ids`);
  const ahora = deps.ahora();
  const quien = huella(cfg.secreto, "ip-estado", ipDe(req));
  if (alTope(mem, quien, MAX_ESTADOS_POR_DIA, ahora)) return fallo(429, "demasiadas consultas por hoy", { "retry-after": "86400" });
  anotar(mem, quien, ahora);

  // Un id con la firma cambiada no llega a GitHub ni aparece en la respuesta.
  const validos = [...new Set(ids)].flatMap((id) => {
    const numero = numeroDe(cfg.secreto, id);
    return numero === null ? [] : [{ id, numero }];
  });
  const lista: EstadoDeMensaje[] = [];
  for (const { id, numero } of validos) {
    try {
      const issue = (await github(deps, cfg, `/issues/${numero}`)) as IssueGh;
      if (!issue.pull_request) lista.push(estadoDe(id, issue));
    } catch (e) {
      // Un issue borrado se salta; cualquier otra cosa es el buzón caído.
      if (!(e instanceof GitHubFallo && (e.status === 404 || e.status === 410))) throw e;
    }
  }
  return responder(lista);
}

export async function manejar(req: Request, deps: Deps): Promise<Response> {
  const ruta = new URL(req.url).pathname.replace(/\/+$/, "");
  const esOpinion = ruta === "/api/opinion";
  const esEstado = ruta === "/api/estado";
  if (!esOpinion && !esEstado) return fallo(404, "no existe");
  if (req.method !== (esOpinion ? "POST" : "GET")) return fallo(405, "método no permitido", { allow: esOpinion ? "POST" : "GET" });
  const cfg = configuracion(deps.env);
  if (!cfg) return fallo(503, "el buzón no está configurado");
  const mem = deps.memoria ?? MEMORIA;
  try {
    return esOpinion ? await recibir(req, deps, cfg, mem) : await estados(req, deps, cfg, mem);
  } catch (e) {
    // Sólo el tipo de fallo: nunca el cuerpo del pedido ni la respuesta de GitHub.
    console.error("[buzon]", e instanceof GitHubFallo ? e.message : e instanceof Error ? e.name : "fallo");
    return fallo(502, "el buzón no está disponible ahora");
  }
}
