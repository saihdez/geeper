/**
 * Tailscale en cualquier sistema: si está instalado y conectado, qué otras computadoras ve y publicar un puerto
 * local sólo para ellas (`tailscale serve`). Lo usan «Teléfono» (DECISIONES.md §140) y «Computadoras» (§169).
 *
 * Geeper lo instala y abre la página para entrar (src/servicios/pcs/conectar.ts); la cuenta la pone la persona ahí, y una
 * sesión que ya existe no se cambia. En WSL se usa el Tailscale de Windows, que llega a WSL por 127.0.0.1.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import { LUGAR, type Lugar } from "./explorador";

const LUGARES: Record<Lugar, string[]> = {
  wsl: ["/mnt/c/Program Files/Tailscale/tailscale.exe"],
  windows: ["C:\\Program Files\\Tailscale\\tailscale.exe"],
  mac: ["/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale"],
  linux: ["/usr/bin/tailscale", "/usr/local/bin/tailscale"],
};

/** El programa de Tailscale, o null si no está instalado. */
export const rutaTailscale = (): string | null => LUGARES[LUGAR].find((r) => fs.existsSync(r)) ?? null;

/** Corre Tailscale y devuelve todo lo que dijo, también si falló: sus avisos (un permiso que falta) salen por error. */
export function tailscale(args: string[], timeout: number): Promise<string> {
  const programa = rutaTailscale();
  if (!programa) return Promise.resolve("");
  return new Promise((ok) =>
    // En Mac el programa es la app: sin TAILSCALE_BE_CLI, lanzado desde otra app puede abrir la ventana.
    execFile(programa, args, { encoding: "utf8", timeout, windowsHide: true, maxBuffer: 20_000_000, env: { ...process.env, TAILSCALE_BE_CLI: "1" } }, (_e, salida, error) => ok(`${salida}\n${error}`)));
}

const ENLACE_ENTRAR = /https:\/\/login\.tailscale\.com\/\S+/;

/** Conecta esta PC. Si hay que entrar con una cuenta, `enlace` recibe la página y el programa espera a que se acepte. */
export function conectarTailscale(extra: string[], enlace: (url: string) => void): { proceso: ChildProcess; fin: Promise<string> } {
  const proceso = spawn(rutaTailscale()!, ["up", ...extra], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, TAILSCALE_BE_CLI: "1" } });
  let dijo = "";
  for (const s of [proceso.stdout!, proceso.stderr!]) s.on("data", (d: Buffer) => {
    dijo = (dijo + d.toString()).slice(-8000);
    // Con el fin de línea: a medias el enlace saldría cortado.
    const url = ENLACE_ENTRAR.exec(dijo);
    if (url && /\s/.test(dijo[url.index + url[0].length] ?? "")) enlace(url[0]);
  });
  return { proceso, fin: new Promise((ok) => { proceso.once("error", (e) => ok(e.message)); proceso.once("close", () => ok(dijo)); }) };
}

export const FALTA_TAILSCALE = "Falta Tailscale en esta PC. Instálalo desde tailscale.com, entra con tu cuenta y prueba otra vez.";
export const TAILSCALE_MUDO = "Tailscale no respondió. Ábrelo en esta PC, revisa que esté conectado y prueba otra vez.";
export const TAILSCALE_OCUPADO = "Tailscale ya publica otra cosa en esta PC, así que no la cambié. Quítala de Tailscale y prueba otra vez.";
export const SIN_PERMISO_LINUX = "Tailscale necesita permiso para esto. Abre una terminal, escribe: sudo tailscale set --operator=$USER y prueba otra vez.";

export interface EquipoTailscale {
  nombre: string;
  /** Nombre completo en la red privada (equipo.red.ts.net), sin el punto final. */
  dns: string;
  ip: string;
  enLinea: boolean;
  /** Es de la misma cuenta que esta PC: ni compartida por otra persona ni de una etiqueta del administrador. */
  mia: boolean;
}

export interface EstadoTailscale {
  estado: "falta" | "sin-conectar" | "listo";
  /** Ya contesta, aunque falte entrar. */
  responde: boolean;
  yo: EquipoTailscale | null;
  otras: EquipoTailscale[];
}

interface Nodo { HostName?: string; DNSName?: string; OS?: string; TailscaleIPs?: string[] | null; Online?: boolean; ShareeNode?: boolean; UserID?: number; Tags?: string[] | null }

