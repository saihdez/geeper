/**
 * Fotos y sonidos libres de internet (docs/DECISIONES.md §149): buscar en Openverse y Wikimedia Commons, bajar y poner en
 * un video. Sin IA, sin tarjeta y gratis. Sale de la PC sólo lo que se busca.
 *
 * Openverse deja hacer 10 búsquedas al día sin cuenta y 10.000 con una, gratis (un correo confirmado). El límite se respeta:
 * se guarda cada búsqueda una semana, se cuenta lo que queda y, si se acabó, sigue Commons sola. Commons no lleva
 * cuenta, pero tiene un ritmo por minuto (`wikimedia`).
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as esperar } from "node:timers/promises";
import { z } from "zod";
import { describirAsset, guardarEncima, leerGuardado, registrarAssetsEnDb } from "@/lib/almacen";
import { asegurarPublica } from "@/lib/anuncios/marca";
import { escribirAtomico } from "@/lib/archivos";
import { ponerArchivoDeMusica, PISTA_EFECTOS, VOLUMEN_EFECTO } from "@/lib/audio-libre";
import { conFocos } from "@/lib/caras";
import { aplicarEdicion, registrarAsset, reemplazarVisual } from "@/lib/ediciones";
import type { Asset, Proyecto } from "@/lib/esquema";
import { escenasEnLinea } from "@/lib/linea";
import { consultas, creditoLibre, deCommons, deOpenverse, elegirFoto, ES_BUSQUEDA, ES_ID_LIBRE, licenciaLibre, MAX_BYTES_LIBRE, mezclar, PedidoBusqueda, sirveComo, type MedioLibre, type MedioLibreServidor } from "@/lib/medios-libres";
import { inglesConocido, inglesParcial, llana } from "@/lib/palabras-ingles";
import type { Contexto } from "@/lib/pasos";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG } from "@/lib/rutas";
import { escribirPrivado, leerPrivado, noExiste } from "./redes/archivo-privado";
import { dirConfig } from "./redes/config";

const OPENVERSE = "https://api.openverse.org/v1";
/** Nombre propio y sin datos de nadie: las dos piden decir qué programa llama, y Openverse rechaza a quien se hace pasar por un navegador. */
const AGENTE = "medios-libres/1.0";
const SEMANA = 7 * 24 * 3600_000;
const DIA = 24 * 3600_000;
const raiz = () => path.join(dirDatos(), "medios-libres");
const leerJson = async (ruta: string): Promise<unknown> => fs.readFile(ruta, "utf8").then((t) => JSON.parse(t) as unknown).catch(() => null);
const conPlazo = (ms: number, signal?: AbortSignal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));

// ── La cuenta de Openverse (opcional) ───────────────────────────────────────────────────────────────

const Cuenta = z.object({ id: z.string().min(1), secreto: z.string().min(1), confirmada: z.boolean().default(false), token: z.string().optional(), vence: z.number().default(0) });
type Cuenta = z.infer<typeof Cuenta>;
const rutaCuenta = () => path.join(dirConfig(), "openverse.json");
function leerCuenta(): Cuenta | null {
  try {
    return Cuenta.parse(JSON.parse(leerPrivado(rutaCuenta()).toString("utf8")));
  } catch (e) {
    if (!noExiste(e)) console.warn("[medios-libres] No pude leer la cuenta de Openverse");
    return null;
  }
}
const guardarCuenta = (c: Cuenta) => escribirPrivado(rutaCuenta(), JSON.stringify(c));

