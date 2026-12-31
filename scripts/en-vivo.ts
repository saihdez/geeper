/**
 * «Geeper en vivo»: la web y el motor corriendo desde este repo, con los proyectos y las herramientas de
 * la app instalada. Lo que cambie cualquier sesión en esta carpeta se ve sin empaquetar ni subir nada.
 * La web se recarga sola; el motor se reinicia solo cuando no tiene un trabajo en marcha (reiniciarlo a
 * media tarea la dejaría «interrumpida»). Ver docs/EN-VIVO.md. Uso: pnpm tsx scripts/en-vivo.ts
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { entornoHijos, PLAZO_APAGAR_MS } from "../escritorio/reglas";

const REPO = path.resolve(__dirname, "..");
const casa = os.homedir();
const compartido = path.join(casa, ".local", "share", "geeper");
const MAC = process.platform === "darwin";
/** Los programas que trae el instalador (ffmpeg, uv, whisper): copiados una vez a esta carpeta o, en Mac, los de la app instalada. */
const recursos = [path.join(compartido, "recursos"), ...(MAC ? ["/Applications/Geeper.app/Contents/Resources/app/recursos"] : [])];
const PUERTO = Number(process.env.GEEPER_VIVO_PUERTO ?? 3300);
/** Dentro va la carpeta «Geeper» con los proyectos. Las dos variables sólo se cambian para probar. */
const documentos = process.env.GEEPER_VIVO_DOCUMENTOS ?? (MAC ? path.join(casa, "Documents") : casa);
const base = path.join(documentos, "Geeper", "geeper.db");
/** Para detenerlo desde fuera: `kill -INT` a este número. */
const ficha = path.join(compartido, `en-vivo-${PUERTO}.pid`);

const env: NodeJS.ProcessEnv = {
  ...entornoHijos(
    { raiz: REPO, documentos, appData: MAC ? path.join(casa, "Library", "Application Support", "Geeper") : path.join(casa, ".config", "Geeper"), plataforma: process.platform, puerto: PUERTO },
    process.env,
  ),
  NODE_ENV: "development",
  GEEPER_RECURSOS: recursos.find((d) => fs.existsSync(d)) ?? recursos[0],
};
delete env.ELECTRON_RUN_AS_NODE;
env.GEEPER_DATA = path.join(documentos, "Geeper");
env.GEEPER_DB = base;

const bin = (n: string) => path.join(REPO, "node_modules", ".bin", n);
const decir = (t: string) => console.log(`[en vivo] ${t}`);

/** Copia de la base antes de tocarla; se guardan las 10 más nuevas. */
async function respaldar(): Promise<void> {
  if (!fs.existsSync(base)) return;
  const carpeta = path.join(compartido, "respaldos-en-vivo");
  fs.mkdirSync(carpeta, { recursive: true });
  const db = new Database(base, { readonly: true });
  try {
    await db.backup(path.join(carpeta, `geeper-${new Date().toISOString().replace(/[:.]/g, "-")}.db`));
  } finally {
    db.close();
  }
  for (const v of fs.readdirSync(carpeta).sort().reverse().slice(10)) fs.rmSync(path.join(carpeta, v));
}

