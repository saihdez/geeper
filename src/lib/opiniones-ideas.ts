/**
 * «Lo que otros pidieron»: las ideas públicas abiertas de Geeper, leídas una vez al día de la API pública de
 * GitHub, sin token y sin mandar nada de la persona. Ordenadas por cuánta gente las pidió (la marca
 * `<!-- geeper:personas=N -->` que pone el triaje). Ver docs/OPINIONES.md.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "./archivos";
import { dirDatos } from "./rutas";

export const REPO_PUBLICO = "saihdez/geeper";
const UN_DIA = 24 * 3600_000;
const UNA_HORA = 3600_000;
const MAX_IDEAS = 50;

export interface Idea {
  numero: number;
  titulo: string;
  resumen: string;
  personas: number;
}
interface Guardado {
  revisado: string;
  ideas: Idea[];
  error?: boolean;
}

const IssueGh = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullish(),
  pull_request: z.unknown().optional(),
});

/** El repo de donde leer (GEEPER_REPO_PUBLICO para probar); null si el envío está apagado. */
export function repoIdeas(env: Record<string, string | undefined> = process.env): string | null {
  if (env.GEEPER_BUZON === "0") return null;
  const r = env.GEEPER_REPO_PUBLICO ?? REPO_PUBLICO;
  return /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(r) ? r : REPO_PUBLICO;
}

/** De un issue público a lo que se muestra: el título y el primer párrafo, sin marcas ni la línea del conteo. */
export function ideaDe(i: z.infer<typeof IssueGh>): Idea {
  const cuerpo = i.body ?? "";
  const personas = Number(/<!-- geeper:personas=(\d+) -->/.exec(cuerpo)?.[1] ?? 0);
  const resumen = cuerpo
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\*\*Lo pidieron \d+ personas?\*\* desde Geeper\./g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .find(Boolean);
  return { numero: i.number, titulo: i.title.slice(0, 200), resumen: (resumen ?? "").slice(0, 280), personas };
}

const rutaCache = () => path.join(dirDatos(), "opiniones-ideas.json");

/** Las ideas, de la copia del día si está fresca. Nunca falla: sin red devuelve la última copia (o nada). */
export async function leerIdeas(o: { forzar?: boolean; hacerFetch?: typeof fetch; ahora?: number; env?: Record<string, string | undefined> } = {}): Promise<Idea[]> {
  const repo = repoIdeas(o.env);
  if (!repo) return [];
  const ahora = o.ahora ?? Date.now();
  let cache: Guardado | null = null;
  try {
    cache = JSON.parse(await fs.readFile(rutaCache(), "utf8")) as Guardado;
  } catch {
    // Sin copia todavía.
  }
  const edad = cache ? ahora - Date.parse(cache.revisado) : Infinity;
  if (cache && !o.forzar && edad >= 0 && edad < (cache.error ? UNA_HORA : UN_DIA)) return cache.ideas;
  try {
    const r = await (o.hacerFetch ?? fetch)(`https://api.github.com/repos/${repo}/issues?state=open&labels=idea&per_page=100`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "geeper" },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
    const texto = await r.text();
    if (texto.length > 2_000_000) throw new Error("respuesta demasiado grande");
    const lista = z.array(z.unknown()).parse(JSON.parse(texto));
    const ideas = lista
      .map((x) => IssueGh.safeParse(x))
      .flatMap((p) => (p.success && !p.data.pull_request ? [ideaDe(p.data)] : []))
      .sort((a, b) => b.personas - a.personas || b.numero - a.numero)
      .slice(0, MAX_IDEAS);
    await escribirAtomico(rutaCache(), JSON.stringify({ revisado: new Date(ahora).toISOString(), ideas } satisfies Guardado));
    return ideas;
  } catch {
    const ideas = cache?.ideas ?? [];
    await escribirAtomico(rutaCache(), JSON.stringify({ revisado: new Date(ahora).toISOString(), ideas, error: true } satisfies Guardado)).catch(() => {});
    return ideas;
  }
}
