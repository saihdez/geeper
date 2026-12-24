/**
 * Varias cuentas de Claude (Claude Code) y de ChatGPT (Codex) en Geeper, independientes de la terminal.
 *
 * - «De la terminal» (id `terminal`) es la sesión que ya usan Claude Code y Codex en ~/.claude y ~/.codex.
 *   Geeper la usa tal cual, sin copiarla: dos copias de la misma sesión se desconectan entre sí al renovarse.
 *   Quitarla de Geeper sólo la oculta aquí; la terminal no se entera.
 * - Las que se agregan desde Geeper viven en su propia carpeta (~/.config/geeper/cuentas/<tipo>/<id>) y el
 *   programa las usa con CLAUDE_CONFIG_DIR o CODEX_HOME. Desconectarlas cierra esa sesión y borra su carpeta.
 *   Comparten con la terminal las instrucciones, skills, plugins, agentes y ajustes (enlaces), no la sesión.
 *
 * Elegir: `usar` es la cuenta preferida; con `saltar`, si una se queda sin uso se sigue con la siguiente.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { dirConfig } from "./redes/config";

export type TipoCuenta = "claude" | "chatgpt";
export const TIPOS_CUENTA: readonly TipoCuenta[] = ["claude", "chatgpt"];
export const TERMINAL = "terminal";

const Cuenta = z.object({ id: z.string().regex(/^[a-z0-9]{4,24}$/), nombre: z.string().max(60) });
const DeTipo = z.object({
  cuentas: z.array(Cuenta).default([]),
  /** «De la terminal» quitada de Geeper. */
  sinTerminal: z.boolean().default(false),
  usar: z.string().default(TERMINAL),
  saltar: z.boolean().default(true),
});
const Archivo = z.object({ claude: DeTipo.prefault({}), chatgpt: DeTipo.prefault({}) });
export type ListaCuentas = z.infer<typeof Archivo>;
export type CuentasDeTipo = z.infer<typeof DeTipo>;

export const rutaLista = () => path.join(dirConfig(), "cuentas-ia.json");
export const carpetaCuenta = (tipo: TipoCuenta, id: string) => path.join(dirConfig(), "cuentas", tipo, id);

export function leerLista(): ListaCuentas {
  try {
    return Archivo.parse(JSON.parse(fs.readFileSync(rutaLista(), "utf8")));
  } catch {
    return Archivo.parse({});
  }
}

