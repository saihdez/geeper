/**
 * Lo que hay que dejarle a ArtCraft en el equipo para que use a Geeper de motor. Son tres cosas, y ninguna
 * toca la sesión de su nube ni los archivos que la persona ya tenga en ArtCraft:
 *
 * 1. `~/Artcraft/settings/env_configs.json` con `localhost:12345`: es el ajuste del propio ArtCraft para
 *    hablarle a un servidor local. Si ya había uno distinto, se guarda al lado antes de cambiarlo.
 * 2. La cookie de sesión de esta PC en el archivo de cookies de ArtCraft (sólo se suma; ver `dejarSesion`).
 * 3. Un permiso en la copia de ArtCraft que instaló Geeper. Su política de contenido deja ver imágenes de
 *    cualquier parte, pero videos, audios y lecturas con fetch sólo de sus dominios: sin tocarla, un video
 *    hecho aquí no se reproduce dentro de ArtCraft. No se puede recompilar, así que se cambia en el
 *    programa un texto por otro del mismo largo: `https://www.googletagmanager.com` (medición de uso de
 *    Google, que sólo aparece en esa política) pasa a ser `http://localhost:12345`. El programa original
 *    queda al lado (`artcraft.original`) y con `GEEPER_ARTCRAFT_SIN_PERMISO=1` no se toca nada.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ATRIBUTOS_COOKIE, PUERTO_ARTCRAFT, VALOR_SESION } from "./puerta";

const casaDeArtcraft = () => process.env.GEEPER_ARTCRAFT_CASA ?? path.join(os.homedir(), "Artcraft");
/** Donde ArtCraft (su plugin de HTTP) guarda las cookies: la carpeta de caché de la app. */
const cacheDeArtcraft = () => path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "ai.artcraft.app");

/** Deja a ArtCraft apuntando a esta PC. Devuelve si hubo que cambiar algo. */
export async function apuntarAGeeper(casa = casaDeArtcraft()): Promise<boolean> {
  const destino = path.join(casa, "settings", "env_configs.json");
  let actual: Record<string, unknown> = {};
  try {
    actual = JSON.parse(await fs.readFile(destino, "utf8")) as Record<string, unknown>;
  } catch {
    // Sin archivo (lo normal) o ilegible: se escribe uno nuevo.
  }
  if (actual.storyteller_host === "localhost" && actual.storyteller_port === PUERTO_ARTCRAFT) return false;
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const respaldo = `${destino}.antes-de-geeper`;
  if (existsSync(destino) && !existsSync(respaldo)) await fs.copyFile(destino, respaldo);
  await fs.writeFile(destino, `${JSON.stringify({ version: "1", ...actual, storyteller_host: "localhost", storyteller_port: PUERTO_ARTCRAFT }, null, 2)}\n`);
  return true;
}

type CookieGuardada = { raw_cookie?: unknown; domain?: { HostOnly?: unknown } };
const esDeEstaPc = (c: unknown, nombre: string) => {
  const o = c as CookieGuardada | null;
  return o?.domain?.HostOnly === "localhost" && typeof o.raw_cookie === "string" && o.raw_cookie.startsWith(`${nombre}=`);
};

/** Las cookies de ArtCraft con la sesión de esta PC sumada; null si ya estaba. Las demás no se tocan. */
export function conSesionLocal(cookies: unknown[], ahora = Date.now()): unknown[] | null {
  if (cookies.some((c) => esDeEstaPc(c, "session"))) return null;
  const vence = new Date(ahora + 10 * 365 * 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
  const nuevas = ["session", "visitor"].map((n) => ({ raw_cookie: `${n}=${VALOR_SESION}; ${ATRIBUTOS_COOKIE}`, path: ["/", true], domain: { HostOnly: "localhost" }, expires: { AtUtc: vence } }));
  return [...cookies.filter((c) => !esDeEstaPc(c, "visitor")), ...nuevas];
}

/**
 * Deja la sesión de esta PC en las cookies de ArtCraft antes de abrirlo. Sin esto, la primera vez ArtCraft
 * pregunta por la sesión antes de haber hablado con Geeper y muestra «Create your account». Si el archivo
 * existe y no se entiende, no se toca (ArtCraft recibe la cookie igual en su primer pedido).
 */
export async function dejarSesion(cache = cacheDeArtcraft()): Promise<boolean> {
  const destino = path.join(cache, ".cookies");
  let cookies: unknown[] = [];
  let modo = 0o600;
  try {
    const leido: unknown = JSON.parse(await fs.readFile(destino, "utf8"));
    if (!Array.isArray(leido)) return false;
    cookies = leido;
    modo = (await fs.stat(destino)).mode & 0o777;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") return false;
  }
  const nuevas = conSesionLocal(cookies);
  if (!nuevas) return false;
  await fs.mkdir(cache, { recursive: true });
  await fs.writeFile(`${destino}.tmp`, JSON.stringify(nuevas), { mode: modo });
  await fs.rename(`${destino}.tmp`, destino);
  return true;
}

export const TEXTO_ORIGINAL = "https://www.googletagmanager.com";
export const TEXTO_NUEVO = `http://localhost:${PUERTO_ARTCRAFT}`.padEnd(TEXTO_ORIGINAL.length, " ");

function veces(b: Buffer, aguja: Buffer): number {
  let n = 0;
  for (let i = b.indexOf(aguja); i >= 0; i = b.indexOf(aguja, i + 1)) n++;
  return n;
}

/**
 * Los bytes del programa con el permiso puesto; «ya» si ya lo tenía; null si el texto no aparece exactamente
 * una vez (otra versión de ArtCraft: no se toca nada). Función pura.
 */
export function conPermisoLocal(programa: Buffer): Buffer | "ya" | null {
  const original = Buffer.from(TEXTO_ORIGINAL);
  const nuevo = Buffer.from(TEXTO_NUEVO);
  const n = veces(programa, original);
  if (n === 0) return veces(programa, nuevo) === 1 ? "ya" : null;
  if (n !== 1) return null;
  const copia = Buffer.from(programa);
  nuevo.copy(copia, programa.indexOf(original));
  return copia;
}

export type Permiso = "puesto" | "ya" | "apagado" | "no-se-pudo";

/** Pone el permiso en el programa instalado (una vez; después lo recuerda con una marca al lado). */
export async function permitirArchivosLocales(programa: string): Promise<Permiso> {
  if (process.env.GEEPER_ARTCRAFT_SIN_PERMISO === "1") return "apagado";
  const marca = `${programa}.permiso-local`;
  try {
    const { size } = await fs.stat(programa);
    if ((await fs.readFile(marca, "utf8").catch(() => "")) === String(size)) return "ya";
    const r = conPermisoLocal(await fs.readFile(programa));
    if (r === null) return "no-se-pudo";
    if (r !== "ya") {
      const original = `${programa}.original`;
      if (!existsSync(original)) await fs.copyFile(programa, original);
      // Se escribe aparte y se cambia de un golpe: si ArtCraft está abierto sigue con el suyo sin romperse.
      await fs.writeFile(`${programa}.nuevo`, r, { mode: 0o755 });
      await fs.rename(`${programa}.nuevo`, programa);
    }
    await fs.writeFile(marca, String(size));
    return r === "ya" ? "ya" : "puesto";
  } catch {
    return "no-se-pudo";
  }
}