function equipo(n: Nodo | undefined, cuenta?: number): EquipoTailscale | null {
  const ip = n?.TailscaleIPs?.find((i) => i.includes("."));
  if (!n?.DNSName || !ip) return null;
  return { nombre: n.HostName || n.DNSName.split(".")[0]!, dns: n.DNSName.replace(/\.$/, "").toLowerCase(), ip, enLinea: n.Online === true, mia: !!cuenta && n.UserID === cuenta && !n.Tags?.length && !n.ShareeNode };
}

/** Lo que dice `tailscale status --json`. Los teléfonos y los equipos que miran uno compartido no cuentan. */
export function leerEstado(salida: string): EstadoTailscale {
  const nada: EstadoTailscale = { estado: "sin-conectar", responde: false, yo: null, otras: [] };
  try {
    const d = JSON.parse(salida.slice(salida.indexOf("{"), salida.lastIndexOf("}") + 1)) as { BackendState?: string; Self?: Nodo; Peer?: Record<string, Nodo> | null };
    const cuenta = d.Self?.Tags?.length ? undefined : d.Self?.UserID;
    const yo = equipo(d.Self, cuenta);
    if (d.BackendState !== "Running" || !yo) return { ...nada, responde: !!d.BackendState && d.BackendState !== "NoState" };
    const pcs = Object.values(d.Peer ?? {}).filter((n) => !n.ShareeNode && !/^(ios|android|tvos)$/i.test(n.OS ?? ""));
    return { estado: "listo", responde: true, yo, otras: pcs.map((n) => equipo(n, cuenta)).filter((e) => e !== null) };
  } catch {
    return nada;
  }
}

export async function estadoTailscale(): Promise<EstadoTailscale> {
  if (!rutaTailscale()) return { estado: "falta", responde: false, yo: null, otras: [] };
  return leerEstado(await tailscale(["status", "--json"], 8000));
}

// ---------- Publicar un puerto en la red privada ----------

/** Qué publica Tailscale en un puerto: "libre", "nuestro" si ya lleva a `destino` y "ocupado" si lleva a otra cosa. */
export function queHayEn(serve: string, puerto: number, destino: string): "libre" | "nuestro" | "ocupado" {
  try {
    const d = JSON.parse(serve.slice(serve.indexOf("{"), serve.lastIndexOf("}") + 1)) as { TCP?: Record<string, unknown>; Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }> };
    const sitio = Object.entries(d.Web ?? {}).find(([k]) => k.endsWith(`:${puerto}`))?.[1];
    if (sitio) return sitio.Handlers?.["/"]?.Proxy === destino ? "nuestro" : "ocupado";
    return d.TCP?.[String(puerto)] ? "ocupado" : "libre";
  } catch {
    return "libre";
  }
}

const mirar = async (puerto: number, destino: string) => queHayEn(await tailscale(["serve", "status", "--json"], 5000), puerto, destino);

/**
 * Publica 127.0.0.1:<puerto> en el mismo puerto, sólo para la red privada. Va por http: Tailscale ya cifra de punta a
 * punta, y así el nombre del equipo no queda en el registro público de certificados. `permiso`: el enlace que la
 * persona tiene que aceptar, si su cuenta lo pide.
 */
export async function publicarEnTailscale(puerto: number): Promise<{ permiso: string | null }> {
  if (!rutaTailscale()) throw new Error(FALTA_TAILSCALE);
  const destino = `http://127.0.0.1:${puerto}`;
  const hay = await mirar(puerto, destino);
  if (hay === "nuestro") return { permiso: null };
  if (hay === "ocupado") throw new Error(TAILSCALE_OCUPADO);
  const dijo = await tailscale(["serve", "--bg", `--http=${puerto}`, destino], 12_000);
  const permiso = ENLACE_ENTRAR.exec(dijo)?.[0];
  if (permiso) return { permiso };
  if ((await mirar(puerto, destino)) === "nuestro") return { permiso: null };
  throw new Error(LUGAR === "linux" && /denied|operator|root/i.test(dijo) ? SIN_PERMISO_LINUX : TAILSCALE_MUDO);
}

/** Deja de publicar el puerto, sólo si es lo que publicó Geeper. */
export async function quitarDeTailscale(puerto: number): Promise<void> {
  if (rutaTailscale() && (await mirar(puerto, `http://127.0.0.1:${puerto}`)) === "nuestro") await tailscale(["serve", `--http=${puerto}`, "off"], 8000);
}
