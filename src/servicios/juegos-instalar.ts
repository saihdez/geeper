/**
 * «Preparar Juegos»: instala OpenGame y lo que necesita, sin tocar nada fuera de la carpeta de herramientas
 * (ni `npm link` ni paquetes globales). Cada paso se salta si ya está hecho, así que se puede repetir.
 *
 * 1. OpenGame en `<herramientas>/opengame`, fijado a OPENGAME_COMMIT, con `npm ci` y `npm run build`.
 *    onnxruntime-node (el recorte de fondo de OpenGame) se instala sin CUDA: va en CPU y deja la tarjeta.
 * 2. Las dependencias de la plantilla de juego en `<herramientas>/opengame-modulos` (Phaser, Vite, Vitest,
 *    node-canvas para sus pruebas), una vez: cada juego las enlaza con enlaces duros. Vite y Vitest van en
 *    la versión de HERRAMIENTAS_JUEGO, no en la de la plantilla (docs/DECISIONES.md §30).
 * 3. symusic en su propio entorno de Python, para pasar a WAV la música de los juegos. Fijado a 0.5.8 con
 *    numpy 1.x: symusic 0.6.0 falla al devolver el audio («Unable to convert function return value»).
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { MODULOS_JUEGO, OPENGAME_CLI, OPENGAME_COMMIT, OPENGAME_DIR, OPENGAME_REPO, PLANTILLAS_JUEGO, PYTHON_AUDIO_JUEGO, VENV_AUDIO_JUEGO } from "./juegos";
import { correr, type Registro } from "@/lib/proceso";
import { UV } from "@/lib/rutas";

const SYMUSIC = ["symusic==0.5.8", "numpy<2"];

/** Vite 8 arma un juego en ~1 s y con menos de la mitad de memoria que el Vite 6 de la plantilla. */
export const HERRAMIENTAS_JUEGO = { vite: "8.4.6", vitest: "4.1.12", "@vitest/coverage-v8": "4.1.12" };

/** El package.json de la plantilla con las versiones de HERRAMIENTAS_JUEGO. */
export function paqueteModulos(plantilla: string): string {
  const p = JSON.parse(plantilla) as { devDependencies?: Record<string, string> };
  return `${JSON.stringify({ ...p, devDependencies: { ...p.devDependencies, ...HERRAMIENTAS_JUEGO } }, null, 2)}\n`;
}

const entornoNpm = (): Record<string, string> => ({
  ONNXRUNTIME_NODE_INSTALL_CUDA: "skip",
  npm_config_onnxruntime_node_install_cuda: "skip",
  npm_config_update_notifier: "false",
  npm_config_fund: "false",
  npm_config_audit: "false",
});

export async function instalarJuegos(log: Registro, avance: (texto: string, p: number) => Promise<void> | void, signal?: AbortSignal): Promise<void> {
  const op = { log, signal, env: entornoNpm() };

  if (!existsSync(OPENGAME_CLI)) {
    await avance("Bajando el creador de juegos", 0.05);
    if (!existsSync(path.join(OPENGAME_DIR, ".git"))) {
      await fs.mkdir(path.dirname(OPENGAME_DIR), { recursive: true });
      await correr("git", ["clone", "--quiet", OPENGAME_REPO, OPENGAME_DIR], { ...op, timeout: 20 * 60_000 });
    }
    await correr("git", ["-C", OPENGAME_DIR, "fetch", "--quiet", "origin"], { ...op, timeout: 10 * 60_000, permitirFallo: true });
    await correr("git", ["-C", OPENGAME_DIR, "checkout", "--quiet", OPENGAME_COMMIT], { ...op, timeout: 60_000 });
    await avance("Instalando el creador de juegos (unos minutos)", 0.15);
    await correr("npm", ["ci", "--no-audit", "--no-fund"], { ...op, cwd: OPENGAME_DIR, timeout: 40 * 60_000 });
    await avance("Armando el creador de juegos", 0.45);
    await correr("npm", ["run", "build"], { ...op, cwd: OPENGAME_DIR, timeout: 30 * 60_000 });
    if (!existsSync(OPENGAME_CLI)) throw new Error("OpenGame se instaló pero no quedó su programa (dist/cli.js).");
  }

  const paquete = paqueteModulos(await fs.readFile(path.join(PLANTILLAS_JUEGO, "core", "package.json"), "utf8"));
  const instalado = await fs.readFile(path.join(MODULOS_JUEGO, "package.json"), "utf8").catch(() => null);
  if (instalado !== paquete || !existsSync(path.join(MODULOS_JUEGO, "node_modules", "phaser"))) {
    await avance("Instalando las piezas base de los juegos (Phaser)", 0.6);
    // Se instala aparte y se cambia al final: si falla o se cancela, sigue sirviendo lo que había.
    const nueva = `${MODULOS_JUEGO}.nueva`;
    const vieja = `${MODULOS_JUEGO}.vieja`;
    await fs.rm(nueva, { recursive: true, force: true });
    await fs.mkdir(nueva, { recursive: true });
    await fs.writeFile(path.join(nueva, "package.json"), paquete);
    await correr("npm", ["install", "--no-audit", "--no-fund"], { ...op, cwd: nueva, timeout: 30 * 60_000 });
    await fs.rm(vieja, { recursive: true, force: true });
    if (existsSync(MODULOS_JUEGO)) await fs.rename(MODULOS_JUEGO, vieja);
    await fs.rename(nueva, MODULOS_JUEGO);
    await fs.rm(vieja, { recursive: true, force: true });
  }

  if (!existsSync(PYTHON_AUDIO_JUEGO)) {
    await avance("Preparando la música de los juegos", 0.85);
    await correr(UV, ["venv", "--python", "3.12", VENV_AUDIO_JUEGO], { ...op, timeout: 15 * 60_000 });
    await correr(UV, ["pip", "install", "--python", PYTHON_AUDIO_JUEGO, ...SYMUSIC], { ...op, timeout: 15 * 60_000 });
  }
  // El banco de sonidos (MuseScore General, 38 MB, MIT) se baja ahora y no a mitad del primer juego.
  await correr(PYTHON_AUDIO_JUEGO, ["-I", "-c", "from symusic import BuiltInSF3; BuiltInSF3.MuseScoreGeneral().path(download=True)"], { ...op, timeout: 15 * 60_000 });
  await avance("Listo", 1);
}
