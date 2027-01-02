/**
 * La puerta de ArtCraft: el servidor al que ArtCraft le habla en vez de a su nube. ArtCraft sólo deja a su
 * interfaz hablar con `http://localhost:12345` (además de https), así que el puerto es ése y no otro.
 *
 * Vive dentro del proceso de la web de Geeper (no hay otro proceso que arrancar ni que se quede colgado) y
 * sólo escucha en esta PC (127.0.0.1 y ::1). Defensas, porque cualquier página abierta en el navegador
 * puede intentar llamar a localhost:
 * - Host tiene que ser localhost/127.0.0.1/[::1] con el puerto (contra el rebinding de DNS).
 * - Si el pedido trae Origin, tiene que ser el de ArtCraft. Un navegador siempre manda Origin en lo que
 *   cambia algo (POST, PUT, DELETE), así que una página ajena no puede generar ni borrar.
 * - Los archivos se piden con un token imposible de adivinar y se sirven con su tipo fijo y `nosniff`.
 * La cookie de sesión no protege nada: es lo que ArtCraft necesita ver para darse por «conectado».
 */
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import { crearApi, type Dependencias, type Pedido } from "./api";
import { disponibles } from "./catalogo";
import { catalogo3d, traerPieza } from "./biblioteca3d";
import { ES_TOKEN, guardarMedio, leerMedio, listarMedios, quitarMedio, renombrarMedio, rutaArchivo, rutaMiniatura, TIPOS_DE_MEDIO } from "./medios";
import { almacenOrganizar } from "./organizar";
import { cancelarTrabajo, encolarFondo, encolarFoto3d, encolarPlan, leerTrabajo, listarTrabajos } from "./trabajos";

export const PUERTO_ARTCRAFT = 12345;

/** El cliente de Rust de ArtCraft se presenta como `http://localhost`; su interfaz, como `tauri://localhost`. */
const ORIGENES = new Set(["http://localhost", "tauri://localhost", "https://tauri.localhost"]);
const MAX_JSON = 2 * 1024 * 1024;
const MAX_SUBIDA = 512 * 1024 * 1024;
/** No es un secreto: es el valor que ArtCraft guarda para darse por «conectado» con esta PC. */
export const VALOR_SESION = "geeper-en-esta-pc";
export const ATRIBUTOS_COOKIE = "HttpOnly; SameSite=Lax; Path=/; Max-Age=315360000";
const COOKIES = ["session", "visitor"].map((n) => `${n}=${VALOR_SESION}; ${ATRIBUTOS_COOKIE}`);

export type Veredicto = { pasa: true } | { pasa: false; estado: number; motivo: string };

/** ¿Se atiende este pedido? (función pura, para probarla sin red). */
export function decidir(p: { metodo: string; host?: string; origen?: string }, puerto: number): Veredicto {
  const host = (p.host ?? "").toLowerCase();
  if (![`localhost:${puerto}`, `127.0.0.1:${puerto}`, `[::1]:${puerto}`].includes(host)) return { pasa: false, estado: 403, motivo: "Host no permitido" };
  if (p.origen !== undefined && !ORIGENES.has(p.origen)) return { pasa: false, estado: 403, motivo: "Origen no permitido" };
  if (!["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"].includes(p.metodo)) return { pasa: false, estado: 405, motivo: "Método no permitido" };
  return { pasa: true };
}

/** El tramo que pide `Range: bytes=…` de un archivo de `total` bytes, o null si se manda entero. */
export function tramo(cabecera: string | undefined, total: number): { desde: number; hasta: number } | "invalido" | null {
  if (!cabecera) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera.trim());
  if (!m || (!m[1] && !m[2])) return "invalido";
  // `bytes=-N` son los últimos N; `bytes=A-` va de A al final.
  const desde = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
  const hasta = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (desde > hasta || desde >= total || (!m[1] && Number(m[2]) === 0)) return "invalido";
  return { desde, hasta };
}

function leerCuerpo(req: http.IncomingMessage, maximo: number): Promise<Buffer> {
  return new Promise((listo, mal) => {
    const trozos: Buffer[] = [];
    let bytes = 0;
    req.on("data", (t: Buffer) => {
      bytes += t.length;
      if (bytes > maximo) {
        mal(new Error("Demasiado grande"));
        req.destroy();
        return;
      }
      trozos.push(t);
    });
    req.on("end", () => listo(Buffer.concat(trozos)));
    req.on("error", mal);
  });
}

