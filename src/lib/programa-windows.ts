/**
 * Encontrar y abrir los programas de la terminal (Claude Code, Codex) también en Windows.
 *
 * En Windows, npm instala cada programa como un `.cmd`, y Node no abre un `.cmd` sin pasar por la consola
 * (`cmd.exe`). Pasar por la consola el texto de la persona no es seguro: un `&` o un `|` en el mensaje
 * se correría como otra orden. Por eso se lee qué `.js` abre ese `.cmd` y se corre directo, con el Node
 * de Geeper (el de Electron con ELECTRON_RUN_AS_NODE en la app de escritorio).
 */
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Variables de entorno (más laxo que NodeJS.ProcessEnv, que en Next pide NODE_ENV). */
type Entorno = Record<string, string | undefined>;

/** La ruta de un programa en Windows: nombre.exe o nombre.cmd en ~/.local/bin, la carpeta global de npm y el PATH. */
export function buscarPrograma(
  nombre: string,
  env: Entorno = process.env,
  home = os.homedir(),
  plataforma: NodeJS.Platform = process.platform,
  existe: (ruta: string) => boolean = existsSync,
): string | null {
  // Fuera de Windows cada programa ya se encuentra por su nombre.
  if (plataforma !== "win32") return null;
  const p = path.win32;
  const dirs = [p.join(home, ".local", "bin"), env.APPDATA ? p.join(env.APPDATA, "npm") : "", ...(env.PATH ?? env.Path ?? "").split(";")]
    .filter(Boolean);
  for (const d of dirs) {
    for (const ext of [".exe", ".cmd"]) {
      const ruta = p.join(d, nombre + ext);
      if (existe(ruta)) return ruta;
    }
  }
  return null;
}

/** El Claude Code de la persona: el fijado con GEEPER_CLAUDE, el que se encuentre en Windows o «claude». */
export function programaClaude(env: Entorno = process.env): string {
  return env.GEEPER_CLAUDE || buscarPrograma("claude", env) || "claude";
}

/** Cómo abrir `cmd` con `args` sin pasar por la consola (sólo cambia algo con un `.cmd` en Windows). */
export function comoAbrir<E extends Entorno>(
  cmd: string,
  args: string[],
  env: E,
  op: { plataforma?: NodeJS.Platform; leer?: (ruta: string) => string; node?: string } = {},
): { cmd: string; args: string[]; env: E } {
  const plataforma = op.plataforma ?? process.platform;
  if (plataforma !== "win32" || !/\.cmd$/i.test(cmd)) return { cmd, args, env };
  let texto: string;
  try {
    texto = (op.leer ?? ((r) => readFileSync(r, "utf8")))(cmd);
  } catch {
    return { cmd, args, env };
  }
  // El .cmd que escribe npm: "%_prog%"  "%dp0%\node_modules\paquete\bin\programa.js" %*
  const m = texto.match(/"%~?dp0%?\\+([^"%]+?\.[cm]?js)"/i);
  if (!m) return { cmd, args, env };
  const js = path.win32.join(path.win32.dirname(cmd), m[1]!);
  return { cmd: op.node ?? process.execPath, args: [js, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: "1" } as E };
}
