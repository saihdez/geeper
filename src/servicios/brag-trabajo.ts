/** El trabajo «brag.crear»: copia filtrada, Claude Code en su caja y el video en `_brag/<id>/salida`. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { versionesClaude } from "./claude-version";
import { dirBrag, dirBrags, FORMAS, type PedidoBrag } from "@/lib/brag";
import { ajustesCaja, argsClaudeBrag, entornoLimpio, faltaCaja, instruccionesBrag, programas, sistemaBrag } from "@/lib/brag-caja";
import { carpetaElegible, copiarCarpeta, lugares } from "@/lib/carpetas";
import { leerEventoClaude } from "./shady/texto";

export const TOPE_MS = 30 * 60 * 1000;
const ENTREGABLES = ["brag.mp4", "brag.jpg", "share-copy.txt"];

export interface HerramientasBrag {
  log: (m: string) => void;
  etapa: (e: string, progreso: number) => Promise<void>;
  signal: AbortSignal;
}

/** Todos los descendientes de un proceso: los programas de la caja pueden salirse de su grupo. */
export function descendientes(pid: number): number[] {
  const hijos = new Map<number, number[]>();
  for (const n of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(n)) continue;
    try {
      const s = fs.readFileSync(`/proc/${n}/stat`, "utf8");
      const padre = Number(s.slice(s.lastIndexOf(")") + 2).split(" ")[1]);
      hijos.set(padre, [...(hijos.get(padre) ?? []), Number(n)]);
    } catch {
      // Terminó mientras se leía.
    }
  }
  const todos: number[] = [];
  const pendientes = [pid];
  while (pendientes.length) {
    for (const h of hijos.get(pendientes.pop()!) ?? []) {
      todos.push(h);
      pendientes.push(h);
    }
  }
  return todos;
}

function matar(pid: number): void {
  for (const p of [...descendientes(pid), -pid, pid]) {
    try {
      process.kill(p, "SIGKILL");
    } catch {
      // Ya terminó.
    }
  }
}

function enPalabras(error: string): string {
  if (/limit|quota|rate/i.test(error)) return "Llegaste al límite de tu suscripción de Claude. Prueba más tarde.";
  if (/log ?in|auth|credential/i.test(error)) return "No hay una sesión de Claude iniciada. Entra a Claude Code y vuelve a pedirlo.";
  if (/sandbox|bwrap|bubblewrap|socat/i.test(error)) return "No arrancó la protección de tus archivos, así que no hice el video.";
  return "Claude no pudo terminar el video. Puedes pedirlo de nuevo.";
}

/** Qué se le muestra a la persona según lo que Claude está haciendo. */
function etapaDe(paso: string): string | null {
  if (/render|ffmpeg|hyperframes|brag\.mp4/i.test(paso)) return "Armando la imagen y el sonido";
  if (/^(Escribe|Cambia)/.test(paso)) return "Escribiendo las escenas";
  if (/^(Lee|Busca)/.test(paso)) return "Mirando tu carpeta";
  return null;
}

