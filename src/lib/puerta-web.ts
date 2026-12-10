/**
 * Puerta de la web (docs/WEB.md): un servidor chico en 127.0.0.1:3301 que deja que Geeper en la web
 * (geeper.vercel.app) use el motor de esta PC. Se queda afuera del motor a propósito: el proxy del motor (src/proxy.ts)
 * sigue rechazando todo pedido de otro sitio, y las subidas grandes pasan en streaming (el proxy de Next
 * copia el cuerpo y lo corta en 10 MB).
 *
 * Qué deja pasar, y sólo eso:
 * - Host 127.0.0.1:<puerto> o localhost:<puerto> (contra el rebinding de DNS).
 * - Origin exactamente igual al de la web (GEEPER_WEB_ORIGEN), con la clave de emparejamiento en
 *   `Authorization: Bearer`. La clave la crea la persona en el motor (Sistema → Geeper en la web) y aquí sólo
 *   se guarda su SHA-256.
 * - Sólo /api/… y /craft/…, menos las de solo-pc.ts (emparejar, o mirar carpetas de la PC).
 * - GET /abrir?ruta=/…, sin Origin (es la persona que abre un enlace, no una página que pide datos): lleva
 *   a esa dirección del motor, sólo si es una de ABRIBLES. Así, emparejar (/sistema/web) o conectar una red
 *   social (OAuth, que tiene registrada la dirección local) se hacen en el motor, como siempre.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { dirDatos } from "./rutas";
import { SOLO_PC } from "./solo-pc";
import { PUERTO_PUERTA } from "./web";

export const ORIGEN_WEB_POR_DEFECTO = "https://geeper.vercel.app";

/** Origen de la web (protocolo + dominio, sin ruta). */
export function origenWeb(): string {
  return (process.env.GEEPER_WEB_ORIGEN ?? ORIGEN_WEB_POR_DEFECTO).replace(/\/+$/, "");
}

/** Dirección de la web a la que se vuelve después de emparejar. */
export function direccionWeb(): string {
  return process.env.GEEPER_WEB_URL ?? `${origenWeb()}/`;
}

export function puertoPuerta(): number {
  return Number(process.env.GEEPER_PUERTA_PUERTO) || PUERTO_PUERTA;
}

// ---------- clave de emparejamiento ----------

const archivoClave = () => path.join(dirDatos(), "web-clave.json");
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Crea una clave nueva (la anterior deja de valer) y la devuelve: es la única vez que se ve entera. */
export function nuevaClave(): string {
  const clave = crypto.randomBytes(32).toString("base64url");
  fs.mkdirSync(dirDatos(), { recursive: true });
  fs.writeFileSync(archivoClave(), JSON.stringify({ hash: sha(clave), creada: new Date().toISOString() }), { mode: 0o600 });
  return clave;
}

export function olvidarClave(): void {
  fs.rmSync(archivoClave(), { force: true });
}

export function estadoClave(): { vinculada: boolean; creada: string | null } {
  const g = leerGuardada();
  return { vinculada: !!g, creada: g?.creada ?? null };
}

function leerGuardada(): { hash: string; creada: string } | null {
  try {
    const g = JSON.parse(fs.readFileSync(archivoClave(), "utf8")) as { hash?: unknown; creada?: unknown };
    return typeof g.hash === "string" && /^[0-9a-f]{64}$/.test(g.hash) ? { hash: g.hash, creada: String(g.creada ?? "") } : null;
  } catch {
    return null;
  }
}

/** ¿`Authorization` trae la clave guardada? Compara los SHA-256 en tiempo constante. */
export function autorizado(cabecera: string | undefined, hashGuardado: string | null): boolean {
  if (!hashGuardado || !cabecera) return false;
  const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(cabecera);
  if (!m) return false;
  return crypto.timingSafeEqual(Buffer.from(sha(m[1]!), "hex"), Buffer.from(hashGuardado, "hex"));
}

// ---------- qué hacer con cada pedido (puro) ----------

/** Las únicas direcciones del motor a las que lleva /abrir. */
const ABRIBLES = /^\/(?:sistema\/web\/?|api\/cuentas\/conectar\/[\w-]+(?:\?cuenta=[\w%-]+)?)$/;

export interface PedidoPuerta {
  metodo: string;
  ruta: string;
  host: string | undefined;
  origen: string | undefined;
  autorizacion: string | undefined;
}

export type Decision =
  | { tipo: "preflight" }
  | { tipo: "abrir"; destino: string }
  | { tipo: "estado" }
  | { tipo: "pasar" }
  | { tipo: "rechazo"; status: number; motivo: string };

