/**
 * «Conectar esta computadora»: el único botón de Sistema → Computadoras. Instala Tailscale si falta, abre la página para
 * entrar, publica la puerta y deja que Geeper se abra al encender. Después las PC de la misma cuenta se unen solas
 * (worker/pcs-juntar.ts). Lo que no se puede evitar es el permiso del sistema para instalar y entrar con la cuenta.
 *
 * Tailscale se baja de su sitio oficial y no se instala sin su firma: la de Windows, la de Apple o, en Linux, la de su
 * repositorio, que comprueba su propio instalador.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alEncender } from "@/lib/actualizar-app";
import { abrirEnNavegador, datosLocales, LUGAR, type Lugar } from "@/lib/explorador";
import { comoAdministrador } from "@/lib/paquetes-sistema";
import { correr } from "@/lib/proceso";
import { conectarTailscale, estadoTailscale, rutaTailscale, SIN_PERMISO_LINUX, TAILSCALE_MUDO } from "@/lib/tailscale";
import { activar, type EstadoPcs } from "./equipo";

const SITIO = "https://pkgs.tailscale.com/stable/";
/** El identificador de Tailscale Inc. en las firmas de Apple. */
const FIRMA_APPLE = "W5364U7YZB";
/** Cuánto se espera a que la persona entre con su cuenta o acepte un permiso. */
const ESPERA_MS = 15 * 60_000;

const NO_BAJO = "No se pudo bajar Tailscale. Revisa tu internet y prueba otra vez.";
const NO_ORIGINAL = "Lo que se bajó no es el Tailscale original, así que no se instaló.";
const NO_PERMISO = "No se dio el permiso para instalar Tailscale. Prueba otra vez y acéptalo.";
const NO_INSTALO = "No se pudo instalar Tailscale. Instálalo desde tailscale.com y prueba otra vez.";
const NO_ENTRO = "Se acabó el tiempo para entrar en Tailscale. Prueba otra vez.";
const NO_CONECTO = "No se pudo conectar esta computadora. Prueba otra vez.";

class Problema extends Error {}

export type PasoConexion = "bajando" | "instalando" | "entrando" | "permiso" | "abriendo";
export interface Conexion {
  paso: PasoConexion;
  pct: number;
  /** La página que la persona tiene que aceptar; ya se abrió en su navegador. */
  enlace: string | null;
  error: string | null;
}
type EnCurso = Conexion & { termino: boolean };
const g = globalThis as typeof globalThis & { __conexionPcs?: EnCurso };

/** Lo que pinta Sistema → Computadoras. */
export interface EstadoPantalla extends EstadoPcs {
  conexion: Conexion | null;
  /** Geeper se abre al encender la computadora; null fuera de la app instalada. */
  alEncender: boolean | null;
}

/** En qué va; null si no hay nada en marcha ni un error que contar. */
export function estadoConexion(): Conexion | null {
  const c = g.__conexionPcs;
  return c && (!c.termino || c.error) ? { paso: c.paso, pct: c.pct, enlace: c.enlace, error: c.error } : null;
}

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// ---------- Instalar ----------

/** El instalador que toca, de la lista oficial de Tailscale; null si no hay para este equipo. */
export function instaladorPara(lugar: Lugar, arq: string, lista: unknown): string | null {
  const l = lista as { MSIs?: Record<string, unknown>; MacZips?: Record<string, unknown> } | null;
  const nombre = lugar === "mac" ? l?.MacZips?.["universal-package"] : l?.MSIs?.[arq === "arm64" ? "arm64" : "amd64"];
  return typeof nombre === "string" && /^[\w.-]+\.(msi|pkg)$/i.test(nombre) ? nombre : null;
}

async function bajar(dir: string, avance: (pct: number) => void): Promise<string> {
  try {
    const nombre = instaladorPara(LUGAR, process.arch, await (await fetch(`${SITIO}?mode=json`, { signal: AbortSignal.timeout(20_000) })).json());
    if (!nombre) throw new Error("sin instalador para este equipo");
    const r = await fetch(SITIO + nombre, { signal: AbortSignal.timeout(15 * 60_000) });
    if (!r.ok || !r.body) throw new Error(`respondió ${r.status}`);
    const total = Number(r.headers.get("content-length")) || 0;
    const destino = path.join(dir, nombre);
    const f = await fs.promises.open(destino, "wx");
    try {
      let llevo = 0;
      for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
        await f.writeFile(p);
        llevo += p.length;
        if (total) avance(Math.floor((llevo / total) * 100));
      }
    } finally {
      await f.close();
    }
    return destino;
  } catch (e) {
    console.error("[computadoras]", e);
    throw new Problema(NO_BAJO);
  }
}

