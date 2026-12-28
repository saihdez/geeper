/**
 * ShadyAI → Seguridad: lo común al servicio de Linux (scripts/shady/seguridad.ts) y a la pantalla
 * (src/components/shady-seguridad.tsx). La revisión la hace `~/.local/bin/revisar-seguridad`, sin IA y sin conexión;
 * aquí se valida lo que deja escrito y se arma el pedido de arreglo. Nunca trae el valor de una clave.
 */
import { z } from "zod";

export const NIVELES = ["urgente", "pronto", "menor"] as const;
export type Nivel = (typeof NIVELES)[number];
export const MOTIVOS = ["rotada", "no-aplica", "aceptado"] as const;
/** Las clases con texto propio en mensajes/<idioma>/shady-seguridad.json; una que no esté se ve como «otro». */
export const CLASES = [
  "clave-env", "clave-codigo", "clave-ejemplo", "paquete", "pagina", "ordenes", "base", "red-interna", "archivos",
  "cifrado", "permisos", "datos", "deserializar", "redireccion", "accion-github", "agotar",
  "mapa-publico", "clave-publica", "archivo-privado", "sin-lock", "otro",
] as const;
const Clase = z.enum(CLASES).catch("otro");

const Lugar = z.object({ archivo: z.string(), linea: z.number().optional(), sigue: z.boolean().optional(), fecha: z.string().optional() });
const Paquete = z.object({
  nombre: z.string(), directa: z.boolean(), dev: z.boolean(),
  versiones: z.array(z.object({ version: z.string(), arreglo: z.string().nullable() })),
  avisos: z.array(z.object({ id: z.string(), cvss: z.number(), texto: z.string() })),
});
const Problema = z.object({
  id: z.string(), tipo: z.enum(["clave", "paquete", "codigo"]), clase: Clase, nivel: z.enum(NIVELES), texto: z.string(),
  lugares: z.array(Lugar), paquete: Paquete.optional(), sigue: z.boolean().optional(), desde: z.string(),
  descartado: z.object({ motivo: z.enum(MOTIVOS), nota: z.string().optional(), fecha: z.string() }).optional(),
  reabierto: z.boolean().optional(),
});
export type Problema = z.infer<typeof Problema>;

export const Revision = z.object({
  version: z.literal(1), fecha: z.string(), primera: z.string(), commit: z.string(),
  /** Lo que no se pudo revisar esta vez: «clave», «paquete», «codigo», «exposicion», «build» o «base-vieja». */
  fallos: z.record(z.string(), z.string()),
  /** De cuándo es el build que se miró; null si es una web y en esta PC no hay uno. Falta si no es una web o la revisión es de antes. */
  publicado: z.string().nullish(),
  problemas: z.array(Problema),
  arreglados: z.array(z.object({ id: z.string(), clase: Clase, nombre: z.string(), hasta: z.string() })),
});
export type Revision = z.infer<typeof Revision>;

export interface RepoSeguridad { repo: string; revision: Revision | null; trabajando: boolean; error?: string }

/** Lo que busca una señal en una skill: cambiar a quién obedece la IA, tus datos, o código que corre solo. */
export const CLASES_SKILL = ["instrucciones", "datos", "codigo", "otro"] as const;
const SenalSkill = z.object({
  id: z.string(), regla: z.string(), nivel: z.enum(["HIGH", "CRITICAL"]), clase: z.enum(CLASES_SKILL).catch("otro"),
  archivo: z.string(), linea: z.number().nullish(), texto: z.string(),
});
export type SenalSkill = z.infer<typeof SenalSkill>;
/** ~/.cache/revisar-skills/estado.json, que escribe `revisar-skills`. */
export const RevisionSkills = z.object({
  version: z.literal(1), fecha: z.string(),
  skills: z.record(z.string(), z.object({ senales: z.array(SenalSkill), vistas: z.array(z.string()), fallo: z.string().optional() })),
});
/** Sólo lo que la persona no miró todavía. `sinRevisar`: las que esta vez no se pudieron revisar; nunca cuentan como sanas. */
export interface ResumenSkills { fecha: string; total: number; pendientes: { skill: string; senales: SenalSkill[] }[]; sinRevisar: string[] }
export function resumirSkills(r: z.infer<typeof RevisionSkills>): ResumenSkills {
  const skills = Object.entries(r.skills);
  return {
    fecha: r.fecha, total: skills.length,
    pendientes: skills.map(([skill, s]) => ({ skill, senales: s.senales.filter((x) => !s.vistas.includes(x.id)) })).filter((s) => s.senales.length > 0),
    sinRevisar: skills.filter(([, s]) => s.fallo).map(([skill]) => skill),
  };
}
export interface EstadoSkills { resumen: ResumenSkills | null; trabajando: boolean; error?: string }

/** `skills` falta si en este equipo no está `revisar-skills`, o si el servicio es de antes. */
export interface EstadoSeguridad { instalado: boolean; repos: RepoSeguridad[]; skills?: EstadoSkills }

export const PedidoDecision = z.object({ id: z.string().min(1).max(300), motivo: z.enum(MOTIVOS).nullable(), nota: z.string().trim().max(500).optional() });

export const PedidoVista = z.object({ skill: z.string().min(1).max(200) });

export const abiertos = (r: Revision | null) => (r?.problemas ?? []).filter((p) => !p.descartado);

export function contar(r: Revision | null): Record<Nivel, number> {
  const n = { urgente: 0, pronto: 0, menor: 0 };
  for (const p of abiertos(r)) n[p.nivel]++;
  return n;
}

const CADA = 24 * 3_600_000;
const TRAS_CAMBIO = 3_600_000;
/** ¿Toca revisar solo? Una vez al día, o a la hora de la última si el código cambió. */
export function tocaRevisar(r: Pick<Revision, "fecha" | "commit"> | null, commit: string | undefined, ahora: number): boolean {
  if (!r) return true;
  const edad = ahora - Date.parse(r.fecha);
  return edad >= CADA || (!!commit && commit !== r.commit && edad >= TRAS_CAMBIO);
}

const MAX_LUGARES = 12;
/** Un problema en una línea, para el pedido a la IA. */
export function lineaProblema(p: Problema): string {
  if (p.paquete) {
    const v = p.paquete.versiones.map((x) => `${x.version} → ${x.arreglo ?? "sin versión arreglada"}`).join(", ");
    return `- [${p.nivel}] dependencia ${p.paquete.nombre} (${p.paquete.directa ? "directa" : "la trae otra"}${p.paquete.dev ? ", sólo de desarrollo" : ""}): ${v} · ${p.paquete.avisos.slice(0, 5).map((a) => a.id).join(", ")}`;
  }
  const lugares = p.lugares.slice(0, MAX_LUGARES).map((l) => `${l.archivo}${l.linea ? `:${l.linea}` : ""}${l.sigue === false ? " (sólo en la historia de git)" : ""}`).join(", ");
  const resto = p.lugares.length > MAX_LUGARES ? ` y ${p.lugares.length - MAX_LUGARES} más` : "";
  return `- [${p.nivel}] ${p.id}: ${lugares}${resto}${p.tipo === "codigo" ? ` · ${p.texto.replace(/\s+/g, " ").slice(0, 220)}` : ""}`;
}