/** Crea la cuenta gratis con el correo que escribió la persona. Openverse le manda un enlace para confirmarlo. */
export async function conectarOpenverse(correo: string): Promise<void> {
  const r = await fetch(`${OPENVERSE}/auth_tokens/register/`, {
    method: "POST", headers: { "content-type": "application/json", "user-agent": AGENTE }, signal: AbortSignal.timeout(20_000),
    // El nombre tiene que ser único en todo Openverse.
    body: JSON.stringify({ name: `estudio-video-${randomBytes(5).toString("hex")}`, description: "Find openly licensed photos and sounds for videos and web pages made on a personal computer, crediting each author.", email: z.email("Escribe un correo válido.").parse(correo.trim()) }),
  });
  if (r.status === 429) throw new Error("Openverse no deja crear más cuentas hoy. Prueba mañana.");
  if (!r.ok) throw new Error("Openverse no aceptó ese correo. Revísalo y prueba otra vez.");
  const d = z.object({ client_id: z.string(), client_secret: z.string() }).parse(await r.json());
  guardarCuenta({ id: d.client_id, secreto: d.client_secret, confirmada: false, vence: 0 });
}
export const desconectarOpenverse = () => fs.rm(rutaCuenta(), { force: true });

/** El permiso de la cuenta para pedir (dura unas horas y se renueva solo); null sin cuenta o si no se pudo. */
async function permiso(): Promise<string | null> {
  const c = leerCuenta();
  if (!c) return null;
  if (c.token && c.vence > Date.now() + 60_000) return c.token;
  const r = await fetch(`${OPENVERSE}/auth_tokens/token/`, {
    method: "POST", headers: { "user-agent": AGENTE }, signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.id, client_secret: c.secreto }),
  }).catch(() => null);
  if (!r?.ok) return null;
  const d = z.object({ access_token: z.string(), expires_in: z.number() }).parse(await r.json());
  guardarCuenta({ ...c, token: d.access_token, vence: Date.now() + d.expires_in * 1000 });
  return d.access_token;
}

export type EstadoOpenverse = { cuenta: "no" | "correo" | "lista"; quedan: number | null };
/** Si hay cuenta, si falta confirmar el correo y, sin cuenta, cuántas búsquedas quedan hoy. */
export async function estadoOpenverse(comprobar = false): Promise<EstadoOpenverse> {
  let c = leerCuenta();
  if (c && !c.confirmada && comprobar) {
    const token = await permiso();
    const r = token ? await fetch(`${OPENVERSE}/rate_limit/`, { headers: { authorization: `Bearer ${token}`, "user-agent": AGENTE }, signal: AbortSignal.timeout(20_000) }).catch(() => null) : null;
    const d = r?.ok ? z.object({ verified: z.boolean() }).safeParse(await r.json()) : null;
    c = leerCuenta();
    if (c && d?.success && d.data.verified) guardarCuenta((c = { ...c, confirmada: true }));
  }
  return { cuenta: !c ? "no" : c.confirmada ? "lista" : "correo", quedan: c?.confirmada ? null : await quedanHoy() };
}

// ── Cuántas búsquedas sin cuenta quedan ────────────────────────────────────────────────────────────

const LIMITE_SIN_CUENTA = 10;
const Cupo = z.object({ quedan: z.number(), hasta: z.number() });
const rutaCupo = () => path.join(raiz(), "cupo.json");
async function quedanHoy(): Promise<number> {
  const c = Cupo.safeParse(await leerJson(rutaCupo()));
  return c.success && c.data.hasta > Date.now() ? c.data.quedan : LIMITE_SIN_CUENTA;
}
async function anotarCupo(r: Response): Promise<void> {
  const dice = r.headers.get("x-ratelimit-available-anon_search");
  if (r.status !== 429 && dice === null) return;
  const espera = Number(r.headers.get("retry-after")) * 1000;
  await escribirAtomico(rutaCupo(), JSON.stringify({ quedan: r.status === 429 ? 0 : Number(dice), hasta: Date.now() + (r.status === 429 && espera > 0 ? espera : DIA) }));
}

// ── Pedidos ────────────────────────────────────────────────────────────────────────────────────

/**
 * Wikimedia admite 10 pedidos por minuto a un programa que no dice quién lo usa y 200 si da una dirección de contacto
 * (mediawiki.org, «Wikimedia APIs/Rate limits»). Geeper no manda datos de nadie por su cuenta: quien quiera ir más rápido
 * pone la suya en GEEPER_CONTACTO.
 */
