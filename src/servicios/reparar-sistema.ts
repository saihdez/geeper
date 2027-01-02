/**
 * «Arreglar todo» de Sistema: hace solo, uno tras otro, los arreglos seguros de lo que la revisión
 * encontró mal (encender Docker, levantar MoneyPrinterTurbo, instalar lo que falta). Nunca borra nada:
 * sin `docker compose down`, `prune` ni volúmenes. Las instalaciones largas arrancan y siguen solas.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import type { Chequeo, Reparo } from "./doctor";
import { sincronizadoresConError } from "./skills-al-dia";
import { prepararEstudio } from "@/lib/estudio";
import { correrHf } from "@/lib/hyperframes";
import { iniciarInstalacion } from "@/lib/instalar-photocraft";
import { iniciarInstalacionVectorcraft } from "@/lib/instalar-vectorcraft";
import { apiViva } from "@/lib/mpt";
import { correr } from "@/lib/proceso";
import { dirDatos, HYPERFRAMES_VERSION, MPT_DIR } from "@/lib/rutas";

export interface ResultadoReparo { reparo: Reparo; ok: boolean; texto: string }

/** En qué orden: primero Docker, después lo que vive dentro de él (pura). */
const ORDEN: Reparo[] = ["docker", "contenedores-mpt", "api-mpt", "carpeta-datos", "hyperframes", "photocraft", "vectorcraft", "estudio", "skills"];
export function reparosDe(chequeos: readonly Chequeo[]): Reparo[] {
  const hay = new Set(chequeos.filter((c) => c.reparo && (!c.ok || c.aviso)).map((c) => c.reparo!));
  return ORDEN.filter((r) => hay.has(r));
}

const DOCKER_DESKTOP = "/mnt/c/Program Files/Docker/Docker/Docker Desktop.exe";
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function docker(args: string[], timeout = 60_000) {
  return correr("docker", args, { permitirFallo: true, timeout }).catch((e: unknown) => ({ codigo: -1, stdout: "", stderr: e instanceof Error ? e.message : String(e) }));
}
async function dockerResponde() {
  return (await docker(["info", "--format", "{{.ServerVersion}}"], 15_000)).codigo === 0;
}

const CONTENEDORES = ["moneyprinterturbo-api", "moneyprinterturbo-webui", "mpt-ollama", "mpt-kokoro", "mpt-image-server"];

