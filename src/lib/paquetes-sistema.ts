/**
 * Instala con un botón las piezas del sistema (paquetes de apt) que algunas apps necesitan, para que la
 * persona no tenga que abrir una terminal ni escribir `sudo`.
 *
 * Sólo instala paquetes de una lista cerrada (PERMITIDOS): la API recibe nombres de paquete, y un pedido
 * con cualquier otro se rechaza. Cómo consigue permiso de administrador, en orden:
 * 1. Geeper ya corre como administrador.
 * 2. WSL: `wsl.exe -u root` entra a la misma distribución como administrador sin pedir contraseña.
 * 3. `sudo` sin contraseña (`sudo -n`).
 * 4. Linux con escritorio: `pkexec`, que muestra su propia ventana para escribir la contraseña.
 * Si nada de eso sirve, la pantalla muestra el comando para correrlo a mano, como antes.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { correr } from "./proceso";
import { esWsl, SISTEMA } from "./plataforma";
import { PERMITIDOS, type EstadoPaquetes } from "./paquetes-permitidos";

export { PERMITIDOS, paquetesDeComando, type EstadoPaquetes } from "./paquetes-permitidos";

/** Lo que corre como administrador: instala y, si apt no encuentra el paquete, actualiza la lista y reintenta. */
export function guionInstalar(paquetes: string[]): string {
  if (!paquetes.length || paquetes.some((p) => !PERMITIDOS.has(p))) throw new Error("Esa pieza no se puede instalar desde Geeper.");
  const lista = paquetes.join(" ");
  return `export DEBIAN_FRONTEND=noninteractive; apt-get install -y ${lista} || { apt-get update && apt-get install -y ${lista}; }`;
}

type Via = "root" | "wsl" | "sudo" | "pkexec";

function enPath(nombre: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const p = dir && path.join(dir, nombre);
    if (p && existsSync(p)) return p;
  }
  return null;
}

/** Cómo conseguir permiso de administrador en esta computadora, o null si no hay forma sin terminal. */
async function viaAdmin(): Promise<Via | null> {
  if (SISTEMA !== "linux") return null;
  if (process.getuid?.() === 0) return "root";
  if (esWsl() && process.env.WSL_DISTRO_NAME && enPath("wsl.exe")) return "wsl";
  if (enPath("sudo")) {
    const r = await correr("sudo", ["-n", "true"], { permitirFallo: true, timeout: 5000, signal: null }).catch(() => null);
    if (r?.codigo === 0) return "sudo";
  }
  if (enPath("pkexec") && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) return "pkexec";
  return null;
}

const via = async () => (enPath("apt-get") ? viaAdmin() : null);

/** Corre un guion de Geeper como administrador (Linux). Nunca recibe texto de fuera. null: no hay cómo pedir permiso aquí. */
export async function comoAdministrador(guion: string, timeout: number): Promise<{ codigo: number; salida: string; sinPermiso: boolean } | null> {
  const v = await viaAdmin();
  if (!v) return null;
  const [cmd, args] = comandoPara(v, guion);
  const r = await correr(cmd, args, { permitirFallo: true, timeout, signal: null });
  return { codigo: r.codigo, salida: `${r.stdout}\n${r.stderr}`, sinPermiso: v === "pkexec" && (r.codigo === 126 || r.codigo === 127) };
}

function comandoPara(v: Via, guion: string): [string, string[]] {
  if (v === "root") return ["sh", ["-c", guion]];
  if (v === "wsl") return ["wsl.exe", ["-d", process.env.WSL_DISTRO_NAME!, "-u", "root", "--exec", "sh", "-c", guion]];
  if (v === "sudo") return ["sudo", ["-n", "sh", "-c", guion]];
  return ["pkexec", ["sh", "-c", guion]];
}

/** Error de apt en palabras para la persona (función pura). */
export function explicarFallo(salida: string, codigo: number, v: Via | null): string {
  if (/could not get lock|Unable to acquire the dpkg/i.test(salida)) return "Otra instalación del sistema está en curso. Espera un par de minutos y prueba de nuevo.";
  if (/Unable to locate package|has no installation candidate/i.test(salida)) return "Esta computadora no encontró esa pieza en su lista de programas.";
  if (/Temporary failure resolving|Could not resolve/i.test(salida)) return "No hay conexión a internet para bajar la pieza.";
  if (v === "pkexec" && (codigo === 126 || codigo === 127)) return "No se dio el permiso de administrador.";
  return "No se pudo instalar la pieza.";
}

interface Memoria {
  estados: Map<string, EstadoPaquetes>;
  enCurso: Promise<void> | null;
}
const g = globalThis as unknown as { __paquetesSistema?: Memoria };
const memoria = (): Memoria => (g.__paquetesSistema ??= { estados: new Map(), enCurso: null });
const clave = (paquetes: string[]) => [...paquetes].sort().join(" ");

/** Si Geeper puede instalar solo en esta computadora, y en qué va la instalación de esos paquetes. */
export async function estadoPaquetes(paquetes: string[]): Promise<{ puede: boolean; estado: EstadoPaquetes }> {
  return { puede: (await via()) !== null, estado: memoria().estados.get(clave(paquetes)) ?? { fase: "inactiva", detalle: "" } };
}

/** Empieza a instalar (una instalación a la vez: apt no admite dos); vuelve enseguida. */
export async function instalarPaquetes(paquetes: string[]): Promise<EstadoPaquetes> {
  const guion = guionInstalar(paquetes);
  const m = memoria();
  const k = clave(paquetes);
  if (m.enCurso) {
    const actual = m.estados.get(k);
    if (actual?.fase === "instalando") return actual;
    throw new Error("Ya se está instalando otra pieza. Espera a que termine.");
  }
  const v = await via();
  if (!v) throw new Error("En esta computadora hay que instalarla a mano desde una terminal.");
  m.estados.set(k, { fase: "instalando", detalle: v === "pkexec" ? "Escribe tu contraseña en la ventana que se abrió…" : "Instalando…" });
  const [cmd, args] = comandoPara(v, guion);
  m.enCurso = correr(cmd, args, { permitirFallo: true, timeout: 15 * 60_000, signal: null })
    .then((r) => {
      m.estados.set(k, r.codigo === 0 ? { fase: "lista", detalle: "Lista." } : { fase: "error", detalle: explicarFallo(`${r.stdout}\n${r.stderr}`, r.codigo, v) });
    })
    .catch((e: unknown) => {
      m.estados.set(k, { fase: "error", detalle: e instanceof Error && /timed? ?out|tiempo/i.test(e.message) ? "La instalación tardó demasiado." : "No se pudo instalar la pieza." });
    })
    .finally(() => {
      m.enCurso = null;
    });
  return m.estados.get(k)!;
}