const contacto = () => process.env.GEEPER_CONTACTO?.trim().replace(/[^\x21-\x7e]/g, "");
const agenteWm = () => (contacto() ? `${AGENTE} (${contacto()})` : AGENTE);
const porMinuto = () => (contacto() ? 150 : 9);
let pedidos: number[] = [];
let frenadoHasta = 0;
let turno: Promise<unknown> = Promise.resolve();
/** Un pedido a la vez. */
function deAUna<T>(f: () => Promise<T>): Promise<T> {
  const r = turno.then(f, f);
  turno = r.catch(() => undefined);
  return r;
}

/**
 * Un GET a la API de un sitio de Wikimedia, a su ritmo. Si hay que esperar más de `paciencia`, falla enseguida: en la
 * pantalla sirve la otra fuente; en la fila de trabajos se espera.
 */
async function wikimedia(sitio: "commons.wikimedia.org" | "www.wikidata.org", params: Record<string, string>, paciencia: number, signal?: AbortSignal): Promise<unknown> {
  const tope = Date.now() + paciencia;
  return deAUna(async () => {
    for (let i = 0; ; i++) {
      signal?.throwIfAborted();
      const ahora = Date.now();
      pedidos = pedidos.filter((t) => ahora - t < 60_000);
      const hasta = Math.max(frenadoHasta, pedidos.length >= porMinuto() ? pedidos[0]! + 60_000 : 0);
      if (hasta > ahora) {
        if (hasta > tope) throw new Error("Wikimedia pide esperar");
        await esperar(hasta - ahora, undefined, { signal });
      }
      pedidos.push(Date.now());
      const r = await fetch(`https://${sitio}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`, { headers: { "user-agent": agenteWm() }, signal: conPlazo(15_000, signal) });
      const d = r.ok ? ((await r.json()) as { error?: { code?: string } }) : null;
      if (d && !d.error) return d;
      const codigo = d?.error?.code ?? String(r.status);
      // Su buscador se satura a ratos y lo dice dentro de un 200: se vuelve a probar, cada vez más tarde,
      // mientras quede paciencia. Un 429 pide más calma.
      const saturada = /busy|maxlag/.test(codigo);
      if (!saturada && (!(r.status === 429 || r.status >= 500 || codigo === "ratelimited") || i >= 4)) throw new Error(`Wikimedia respondió ${codigo}`);
      frenadoHasta = Date.now() + Math.max(Number(r.headers.get("retry-after")) * 1000 || 0, saturada ? Math.min(8000, 1000 * 2 ** i) : 5000 * 2 ** i);
    }
  });
}

/** CC0, CC BY 4.0, 3.0 y 2.0, y dominio público, como los anota Commons en cada archivo. */
const LICENCIAS_CM = { sin: ["P275=Q6938433", "P6216=Q19652"], by: ["P275=Q20007257", "P275=Q14947546", "P275=Q19125117"] };
const POR_PAGINA = 24;

async function buscarCommons(q: string, p: PedidoBusqueda, paciencia: number, signal?: AbortSignal): Promise<MedioLibreServidor[]> {
  const lic = [...LICENCIAS_CM.sin, ...(p.sinCredito ? [] : LICENCIAS_CM.by)].join("|");
  return deCommons(await wikimedia("commons.wikimedia.org", {
    action: "query", generator: "search", gsrnamespace: "6", gsrlimit: String(POR_PAGINA), gsroffset: String((p.pagina - 1) * POR_PAGINA),
    gsrsearch: `${p.tipo === "imagen" ? "filetype:bitmap filew:>1000" : "filetype:audio"} ${q} haswbstatement:${lic}`,
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiextmetadatafilter: "LicenseShortName|Artist|Restrictions|Categories", iiurlwidth: "500",
  }, paciencia, signal), p.tipo);
}

