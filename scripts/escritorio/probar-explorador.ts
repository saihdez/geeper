/**
 * Prueba de verdad, en este equipo, que Geeper instale rustyfiles y lo deje como explorador predeterminado, y que abra
 * una carpeta. Cambia el explorador del equipo: sólo para las máquinas de GitHub (.github/workflows/explorador.yml).
 */
import { spawn } from "node:child_process";
import os from "node:os";
import { LUGAR, ordenExplorador, rutaRustyfiles } from "@/lib/explorador";
import { estadoExplorador, instalarExplorador } from "@/lib/instalar-explorador";
import { correr } from "@/lib/proceso";

if (!process.env.GITHUB_ACTIONS) throw new Error("Esta prueba cambia el explorador del equipo: sólo corre en GitHub.");
const exigir = (bien: boolean, que: string) => {
  if (!bien) throw new Error(`FALLÓ: ${que}`);
  console.log(`bien: ${que}`);
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const leer = async (cmd: string, args: string[]) => (await correr(cmd, args, { permitirFallo: true, timeout: 30_000, signal: null })).stdout.trim();

// Las máquinas de GitHub comparten el límite de consultas anónimas: la prueba se identifica con el permiso del flujo.
const pedir = globalThis.fetch;
globalThis.fetch = (url, op) => {
  if (!process.env.GITHUB_TOKEN || !String(url).startsWith("https://api.github.com/")) return pedir(url, op);
  const headers = new Headers(op?.headers);
  headers.set("authorization", `Bearer ${process.env.GITHUB_TOKEN}`);
  return pedir(url, { ...op, headers });
};

const deCarpetas = () => leer("xdg-mime", ["query", "default", "inode/directory"]);

async function main() {
  // Con «no-sirve»: en este equipo rustyfiles no puede abrir, y Geeper tiene que decirlo y no cambiar nada.
  const noSirve = process.argv[2] === "no-sirve";
  if (noSirve && LUGAR === "mac") return exigir(!(await estadoExplorador()).disponible, "en este macOS no se ofrece");
  const antes = LUGAR === "linux" ? await deCarpetas() : "";
  instalarExplorador();
  for (let fase = ""; fase !== "lista"; await esperar(500)) {
    const e = await estadoExplorador();
    if (noSirve && e.fase === "error") {
      exigir(/le falta esto/.test(e.detalle), e.detalle);
      return exigir(!(await rutaRustyfiles()) && (await deCarpetas()) === antes, "no cambia nada");
    }
    if (e.fase === "error") throw new Error(`FALLÓ: instalar (${e.detalle})`);
    if (e.fase !== fase) console.log((fase = e.fase));
  }
  const programa = await rutaRustyfiles();
  exigir(!!programa, `rustyfiles queda instalado en ${programa}`);
  if (LUGAR === "mac") exigir((await leer("defaults", ["read", "-g", "NSFileViewer"])) === "com.rustyfiles.mac", "«Mostrar en Finder» pasa a rustyfiles");
  if (LUGAR === "linux") exigir((await deCarpetas()) === "com.rustyfiles.linux.desktop", "las carpetas se abren con rustyfiles");
  if (LUGAR === "windows") {
    await esperar(5000);
    exigir(/rustyfiles/i.test(await leer("tasklist", ["/FI", "IMAGENAME eq rustyfiles.exe"])), "rustyfiles se abre para preguntar si es el predeterminado");
    return;
  }
  const [cmd, args] = ordenExplorador(LUGAR, os.homedir(), false, programa);
  const p = spawn(cmd, args, { stdio: "inherit" });
  let salio: number | null = null;
  p.once("error", () => { salio = 1; }).once("exit", (c) => { salio = c ?? 1; });
  await esperar(8000);
  // En Mac `open` termina enseguida; en Linux es el propio programa y tiene que seguir abierto.
  exigir(LUGAR === "mac" ? salio === 0 && !!(await leer("pgrep", ["-f", "MacOS/RustyFiles"])) : salio === null, "abre una carpeta y sigue abierto");
}

void main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