const ACCIONES: Record<Reparo, () => Promise<ResultadoReparo>> = {
  async docker() {
    if (await dockerResponde()) return { reparo: "docker", ok: true, texto: "Docker ya responde." };
    if (!existsSync(DOCKER_DESKTOP)) return { reparo: "docker", ok: false, texto: "No encontré Docker Desktop en Windows: hay que instalarlo." };
    await correr("powershell.exe", ["-NoProfile", "-Command", "Start-Process -FilePath 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe'"], { permitirFallo: true, timeout: 30_000 }).catch(() => null);
    for (let i = 0; i < 36; i++) {
      await esperar(5000);
      if (await dockerResponde()) return { reparo: "docker", ok: true, texto: "Encendí Docker Desktop." };
    }
    return { reparo: "docker", ok: false, texto: "Abrí Docker Desktop, pero todavía no responde. Espera a que diga «Engine running» y vuelve a revisar." };
  },
  async "contenedores-mpt"() {
    const levantados: string[] = [];
    const faltan: string[] = [];
    for (const c of CONTENEDORES) {
      const r = await docker(["inspect", "-f", "{{.State.Running}}", c]);
      if (r.codigo !== 0) faltan.push(c);
      else if (r.stdout.includes("false") && (await docker(["start", c])).codigo === 0) levantados.push(c);
    }
    // Los de la API y su web salen del compose de MoneyPrinterTurbo: si no existen, se crean (sin borrar nada).
    const deCompose = faltan.filter((c) => c.startsWith("moneyprinterturbo-"));
    if (deCompose.length && existsSync(MPT_DIR)) {
      const r = await correr("docker", ["compose", "up", "-d", "--no-build"], { cwd: MPT_DIR, permitirFallo: true, timeout: 300_000 }).catch(() => null);
      if (r?.codigo === 0) levantados.push(...deCompose);
    }
    const sinArreglo = faltan.filter((c) => !levantados.includes(c));
    if (sinArreglo.length) return { reparo: "contenedores-mpt", ok: false, texto: `Levanté ${levantados.length ? levantados.join(", ") : "nada"}; no existen ${sinArreglo.join(", ")} (hay que instalarlos).` };
    return { reparo: "contenedores-mpt", ok: true, texto: levantados.length ? `Levanté ${levantados.join(", ")}.` : "Los contenedores ya estaban corriendo." };
  },
  async "api-mpt"() {
    for (let i = 0; i < 6 && !(await apiViva()); i++) await esperar(5000);
    if (await apiViva()) return { reparo: "api-mpt", ok: true, texto: "MoneyPrinterTurbo responde." };
    await docker(["restart", "moneyprinterturbo-api"], 120_000);
    for (let i = 0; i < 12; i++) {
      await esperar(5000);
      if (await apiViva()) return { reparo: "api-mpt", ok: true, texto: "Reinicié MoneyPrinterTurbo y ya responde." };
    }
    return { reparo: "api-mpt", ok: false, texto: "Reinicié MoneyPrinterTurbo, pero no responde. Revisa su registro: docker logs --tail 50 moneyprinterturbo-api" };
  },
  async "carpeta-datos"() {
    await fs.mkdir(dirDatos(), { recursive: true });
    return { reparo: "carpeta-datos", ok: true, texto: "Creé la carpeta de datos." };
  },
  async hyperframes() {
    const r = await correrHf(["browser", "ensure"], { permitirFallo: true, timeout: 600_000 }).catch(() => null);
    return r?.codigo === 0
      ? { reparo: "hyperframes", ok: true, texto: `Dejé listo Hyperframes ${HYPERFRAMES_VERSION}.` }
      : { reparo: "hyperframes", ok: false, texto: "No pude preparar Hyperframes (necesita internet la primera vez)." };
  },
  async photocraft() {
    iniciarInstalacion();
    return { reparo: "photocraft", ok: true, texto: "Empecé a instalar PhotoCraft; sigue sola (unos minutos)." };
  },
  async vectorcraft() {
    iniciarInstalacionVectorcraft();
    return { reparo: "vectorcraft", ok: true, texto: "Empecé a instalar VectorCraft; sigue sola (unos minutos)." };
  },
  async estudio() {
    prepararEstudio();
    return { reparo: "estudio", ok: true, texto: "Empecé a preparar el estudio (voz, subtítulos y clips); sigue solo." };
  },
  async skills() {
    // Por su servicio, que trae el PATH y el candado de cada sincronizador.
    await Promise.all(sincronizadoresConError().map((n) => correr("systemctl", ["--user", "start", `skills-${n}.service`], { permitirFallo: true, timeout: 300_000 }).catch(() => null)));
    const siguen = sincronizadoresConError();
    return siguen.length
      ? { reparo: "skills", ok: false, texto: `Volví a traer las skills, pero siguen fallando: ${siguen.join(", ")}` }
      : { reparo: "skills", ok: true, texto: "Volví a traer las skills de los agentes y quedaron al día." };
  },
};

let enCurso: Promise<ResultadoReparo[]> | null = null;

/** Arregla, en orden, todo lo que sabe arreglar de esta revisión. Una sola vez a la vez. */
export function repararTodo(chequeos: readonly Chequeo[]): Promise<ResultadoReparo[]> {
  enCurso ??= (async () => {
    const hechos: ResultadoReparo[] = [];
    for (const r of reparosDe(chequeos)) {
      try {
        hechos.push(await ACCIONES[r]());
      } catch (e) {
        hechos.push({ reparo: r, ok: false, texto: e instanceof Error ? e.message : String(e) });
      }
      // Sin Docker no tiene sentido seguir con lo que vive dentro de él.
      if (r === "docker" && !hechos.at(-1)!.ok) break;
    }
    return hechos;
  })().finally(() => { enCurso = null; });
  return enCurso;
}