/** Openverse sin lo que ya da Commons directo ni las fotos de Flickr, que llegan chicas (1024 px). null si hoy no se puede. */
async function buscarOpenverse(q: string, p: PedidoBusqueda, signal?: AbortSignal): Promise<MedioLibreServidor[] | null> {
  const lista = leerCuenta()?.confirmada ?? false;
  if (!lista && (await quedanHoy()) <= 0) return null;
  const token = await permiso();
  const params = new URLSearchParams({
    q, page: String(p.pagina), page_size: "20", mature: "false", license: p.sinCredito ? "cc0,pdm" : "cc0,pdm,by",
    excluded_source: p.tipo === "imagen" ? "flickr,wikimedia" : "wikimedia_audio",
    // Menos de medio minuto, o más.
    ...(p.uso && { length: p.uso === "efecto" ? "shortest" : "short,medium,long" }),
  });
  const r = await fetch(`${OPENVERSE}/${p.tipo === "imagen" ? "images" : "audio"}/?${params}`, { headers: { "user-agent": AGENTE, ...(token && { authorization: `Bearer ${token}` }) }, signal: conPlazo(20_000, signal) });
  if (!lista) await anotarCupo(r);
  if (r.status === 429) return null;
  if (!r.ok) throw new Error(`Openverse respondió ${r.status}`);
  return deOpenverse(await r.json(), p.tipo);
}

const Palabras = z.record(z.string(), z.string());
/** Cómo se dice en inglés: lo que ya se sabe y, si no, Wikidata (se recuerda). Si nadie lo sabe, tal como está. */
async function enIngles(texto: string, signal?: AbortSignal): Promise<string> {
  const conocido = inglesConocido(texto);
  if (conocido) return conocido;
  const ruta = path.join(raiz(), "palabras.json");
  const leer = async () => Palabras.catch({}).parse(await leerJson(ruta));
  const llano = llana(texto);
  const sabida = (await leer())[llano];
  if (sabida) return sabida;
  const d = await wikimedia("www.wikidata.org", { action: "wbsearchentities", search: texto, language: "es", uselang: "en", limit: "1" }, 0, signal);
  const r = z.object({ search: z.array(z.object({ label: z.string() })) }).safeParse(d);
  const ingles = r.success && r.data.search[0] ? r.data.search[0].label : (inglesParcial(texto) ?? texto);
  await escribirAtomico(ruta, JSON.stringify({ ...(await leer()), [llano]: ingles }));
  return ingles;
}

const Guardada = z.object({ q: z.string(), buscado: z.string(), cuando: z.number(), openverse: z.boolean(), medios: z.array(z.custom<MedioLibreServidor>((x) => !!x && typeof x === "object" && ES_ID_LIBRE.test((x as MedioLibre).id))) });
type Guardada = z.infer<typeof Guardada>;
const rutaBusqueda = (clave: string) => {
  if (!ES_BUSQUEDA.test(clave)) throw new Error("Esa búsqueda ya no está. Busca otra vez.");
  return path.join(raiz(), "busquedas", `${clave}.json`);
};

/** Las búsquedas de más de un mes se borran. */
async function limpiar(): Promise<void> {
  const dir = path.join(raiz(), "busquedas");
  for (const n of await fs.readdir(dir).catch(() => [])) {
    const s = await fs.stat(path.join(dir, n)).catch(() => null);
    if (s && Date.now() - s.mtimeMs > 30 * DIA) await fs.rm(path.join(dir, n), { force: true });
  }
}

export interface OpcionesBuscar {
  signal?: AbortSignal;
  /** El texto ya está en inglés. */
  ingles?: boolean;
  /** «si-falta»: Openverse sólo si Commons no trae nada, para no gastar las búsquedas del día. */
  openverse?: "siempre" | "si-falta";
  /** Cuánto se puede esperar a Wikimedia, en ms: poco si alguien mira la pantalla. */
  paciencia?: number;
}
export interface ResultadoBusqueda { clave: string; buscado: string; medios: MedioLibreServidor[]; fallo: boolean }

