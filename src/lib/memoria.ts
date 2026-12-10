/**
 * Los «datos de tu negocio»: precios, horarios y lo demás que la persona anota una vez para no volver a
 * escribirlo. Pura: sin disco ni red (memoria-disco.ts guarda en `<datos>/memoria/<idNegocio>.json`).
 *
 * Nada se agrega solo. Los objetos son «sueltos» (looseObject): lo que escriba una versión más nueva se
 * conserva al guardar.
 */
import { z } from "zod";

export const TIPOS_DATO = {
  precio: "Precio",
  horario: "Horario",
  oferta: "Oferta",
  hago: "Lo que haces",
  noHago: "Lo que NO haces",
  otro: "Otro",
} as const;
export const TipoDato = z.enum(Object.keys(TIPOS_DATO) as [keyof typeof TIPOS_DATO, ...(keyof typeof TIPOS_DATO)[]]);
export type TipoDato = z.infer<typeof TipoDato>;

export const MAX_DATOS = 60;
export const MAX_LETRAS_DATO = 200;
/** Un precio o una oferta sin revisar en este tiempo se pregunta si sigue igual. */
export const DIAS_REVISAR = 90;

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha va como año-mes-día");

/** Una frase: sin saltos de línea ni < > (va dentro de <datos> en los pedidos a la IA). */
export const unaFrase = (s: string) => s.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
const Frase = (max: number) => z.string().transform(unaFrase).pipe(z.string().min(1).max(max));

export const Dato = z.looseObject({
  id: z.string().regex(/^[a-z0-9-]{1,36}$/),
  texto: Frase(MAX_LETRAS_DATO),
  tipo: TipoDato,
  /** Cuándo se anotó o se confirmó por última vez. */
  anotado: Fecha,
  vence: Fecha.optional(),
});
export type Dato = z.infer<typeof Dato>;

export const Memoria = z.looseObject({
  datos: z.array(Dato).default([]),
});
export type Memoria = z.infer<typeof Memoria>;

export const memoriaVacia = (): Memoria => Memoria.parse({});

/** Hoy como «2026-12-10», en la hora de la PC. */
export function hoyIso(d: Date = new Date()): string {
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const dias = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** Vale hasta el día de «vence», incluido. */
export const vencido = (d: Pick<Dato, "vence">, hoy: string) => !!d.vence && d.vence < hoy;

export const porRevisar = (d: Pick<Dato, "tipo" | "anotado" | "vence">, hoy: string) =>
  (d.tipo === "precio" || d.tipo === "oferta") && !vencido(d, hoy) && dias(d.anotado, hoy) >= DIAS_REVISAR;

export const vigentes = (datos: Dato[], hoy: string) => datos.filter((d) => !vencido(d, hoy));

export const AccionMemoria = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("dato"), id: z.string().optional(), texto: Frase(MAX_LETRAS_DATO), tipo: TipoDato, vence: z.union([Fecha, z.literal("")]).optional() }),
  z.object({ accion: z.literal("borrarDato"), id: z.string() }),
  z.object({ accion: z.literal("sigue"), id: z.string() }),
]);
export type AccionMemoria = z.infer<typeof AccionMemoria>;

export function aplicarMemoria(m: Memoria, a: AccionMemoria, o: { id: string; hoy: string }): Memoria {
  const dato = (id: string) => {
    const d = m.datos.find((x) => x.id === id);
    if (!d) throw new Error("Ese dato ya no está. Recarga la página.");
    return d;
  };
  const cambiarDato = (id: string, f: (d: Dato) => Dato) => ({ ...m, datos: m.datos.map((x) => (x.id === id ? f(x) : x)) });
  switch (a.accion) {
    case "dato": {
      const nuevo = { texto: a.texto, tipo: a.tipo, anotado: o.hoy, vence: a.vence || undefined };
      if (a.id !== undefined) {
        dato(a.id);
        return cambiarDato(a.id, (d) => Dato.parse({ ...d, ...nuevo }));
      }
      if (m.datos.length >= MAX_DATOS) throw new Error(`Caben ${MAX_DATOS} datos. Borra uno que ya no sirva.`);
      return { ...m, datos: [...m.datos, Dato.parse({ ...nuevo, id: o.id })] };
    }
    case "borrarDato":
      dato(a.id);
      return { ...m, datos: m.datos.filter((x) => x.id !== a.id) };
    case "sigue":
      dato(a.id);
      return cambiarDato(a.id, (d) => ({ ...d, anotado: o.hoy }));
  }
}
