/**
 * Sculta 0.4.6 (GPL-3.0-or-later, github.com/wrong-nebula/sculta): motor de modelado 3D en Rust compilado a
 * WebAssembly. Arma las formas de «Un objeto en 3D» (objetos3d.ts) en milisegundos y en el procesador; Blender
 * hace después el material, la luz, el movimiento y el render.
 *
 * No viaja dentro de Geeper ni es una dependencia: es un programa aparte, como Blender. Se baja del registro de
 * npm la primera vez que hace falta (1,6 MB, sin dependencias), verificado con la suma SHA-256 fijada aquí, a
 * `<herramientas>/sculta/<versión>`, y se corre con el Node de Geeper (en el escritorio, el de Electron con
 * ELECTRON_RUN_AS_NODE) como proceso hijo.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { crearInstalador, type EstadoInstalacion } from "./instalar-craft";
import { codigoObjeto } from "./objetos3d";
import type { Objeto3d } from "./escenas3d-catalogo";
import { correr, type Registro } from "./proceso";
import { ESTUDIO } from "./rutas";

export const SCULTA_VERSION = "0.4.6";
export const SCULTA_DIR = process.env.GEEPER_SCULTA_DIR ?? path.join(ESTUDIO, "sculta");
export const LICENCIA_SCULTA = "GPL-3.0-or-later (Sculta, wrong-nebula)";
const SHA256: Record<string, string> = { "0.4.6": "b9b839d7802572881ad0e5f0371e60c4f2e6b358c25f07c55e58190100a53420" };

/** El CLI de Sculta: GEEPER_SCULTA (un `sculta.mjs`) o el que bajó Geeper. */
export function cliSculta(): string {
  return process.env.GEEPER_SCULTA ?? path.join(SCULTA_DIR, "actual", "bin", "sculta.mjs");
}

/** Comando y entorno para correr `sculta <args>` con el Node de Geeper (función pura salvo el entorno). */
export function comandoSculta(args: string[], cli = cliSculta()): { cmd: string; args: string[]; env: Record<string, string> } {
  return { cmd: process.execPath, args: [cli, ...args], env: { ELECTRON_RUN_AS_NODE: "1" } };
}

export async function versionSculta(): Promise<string | null> {
  if (!existsSync(cliSculta())) return null;
  const c = comandoSculta(["--version"]);
  const r = await correr(c.cmd, c.args, { env: c.env, permitirFallo: true, timeout: 30_000 }).catch(() => null);
  const m = /sculta\s+(\d+\.\d+\.\d+)/i.exec(r?.stdout ?? "");
  return r?.codigo === 0 && m ? `Sculta ${m[1]}` : null;
}

const g = globalThis as unknown as { __instaladorSculta?: ReturnType<typeof crearInstalador> };
const instalador = () =>
  (g.__instaladorSculta ??= crearInstalador({
    app: "sculta",
    version: SCULTA_VERSION,
    base: "https://registry.npmjs.org/sculta-3d/-",
    archivo: `sculta-3d-${SCULTA_VERSION}.tgz`,
    sha256: SHA256[SCULTA_VERSION],
    raiz: "package",
    carpeta: SCULTA_DIR,
    verificar: versionSculta,
  }));

export function estadoInstalacionSculta(): EstadoInstalacion {
  return instalador().estado();
}

/** Lo instala si falta (una vez; si ya se está bajando, espera a esa). Devuelve el CLI. */
export async function asegurarSculta(log: Registro): Promise<string> {
  if (await versionSculta()) return cliSculta();
  log(`Instalando Sculta ${SCULTA_VERSION} (una sola vez, 1,6 MB)…`);
  const e = await instalador().esperar();
  if (e.fase !== "lista") throw new Error(`No se pudo preparar lo que arma los objetos 3D: ${e.detalle}`);
  return cliSculta();
}

/** El mensaje de error de Sculta (su JSON o la última línea) en una frase. */
function errorSculta(stdout: string, stderr: string): string {
  try {
    const j = JSON.parse(stdout) as { error?: string };
    if (j.error) return j.error;
  } catch {
    /* no era JSON */
  }
  return (stderr.trim().split("\n").at(-1) ?? "").slice(0, 200) || "sin detalle";
}

/**
 * Arma el objeto con Sculta en `dir`: deja `objeto.sculta` y `objeto.glb` (o, con `previa`, `previa.png`
 * de `tam` px, sin la lámina del texto). Devuelve la ruta del archivo hecho.
 */
export async function armarObjeto(
  id: Objeto3d,
  colores: { principal: string; acento: string },
  dir: string,
  op: { log: Registro; signal?: AbortSignal; previa?: boolean; tam?: number },
): Promise<string> {
  const cli = await asegurarSculta(op.log);
  await fs.mkdir(dir, { recursive: true });
  const fuente = path.join(dir, op.previa ? "previa.sculta" : "objeto.sculta");
  await fs.writeFile(fuente, codigoObjeto(id, colores, { zona: !op.previa }));
  const salida = path.join(dir, op.previa ? "previa.png" : "objeto.glb");
  // Se escribe aparte y se renombra al terminar bien: un corte a mitad nunca deja un archivo a medias con el
  // nombre bueno (la vista previa se sirve desde la caché si el archivo existe).
  const parcial = `${salida}.${process.pid}-${Date.now()}${path.extname(salida)}`;
  const args = op.previa
    ? ["eval", "--scene", "--render", parcial, "--view", "iso", "--size", String(op.tam ?? 384), "--json", fuente]
    : ["eval", "--scene", "--out", parcial, "--json", fuente];
  const c = comandoSculta(args, cli);
  try {
    const r = await correr(c.cmd, c.args, { env: c.env, signal: op.signal, permitirFallo: true, timeout: 60_000 });
    if (r.codigo !== 0 || !existsSync(parcial)) throw new Error(`No se pudo armar el objeto 3D (${errorSculta(r.stdout, r.stderr)}).`);
    await fs.rename(parcial, salida);
  } finally {
    await fs.rm(parcial, { force: true }).catch(() => {});
  }
  return salida;
}