// La ruta llega como argumento: así no se arma ningún comando con texto. PSModulePath: abierto desde PowerShell 7 hereda
// sus módulos, que éste no puede cargar, y no comprueba la firma. 3: la firma no es la suya; 5: dijo que no al permiso.
const GUION_WINDOWS = `$ErrorActionPreference='Stop'
$env:PSModulePath = "$PSHOME\\Modules"
$f = $args[0]
$s = Get-AuthenticodeSignature -LiteralPath $f
if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'O="?Tailscale Inc') { exit 3 }
try { $p = Start-Process msiexec.exe -Verb RunAs -Wait -PassThru -ArgumentList '/i', ('"' + $f + '"'), '/qn', '/norestart' } catch { exit 5 }
exit $p.ExitCode`;

async function instalarWindows(msi: string, dir: string): Promise<void> {
  const aWindows = async (r: string) => (LUGAR === "wsl" ? (await correr("wslpath", ["-w", r], { signal: null })).stdout.trim() : r);
  const guion = path.join(dir, "instalar.ps1");
  fs.writeFileSync(guion, GUION_WINDOWS);
  const r = await correr("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", await aWindows(guion), await aWindows(msi)], { permitirFallo: true, timeout: 10 * 60_000, signal: null });
  if (r.codigo === 3) throw new Problema(NO_ORIGINAL);
  if (r.codigo === 5 || r.codigo === 1602) throw new Problema(NO_PERMISO);
  // 3010: quedó instalado y Windows quiere reiniciar más tarde.
  if (r.codigo !== 0 && r.codigo !== 3010) throw new Error(`msiexec terminó con ${r.codigo}: ${r.stderr.slice(-500)}`);
}

/** ¿El paquete lo firmó Tailscale Inc. y Apple lo reconoce? */
export const firmadoPorTailscale = (salida: string): boolean => new RegExp(`^\\s*1\\. Developer ID Installer: Tailscale Inc\\.? \\(${FIRMA_APPLE}\\)`, "m").test(salida);

async function instalarMac(pkg: string): Promise<void> {
  const firma = await correr("/usr/sbin/pkgutil", ["--check-signature", pkg], { permitirFallo: true, timeout: 60_000, signal: null });
  if (firma.codigo !== 0 || !firmadoPorTailscale(firma.stdout)) throw new Problema(NO_ORIGINAL);
  // La ruta va como argumento y `quoted form` la protege. La contraseña la pide y la recibe macOS, no Geeper.
  const r = await correr("/usr/bin/osascript", [
    "-e", "on run argv", "-e", 'do shell script "/usr/sbin/installer -target / -pkg " & quoted form of (item 1 of argv) with prompt "Geeper va a instalar Tailscale para unir tus computadoras." with administrator privileges', "-e", "end run", pkg,
  ], { permitirFallo: true, timeout: 10 * 60_000, signal: null });
  if (r.codigo !== 0) throw /-128|-60005/.test(r.stderr) ? new Problema(NO_PERMISO) : new Error(r.stderr.slice(-500));
}

/** Deja que esta persona maneje Tailscale sin administrador (Linux). */
const usuarioLinux = () => { const u = os.userInfo().username; return /^[a-z_][\w.-]*\$?$/i.test(u) ? u : null; };
const darMando = (u: string) => `tailscale set --operator='${u}'`;

async function instalarLinux(): Promise<void> {
  const u = usuarioLinux();
  const r = await comoAdministrador(
    `set -e; d=$(mktemp -d); trap 'rm -rf "$d"' EXIT; if command -v curl >/dev/null; then curl -fsSL https://tailscale.com/install.sh -o "$d/i.sh"; else wget -qO "$d/i.sh" https://tailscale.com/install.sh; fi; sh "$d/i.sh"; if command -v systemctl >/dev/null; then systemctl enable --now tailscaled || true; fi; sleep 2; ${u ? darMando(u) : "true"}`,
    15 * 60_000,
  );
  if (!r) throw new Problema(NO_INSTALO);
  if (r.sinPermiso) throw new Problema(NO_PERMISO);
  if (r.codigo !== 0) throw new Error(r.salida.slice(-800));
}