export function guardarLista(lista: ListaCuentas): void {
  fs.mkdirSync(path.dirname(rutaLista()), { recursive: true });
  const tmp = `${rutaLista()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(lista, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, rutaLista());
}

/** Las cuentas que Geeper muestra y puede usar, «De la terminal» primero (pura). */
export function visibles(d: CuentasDeTipo): { id: string; nombre: string | null; terminal: boolean }[] {
  return [
    ...(d.sinTerminal ? [] : [{ id: TERMINAL, nombre: null, terminal: true }]),
    ...d.cuentas.map((c) => ({ id: c.id, nombre: c.nombre || null, terminal: false })),
  ];
}

/**
 * En qué orden probar las cuentas (pura): la elegida primero; con `saltar`, las demás detrás. Si la elegida ya
 * no está, la primera que quede.
 */
export function ordenDeUso(d: CuentasDeTipo): string[] {
  const ids = visibles(d).map((c) => c.id);
  if (!ids.length) return [];
  const primera = ids.includes(d.usar) ? d.usar : ids[0]!;
  return d.saltar ? [primera, ...ids.filter((id) => id !== primera)] : [primera];
}

/** Lo que hay que sumarle al entorno del programa para usar esa cuenta (nada para la de la terminal). */
export function entornoDeCuenta(tipo: TipoCuenta, id: string): Record<string, string> {
  if (id === TERMINAL) return {};
  const dir = carpetaCuenta(tipo, id);
  return tipo === "claude" ? { CLAUDE_CONFIG_DIR: dir } : { CODEX_HOME: dir };
}

/** Lo que se comparte con la terminal en la carpeta de cada cuenta: todo menos la sesión y el historial. */
const COMPARTIDO: Record<TipoCuenta, string[]> = {
  claude: ["CLAUDE.md", "settings.json", "skills", "plugins", "agents", "commands", "hooks", "output-styles"],
  chatgpt: ["config.toml", "AGENTS.md", "skills", "plugins", "prompts", "rules"],
};
const carpetaTerminal = (tipo: TipoCuenta) => path.join(os.homedir(), tipo === "claude" ? ".claude" : ".codex");

/** Crea la carpeta de una cuenta nueva con los enlaces a lo compartido. Devuelve el id. */
export function crearCuenta(tipo: TipoCuenta, nombre = ""): string {
  const id = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  const dir = carpetaCuenta(tipo, id);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const n of COMPARTIDO[tipo]) {
    const origen = path.join(carpetaTerminal(tipo), n);
    if (fs.existsSync(origen)) {
      try { fs.symlinkSync(origen, path.join(dir, n)); } catch { /* ya estaba */ }
    }
  }
  const lista = leerLista();
  lista[tipo].cuentas.push({ id, nombre: nombre.slice(0, 60) });
  guardarLista(lista);
  return id;
}

/** Quita una cuenta de Geeper. La de la terminal sólo se oculta; las propias se borran con su carpeta. */
export function quitarCuenta(tipo: TipoCuenta, id: string): void {
  const lista = leerLista();
  const d = lista[tipo];
  if (id === TERMINAL) d.sinTerminal = true;
  else {
    if (!d.cuentas.some((c) => c.id === id)) return;
    d.cuentas = d.cuentas.filter((c) => c.id !== id);
    // Sólo dentro de la carpeta de cuentas de Geeper: nunca la de la terminal.
    const dir = carpetaCuenta(tipo, id);
    if (path.dirname(path.dirname(dir)) === path.join(dirConfig(), "cuentas")) fs.rmSync(dir, { recursive: true, force: true });
  }
  if (d.usar === id) d.usar = visibles(d)[0]?.id ?? TERMINAL;
  guardarLista(lista);
}

/** Vuelve a mostrar «De la terminal». */
export function volverTerminal(tipo: TipoCuenta): void {
  const lista = leerLista();
  lista[tipo].sinTerminal = false;
  guardarLista(lista);
}

export function cambiarNombre(tipo: TipoCuenta, id: string, nombre: string): void {
  const lista = leerLista();
  const c = lista[tipo].cuentas.find((x) => x.id === id);
  if (!c) return;
  c.nombre = nombre.trim().slice(0, 60);
  guardarLista(lista);
}

export function elegir(tipo: TipoCuenta, cambios: { usar?: string; saltar?: boolean }): void {
  const lista = leerLista();
  const d = lista[tipo];
  if (cambios.usar !== undefined && visibles(d).some((c) => c.id === cambios.usar)) d.usar = cambios.usar;
  if (cambios.saltar !== undefined) d.saltar = cambios.saltar;
  guardarLista(lista);
}

/**
 * Las cuentas a las que puede pasar una tarea cuya cuenta se quedó sin uso, en orden de uso, sin las ya
 * probadas. Vacío si la persona apagó «Si una se queda sin uso, seguir con otra». (pura)
 */
export function otrasCuentas(d: CuentasDeTipo, probadas: Iterable<string>): string[] {
  if (!d.saltar) return [];
  const ya = new Set(probadas);
  return ordenDeUso(d).filter((id) => !ya.has(id));
}

/** ¿Este error dice que la cuenta se quedó sin uso (límite de la sesión o de la semana)? (pura) */
export function esSinUso(mensaje: string): boolean {
  if (/context (window|length|limit)|token limit reached|prompt (is )?too long|límite de contexto/i.test(mensaje)) return false;
  return /l[ií]mite (de uso|semanal|de sesi[oó]n)|cuota (agotada|excedida)|usage[_ ]limit|rate.?limit|limit reached|hit your (usage )?limit|out of (usage|credits)|quota|too many requests|\b429\b|limit (will )?reset|resets? (at|in)|weekly limit|session limit/i.test(mensaje);
}

/**
 * Corre `intentar` con cada cuenta en orden de uso hasta que una responda. Sólo salta a la siguiente cuando
 * el error es por falta de uso; cualquier otro error se devuelve tal cual.
 */
export async function conCuentas<T>(tipo: TipoCuenta, intentar: (env: Record<string, string>, id: string) => Promise<T>): Promise<T> {
  const orden = ordenDeUso(leerLista()[tipo]);
  if (!orden.length) throw new Error(tipo === "claude" ? "No hay ninguna cuenta de Claude en Geeper." : "No hay ninguna cuenta de ChatGPT en Geeper.");
  let ultimo: unknown;
  for (const id of orden) {
    try {
      return await intentar(entornoDeCuenta(tipo, id), id);
    } catch (e) {
      ultimo = e;
      if (!esSinUso(e instanceof Error ? e.message : String(e))) throw e;
    }
  }
  throw ultimo;
}