/** Busca en las dos a la vez. Si una falla, sirve la otra; si fallan las dos, avisa. */
export async function buscarLibres(pedido: z.input<typeof PedidoBusqueda>, op: OpcionesBuscar = {}): Promise<ResultadoBusqueda> {
  const p = PedidoBusqueda.parse(pedido);
  const q = p.q.replace(/["|:<>~*\\]/g, " ").replace(/\s+/g, " ").trim();
  if (q.length < 2) throw new Error("Escribe qué buscas.");
  const clave = createHash("sha256").update(JSON.stringify([q.toLowerCase(), p.tipo, p.uso ?? "", p.sinCredito, p.pagina, !!op.ingles])).digest("hex").slice(0, 24);
  const previa = Guardada.safeParse(await leerJson(rutaBusqueda(clave)));
  const sirve = previa.success && Date.now() - previa.data.cuando < SEMANA;
  if (sirve && (previa.data.openverse || op.openverse === "si-falta")) return { clave, buscado: previa.data.buscado, medios: previa.data.medios, fallo: false };

  const buscado = op.ingles ? q : await enIngles(q, op.signal).catch(() => inglesParcial(q) ?? q);
  const commons = async () => {
    const paciencia = op.paciencia ?? 10_000;
    const lista = await buscarCommons(buscado, p, paciencia, op.signal);
    // Sin nada en inglés, tal como lo escribió la persona.
    return lista.length || buscado === q ? lista : buscarCommons(q, p, paciencia, op.signal).catch(() => lista);
  };
  const primero = await Promise.allSettled([commons(), op.openverse === "si-falta" ? null : buscarOpenverse(buscado, p, op.signal)]);
  op.signal?.throwIfAborted();
  const [cm, ov] = primero;
  let deOv = ov.status === "fulfilled" ? ov.value : null;
  const deCm = cm.status === "fulfilled" ? cm.value : [];
  if (op.openverse === "si-falta" && !deCm.length) deOv = await buscarOpenverse(buscado, p, op.signal).catch(() => null);
  if (cm.status === "rejected" && !deOv) {
    if (sirve) return { clave, buscado: previa.data.buscado, medios: previa.data.medios, fallo: false };
    throw new Error("No pude buscar ahora. Revisa que haya internet y prueba en un minuto.");
  }
  // En los sonidos manda Openverse (trae Freesound); en las fotos, Commons, que las da en grande.
  const medios = (p.tipo === "audio" ? mezclar(deOv ?? [], deCm) : mezclar(deCm, deOv ?? [])).filter((m) => sirveComo(m, p.uso));
  // Una búsqueda a medias no se guarda como buena: la próxima vez se completa.
  const g: Guardada = { q, buscado, cuando: Date.now(), openverse: deOv !== null && cm.status === "fulfilled", medios };
  await escribirAtomico(rutaBusqueda(clave), JSON.stringify(g));
  void limpiar().catch(() => undefined);
  return { clave, buscado, medios, fallo: cm.status === "rejected" || ov.status === "rejected" };
}

/** Un resultado de una búsqueda hecha. La pantalla manda sólo su id: nunca una dirección. */
export async function medioDe(clave: string, id: string): Promise<MedioLibreServidor> {
  const g = Guardada.safeParse(await leerJson(rutaBusqueda(clave)));
  const m = g.success ? g.data.medios.find((x) => x.id === id) : undefined;
  if (!m) throw new Error("Esa búsqueda ya no está. Busca otra vez.");
  return m;
}

// ── Bajar ─────────────────────────────────────────────────────────────────────────────────────

/** El contacto sólo se le da a Wikimedia, que lo pide. */
const agenteBajar = (u: URL) => (u.hostname.endsWith(".wikimedia.org") ? agenteWm() : AGENTE);

/** Baja un archivo público con tope; cada redirección se vuelve a comprobar. */
async function bajar(url: string, max: number, signal?: AbortSignal): Promise<Buffer> {
  let actual = new URL(url);
  let frenos = 0;
  for (let i = 0; i < 8; i++) {
    if (actual.protocol !== "https:") break;
    await asegurarPublica(actual);
    const r = await fetch(actual, { redirect: "manual", headers: { "user-agent": agenteBajar(actual) }, signal: conPlazo(90_000, signal) });
    const a = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && a) {
      actual = new URL(a, actual);
      continue;
    }
    if (r.status === 429 || r.status === 503) {
      await r.body?.cancel();
      const espera = Number(r.headers.get("retry-after")) * 1000 || 5000;
      // Si pide más que eso, insistir no sirve: mejor elegir otro archivo.
      if (espera > 10_000 || frenos++ > 1) break;
      await esperar(espera, undefined, { signal });
      continue;
    }
    if (!r.ok || !r.body) break;
    const partes: Uint8Array[] = [];
    let total = 0;
    for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += parte.byteLength;
      if (total > max) throw new Error("Ese archivo pesa demasiado. Elige otro.");
      partes.push(parte);
    }
    return Buffer.concat(partes);
  }
  throw new Error("No pude bajar ese archivo. Elige otro.");
}

