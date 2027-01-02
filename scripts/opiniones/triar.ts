/**
 * Ordena los mensajes nuevos de «Cuéntanos» (docs/OPINIONES.md). Herramienta del dueño: no va en la app.
 *
 *   GEEPER_BUZON_REPO=saihdez/geeper-buzon GEEPER_REPO_PUBLICO=saihdez/geeper pnpm tsx scripts/opiniones/triar.ts [--ensayo]
 *
 * --ensayo    no cambia nada: sólo escribe lo que haría.
 * --falso     usa el buzón de mentira de $GEEPER_DATA (buzon-falso.json y publico-falso.json), sin `gh`.
 * --sin-kev   no prende kev: los mensajes que hay que clasificar quedan para la próxima vuelta.
 *
 * Usa `gh` con la sesión del dueño y kev en CPU (http://127.0.0.1:8009). Si kev no está, lo prende y lo
 * apaga al terminar, sólo si lo prendió este script. Si no arranca, no toca nada y sale con código 0.
 * No corre si Geeper tiene un trabajo en marcha (kev ocupa ~17 GB de RAM). Resumen en
 * ~/.local/share/geeper/opiniones/ultimo.md.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ghFalso, ghReal } from "./gh";
import { resumenMd, triar, type Kev, type RespuestaKev } from "./triaje";

const args = new Set(process.argv.slice(2));
const ensayo = args.has("--ensayo");
const falso = args.has("--falso");
const KEV_URL = `http://127.0.0.1:${process.env.KEV_PUERTO ?? "8009"}`;
const KEV_BIN = path.join(os.homedir(), "dev", "video-tools", "bin", "kev");

const kevReal: Kev = {
  async decidir(texto, preguntas) {
    const r = await fetch(`${KEV_URL}/v1/systemone`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: texto, model: "kev-latest", questions: preguntas }),
      signal: AbortSignal.timeout(300_000),
    });
    if (!r.ok) throw new Error(`kev respondió ${r.status}`);
    return ((await r.json()) as { answers?: Record<string, RespuestaKev> }).answers ?? {};
  },
};

async function kevVivo(): Promise<boolean> {
  try {
    return (await fetch(`${KEV_URL}/v1/models`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

/** Prende kev en CPU si hace falta. Devuelve si quedó prendido y si lo prendió este script. */
async function asegurarKev(): Promise<{ listo: boolean; mio: boolean }> {
  if (await kevVivo()) return { listo: true, mio: false };
  if (!fs.existsSync(KEV_BIN)) return { listo: false, mio: false };
  console.log("Prendiendo kev en la CPU (~1 min)…");
  spawn(KEV_BIN, ["servir", "4b"], { stdio: "ignore", detached: true, env: { ...process.env, KEV_GPU: "0" } }).unref();
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    if (await kevVivo()) return { listo: true, mio: true };
  }
  return { listo: false, mio: true };
}

/** ¿Geeper está haciendo algo? Entonces hoy no se triaja (kev ocupa mucha memoria). */
async function geeperOcupado(): Promise<boolean> {
  try {
    const r = await fetch("http://127.0.0.1:3300/api/trabajos/activos", { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return true; // Responde pero con un error: mejor no estorbar.
    const d = (await r.json()) as { trabajos?: { estado: string }[] };
    if (!Array.isArray(d.trabajos)) return true;
    return d.trabajos.some((t) => t.estado === "corriendo" || t.estado === "pendiente");
  } catch (e) {
    // Geeper cerrado (nadie escucha): nada que estorbar. Cualquier otra cosa (tarda, respuesta rara): esperar.
    return !(e instanceof TypeError);
  }
}

async function main() {
  const buzon = process.env.GEEPER_BUZON_REPO ?? (falso ? "falso/geeper-buzon" : "");
  const publico = process.env.GEEPER_REPO_PUBLICO ?? (falso ? "falso/geeper" : "");
  if (!buzon || !publico) {
    console.error("Faltan GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO (por ejemplo saihdez/geeper-buzon y saihdez/geeper).");
    process.exit(1);
  }
  const datos = process.env.GEEPER_DATA;
  if (falso && !datos) {
    console.error("--falso necesita GEEPER_DATA (la carpeta con buzon-falso.json).");
    process.exit(1);
  }
  const salida = process.env.GEEPER_OPINIONES_RESUMEN ?? (falso ? path.join(datos!, "opiniones-ultimo.md") : path.join(os.homedir(), ".local", "share", "geeper", "opiniones", "ultimo.md"));
  const escribir = (md: string) => {
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    fs.writeFileSync(salida, md);
    console.log(md);
    console.log(`Resumen en ${salida}`);
  };

  if (!falso && (await geeperOcupado())) {
    console.log("Geeper tiene un trabajo en marcha: el triaje queda para la próxima vuelta.");
    return;
  }
  const gh = falso ? ghFalso(datos!, buzon, publico) : ghReal;
  if (!falso) {
    // Si el buzón no es privado (una variable mal puesta), no se escribe nada: ahí van textos de la gente.
    const info = (await gh.pedir("GET", `/repos/${buzon}`)) as { private?: boolean };
    if (info.private !== true) {
      console.error(`${buzon} no es privado: el triaje no escribe ahí. Revisa GEEPER_BUZON_REPO.`);
      process.exit(1);
    }
  }
  let kev: { listo: boolean; mio: boolean } = { listo: false, mio: false };
  if (!args.has("--sin-kev")) {
    kev = await asegurarKev();
    if (!kev.listo) {
      if (kev.mio) spawn(KEV_BIN, ["parar"], { stdio: "ignore" });
      escribir(`# Opiniones\n\n> kev no arrancó (mira «kev servir 4b» en una terminal). No se tocó nada.\n`);
      return;
    }
  }
  // Si systemd o la persona cortan la vuelta, kev se apaga igual (si lo prendió este script).
  const cortar = () => {
    if (kev.mio) spawn(KEV_BIN, ["parar"], { stdio: "ignore" });
    process.exit(130);
  };
  process.once("SIGTERM", cortar);
  process.once("SIGINT", cortar);
  try {
    const r = await triar({ buzon, publico, ensayo, gh, kev: kev.listo ? kevReal : null, topeSubida: args.has("--sin-tope") ? Infinity : undefined });
    escribir(resumenMd(r, { buzon, ensayo, cuando: new Date() }));
  } finally {
    if (kev.mio) spawn(KEV_BIN, ["parar"], { stdio: "ignore" });
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
