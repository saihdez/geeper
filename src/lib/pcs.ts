/**
 * «Computadoras»: varias PC con Geeper que se reparten el trabajo (docs/PLAN-COMPUTADORAS.md, DECISIONES.md §169).
 * Aquí va lo puro: qué se dicen, cómo se firma cada pedido y a cuál conviene mandarle un trabajo.
 *
 * Todas son iguales: no hay una central. Cada una reparte lo suyo y ayuda a las demás. Las del mismo equipo comparten
 * una clave que pasa de una a otra con un código de seis cifras. La clave no viaja en los pedidos: los firma.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { VERSION_COMPILADOR } from "./compilador";
import { HYPERFRAMES_VERSION } from "./rutas";

/** Sube si cambia lo que se dicen: dos Geeper con número distinto no se reparten trabajo. */
export const PROTOCOLO = 1;
const PUERTO_PCS = 3302;
/** La puerta de cada PC, en 127.0.0.1; Tailscale la publica en el mismo número para la red privada. */
export const puertoPcs = () => Number(process.env.GEEPER_PCS_PUERTO) || PUERTO_PCS;

// ---------- Qué trabajos se pueden hacer en otra PC ----------

/**
 * Trabajos que corren con una copia de lo que necesitan y devuelven archivos. Para sumar uno: su entrada aquí, cómo se
 * arma el pedido y cómo se guarda lo que vuelve (worker/pcs-reparto.ts, worker/pcs-taller.ts).
 */
export const REPARTIBLES = ["render.entregar"] as const;
export type Repartible = (typeof REPARTIBLES)[number];
export const esRepartible = (tipo: string): tipo is Repartible => (REPARTIBLES as readonly string[]).includes(tipo);

/** Con otra versión el video podría salir distinto: sólo ayuda quien tiene la misma. */
export const firmaMotor = () => `${PROTOCOLO}|${VERSION_COMPILADOR}|hyperframes@${HYPERFRAMES_VERSION}`;

// ---------- Cómo se presenta cada PC ----------

const Id = z.string().regex(/^[\w-]{1,64}$/);
const Nombre = z.string().trim().min(1).max(80);

/** Lo único que se dice sin firma: para encontrarse. `grupo` es una huella de la clave, no la clave. */
export const Hola = z.object({ geeper: z.literal(true), protocolo: z.number().int(), id: Id, nombre: Nombre, grupo: z.string().regex(/^[a-f0-9]{16}$/),
  /** Todavía no tiene compañeras. */
  sola: z.boolean() });
export type Hola = z.infer<typeof Hola>;

export const Ficha = z.object({
  id: Id,
  nombre: Nombre,
  motor: z.string().max(200),
  sistema: z.enum(["windows", "mac", "linux"]),
  nucleos: z.number().int().positive(),
  /** Bytes. */
  memoria: z.number().positive(),
  tarjeta: z.object({ nombre: z.string().max(120), nvidia: z.boolean() }).nullable(),
  discoLibre: z.number().nullable(),
  ayuda: z.boolean(),
  /** Tiene trabajo propio o ya está ayudando a otra. */
  ocupada: z.boolean(),
  puede: z.array(z.string().max(60)).max(100),
});
export type Ficha = z.infer<typeof Ficha>;

// ---------- El pedido de un trabajo ----------

/** Una ruta de otra PC: relativa, con «/» y sin salirse. Nunca se usa tal cual sin pasar por aquí. */
export const RutaAjena = z.string().min(1).max(400).refine((r) => !/[\\:\0]/.test(r) && !r.startsWith("/") && !r.split("/").some((x) => x === "" || x === "." || x === ".."), "ruta no válida");
const Sha = z.string().regex(/^[a-f0-9]{64}$/);
export const ArchivoAjeno = z.object({ ruta: RutaAjena, sha: Sha, bytes: z.number().int().nonnegative() });
export type ArchivoAjeno = z.infer<typeof ArchivoAjeno>;

