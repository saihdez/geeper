/**
 * yt-dlp al día sin que nadie lo piense. YouTube, TikTok e Instagram cambian seguido y una versión de hace dos
 * meses deja de abrir enlaces. Se actualiza una vez por semana (worker) y, si un enlace falla por algo que suele
 * arreglar una versión nueva, en ese momento (`ytdlp` en fuentes.ts). Si la nueva no arranca, vuelve la anterior.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { entornoUv } from "./estudio";
import { correr, type Registro } from "./proceso";
import { dirDatos, UV } from "./rutas";

const HORA = 3_600_000;
export const CADA_SEMANA = 7 * 24 * HORA;
/** Tras un fallo no se espera la semana, pero tampoco se pregunta por cada enlace. */
export const TRAS_FALLO = 6 * HORA;

const rutaEstado = () => path.join(dirDatos(), "ytdlp.json");

/** Fallos que suele arreglar una versión nueva; un video privado o borrado no lo es. */
export function esFalloDeVersion(salida: string): boolean {
  if (/private video|members[- ]only|not a bot|confirm your age|not available in your country|has been removed|unsupported url|No module named/i.test(salida)) return false;
  return /unable to extract|HTTP Error 403|nsig|signature extraction|requested format is not available|no video formats found|please report this issue/i.test(salida);
}

export async function toca(cada: number, ahora = Date.now()): Promise<boolean> {
  const revisado = await fs.readFile(rutaEstado(), "utf8").then((t) => Date.parse((JSON.parse(t) as { revisado: string }).revisado), () => NaN);
  return !(ahora - revisado < cada);
}

async function version(python: string): Promise<string | null> {
  const r = await correr(python, ["-I", "-c", "import yt_dlp; print(yt_dlp.version.__version__)"], { permitirFallo: true, timeout: 60_000 }).catch(() => null);
  return r?.codigo === 0 ? r.stdout.trim() : null;
}

let enCurso: Promise<string | null> | null = null;

/** Actualiza si toca. Devuelve la versión nueva, o null si no cambió nada (o no se pudo: sigue la que estaba). */
export function actualizarYtdlp(python: string, cada: number, log: Registro = () => {}): Promise<string | null> {
  enCurso ??= actualizar(python, cada, log).finally(() => { enCurso = null; });
  return enCurso;
}

async function actualizar(python: string, cada: number, log: Registro): Promise<string | null> {
  if (!(await toca(cada))) return null;
  const antes = await version(python);
  if (!antes) return null; // no está instalado: eso lo resuelve «Preparar el estudio»
  const instalar = (que: string, ...mas: string[]) => correr(UV, ["pip", "install", "--python", python, ...mas, que], { env: entornoUv(), permitirFallo: true, timeout: 5 * 60_000 });
  // Se anota antes de intentar: sin internet no se vuelve a probar con cada enlace.
  await escribirAtomico(rutaEstado(), JSON.stringify({ revisado: new Date().toISOString() }));
  const r = await instalar("yt-dlp[default]", "--upgrade-package", "yt-dlp");
  const despues = await version(python);
  if (!despues) {
    await instalar(`yt-dlp[default]==${antes}`, "--reinstall-package", "yt-dlp");
    log(`La versión nueva de yt-dlp no arrancó: volvió la ${antes}`);
    return null;
  }
  if (r.codigo !== 0) log("No se pudo actualizar yt-dlp; sigue la versión que estaba");
  if (despues === antes) return null;
  log(`yt-dlp actualizado: ${antes} → ${despues}`);
  return despues;
}