export function decidir(p: PedidoPuerta, o: { puerto: number; origen: string; hashClave: string | null }): Decision {
  const host = (p.host ?? "").toLowerCase();
  if (host !== `127.0.0.1:${o.puerto}` && host !== `localhost:${o.puerto}`) return { tipo: "rechazo", status: 403, motivo: "Host no permitido" };
  const ruta = p.ruta.split("?")[0]!;
  if (p.metodo === "GET" && ruta === "/abrir" && p.origen === undefined) {
    const destino = new URLSearchParams(p.ruta.slice(ruta.length)).get("ruta") ?? "/";
    if (!ABRIBLES.test(destino)) return { tipo: "rechazo", status: 400, motivo: "Dirección no válida" };
    return { tipo: "abrir", destino };
  }
  if (p.origen !== o.origen) return { tipo: "rechazo", status: 403, motivo: "Sólo responde a Geeper en la web" };
  if (p.metodo === "OPTIONS") return { tipo: "preflight" };
  // Una ruta con «..» o barras dobles podría escaparse de /api o /craft al normalizarse en el motor.
  if (/(^|\/)\.\.?(\/|$)|\/\/|\\|%2e|%2f|%5c/i.test(ruta)) return { tipo: "rechazo", status: 400, motivo: "Ruta no válida" };
  if (!autorizado(p.autorizacion, o.hashClave)) return { tipo: "rechazo", status: 401, motivo: "Falta conectar Geeper en la web con esta PC" };
  if (ruta === "/puerta/estado") return { tipo: "estado" };
  // Se compara ya decodificada: el motor decodifica «%63arpetas» antes de buscar la ruta.
  const clara = decodificar(ruta)?.toLowerCase();
  if (clara === undefined) return { tipo: "rechazo", status: 400, motivo: "Ruta no válida" };
  if (SOLO_PC.some((r) => clara === r || clara.startsWith(`${r}/`))) return { tipo: "rechazo", status: 403, motivo: "Esto sólo se hace desde la PC" };
  if (ruta.startsWith("/api/") || ruta.startsWith("/craft/")) return { tipo: "pasar" };
  return { tipo: "rechazo", status: 404, motivo: "No existe" };
}

function decodificar(ruta: string): string | null {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return null;
  }
}

/** Cabeceras de un solo tramo (hop-by-hop): no se reenvían en ningún sentido. */
const SALTO = ["connection", "keep-alive", "upgrade", "proxy-connection", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding"];

/** Cabeceras de la respuesta del motor que llegan a la web: sin cookies, sin CORS propio, sin las de un tramo. */
export function cabecerasHaciaWeb(h: http.IncomingHttpHeaders): http.OutgoingHttpHeaders {
  const r: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined && k !== "set-cookie" && !SALTO.includes(k) && !k.startsWith("access-control-")) r[k] = v;
  return r;
}

/** Cabeceras del pedido que llegan al motor: sin las que lo marcarían como de otro sitio ni la clave. */
export function cabecerasHaciaMotor(h: http.IncomingHttpHeaders, hostMotor: string): http.OutgoingHttpHeaders {
  const fuera = new Set(["host", "origin", "referer", "authorization", "cookie", ...SALTO]);
  const r: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined && !fuera.has(k) && !k.startsWith("sec-fetch-") && !k.startsWith("access-control-")) r[k] = v;
  r.host = hostMotor;
  return r;
}

export function cabecerasCors(origen: string, pedidas?: string): Record<string, string> {
  return {
    "access-control-allow-origin": origen,
    vary: "Origin",
    "access-control-allow-methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": pedidas ?? "authorization, content-type, range",
    "access-control-expose-headers": "content-length, content-range, content-disposition, content-type, accept-ranges, x-total",
    "access-control-allow-private-network": "true",
    "access-control-max-age": "600",
  };
}

// ---------- servidor ----------

export function abrirPuerta(op: { motor: string; puerto?: number; registro?: (m: string) => void }): Promise<http.Server> {
  const motor = new URL(op.motor);
  const puerto = op.puerto ?? puertoPuerta();
  const origen = origenWeb();
  const anotar = op.registro ?? ((m: string) => console.log(m));
  const servidor = http.createServer((req, res) => {
    const d = decidir(
      { metodo: req.method ?? "GET", ruta: req.url ?? "/", host: req.headers.host, origen: req.headers.origin, autorizacion: req.headers.authorization },
      { puerto, origen, hashClave: leerGuardada()?.hash ?? null },
    );
    const cors = d.tipo === "rechazo" && d.status === 403 && req.headers.origin !== origen ? {} : cabecerasCors(origen, req.headers["access-control-request-headers"]);
    if (d.tipo === "rechazo") {
      res.writeHead(d.status, { ...cors, "content-type": "application/json; charset=utf-8" }).end(JSON.stringify({ error: d.motivo }));
      return;
    }
    if (d.tipo === "preflight") return void res.writeHead(204, cors).end();
    if (d.tipo === "abrir") return void res.writeHead(302, { location: new URL(d.destino, motor).toString() }).end();
    if (d.tipo === "estado") return void res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    const haciaMotor = http.request(
      { hostname: motor.hostname, port: motor.port, method: req.method, path: req.url, headers: cabecerasHaciaMotor(req.headers, motor.host) },
      (r) => {
        res.writeHead(r.statusCode ?? 502, { ...cabecerasHaciaWeb(r.headers), ...cors });
        r.pipe(res);
      },
    );
    haciaMotor.on("error", (e) => {
      anotar(`motor: ${e.message}`);
      if (!res.headersSent) res.writeHead(502, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ error: "Geeper no responde en esta PC" }));
      else res.destroy();
    });
    req.on("aborted", () => haciaMotor.destroy());
    req.pipe(haciaMotor);
  });
  return new Promise((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, "127.0.0.1", () => {
      anotar(`Puerta de Geeper en la web: http://127.0.0.1:${puerto} → ${motor.origin} (sólo ${origen})`);
      ok(servidor);
    });
  });
}