let bajando = 0;
/** La miniatura de una foto. Pasa por aquí para que el navegador no hable con cada web. */
export async function miniaturaLibre(clave: string, id: string): Promise<Buffer> {
  const m = await medioDe(clave, id);
  if (!m.miniatura) throw new Error("Esa foto no tiene miniatura.");
  while (bajando >= 4) await esperar(60);
  bajando++;
  try {
    return await bajar(m.miniatura, 3_000_000);
  } finally {
    bajando--;
  }
}

/**
 * Baja el archivo a `dir` y devuelve su nombre. Se vuelve a escribir con ffmpeg: así queda derecho, de un tamaño razonable
 * (2560 px) y sin nada raro adentro. Un sonido queda en .ogg.
 */
export async function bajarLibre(m: MedioLibreServidor, dir: string, signal?: AbortSignal): Promise<string> {
  const nombre = `libre-${m.id}.${m.tipo === "imagen" ? "jpg" : "ogg"}`;
  const destino = path.join(dir, nombre);
  if (await fs.stat(destino).catch(() => null)) return nombre;
  const datos = await bajar(m.archivo, MAX_BYTES_LIBRE, signal);
  await fs.mkdir(dir, { recursive: true });
  const base = path.join(dir, `.bajando-${randomBytes(4).toString("hex")}`);
  const listo = `${base}${path.extname(nombre)}`;
  try {
    await fs.writeFile(base, datos);
    const ajustes = m.tipo === "imagen"
      ? ["-frames:v", "1", "-vf", "scale='min(2560,iw)':'min(2560,ih)':force_original_aspect_ratio=decrease", "-q:v", "2", "-pix_fmt", "yuvj420p"]
      : ["-vn", "-ac", "2", "-ar", "48000", "-c:a", "libvorbis", "-q:a", "6"];
    // Sólo fotos o sonidos de verdad: una lista de reproducción disfrazada haría que ffmpeg leyera otros archivos.
    const formatos = m.tipo === "imagen" ? "jpeg_pipe,png_pipe,webp_pipe,tiff_pipe" : "mp3,ogg,wav,flac,aac,mov";
    await correr(FFMPEG, ["-v", "error", "-y", "-protocol_whitelist", "file", "-format_whitelist", formatos, "-i", base, "-map_metadata", "-1", ...ajustes, listo], { signal });
    await fs.rename(listo, destino);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("Ese archivo está dañado o no se puede usar. Elige otro.");
  } finally {
    await Promise.all([base, listo].map((r) => fs.rm(r, { force: true })));
  }
  return nombre;
}

// ── Ponerlo en un video ────────────────────────────────────────────────────────────────────────

const origen = (m: MedioLibre) => ({ medioLibre: m.id, titulo: m.titulo, autor: m.autor, pagina: m.pagina, credito: creditoLibre(m) });

async function assetLibre(dir: string, m: MedioLibreServidor, signal?: AbortSignal): Promise<Asset> {
  const nombre = await bajarLibre(m, path.join(dir, "assets"), signal);
  return describirAsset(dir, `assets/${nombre}`, { id: `libre-${m.id}`, tipo: m.tipo, source: "archivo", licencia: licenciaLibre(m), regenerar: origen(m) });
}

