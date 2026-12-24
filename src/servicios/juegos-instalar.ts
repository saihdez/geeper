/**
 * «Preparar Juegos»: instala OpenGame y lo que necesita, sin tocar nada fuera de la carpeta de herramientas
 * (ni `npm link` ni paquetes globales). Cada paso se salta si ya está hecho, así que se puede repetir.
 *
 * 1. OpenGame en `<herramientas>/opengame`, fijado a OPENGAME_COMMIT, con `npm ci` y `npm run build`.
 *    onnxruntime-node (el recorte de fondo de OpenGame) se instala sin CUDA: va en CPU y deja la tarjeta.
 * 2. Las dependencias de la plantilla de juego en `<herramientas>/opengame-modulos` (Phaser, Vite, Vitest,
 *    node-canvas para sus pruebas), una vez: cada juego las enlaza con enlaces duros.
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

  if (!existsSync(path.join(MODULOS_JUEGO, "node_modules", "phaser"))) {
    await avance("Instalando las piezas base de los juegos (Phaser)", 0.6);
    await fs.mkdir(MODULOS_JUEGO, { recursive: true });
    await fs.copyFile(path.join(PLANTILLAS_JUEGO, "core", "package.json"), path.join(MODULOS_JUEGO, "package.json"));
    await correr("npm", ["install", "--no-audit", "--no-fund"], { ...op, cwd: MODULOS_JUEGO, timeout: 30 * 60_000 });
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