/** Lo mismo que hace la app al arrancar: crea las tablas que falten, sin cambiar ni borrar las que hay. */
function prepararBase(): void {
  const prisma = (...a: string[]) => execFileSync(bin("prisma"), a, { cwd: REPO, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  prisma("generate");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-esquema-"));
  try {
    const sql = prisma("migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script");
    fs.writeFileSync(path.join(tmp, "esquema.sql"), sql.slice(sql.indexOf("--")));
    execFileSync(bin("tsx"), ["escritorio/preparar-db.ts"], { cwd: REPO, env: { ...env, GEEPER_REPO: tmp }, stdio: "inherit" });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // Sólo avisa: una columna nueva en una tabla que ya existe pide una migración a mano.
  const falta = prisma("migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--script").trim();
  if (falta && !falta.startsWith("-- This is an empty migration")) decir(`AVISO: tu base no coincide con el esquema del código:\n${falta}`);
}

function trabajando(): boolean {
  try {
    const db = new Database(base, { readonly: true });
    try {
      // Lo recién pedido también cuenta: un trabajo puede encargar otro al terminar, y el reinicio lo cortaba al empezar.
      return (db.prepare(`SELECT COUNT(*) AS n FROM "Trabajo" WHERE "estado" = 'corriendo' OR ("estado" = 'pendiente' AND datetime("creado") > datetime('now', '-60 seconds'))`).get() as { n: number }).n > 0;
    } finally {
      db.close();
    }
  } catch {
    return true; // Si no se puede saber, no se reinicia.
  }
}

const hijos = new Map<string, ChildProcess>();
let apagando = false;
/** Cuándo cambió por última vez el código del motor; 0 = está al día. */
let cambio = 0;
let reiniciando = false;

function lanzar(nombre: string, comando: string, args: string[]): void {
  const p = spawn(bin(comando), args, { cwd: REPO, env, stdio: "inherit" });
  hijos.set(nombre, p);
  p.on("exit", (c) => {
    if (hijos.get(nombre) === p) hijos.delete(nombre);
    if (apagando && hijos.size === 0) salir();
    if (apagando || reiniciando) return;
    decir(`${nombre} terminó (${c ?? "señal"})`);
    // El motor puede caerse por código a medio escribir: vuelve cuando el código cambie otra vez.
    if (nombre === "web") apagar();
  });
}
const lanzarMotor = () => lanzar("motor", "tsx", ["worker/index.ts"]);

function reiniciarMotor(): void {
  cambio = 0;
  const p = hijos.get("motor");
  if (!p) return lanzarMotor();
  reiniciando = true;
  p.once("exit", () => {
    reiniciando = false;
    if (!apagando) lanzarMotor();
  });
  p.kill("SIGINT");
}

function salir(): never {
  // Sólo la ficha propia: un arranque rechazado no borra la del que ya está abierto.
  try {
    if (fs.readFileSync(ficha, "utf8") === String(process.pid)) fs.rmSync(ficha);
  } catch {
    // No llegó a anotarse.
  }
  process.exit();
}

function apagar(): void {
  if (apagando) return;
  apagando = true;
  if (hijos.size === 0) salir();
  for (const p of hijos.values()) p.kill("SIGINT");
  // El motor se toma hasta 12 s para dejar «interrumpido» lo que corría; pasado el plazo, se sale igual.
  setTimeout(salir, PLAZO_APAGAR_MS);
}

const libre = () =>
  new Promise<boolean>((ok) => {
    const s = net.createServer();
    s.once("error", () => ok(false));
    s.listen(PUERTO, "127.0.0.1", () => s.close(() => ok(true)));
  });

async function main() {
  // Con la app instalada abierta habría dos motores sobre la misma base.
  if (!(await libre())) throw new Error(`El puerto ${PUERTO} está ocupado: cierra Geeper (la app) o el modo en vivo que ya esté abierto.`);
  fs.mkdirSync(compartido, { recursive: true });
  fs.writeFileSync(ficha, String(process.pid));
  await respaldar();
  prepararBase();
  lanzar("web", "next", ["dev", "--hostname", "127.0.0.1", "--port", String(PUERTO)]);
  lanzarMotor();
  if (PUERTO === 3300) lanzar("puerta", "tsx", ["scripts/puerta-web.ts"]);

  for (const carpeta of ["src", "worker", "prisma"]) {
    fs.watch(path.join(REPO, carpeta), { recursive: true }, (_e, archivo) => {
      const a = String(archivo ?? "");
      if (a.startsWith("generated") || !/\.(ts|tsx|json|prisma)$/.test(a)) return;
      if (carpeta === "prisma") decir("Cambió el esquema de la base: cierra y vuelve a abrir Geeper en vivo.");
      else if (!a.startsWith("components") && !a.startsWith("app")) cambio = Date.now();
    });
  }
  // Se espera a que dejen de llegar cambios (varias sesiones escribiendo) y a que el motor esté libre.
  setInterval(() => {
    if (!cambio || reiniciando || apagando || Date.now() - cambio < 5000 || trabajando()) return;
    decir("El código del motor cambió: se reinicia");
    reiniciarMotor();
  }, 2000);
  decir(`Abierto en http://localhost:${PUERTO}`);
}

for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, apagar);
void main().catch((e: unknown) => {
  console.error(e);
  apagar();
  process.exitCode = 1;
});