/**
 * Un acercamiento parejo, alternado: una foto quieta varios segundos parece un error. Más lento que esto, los cuadros de un cielo o
 * una pared salen iguales y el control de calidad lo rechaza con razón.
 */
export function conVida(p: Proyecto, escena: string, indice: number): Proyecto {
  const e = escenasEnLinea(p).find((x) => x.escena.id === escena);
  if (!e || e.visual.movimiento) return p;
  const [a, b] = [{ escala: 1, x: 0, y: 0 }, { escala: Math.min(1.25, 1.03 + e.duracion * 0.02), x: 0, y: 0 }];
  return aplicarEdicion(p, { tipo: "efectosVisual", escena, movimiento: { ...(indice % 2 ? { desde: b, hasta: a } : { desde: a, hasta: b }), curva: "lineal" } });
}

export interface ProyectoAbierto { id: string; dir: string; p: Proyecto }

/** Pone una foto en una escena. Devuelve la versión nueva. */
export async function ponerFoto(v: ProyectoAbierto, escena: string, m: MedioLibreServidor, log: Contexto["log"]): Promise<number> {
  const es = escenasEnLinea(v.p).find((x) => x.escena.id === escena);
  if (!es) throw new Error("Esa escena ya no está en el video.");
  if (m.tipo !== "imagen") throw new Error("Eso no es una foto.");
  const guardada = await leerGuardado(v.id);
  const asset = await assetLibre(v.dir, m);
  const { p: conCara } = await conFocos({ dir: v.dir, log }, registrarAsset(v.p, asset), { ids: [asset.id] });
  let final = v.p;
  const version = await guardarEncima(v.id, `Escena ${es.indice + 1}: foto libre de ${m.fuente}`,
    (base) => (final = conVida(reemplazarVisual(base, escena, conCara.assets[asset.id] ?? asset), escena, es.indice)), { guardada, copia: v.p });
  await registrarAssetsEnDb(v.id, final);
  return version;
}

/** Pone un sonido: como música de fondo, o como efecto en el segundo `inicio`. */
export async function ponerSonido(v: ProyectoAbierto, m: MedioLibreServidor, donde: { musica: true } | { inicio: number }): Promise<number> {
  if (m.tipo !== "audio") throw new Error("Eso no es un sonido.");
  const guardada = await leerGuardado(v.id);
  let nuevo: Proyecto;
  if ("musica" in donde) {
    const nombre = await bajarLibre(m, path.join(v.dir, "assets"));
    const ruta = `assets/musica-${m.id}.ogg`;
    nuevo = await ponerArchivoDeMusica(v.dir, v.p, { origen: path.join(v.dir, "assets", nombre), ruta, licencia: licenciaLibre(m), regenerar: origen(m), segundos: m.segundos ?? 60 });
  } else {
    const asset = await assetLibre(v.dir, m);
    nuevo = aplicarEdicion(registrarAsset(v.p, asset), { tipo: "agregarClipLibre", pista: PISTA_EFECTOS, asset: asset.id, inicio: donde.inicio, desde: 0, volumen: VOLUMEN_EFECTO });
  }
  const version = await guardarEncima(v.id, `${"musica" in donde ? "Música" : "Sonido"} libre de ${m.fuente}`, (base) => {
    if (JSON.stringify(base.pistas) !== JSON.stringify(v.p.pistas)) throw new Error("El video cambió mientras se bajaba. Prueba otra vez.");
    return nuevo;
  }, { guardada, copia: v.p });
  await registrarAssetsEnDb(v.id, nuevo);
  return version;
}

/** Las escenas con imagen hecha con IA: las únicas que «Fotos reales en todo el video» cambia. */
export function escenasParaFotos(p: Proyecto): { id: string; indice: number; asset: string; busca: string; ingles: boolean }[] {
  return escenasEnLinea(p).flatMap((e) => {
    const a = p.assets[e.visual.asset];
    if (!a || e.visual.sincro || !(a.source === "mpt" || (a.source === "wan" && a.tipo === "imagen"))) return [];
    const { prompt, texto } = a.regenerar;
    const ingles = typeof prompt === "string" && !!prompt.trim();
    return [{ id: e.escena.id, indice: e.indice, asset: a.id, ingles, busca: ingles ? prompt : typeof texto === "string" && texto.trim() ? texto : p.tema }];
  });
}

