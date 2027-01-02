/**
 * Contrato que implementa cada red (YouTube, TikTok, Instagram, páginas de Facebook).
 * Ver docs/PUBLICAR.md §9. Los adaptadores sólo hablan HTTP con la red: no tocan la base ni la cola.
 */

import type { OpcionesPublicar } from "./opciones";

export type IdRed = "youtube" | "tiktok" | "instagram" | "facebook";
export const REDES_IDS: IdRed[] = ["youtube", "tiktok", "instagram", "facebook"];

export type Perfil = "shorts-9x16" | "youtube-16x9" | "cuadrado-1x1";
export type Privacidad = "publico" | "no_listado" | "privado" | "borrador";

export interface Tokens {
  acceso: string;
  refresco?: string | null;
  /** Vencimiento del access token; null = no vence (p. ej. token de página de Facebook). */
  expira?: Date | null;
  /** Scopes concedidos, separados por espacio. */
  scopes?: string;
  /** Si se conectó con la app de Dimerso por el puente (puente.ts): así se refresca después. */
  via?: "propia" | "puente";
}

/** Lo que devuelve `canjear`: una cuenta lista para guardarse (cifrada) en la base. */
export interface CuentaNueva {
  externoId: string;
  usuario: string;
  avatarUrl?: string | null;
  tokens: Tokens;
}

/** Cuenta con los tokens ya descifrados, sólo en memoria. */
export interface CuentaDescifrada {
  id: string;
  red: IdRed;
  externoId: string;
  usuario: string;
  acceso: string;
  refresco: string | null;
  expira: Date | null;
  scopes: string;
  /** Por dónde se canjeó el permiso: con la app propia (redes.json) o con la de Dimerso por el puente. */
  via?: "propia" | "puente";
}

export interface ArchivoVideo {
  ruta: string;
  bytes: number;
  perfil: Perfil;
  /** Duración en segundos. */
  duracion: number | null;
}

export interface MetaPublicacion {
  titulo: string;
  descripcion: string;
  privacidad: Privacidad;
  programada: Date | null;
  /** Lo que la cuenta (o la persona, para este video) eligió; sin esto, lo de siempre. */
  opciones?: OpcionesPublicar;
}

/**
 * Estado de la sesión de subida: lo que necesite la red para retomar (URL de sesión, publish_id,
 * id del contenedor, tamaño de fragmento fijo...). Se guarda tal cual en el payload del trabajo,
 * así que debe ser JSON plano. Nunca lleva tokens.
 * El ejecutor le agrega `idExterno` y `url` cuando `subirTramo`/`bytesRecibidos` los devuelven, y
 * `publicando` (ISO) justo antes de llamar a `publicar`.
 */
export type Sesion = Record<string, string | number | boolean | null>;

export interface ResultadoTramo {
  /** Total de bytes que la red confirma tener tras este tramo. */
  bytes: number;
  /** Si la red ya dio el video por recibido y devolvió su id (YouTube lo hace al terminar la subida). */
  idExterno?: string;
  url?: string;
}

export interface Consulta {
  listo: boolean;
  /** Si es definitivo y falló (no se reintenta). */
  error?: string;
  idExterno?: string;
  url?: string;
  /** Quedó como borrador en la red (TikTok inbox, Facebook DRAFT). */
  borrador?: boolean;
  /** Texto para la etapa del trabajo mientras procesa. */
  detalle?: string;
}

export interface Red {
  id: IdRed;
  nombre: string;
  /** Perfiles de render que admite. */
  formatos: Perfil[];
  /** Privacidades que admite (la primera es la de por defecto). */
  privacidades: Privacidad[];
  /** La red no tiene borradores: «borrador» se guarda en Geeper y no se sube hasta que la persona lo publique. */
  borradorEnGeeper?: boolean;
  /** Si la red publica sola a la hora de `MetaPublicacion.programada`; si no, Geeper espera esa hora para subir. */
  programar: boolean;
  /** Si usa PKCE. Si es false, `codeChallenge` llega vacío y `codeVerifier` se ignora. */
  pkce: boolean;
  /** "S256" (base64url, RFC 7636) o "S256-hex" (TikTok escritorio: SHA-256 en hexadecimal). */
  formatoChallenge?: "S256" | "S256-hex";