async function servirMedio(req: http.IncomingMessage, res: http.ServerResponse, token: string, archivo: string, cors: Record<string, string>): Promise<void> {
  const m = await leerMedio(token);
  const esMiniatura = archivo.startsWith("miniatura");
  if (!m || (!esMiniatura && archivo !== `archivo.${m.tipo}`)) {
    res.writeHead(404, cors).end();
    return;
  }
  let ruta = rutaArchivo(m);
  let mime = TIPOS_DE_MEDIO[m.tipo]!.mime;
  if (esMiniatura) {
    const mini = rutaMiniatura(token);
    const hay = await fs.stat(mini).then((s) => s.isFile(), () => false);
    if (hay) {
      ruta = mini;
      mime = "image/jpeg";
    } else if (m.clase !== "image") {
      res.writeHead(404, cors).end();
      return;
    }
  }
  const total = (await fs.stat(ruta)).size;
  const comunes = { ...cors, "content-type": mime, "x-content-type-options": "nosniff", "accept-ranges": "bytes", "cache-control": "private, max-age=31536000, immutable", "content-disposition": "inline" };
  const t = tramo(req.headers.range, total);
  if (t === "invalido") {
    res.writeHead(416, { ...comunes, "content-range": `bytes */${total}` }).end();
    return;
  }
  const desde = t?.desde ?? 0;
  const hasta = t?.hasta ?? total - 1;
  res.writeHead(t ? 206 : 200, { ...comunes, "content-length": String(total ? hasta - desde + 1 : 0), ...(t ? { "content-range": `bytes ${desde}-${hasta}/${total}` } : {}) });
  if (req.method === "HEAD" || total === 0) {
    res.end();
    return;
  }
  createReadStream(ruta, { start: desde, end: hasta }).on("error", () => res.destroy()).pipe(res);
}

