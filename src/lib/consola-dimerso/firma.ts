// Copia verificada del contrato de la consola Dimerso: ~/dev/dimerso/platform/consola,
// packages/contrato/src/firma.ts en el commit 567c3c6 (igual que en 87b0711). No la edites aquí: cambia el original y vuelve a
// copiarlo tal cual. tests/consola-dimerso.test.ts comprueba que firma y esquema siguen funcionando.

/**
 * Firma servidor a servidor de console/v1.
 *
 * La consola firma cada pedido y el producto lo verifica. Sólo depende de `node:crypto`, para que
 * cada producto pueda usar este archivo tal cual. Delfín (Python) implementa lo mismo y lo prueba
 * contra `generado/vectores.json`.
 *
 * Cadena firmada (líneas unidas con "\n", en este orden):
 *
 *   console-sig-v1
 *   MÉTODO
 *   audiencia            <slug>:<ambiente>, por ejemplo farol:production
 *   ruta                 pathname tal como lo recibe el producto, sin normalizar
 *   query canónica       pares ordenados y recodificados; "" si no hay
 *   X-Console-Timestamp  segundos Unix
 *   X-Console-Nonce
 *   X-Console-Key-Id
 *   X-Console-Actor      <id>;<base64url(correo)>
 *   X-Console-Reason     <codigo>;<base64url(texto)> o ""
 *   Idempotency-Key      o ""
 *   If-Match             o ""
 *   sha256 en hex de los bytes crudos del cuerpo
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const VERSION_FIRMA = "console-sig-v1";
export const VENTANA_SEGUNDOS = 60;
/** Cuánto recuerda el producto un nonce: más del doble de la ventana. */
export const TTL_NONCE_SEGUNDOS = 300;
export const LARGO_MINIMO_SECRETO = 32;

export const CABECERAS = {
  firma: "x-console-signature",
  fecha: "x-console-timestamp",
  nonce: "x-console-nonce",
  llave: "x-console-key-id",
  actor: "x-console-actor",
  motivo: "x-console-reason",
  idempotencia: "idempotency-key",
  version: "if-match",
} as const;

const METODOS_DE_ESCRITURA = new Set(["POST", "PATCH", "PUT", "DELETE"]);
const PATRON_NONCE = /^[A-Za-z0-9_-]{22,64}$/;
const PATRON_LLAVE = /^[A-Za-z0-9_-]{1,32}$/;
const PATRON_AUDIENCIA = /^[a-z][a-z0-9-]{0,31}:[a-z][a-z0-9-]{0,31}$/;
const PATRON_ID_ACTOR = /^[A-Za-z0-9_-]{1,64}$/;
const PATRON_CODIGO_MOTIVO = /^[a-z_]{1,40}$/;
const PATRON_IDEMPOTENCIA = /^[A-Za-z0-9_-]{16,128}$/;
const PATRON_FIRMA = /^v1=([0-9a-f]{64})$/;
const SOLO_ASCII_VISIBLE = /^[\x21-\x7e]*$/;
const MAXIMO_TEXTO_MOTIVO = 500;

export interface Actor {
  id: string;
  correo: string;
}

export interface Motivo {
  codigo: string;
  texto: string;
}

export interface Secreto {
  /** Identificador público de la llave; viaja firmado en X-Console-Key-Id. */
  id: string;
  valor: string;
}

function base64url(texto: string): string {
  return Buffer.from(texto, "utf8").toString("base64url");
}

function desdeBase64url(valor: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(valor)) return null;
  const texto = Buffer.from(valor, "base64url").toString("utf8");
  return base64url(texto) === valor ? texto : null;
}

function limpiarTexto(texto: string): string {
  // Sin caracteres de control; NFC para que los dos lados vean los mismos bytes.
  return texto.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
}

export function codificarActor(actor: Actor): string {
  if (!PATRON_ID_ACTOR.test(actor.id)) throw new Error("El id del actor no es válido");
  return `${actor.id};${base64url(limpiarTexto(actor.correo).toLowerCase())}`;
}

export function decodificarActor(valor: string): Actor | null {
  const corte = valor.indexOf(";");
  if (corte < 1) return null;
  const id = valor.slice(0, corte);
  const correo = desdeBase64url(valor.slice(corte + 1));
  if (!PATRON_ID_ACTOR.test(id) || !correo || correo.length > 254 || !correo.includes("@")) return null;
  return { id, correo };
}