  /** URL de la pantalla oficial de la red. Siempre fuerza elegir cuenta (no reusar la sesión anterior). */
  urlConexion(state: string, codeChallenge: string): string;
  /**
   * Canjea el código. Un login puede traer varias cuentas (canales, páginas). Con `puente`, el código viene
   * sellado y se canjea por el puente de Geeper con la app de Dimerso (puente.ts).
   */
  canjear(code: string, codeVerifier: string, puente?: PermisoPuente): Promise<CuentaNueva[]>;
  /** Refresca el access token. Lanza `ErrorRed("auth")` si ya no se puede. */
  refrescar(c: CuentaDescifrada): Promise<Tokens>;
  /** Cuánto antes de `expira` hay que refrescar (ms). Por defecto 5 min. */
  margenRefresco?: number;
  /** Revoca el permiso en la red (si la red tiene ese endpoint). */
  revocar?(c: CuentaDescifrada): Promise<void>;

  /** Tamaño de cada tramo de subida en bytes. `Infinity` = el resto del archivo en un solo pedido. */
  tramo(s: Sesion, archivo: ArchivoVideo): number;
  /** Abre la sesión reanudable. */
  iniciarSubida(c: CuentaDescifrada, archivo: ArchivoVideo, meta: MetaPublicacion): Promise<Sesion>;
  /**
   * Al reanudar: cuántos bytes tiene la red. `null` = la sesión ya no sirve (venció o no se puede
   * retomar) y hay que abrir otra. Si la subida ya había terminado, devuelve el total con `idExterno`.
   */
  bytesRecibidos(c: CuentaDescifrada, s: Sesion, archivo: ArchivoVideo): Promise<ResultadoTramo | null>;
  /** Sube los bytes [desde, hasta) del archivo (leerlos con `leerTramo`). */
  subirTramo(c: CuentaDescifrada, s: Sesion, archivo: ArchivoVideo, desde: number, hasta: number): Promise<ResultadoTramo>;
  /** Después de subir todo (Facebook: upload_phase=finish). Debe ser idempotente. */
  cerrarSubida?(c: CuentaDescifrada, s: Sesion, meta: MetaPublicacion): Promise<void>;
  /** Estado del procesamiento en la red. */
  consultar(c: CuentaDescifrada, s: Sesion): Promise<Consulta>;
  /**
   * Publica lo ya procesado (Instagram: media_publish). Antes de publicar debe comprobar que no esté
   * ya publicado (corte entre la llamada y el guardado) para no duplicar.
   */
  publicar?(c: CuentaDescifrada, s: Sesion, meta: MetaPublicacion): Promise<{ idExterno: string; url?: string }>;
  /** Pone una miniatura propia al video ya subido (YouTube: thumbnails.set). Idempotente. */
  miniatura?(c: CuentaDescifrada, idExterno: string, jpeg: Buffer): Promise<void>;
  /**
   * Cifras de videos ya publicados (PUBLICAR.md §14), en lotes cuando la API lo permite. La llave del
   * mapa es el `idExterno` pedido; los que la red no reconoce no vienen. Un error de un video suelto no
   * corta los demás; auth y cuota sí se lanzan (los maneja quien llama).
   */
  estadisticas?(c: CuentaDescifrada, ids: string[]): Promise<Map<string, CifrasRed>>;
  /** Si a la cuenta le falta un permiso para alguna cifra: el aviso en palabras simples; si no, null. */
  permisoEstadisticas?(scopes: string): string | null;
}

/** Lo que leyó la red de un video. `idExterno`: el id con el que hay que guardarlo de ahora en más (TikTok). */
export interface CifrasRed {
  vistas: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  idExterno?: string;
}

/** Parte `xs` en lotes de `n`. */
export function lotes<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Si el scope está entre los concedidos (separados por espacio o coma). */
export const tieneScope = (scopes: string, s: string) => scopes.split(/[\s,]+/).includes(s);

/**
 * Error de una red, ya clasificado:
 * - auth: token vencido o revocado (401). El ejecutor refresca una vez y, si sigue, pide reconectar.
 * - cuota: 429 o cuota diaria agotada. El trabajo espera hasta `hasta` sin gastar intentos.
 * - red: cualquier otro error. El mensaje no debe llevar tokens.
 */
/** El sobre y la llave de una conexión por el puente (puente.ts). */
export interface PermisoPuente {
  sobre: string;
  llave: string;
}

export class ErrorRed extends Error {
  constructor(
    public tipo: "auth" | "cuota" | "red",
    mensaje: string,
    public hasta?: Date,
    public status?: number,
  ) {
    super(mensaje);
    this.name = "ErrorRed";
  }
}