function correrClaude(trabajo: string, pedido: string, sistema: string, h: HerramientasBrag): Promise<void> {
  const p = programas();
  const claude = process.env.GEEPER_CLAUDE || "claude";
  const args = argsClaudeBrag({ ajustes: ajustesCaja(trabajo, p), sistema, modelo: process.env.GEEPER_BRAG_MODELO || "sonnet" });
  return new Promise((ok, mal) => {
    // `timeout` corta aunque el worker muera; el reloj de abajo mata además lo que se salga del grupo.
    const hijo = spawn("timeout", ["-k", "15", String(Math.ceil(TOPE_MS / 1000) + 60), claude, ...args], { cwd: trabajo, env: { ...entornoLimpio(trabajo, p), ...versionesClaude() }, detached: true, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const empezo = Date.now();
    let etapa = "Mirando tu carpeta";
    let final = "";
    let fallo = "";
    let errores = "";
    let cortado = "";
    const cortar = (por: string) => {
      cortado = por;
      if (hijo.pid) matar(hijo.pid);
    };
    const cancelar = () => cortar("Cancelado");
    h.signal.addEventListener("abort", cancelar, { once: true });
    const tope = setTimeout(() => cortar("Tardó demasiado y lo detuve. Prueba con una carpeta más chica."), TOPE_MS);
    createInterface({ input: hijo.stdout }).on("line", (linea) => {
      for (const e of leerEventoClaude(linea)) {
        h.log(`${e.tipo}: ${e.texto.slice(0, 500)}`);
        if (e.tipo === "error") fallo = e.texto;
        if (e.tipo === "fin") final = e.texto;
        etapa = (e.tipo === "herramienta" && etapaDe(e.texto)) || etapa;
        void h.etapa(etapa, Math.min(0.9, 0.05 + (Date.now() - empezo) / (20 * 60 * 1000)));
      }
    });
    hijo.stderr.on("data", (d: Buffer) => (errores = (errores + d.toString()).slice(-4000)));
    hijo.stdin.on("error", () => {});
    hijo.stdin.end(pedido);
    const cerrar = () => {
      clearTimeout(tope);
      h.signal.removeEventListener("abort", cancelar);
    };
    hijo.on("error", (e) => {
      cerrar();
      h.log(e.message);
      mal(new Error("No pude abrir Claude Code en esta PC."));
    });
    hijo.on("close", (codigo) => {
      cerrar();
      if (cortado) return mal(new Error(cortado));
      if (codigo === 0 && !fallo) return ok();
      h.log(errores);
      mal(new Error(enPalabras(`${fallo} ${errores} ${final}`)));
    });
    if (h.signal.aborted) cancelar();
  });
}

/** Borra las copias de trabajo que quedaron de un corte (sólo corre un video a la vez). */
function limpiarCopias(): void {
  if (!fs.existsSync(dirBrags())) return;
  for (const n of fs.readdirSync(dirBrags())) fs.rmSync(path.join(dirBrags(), n, "trabajo"), { recursive: true, force: true });
}

export async function crearBrag(id: string, pedido: PedidoBrag, h: HerramientasBrag): Promise<{ archivos: string[]; copiados: number; omitidos: number }> {
  const falta = faltaCaja();
  if (falta) throw new Error(falta);
  const skill = instruccionesBrag();
  limpiarCopias();
  const donde = await lugares();
  // Se vuelve a validar: la carpeta pudo cambiar desde que se pidió.
  const origen = await carpetaElegible(pedido.carpeta, donde);
  const trabajo = path.join(dirBrag(id), "trabajo");
  const salida = path.join(dirBrag(id), "salida");
  try {
    fs.mkdirSync(trabajo, { recursive: true });
    await h.etapa("Copiando tu carpeta (sin claves ni datos)", 0.02);
    const copia = await copiarCarpeta(origen, path.join(trabajo, "proyecto"), { datos: donde.datos, signal: h.signal });
    h.log(`Copiados ${copia.archivos} archivos; ${copia.omitidos} quedaron fuera.`);
    const texto = [
      `/brag-slim ./proyecto --format ${FORMAS[pedido.forma]} --duration ${pedido.segundos}`,
      pedido.pedido ? `Lo que pide la persona: ${pedido.pedido}` : "La persona no pidió nada en particular: muestra lo mejor de la carpeta.",
    ].join("\n");
    await correrClaude(fs.realpathSync(trabajo), texto, sistemaBrag(skill), h);

    const hecho = path.join(trabajo, "brag-output");
    const archivos: string[] = [];
    fs.mkdirSync(salida, { recursive: true });
    for (const n of ENTREGABLES) {
      const de = path.join(hecho, n);
      // Nada de enlaces: el video no puede apuntar a un archivo de fuera de la caja.
      if (!fs.existsSync(de) || !fs.lstatSync(de).isFile() || fs.realpathSync(path.dirname(de)) !== path.join(fs.realpathSync(trabajo), "brag-output")) continue;
      fs.copyFileSync(de, path.join(salida, n));
      archivos.push(n);
    }
    if (!archivos.includes("brag.mp4")) throw new Error("Claude terminó sin dejar el video. Puedes pedirlo de nuevo.");
    return { archivos, copiados: copia.archivos, omitidos: copia.omitidos };
  } finally {
    fs.rmSync(trabajo, { recursive: true, force: true });
  }
}
