/**
 * Al publicar una versión: cierra los issues públicos que entraron en ella y avisa a quienes los pidieron
 * (en su app ven «Lo que pediste ya está»). Paso 4 de «Publicar una versión» en docs/EN-VIVO.md.
 *
 *   GEEPER_BUZON_REPO=saihdez/geeper-buzon GEEPER_REPO_PUBLICO=saihdez/geeper \
 *     pnpm tsx scripts/opiniones/cerrar-version.ts 0.1.123 [--ensayo] [--desde <commit>]
 *
 * Busca `Refs #N` en los commits desde la versión anterior (lo recuerda en
 * ~/.local/share/geeper/opiniones/ultima-version.json; la primera vez, los últimos 300 commits) y cierra
 * sólo los que tienen la etiqueta `lista-para-version`: así repasar un commit viejo no cierra nada de más.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ghFalso, ghReal } from "./gh";
import { conMarca, etiquetasCon, leerMensaje, type Accion, type Gh } from "./triaje";

/** Los números de `Refs #N` (también «refs», «Ref #N» y varios en una línea: «Refs #3, #4»). */
export function referencias(mensajes: string): number[] {
  const nums = new Set<number>();
  for (const linea of mensajes.split("\n")) {
    const m = /^\s*refs?\b[:\s]*((?:#\d{1,9}[\s,y]*)+)/i.exec(linea);
    if (m) for (const n of m[1]!.matchAll(/#(\d{1,9})/g)) nums.add(Number(n[1]));
  }
  return [...nums].sort((a, b) => a - b);
}

interface IssueGh {
  number: number;
  state: string;
  body?: string | null;
  labels: (string | { name?: string })[];
  pull_request?: unknown;
}
const nombres = (i: IssueGh) => i.labels.map((l) => (typeof l === "string" ? l : (l.name ?? "")));

export async function cerrarVersion(o: { gh: Gh; buzon: string; publico: string; version: string; numeros: number[]; ensayo: boolean }): Promise<Accion[]> {
  if (!/^\d+\.\d+\.\d+$/.test(o.version)) throw new Error(`«${o.version}» no es una versión x.y.z.`);
  const acciones: Accion[] = [];
  for (const n of o.numeros) {
    let issue: IssueGh;
    try {
      issue = (await o.gh.pedir("GET", `/repos/${o.publico}/issues/${n}`)) as IssueGh;
    } catch {
      continue; // Un #N de otra cosa (un PR, un número que no existe): se salta.
    }
    if (issue.pull_request || issue.state !== "open" || !nombres(issue).includes("lista-para-version")) continue;
    acciones.push({ repo: "publico", numero: n, que: `cerrado: ya está en la versión ${o.version}` });
    if (!o.ensayo) {
      await o.gh.pedir("POST", `/repos/${o.publico}/issues/${n}/comments`, { body: `Ya está en la versión ${o.version}.` });
      const labels = [...nombres(issue).filter((e) => e !== "lista-para-version" && !e.startsWith("version:")), `version:${o.version}`];
      await o.gh.pedir("PATCH", `/repos/${o.publico}/issues/${n}`, { state: "closed", state_reason: "completed", labels });
    }
    // Los mensajes del buzón que se sumaron a esta idea pasan a «hecha» con la versión.
    const mensajes: IssueGh[] = [];
    for (let pagina = 1; ; pagina++) {
      const lista = (await o.gh.pedir("GET", `/repos/${o.buzon}/issues?state=all&labels=${encodeURIComponent(`publico:${n}`)}&per_page=100&page=${pagina}`)) as IssueGh[];
      mensajes.push(...lista);
      if (lista.length < 100) break;
    }
    for (const crudo of mensajes) {
      const m = leerMensaje({ ...crudo, title: "", created_at: "", state: crudo.state === "closed" ? "closed" : "open" });
      if (m.etiquetas.includes("estado:descartada") || m.etiquetas.includes("estado:hecha")) continue;
      acciones.push({ repo: "buzon", numero: m.numero, que: `hecha en ${o.version}` });
      if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${o.buzon}/issues/${m.numero}`, { labels: etiquetasCon(m.etiquetas, ["estado:hecha", `version:${o.version}`]), body: conMarca(m.cuerpo, "publico", String(n)), state: "closed" });
    }
  }
  return acciones;
}

const REGISTRO_REAL = path.join(os.homedir(), ".local", "share", "geeper", "opiniones", "ultima-version.json");

interface Argumentos {
  ensayo: boolean;
  falso: boolean;
  desdeArg: string | undefined;
  version: string;
  buzon: string;
  publico: string;
  registro: string;
}

/** Lee la línea de comandos y el entorno; lanza el error de uso que corresponda. */
function leerArgumentos(args: string[]): Argumentos {
  const ensayo = args.includes("--ensayo");
  const falso = args.includes("--falso");
  const desdeArg = args.includes("--desde") ? args[args.indexOf("--desde") + 1] : undefined;
  const version = args.find((a) => /^\d+\.\d+\.\d+$/.test(a));
  if (!version) throw new Error("Uso: cerrar-version.ts <x.y.z> [--ensayo] [--desde <commit>]");
  const buzon = process.env.GEEPER_BUZON_REPO ?? (falso ? "falso/geeper-buzon" : "");
  const publico = process.env.GEEPER_REPO_PUBLICO ?? (falso ? "falso/geeper" : "");
  if (!buzon || !publico) throw new Error("Faltan GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO.");
  // Con --falso todo queda en GEEPER_DATA, sin tocar el registro de verdad.
  const registro = falso ? path.join(process.env.GEEPER_DATA ?? "", "opiniones-ultima-version.json") : REGISTRO_REAL;
  if (falso && !process.env.GEEPER_DATA) throw new Error("--falso necesita GEEPER_DATA.");
  if (desdeArg !== undefined && !/^[\w./-]{1,100}$/.test(desdeArg)) throw new Error("--desde no parece un commit.");
  return { ensayo, falso, desdeArg, version, buzon, publico, registro };
}

/** El commit desde el que mirar: el de `--desde` o el que dejó la última versión (si lo hay). */
function commitDesde(desdeArg: string | undefined, registro: string): string | undefined {
  if (desdeArg) return desdeArg;
  try {
    return (JSON.parse(fs.readFileSync(registro, "utf8")) as { commit?: string }).commit;
  } catch {
    return undefined; // Primera vez: los últimos 300 commits.
  }
}

async function main() {
  const { ensayo, falso, desdeArg, version, buzon, publico, registro } = leerArgumentos(process.argv.slice(2));
  const desde = commitDesde(desdeArg, registro);
  const rango = desde ? [`${desde}..HEAD`] : ["-n", "300", "HEAD"];
  const mensajes = execFileSync("git", ["log", "--format=%B", ...rango], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const numeros = referencias(mensajes);
  console.log(`Commits ${desde ? `desde ${desde.slice(0, 7)}` : "(últimos 300)"}: ${numeros.length ? numeros.map((n) => `#${n}`).join(" ") : "ningún Refs #N"}`);

  const gh = falso ? ghFalso(process.env.GEEPER_DATA ?? "", buzon, publico) : ghReal;
  const acciones = await cerrarVersion({ gh, buzon, publico, version, numeros, ensayo });
  for (const a of acciones) console.log(`${a.repo} #${a.numero}: ${a.que}`);
  if (!acciones.length) console.log("Nada que cerrar (ningún issue con «lista-para-version» entre esos).");
  if (ensayo) return console.log("(ensayo: no se cambió nada)");
  const cabeza = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  fs.mkdirSync(path.dirname(registro), { recursive: true });
  fs.writeFileSync(registro, `${JSON.stringify({ version, commit: cabeza, cuando: new Date().toISOString() }, null, 2)}\n`);
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("cerrar-version")) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