export const Encargo = z.object({
  id: Id,
  tipo: z.enum(REPARTIBLES),
  motor: z.string().max(200),
  nombre: z.string().max(300),
  formato: z.string().max(20),
  version: z.number().int().nonnegative(),
  /** El geeper.json de esa versión. */
  proyecto: z.string().max(20_000_000),
  plantilla: z.object({ nombre: z.string().max(200), datos: z.record(z.string(), z.unknown()) }),
  /** El logo de la plantilla vive fuera del proyecto: va aparte. */
  logo: ArchivoAjeno.nullable(),
  archivos: z.array(ArchivoAjeno).max(5000),
});
export type Encargo = z.infer<typeof Encargo>;

const ESTADOS_ENCARGO = ["recibiendo", "corriendo", "hecho", "fallido"] as const;
export const AvanceEncargo = z.object({
  estado: z.enum(ESTADOS_ENCARGO),
  etapa: z.string().max(500),
  progreso: z.number().min(0).max(1),
  lineas: z.array(z.string().max(20_000)),
  /** Desde qué línea pedir la próxima vez. */
  hasta: z.number().int().nonnegative(),
  error: z.string().max(8000).nullable(),
});
export type AvanceEncargo = z.infer<typeof AvanceEncargo>;

/** Lo que devuelve un render: la fila de la base y sus archivos, todos en renders/. */
export const ResultadoEncargo = z.object({
  render: z.object({
    id: Id, perfil: z.string().max(60), ruta: RutaAjena, estado: z.enum(["aprobado", "rechazado"]),
    informeQc: z.record(z.string(), z.unknown()), hash: Sha.nullable(), duracion: z.number(), segundos: z.number(),
  }),
  gpu: z.boolean(),
  archivos: z.array(ArchivoAjeno.refine((a) => a.ruta.startsWith("renders/"), "fuera de renders/")).min(1).max(500),
});
export type ResultadoEncargo = z.infer<typeof ResultadoEncargo>;

// ---------- Firma ----------

/** Cuánto puede diferir el reloj de dos PC (el de WSL se atrasa al suspender). */
export const MARGEN_RELOJ_MS = 10 * 60_000;
export const sha256 = (d: string | Buffer) => createHash("sha256").update(d).digest("hex");
const hmac = (clave: string, partes: (string | number)[]) => createHmac("sha256", clave).update(partes.join("\n")).digest("hex");
export const grupoDe = (clave: string) => sha256(`geeper-grupo\n${clave}`).slice(0, 16);

export const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export interface PedidoFirmado { metodo: string; ruta: string; de: string; para: string; hora: number; nonce: string; cuerpo: string }
export const firmar = (clave: string, p: PedidoFirmado) => hmac(clave, ["pedido", p.metodo, p.ruta, p.de, p.para, p.hora, p.nonce, p.cuerpo]);

/** La respuesta también se firma: así se sabe que contestó una PC del equipo y no otra que ocupa su dirección. */
export const firmarRespuesta = (clave: string, nonce: string, estado: number, cuerpo: string) => hmac(clave, ["respuesta", nonce, estado, cuerpo]);

type Cabeceras = Record<string, string | string[] | undefined>;
export const cabecerasFirma = (clave: string, p: PedidoFirmado): Record<string, string> => ({
  "x-geeper-de": p.de, "x-geeper-para": p.para, "x-geeper-hora": String(p.hora), "x-geeper-nonce": p.nonce, "x-geeper-cuerpo": p.cuerpo, "x-geeper-firma": firmar(clave, p),
});

/** Recuerda los pedidos ya vistos mientras su hora valga, para que nadie repita uno. */
export class Vistos {
  private readonly nonces = new Map<string, number>();
  nuevo(nonce: string, ahora: number): boolean {
    for (const [n, hasta] of this.nonces) {
      if (hasta > ahora) break;
      this.nonces.delete(n);
    }
    if (this.nonces.has(nonce)) return false;
    this.nonces.set(nonce, ahora + 2 * MARGEN_RELOJ_MS);
    return true;
  }
}