export interface ContextoFotos extends Contexto { signal?: AbortSignal; etapa?: (texto: string, avance: number) => Promise<void> }

/**
 * Cambia por una foto real cada escena hecha con IA, con lo que ya se sabía de ella, y lo guarda todo en una versión. En un
 * anuncio usa sólo fotos sin crédito: no siempre hay dónde escribirlo.
 */
export async function fotosEnTodo(ctx: ContextoFotos, v: ProyectoAbierto): Promise<{ version: number; puestas: number; sin: number[] }> {
  const escenas = escenasParaFotos(v.p);
  if (!escenas.length) throw new Error("Este video no tiene escenas hechas con IA para cambiar.");
  const guardada = await leerGuardado(v.id);
  const usadas = new Set<string>();
  const hechas: { id: string; indice: number; antes: string; asset: Asset }[] = [];
  const sin: number[] = [];
  let sinRed: unknown;
  for (const [i, e] of escenas.entries()) {
    ctx.signal?.throwIfAborted();
    await ctx.etapa?.(`Buscando fotos reales (${i + 1} de ${escenas.length})`, 0.05 + (i / escenas.length) * 0.85);
    let asset: Asset | null = null;
    let fallos = 0;
    for (const q of consultas(e.busca)) {
      const r = await buscarLibres({ q, sinCredito: v.p.comercial }, { signal: ctx.signal, ingles: e.ingles, openverse: "si-falta", paciencia: 150_000 }).catch((err: unknown) => {
        ctx.signal?.throwIfAborted();
        sinRed = err;
        return null;
      });
      if (!r) continue;
      for (let m = elegirFoto(r.medios, v.p.formato, usadas, r.buscado); m && !asset && fallos < 3; m = elegirFoto(r.medios, v.p.formato, usadas, r.buscado)) {
        usadas.add(m.id);
        asset = await assetLibre(v.dir, m, ctx.signal).catch((err: unknown) => {
          ctx.signal?.throwIfAborted();
          fallos++;
          ctx.log(`Escena ${e.indice + 1}: no sirvió ${m!.pagina} (${err instanceof Error ? err.message : String(err)})`);
          return null;
        });
        if (asset) ctx.log(`Escena ${e.indice + 1}: «${m.titulo}» (${m.licenciaNombre}) para «${q}»`);
      }
      if (asset || fallos >= 3) break;
    }
    if (asset) hechas.push({ id: e.id, indice: e.indice, antes: e.asset, asset });
    else sin.push(e.indice + 1);
  }
  if (!hechas.length && sinRed) throw sinRed;
  if (!hechas.length) throw new Error("No encontré fotos buenas para este video. Prueba escena por escena con «Foto de internet».");
  await ctx.etapa?.("Acomodando las fotos", 0.92);
  const conCaras = (await conFocos(ctx, hechas.reduce((p, h) => registrarAsset(p, h.asset), v.p), { ids: hechas.map((h) => h.asset.id), signal: ctx.signal })).p;
  let final = v.p;
  let puestas = 0;
  const version = await guardarEncima(v.id, "Fotos reales en las escenas", (base) => {
    puestas = 0;
    final = base;
    for (const h of hechas) {
      // Lo que la persona cambió mientras tanto se respeta.
      if (escenasEnLinea(final).find((x) => x.escena.id === h.id)?.visual.asset !== h.antes) continue;
      final = conVida(reemplazarVisual(final, h.id, conCaras.assets[h.asset.id] ?? h.asset), h.id, h.indice);
      puestas++;
    }
    return final;
  }, { guardada, copia: v.p });
  await registrarAssetsEnDb(v.id, final);
  return { version, puestas, sin };
}