export type Manejador = (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;

type Respuesta = http.ServerResponse;

function responderJson(res: Respuesta, estado: number, cuerpo: unknown, extra: http.OutgoingHttpHeaders = {}): void {
  res.writeHead(estado, { ...extra, "content-type": "application/json" }).end(JSON.stringify(cuerpo));
}

/** El lienzo y el visor 3D de ArtCraft leen los archivos con fetch: necesitan el permiso de CORS (sólo ArtCraft). */
function corsDe(origen: string | undefined): Record<string, string> {
  return origen ? { "access-control-allow-origin": origen, "access-control-allow-credentials": "true", vary: "Origin" } : {};
}

/** Los archivos de /medios/<token>/<nombre>. Devuelve false si la ruta no es de medios. */
async function atenderMedio(req: http.IncomingMessage, res: Respuesta, metodo: string, ruta: string, cors: Record<string, string>): Promise<boolean> {
  const medio = /^\/medios\/([^/]+)\/([a-z0-9.-]+)$/.exec(ruta);
  if (!medio) return false;
  if ((metodo !== "GET" && metodo !== "HEAD") || !ES_TOKEN.test(medio[1]!)) res.writeHead(404, cors).end();
  else await servirMedio(req, res, medio[1]!, medio[2]!, cors);
  return true;
}

/** Suma al pedido el formulario o el JSON del cuerpo. Devuelve false si ya respondió con un error. */
async function leerPedido(req: http.IncomingMessage, res: Respuesta, url: URL, pedido: Pedido, cors: Record<string, string>): Promise<boolean> {
  const tipo = req.headers["content-type"] ?? "";
  const subida = tipo.startsWith("multipart/form-data");
  let cuerpo: Buffer;
  try {
    cuerpo = await leerCuerpo(req, subida ? MAX_SUBIDA : MAX_JSON);
  } catch {
    responderJson(res, 413, { success: false, error_message: "El archivo es demasiado grande para subirlo aquí." }, cors);
    return false;
  }
  try {
    if (subida) pedido.formulario = await new Request(url, { method: "POST", headers: { "content-type": tipo }, body: new Uint8Array(cuerpo) }).formData();
    else if (cuerpo.length) pedido.json = JSON.parse(cuerpo.toString("utf8"));
  } catch {
    responderJson(res, 400, { success: false, error_message: "No se pudo leer el pedido." }, cors);
    return false;
  }
  return true;
}

export function crearManejador(deps: Dependencias, puerto: number): Manejador {
  const atender = crearApi(deps);
  return async (req, res) => {
    const metodo = req.method ?? "GET";
    const origen = req.headers.origin;
    const v = decidir({ metodo, host: req.headers.host, origen }, puerto);
    if (!v.pasa) return responderJson(res, v.estado, { success: false, error_message: v.motivo });
    const cors = corsDe(origen);
    if (metodo === "OPTIONS") {
      res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, HEAD, POST, PUT, DELETE", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "content-type", "access-control-max-age": "600" }).end();
      return;
    }
    const url = new URL(req.url ?? "/", `http://localhost:${puerto}`);
    if (await atenderMedio(req, res, metodo, url.pathname, cors)) return;
    if (url.pathname === "/geeper") return responderJson(res, 200, { geeper: true, motor: "artcraft" });
    const pedido: Pedido = { metodo: metodo === "HEAD" ? "GET" : metodo, ruta: url.pathname.replace(/\/+$/, "") || "/", consulta: url.searchParams, base: `http://localhost:${puerto}` };
    const conCuerpo = metodo === "POST" || metodo === "PUT" || metodo === "DELETE";
    if (conCuerpo && !(await leerPedido(req, res, url, pedido, cors))) return;
    const r = await atender(pedido);
    const cabeceras: http.OutgoingHttpHeaders = { ...cors, "content-type": "application/json", "cache-control": "no-store" };
    if (!/(?:^|;\s*)session=/.test(req.headers.cookie ?? "")) cabeceras["set-cookie"] = COOKIES;
    res.writeHead(r.estado, cabeceras).end(metodo === "HEAD" ? undefined : JSON.stringify(r.cuerpo));
  };
}

export const dependenciasReales = (anotar?: (m: string) => void): Dependencias => ({
  disponibles: () => disponibles(),
  medios: { guardar: (bytes, datos) => guardarMedio({ bytes }, datos), leer: leerMedio, listar: listarMedios, quitar: quitarMedio, renombrar: renombrarMedio },
  biblioteca3d: { listar: catalogo3d, traer: (token) => traerPieza(token, anotar) },
  trabajos: { encolar: encolarPlan, encolarFondo, encolarFoto3d, listar: listarTrabajos, leer: leerTrabajo, cancelar: cancelarTrabajo },
  get organizar() {
    // Se pide en cada uso: si cambia la carpeta de datos (pruebas), sigue a la nueva.
    return almacenOrganizar();
  },
  anotar,
});

interface Abierta {
  puerto: number;
  servidores: http.Server[];
  manejar: Manejador;
}
const g = globalThis as unknown as { __puertaArtcraft?: Abierta; __puertaArtcraftAbriendo?: Promise<EstadoPuerta> };

export type EstadoPuerta = { abierta: true } | { abierta: false; motivo: string };

const anotarEnConsola = (m: string) => console.log(`[artcraft] ${m}`);

// Al recargar el código en desarrollo, la puerta que ya escucha pasa a usar el manejador nuevo.
if (g.__puertaArtcraft) g.__puertaArtcraft.manejar = crearManejador(dependenciasReales(anotarEnConsola), g.__puertaArtcraft.puerto);

function escuchar(servidor: http.Server, puerto: number, host: string): Promise<string | null> {
  return new Promise((listo) => {
    servidor.once("error", (e: NodeJS.ErrnoException) => listo(e.code ?? e.message));
    servidor.listen(puerto, host, () => {
      servidor.removeAllListeners("error");
      servidor.on("error", () => {});
      listo(null);
    });
  });
}

/** ¿Quien ya ocupa el puerto es otra puerta de Geeper (otra copia abierta)? */
async function esOtroGeeper(puerto: number): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${puerto}/geeper`, { headers: { host: `localhost:${puerto}` }, signal: AbortSignal.timeout(1500) });
    return ((await r.json()) as { geeper?: boolean }).geeper === true;
  } catch {
    return false;
  }
}

/**
 * Abre la puerta si no está abierta. No lanza: si el puerto está tomado devuelve por qué, en palabras para
 * la persona. `deps` y `puerto` se cambian sólo en las pruebas.
 */
export function abrirPuertaArtcraft(op: { puerto?: number; deps?: Dependencias } = {}): Promise<EstadoPuerta> {
  const puerto = op.puerto ?? PUERTO_ARTCRAFT;
  if (g.__puertaArtcraft?.puerto === puerto && g.__puertaArtcraft.servidores.some((s) => s.listening)) return Promise.resolve({ abierta: true });
  return (g.__puertaArtcraftAbriendo ??= (async (): Promise<EstadoPuerta> => {
    const abierta: Abierta = { puerto, servidores: [], manejar: crearManejador(op.deps ?? dependenciasReales(anotarEnConsola), puerto) };
    const crear = () =>
      http.createServer((req, res) => {
        abierta.manejar(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ success: false, error_message: "Algo falló en Geeper al atender a ArtCraft." }));
        });
      });
    const v4 = crear();
    const fallo = await escuchar(v4, puerto, "127.0.0.1");
    if (fallo) {
      if (fallo !== "EADDRINUSE") return { abierta: false, motivo: `No se pudo abrir el puerto ${puerto} (${fallo}).` };
      return (await esOtroGeeper(puerto))
        ? { abierta: false, motivo: "Hay otra copia de Geeper abierta atendiendo a ArtCraft: ArtCraft usará ésa." }
        : { abierta: false, motivo: `Otro programa está usando el puerto ${puerto}, que es el único que ArtCraft acepta. Ciérralo y vuelve a abrir ArtCraft.` };
    }
    abierta.servidores.push(v4);
    // `localhost` puede resolverse a ::1 primero. Si la PC no tiene IPv6, con 127.0.0.1 alcanza.
    const v6 = crear();
    if (!(await escuchar(v6, puerto, "::1"))) abierta.servidores.push(v6);
    g.__puertaArtcraft = abierta;
    anotarEnConsola(`Puerta de ArtCraft abierta en http://localhost:${puerto}`);
    return { abierta: true };
  })().finally(() => {
    g.__puertaArtcraftAbriendo = undefined;
  }));
}

export async function cerrarPuertaArtcraft(): Promise<void> {
  const abierta = g.__puertaArtcraft;
  g.__puertaArtcraft = undefined;
  await Promise.all((abierta?.servidores ?? []).map((s) => new Promise<void>((listo) => s.close(() => listo()))));
}
