/**
 * Lo que esta PC guarda de su equipo de computadoras: `<datos>/_computadoras/equipo.json` (sólo lo lee su dueño, con la
 * clave del equipo) y el código para unirse mientras vale. La web y el worker leen los mismos archivos.
 */
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { CODIGO_VALE_MS, probarCodigo, sha256, type CodigoGuardado } from "@/lib/pcs";
import { dirDatos } from "@/lib/rutas";
import { escribirPrivado } from "../redes/archivo-privado";

const Equipo = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  clave: z.string().regex(/^[\w-]{40,60}$/),
  /** Tomar trabajo de las otras. */
  ayudar: z.boolean(),
  /** Mandar trabajo propio a las otras. */
  repartir: z.boolean(),
  /** Unirse sola a las de la misma cuenta de Tailscale, y dejarlas entrar. */
  juntar: z.boolean().default(true),
  /** Las que ya se vieron: para nombrarlas cuando están apagadas. */
  conocidas: z.array(z.object({ id: z.string(), nombre: z.string(), visto: z.string() })).max(50),
});
export type Equipo = z.infer<typeof Equipo>;

const dir = () => path.join(dirDatos(), "_computadoras");
const archivo = () => path.join(dir(), "equipo.json");
const archivoCodigo = () => path.join(dir(), "codigo.json");
/** Donde una PC hace el trabajo de otra. Se puede borrar entero. */
export const dirTaller = () => path.join(dir(), "taller");

const leer = (ruta: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch {
    return null;
  }
};

/** El equipo de esta PC; null si no se activó (o el archivo no se entiende). */
export const leerEquipo = (): Equipo | null => Equipo.safeParse(leer(archivo())).data ?? null;
export const guardarEquipo = (e: Equipo) => escribirPrivado(archivo(), JSON.stringify(e, null, 2));

export const nuevaClave = () => randomBytes(32).toString("base64url");
export const equipoNuevo = (): Equipo => ({ id: randomUUID(), clave: nuevaClave(), ayudar: true, repartir: true, juntar: true, conocidas: [] });

/** Cambia sólo `cambio` sobre lo último guardado: la web y el worker escriben el mismo archivo. */
export function cambiarEquipo(cambio: Partial<Equipo> | ((e: Equipo) => Partial<Equipo>)): Equipo | null {
  const e = leerEquipo();
  if (!e) return null;
  const nuevo = { ...e, ...(typeof cambio === "function" ? cambio(e) : cambio) };
  guardarEquipo(nuevo);
  return nuevo;
}

export function olvidarEquipo(): void {
  fs.rmSync(archivo(), { force: true });
  fs.rmSync(archivoCodigo(), { force: true });
}

/** El nombre que ven las otras: el del sistema, sin «.local». */
export const nombreDeEstaPc = () => (process.env.GEEPER_PCS_NOMBRE || os.hostname().replace(/\.(local|lan|home)$/i, "")).slice(0, 80) || "Geeper";

// ---------- Código para unirse ----------

const CodigoEnDisco = z.object({ hash: z.string().regex(/^[a-f0-9]{64}$/), vence: z.number(), intentos: z.number().int() });

export function crearCodigo(ahora = Date.now()): { codigo: string; vence: string } {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const g: CodigoGuardado = { hash: sha256(codigo), vence: ahora + CODIGO_VALE_MS, intentos: 0 };
  escribirPrivado(archivoCodigo(), JSON.stringify(g));
  return { codigo, vence: new Date(g.vence).toISOString() };
}

/** Gasta el código si es el bueno; si no, cuenta el error. */
export function usarCodigo(codigo: string, ahora = Date.now()): boolean {
  const r = probarCodigo(CodigoEnDisco.safeParse(leer(archivoCodigo())).data ?? null, codigo, ahora);
  if (r.queda) escribirPrivado(archivoCodigo(), JSON.stringify(r.queda));
  else fs.rmSync(archivoCodigo(), { force: true });
  return r.vale;
}