export function codificarMotivo(motivo: Motivo): string {
  if (!PATRON_CODIGO_MOTIVO.test(motivo.codigo)) throw new Error("El código del motivo no es válido");
  const texto = limpiarTexto(motivo.texto);
  if ([...texto].length > MAXIMO_TEXTO_MOTIVO) throw new Error("El motivo es demasiado largo");
  return `${motivo.codigo};${base64url(texto)}`;
}

export function decodificarMotivo(valor: string): Motivo | null {
  const corte = valor.indexOf(";");
  if (corte < 1) return null;
  const codigo = valor.slice(0, corte);
  const texto = desdeBase64url(valor.slice(corte + 1));
  if (!PATRON_CODIGO_MOTIVO.test(codigo) || texto === null) return null;
  if ([...texto].length > MAXIMO_TEXTO_MOTIVO) return null;
  return { codigo, texto };
}

function codificarRfc3986(texto: string): string {
  return encodeURIComponent(texto).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function compararBytes(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/**
 * Query canónica: pares decodificados, ordenados por nombre y luego por valor (orden de bytes
 * UTF-8), recodificados con RFC 3986 y unidos con "&". Acepta la query con o sin "?".
 */
export function queryCanonica(query: string): string {
  const cruda = query.startsWith("?") ? query.slice(1) : query;
  if (cruda === "") return "";
  const pares = [...new URLSearchParams(cruda)];
  pares.sort((x, y) => compararBytes(x[0], y[0]) || compararBytes(x[1], y[1]));
  return pares.map(([nombre, valor]) => `${codificarRfc3986(nombre)}=${codificarRfc3986(valor)}`).join("&");
}

export function sha256Hex(cuerpo: Uint8Array | string): string {
  return createHash("sha256").update(cuerpo).digest("hex");
}

export interface PartesFirmadas {
  metodo: string;
  audiencia: string;
  ruta: string;
  query: string;
  fecha: string;
  nonce: string;
  llave: string;
  actor: string;
  motivo: string;
  idempotencia: string;
  version: string;
  cuerpo: Uint8Array | string;
}

export function cadenaCanonica(p: PartesFirmadas): string {
  return [
    VERSION_FIRMA,
    p.metodo.toUpperCase(),
    p.audiencia,
    p.ruta,
    queryCanonica(p.query),
    p.fecha,
    p.nonce,
    p.llave,
    p.actor,
    p.motivo,
    p.idempotencia,
    p.version,
    sha256Hex(p.cuerpo),
  ].join("\n");
}

function hmacHex(secreto: string, cadena: string): string {
  return createHmac("sha256", secreto).update(cadena, "utf8").digest("hex");
}

export function secretoUsable(valor: string | undefined | null): valor is string {
  return typeof valor === "string" && Buffer.byteLength(valor, "utf8") >= LARGO_MINIMO_SECRETO;
}

export function nuevoNonce(): string {
  return randomBytes(18).toString("base64url");
}

export interface PedidoAFirmar {
  metodo: string;
  /** <slug>:<ambiente> del producto de destino. */
  audiencia: string;
  /** Pathname completo, con el prefijo del producto (por ejemplo /api/console/v1/customers). */
  ruta: string;
  query?: string;
  cuerpo?: Uint8Array | string;
  actor: Actor;
  motivo?: Motivo;
  idempotencia?: string;
  version?: string;
  secreto: Secreto;
  /** Sólo para pruebas y vectores. */
  ahora?: Date;
  nonce?: string;
}

/** Devuelve las cabeceras que la consola añade al pedido. */
export function firmarPedido(p: PedidoAFirmar): Record<string, string> {
  const metodo = p.metodo.toUpperCase();
  if (!secretoUsable(p.secreto.valor)) throw new Error("El secreto de servicio falta o es demasiado corto");
  if (!PATRON_LLAVE.test(p.secreto.id)) throw new Error("El id de la llave no es válido");
  if (!PATRON_AUDIENCIA.test(p.audiencia)) throw new Error("La audiencia no es válida");
  if (!p.ruta.startsWith("/") || p.ruta.includes("?")) throw new Error("La ruta no es válida");
  if (METODOS_DE_ESCRITURA.has(metodo)) {
    if (!p.motivo) throw new Error("Toda escritura lleva motivo");
    if (!p.idempotencia) throw new Error("Toda escritura lleva Idempotency-Key");
  }
  if (p.idempotencia !== undefined && !PATRON_IDEMPOTENCIA.test(p.idempotencia)) {
    throw new Error("La Idempotency-Key no es válida");
  }
  if (p.version !== undefined && !SOLO_ASCII_VISIBLE.test(p.version)) throw new Error("If-Match no es válido");

  const fecha = String(Math.floor((p.ahora ?? new Date()).getTime() / 1000));
  const nonce = p.nonce ?? nuevoNonce();
  const actor = codificarActor(p.actor);
  const motivo = p.motivo ? codificarMotivo(p.motivo) : "";
  const firma = hmacHex(
    p.secreto.valor,
    cadenaCanonica({
      metodo,
      audiencia: p.audiencia,
      ruta: p.ruta,
      query: p.query ?? "",
      fecha,
      nonce,
      llave: p.secreto.id,
      actor,
      motivo,
      idempotencia: p.idempotencia ?? "",
      version: p.version ?? "",
      cuerpo: p.cuerpo ?? "",
    }),
  );

  const cabeceras: Record<string, string> = {
    [CABECERAS.firma]: `v1=${firma}`,
    [CABECERAS.fecha]: fecha,
    [CABECERAS.nonce]: nonce,
    [CABECERAS.llave]: p.secreto.id,
    [CABECERAS.actor]: actor,
  };
  if (motivo) cabeceras[CABECERAS.motivo] = motivo;
  if (p.idempotencia) cabeceras[CABECERAS.idempotencia] = p.idempotencia;
  if (p.version) cabeceras[CABECERAS.version] = p.version;
  return cabeceras;
}

export type FalloDeFirma =
  /** Todo lo que falla antes de tener una firma válida responde igual, sin dar pistas. */
  | "invalid_signature"
  /** Sólo se informan después de validar la firma. */
  | "timestamp_out_of_window"
  | "nonce_replayed"
  | "invalid_request";

export interface PedidoVerificado {
  actor: Actor;
  motivo: Motivo | null;
  idempotencia: string | null;
  version: string | null;
  nonce: string;
  llave: string;
}

export type ResultadoDeFirma =
  | { ok: true; pedido: PedidoVerificado }
  | { ok: false; codigo: FalloDeFirma; horaDelServidor?: number };

export interface PedidoAVerificar {
  metodo: string;
  ruta: string;
  query?: string;
  /** Bytes crudos tal como llegaron, antes de parsear. */
  cuerpo: Uint8Array | string;
  /** Lee una cabecera sin distinguir mayúsculas. */
  cabecera: (nombre: string) => string | null | undefined;
  /** Constante propia del producto y del ambiente; nunca se toma del Host. */
  audiencia: string;
  /** El vigente y, durante la rotación, el siguiente. */
  secretos: readonly (Secreto | null | undefined)[];
  /**
   * Guarda el nonce durante `ttlSegundos` y devuelve false si ya existía. Tiene que ser atómico
   * entre instancias (INSERT ... ON CONFLICT DO NOTHING). Sólo se llama con la firma ya validada.
   */
  reclamarNonce: (nonce: string, ttlSegundos: number) => Promise<boolean>;
  ahora?: Date;
}

const FIRMA_IMPOSIBLE = Buffer.alloc(32);

/**
 * Compara la firma recibida con la de cada secreto y combina sin cortocircuito: el tiempo no revela cuál era.
 * Sólo vale si coincide la del secreto que dice la cabecera de llave.
 */
function firmaCoincide(secretos: readonly Secreto[], cadena: string, recibida: Buffer, llave: string): boolean {
  let coincide = false;
  for (const secreto of secretos) {
    const esperada = Buffer.from(hmacHex(secreto.valor, cadena), "hex");
    const igual = timingSafeEqual(esperada, recibida);
    const esLaLlave = secreto.id === llave;
    coincide = (igual && esLaLlave) || coincide;
  }
  return coincide;
}

const fechaEnVentana = (fecha: string, ahora: number) => /^[0-9]{1,12}$/.test(fecha) && Math.abs(ahora - Number(fecha)) <= VENTANA_SEGUNDOS;

/** Las cabeceras de un pedido con firma válida tienen la forma esperada (y una escritura trae motivo e idempotencia). */
function formaValida(c: { metodo: string; nonce: string; motivoCrudo: string; motivo: object | null; idempotencia: string; version: string }): boolean {
  const escritura = METODOS_DE_ESCRITURA.has(c.metodo.toUpperCase());
  return PATRON_NONCE.test(c.nonce) &&
    (c.motivoCrudo === "" || c.motivo !== null) &&
    (c.idempotencia === "" || PATRON_IDEMPOTENCIA.test(c.idempotencia)) &&
    SOLO_ASCII_VISIBLE.test(c.version) &&
    (!escritura || (c.motivo !== null && c.idempotencia !== ""));
}

const nuloSiVacio = (valor: string) => (valor === "" ? null : valor);

export async function verificarPedido(p: PedidoAVerificar): Promise<ResultadoDeFirma> {
  const leer = (nombre: string) => p.cabecera(nombre) ?? "";
  const invalida: ResultadoDeFirma = { ok: false, codigo: "invalid_signature" };

  // Sin secreto usable el adaptador está apagado: nunca se calcula un HMAC con clave vacía.
  const secretos = p.secretos.filter((s): s is Secreto => !!s && secretoUsable(s.valor));
  if (secretos.length === 0 || !PATRON_AUDIENCIA.test(p.audiencia)) return invalida;

  const fecha = leer(CABECERAS.fecha);
  const nonce = leer(CABECERAS.nonce);
  const llave = leer(CABECERAS.llave);
  const actorCrudo = leer(CABECERAS.actor);
  const motivoCrudo = leer(CABECERAS.motivo);
  const idempotencia = leer(CABECERAS.idempotencia);
  const version = leer(CABECERAS.version);
  const recibida = PATRON_FIRMA.exec(leer(CABECERAS.firma));

  const cadena = cadenaCanonica({
    metodo: p.metodo,
    audiencia: p.audiencia,
    ruta: p.ruta,
    query: p.query ?? "",
    fecha,
    nonce,
    llave,
    actor: actorCrudo,
    motivo: motivoCrudo,
    idempotencia,
    version,
    cuerpo: p.cuerpo,
  });

  // Se calcula aunque no haya firma (con una imposible), para que el tiempo sea el mismo.
  const firmaRecibida = recibida ? Buffer.from(recibida[1]!, "hex") : FIRMA_IMPOSIBLE;
  const coincide = firmaCoincide(secretos, cadena, firmaRecibida, llave);
  if (!recibida || !coincide) return invalida;

  // De aquí en adelante quien llama tiene el secreto: los errores ya pueden ser precisos.
  const ahora = Math.floor((p.ahora ?? new Date()).getTime() / 1000);
  if (!fechaEnVentana(fecha, ahora)) return { ok: false, codigo: "timestamp_out_of_window", horaDelServidor: ahora };

  const actor = decodificarActor(actorCrudo);
  const motivo = motivoCrudo === "" ? null : decodificarMotivo(motivoCrudo);
  if (actor === null || !formaValida({ metodo: p.metodo, nonce, motivoCrudo, motivo, idempotencia, version })) return { ok: false, codigo: "invalid_request" };

  if (!(await p.reclamarNonce(nonce, TTL_NONCE_SEGUNDOS))) return { ok: false, codigo: "nonce_replayed" };

  return {
    ok: true,
    pedido: { actor, motivo, idempotencia: nuloSiVacio(idempotencia), version: nuloSiVacio(version), nonce, llave },
  };
}

/** Almacén de nonces en memoria: sirve para pruebas y para un producto de un solo proceso. */
export function nonceEnMemoria(reloj: () => number = Date.now) {
  const vistos = new Map<string, number>();
  return async (nonce: string, ttlSegundos: number): Promise<boolean> => {
    const ahora = reloj();
    for (const [clave, vence] of vistos) if (vence <= ahora) vistos.delete(clave);
    if (vistos.has(nonce)) return false;
    vistos.set(nonce, ahora + ttlSegundos * 1000);
    return true;
  };
}