/** Quién firma el pedido, o por qué no vale. El cuerpo se comprueba aparte, al leerlo. */
export function revisarFirma(h: Cabeceras, p: { metodo: string; ruta: string; yo: string; clave: string; ahora: number; vistos: Vistos }): { de: string; nonce: string; cuerpo: string } | { motivo: "firma" | "hora" } {
  const c = (n: string) => { const v = h[`x-geeper-${n}`]; return typeof v === "string" ? v : ""; };
  const pedido = { metodo: p.metodo, ruta: p.ruta, de: c("de"), para: c("para"), hora: Number(c("hora")), nonce: c("nonce"), cuerpo: c("cuerpo") };
  if (pedido.para !== p.yo || !Id.safeParse(pedido.de).success || !/^[\w-]{16,64}$/.test(pedido.nonce) || !Sha.safeParse(pedido.cuerpo).success) return { motivo: "firma" };
  if (!igual(c("firma"), firmar(p.clave, pedido))) return { motivo: "firma" };
  if (!(Math.abs(p.ahora - pedido.hora) <= MARGEN_RELOJ_MS)) return { motivo: "hora" };
  if (!p.vistos.nuevo(pedido.nonce, p.ahora)) return { motivo: "firma" };
  return { de: pedido.de, nonce: pedido.nonce, cuerpo: pedido.cuerpo };
}

/** De dos PC de la misma cuenta, cuál entra al equipo de la otra: la que está sola y, si las dos lo están, la de id mayor. */
export const debeEntrar = (yo: string, otra: Pick<Hola, "id" | "sola">): boolean => !otra.sola || otra.id < yo;

// ---------- El código para unirse ----------

export const CODIGO_VALE_MS = 10 * 60_000;
export const MAX_INTENTOS_CODIGO = 5;
export interface CodigoGuardado { hash: string; vence: number; intentos: number }

/** Comprueba un código y dice qué dejar guardado: sirve una vez, y tras cinco errores ya no vale. */
export function probarCodigo(g: CodigoGuardado | null, codigo: string, ahora: number): { vale: boolean; queda: CodigoGuardado | null } {
  if (!g || ahora > g.vence || g.intentos >= MAX_INTENTOS_CODIGO) return { vale: false, queda: null };
  if (igual(sha256(codigo.replace(/\D/g, "")), g.hash)) return { vale: true, queda: null };
  const intentos = g.intentos + 1;
  return { vale: false, queda: intentos >= MAX_INTENTOS_CODIGO ? null : { ...g, intentos } };
}

// ---------- A quién mandarle un trabajo ----------

/** Lo que una PC tiene que tener libre además de lo que ocupa el trabajo. */
const RESERVA_DISCO = 5e9;
export type PorQueNo = "no-ayuda" | "otra-version" | "no-puede" | "ocupada" | "sin-espacio";

/** Por qué una PC no puede tomar este trabajo ahora; null si puede. */
export function porQueNo(f: Ficha, tipo: Repartible, motor: string, bytes = 0): PorQueNo | null {
  if (!f.ayuda) return "no-ayuda";
  if (f.motor !== motor) return "otra-version";
  if (!f.puede.includes(tipo)) return "no-puede";
  if (f.ocupada) return "ocupada";
  // Los archivos, el video a medio hacer y el terminado.
  if (f.discoLibre !== null && f.discoLibre < RESERVA_DISCO + bytes * 3) return "sin-espacio";
  return null;
}

/** Qué tan rápida parece para un render: los cuadros los dibuja el procesador y los codifica la NVIDIA. */
export const fuerza = (f: Ficha) => f.nucleos + (f.tarjeta?.nvidia ? 8 : 0) + Math.min(4, f.memoria / 16e9);

/** La PC más fuerte de las que pueden tomarlo ahora. */
export function elegirPc<T extends { ficha: Ficha }>(pcs: T[], tipo: Repartible, motor: string, bytes = 0): T | null {
  return pcs.filter((p) => porQueNo(p.ficha, tipo, motor, bytes) === null).sort((a, b) => fuerza(b.ficha) - fuerza(a.ficha) || a.ficha.id.localeCompare(b.ficha.id))[0] ?? null;
}