export async function instalar(c: Conexion): Promise<void> {
  if (LUGAR === "linux") {
    c.paso = "instalando";
    await instalarLinux();
  } else {
    const dir = fs.mkdtempSync(path.join(LUGAR === "wsl" ? path.join(await datosLocales(), "Temp") : os.tmpdir(), "geeper-tailscale-"));
    try {
      const archivo = await bajar(dir, (pct) => (c.pct = pct));
      c.paso = "instalando";
      await (LUGAR === "mac" ? instalarMac(archivo) : instalarWindows(archivo, dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
    // En Mac la app tiene que estar abierta para que exista la conexión.
    if (LUGAR === "mac") await correr("/usr/bin/open", ["-g", "-a", "Tailscale"], { permitirFallo: true, timeout: 20_000, signal: null });
  }
  if (!rutaTailscale()) throw new Error("se instaló pero no aparece");
}

// ---------- Entrar y conectar ----------

function pedirQueAcepte(c: Conexion, url: string): void {
  if (c.enlace === url) return;
  c.enlace = url;
  void abrirEnNavegador(url).catch(() => undefined);
}

async function entrar(c: Conexion, nuevo: boolean): Promise<void> {
  const limite = Date.now() + ESPERA_MS;
  let intento: ReturnType<typeof conectarTailscale> | null = null;
  let dijo = "";
  let fallos = 0;
  let mando = false;
  // --unattended: en Windows sigue conectada aunque nadie haya abierto la app de Tailscale.
  let extra = nuevo && (LUGAR === "windows" || LUGAR === "wsl") ? ["--unattended"] : [];
  try {
    while (Date.now() < limite) {
      const e = await estadoTailscale();
      if (e.estado === "listo") return;
      c.paso = "entrando";
      if (!intento && e.responde && fallos < 4) {
        const actual = (intento = conectarTailscale(extra, (url) => pedirQueAcepte(c, url)));
        void actual.fin.then((x) => { if (intento === actual) { dijo = x; fallos++; extra = []; intento = null; } });
      } else if (!intento && LUGAR === "linux" && !mando && /denied|operator|root/i.test(dijo)) {
        mando = true;
        const u = usuarioLinux();
        const r = u ? await comoAdministrador(darMando(u), 2 * 60_000) : null;
        if (r?.codigo !== 0) throw new Problema(SIN_PERMISO_LINUX);
        fallos = 0;
      } else if (!intento && fallos >= 4) throw new Problema(TAILSCALE_MUDO);
      await pausa(1500);
    }
    throw new Problema(NO_ENTRO);
  } finally {
    const p = intento as ReturnType<typeof conectarTailscale> | null;
    intento = null;
    p?.proceso.kill();
  }
}

async function publicar(c: Conexion): Promise<void> {
  const limite = Date.now() + ESPERA_MS;
  let mando = false;
  while (Date.now() < limite) {
    try {
      const { permiso } = await activar();
      if (!permiso) return;
      c.paso = "permiso";
      pedirQueAcepte(c, permiso);
      await pausa(4000);
    } catch (e) {
      if (mando || !(e instanceof Error) || e.message !== SIN_PERMISO_LINUX) throw e;
      mando = true;
      const u = usuarioLinux();
      if (!u || (await comoAdministrador(darMando(u), 2 * 60_000))?.codigo !== 0) throw e;
    }
  }
  throw new Problema(NO_ENTRO);
}

async function conectar(c: Conexion): Promise<void> {
  // Con GEEPER_PCS_VECINAS (pruebas) no hay Tailscale.
  if (!process.env.GEEPER_PCS_VECINAS) {
    const nuevo = !rutaTailscale();
    if (nuevo) await instalar(c).catch((e: unknown) => { if (!(e instanceof Problema)) console.error("[computadoras]", e); throw e instanceof Problema ? e : new Problema(NO_INSTALO); });
    await entrar(c, nuevo);
  }
  c.paso = "abriendo";
  c.enlace = null;
  await publicar(c);
  // Para que ayude sin que nadie la prepare cada mañana. Si el sistema no deja, lo demás igual sirve.
  await alEncender(true).catch((e: unknown) => console.error("[computadoras]", e));
}

/** Empieza en segundo plano y vuelve enseguida; `estadoConexion` dice cómo va. */
export function empezarConexion(): void {
  if (g.__conexionPcs && !g.__conexionPcs.termino) return;
  const c: EnCurso = (g.__conexionPcs = { paso: rutaTailscale() || process.env.GEEPER_PCS_VECINAS ? "abriendo" : "bajando", pct: 0, enlace: null, error: null, termino: false });
  void conectar(c)
    .catch((e: unknown) => {
      console.error("[computadoras]", e);
      // Los de equipo.ts y tailscale.ts ya vienen escritos para la persona.
      c.error = e instanceof Error && e.message && !("code" in e) ? e.message : NO_CONECTO;
    })
    .finally(() => (c.termino = true));
}
