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

export const MAX_PALABRAS = 60;
export const MAX_IDEAS = 200;

/** Letra elegida para el estilo del negocio. */
const Familia = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} ]+$/u);
export const Imagen = z.looseObject({ titulos: Familia.optional(), texto: Familia.optional() });
export type Imagen = z.infer<typeof Imagen>;

const Corto = (max: number) => z.string().transform(unaFrase).pipe(z.string().max(max));
const Fichas = (cuantas: number) => z.array(Frase(60)).max(cuantas).default([]);
export const Voz = z.looseObject({ suena: Fichas(8), usa: Fichas(20), nunca: Fichas(20) });
export type Voz = z.infer<typeof Voz>;

/** «Lo que te hace diferente»: cada campo es el hueco de una frase. */
export const Diferencia = z.looseObject({
  aQuien: Corto(160).default(""),
  que: Corto(200).default(""),
  cuesta: Corto(200).default(""),
  hago: Corto(200).default(""),
  consiga: Corto(200).default(""),
  otros: Corto(160).default(""),
  yo: Corto(200).default(""),
  /** Cifras o reseñas reales, una por línea. Las escribe la persona; la IA nunca las propone. */
  pruebas: z.string().transform((s) => s.replace(/[<>]/g, "").trim()).pipe(z.string().max(600)).default(""),
  /** La frase corta si la persona la editó; vacía = la armada con los campos. */
  frase: Corto(400).default(""),
});
export type Diferencia = z.infer<typeof Diferencia>;

export const ESTADOS_IDEA = ["por_hacer", "hecha", "descartada"] as const;
export const ORIGENES_IDEA = ["escrita", "temas", "competencia"] as const;
export const Idea = z.looseObject({
  id: z.string().min(1).max(36),
  texto: Frase(200),
  origen: z.enum(ORIGENES_IDEA),
  estado: z.enum(ESTADOS_IDEA).default("por_hacer"),
  anotada: Fecha,
});
export type Idea = z.infer<typeof Idea>;

export const Memoria = z.looseObject({
  datos: z.array(Dato).default([]),
  palabras: z.array(Frase(40)).optional(),
  ideas: z.array(Idea).optional(),
  imagen: Imagen.optional(),
  voz: Voz.optional(),
  diferencia: Diferencia.optional(),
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
  z.object({ accion: z.literal("palabras"), palabras: z.array(Corto(40)).max(200) }),
  z.object({ accion: z.literal("imagen"), imagen: Imagen }),
  z.object({ accion: z.literal("voz"), voz: Voz }),
  z.object({ accion: z.literal("diferencia"), diferencia: Diferencia }),
  z.object({ accion: z.literal("idea"), texto: Frase(200), origen: z.enum(ORIGENES_IDEA) }),
  z.object({ accion: z.literal("estadoIdea"), id: z.string(), estado: z.enum(ESTADOS_IDEA) }),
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
    case "palabras":
      return { ...m, palabras: sinRepetir(a.palabras).slice(0, MAX_PALABRAS) };
    case "imagen":
      return { ...m, imagen: a.imagen };
    case "voz":
      return { ...m, voz: { suena: sinRepetir(a.voz.suena), usa: sinRepetir(a.voz.usa), nunca: sinRepetir(a.voz.nunca) } };
    case "diferencia":
      return { ...m, diferencia: a.diferencia };
    case "idea": {
      let ideas = m.ideas ?? [];
      if (ideas.some((i) => llano(i.texto) === llano(a.texto))) return m;
      // Con la lista llena sale la más vieja de las que ya no están por hacer.
      if (ideas.length >= MAX_IDEAS) {
        const sobra = ideas.find((i) => i.estado !== "por_hacer");
        if (!sobra) throw new Error(`Caben ${MAX_IDEAS} ideas: descarta alguna.`);
        ideas = ideas.filter((i) => i !== sobra);
      }
      return { ...m, ideas: [...ideas, Idea.parse({ id: o.id, texto: a.texto, origen: a.origen, anotada: o.hoy })] };
    }
    case "estadoIdea":
      return { ...m, ideas: (m.ideas ?? []).map((i) => (i.id === a.id ? { ...i, estado: a.estado } : i)) };
  }
}

/** Para comparar sin mayúsculas, acentos ni signos. */
export const llano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Sin vacíos ni repetidos (sin distinguir mayúsculas ni acentos). */
export function sinRepetir(lista: string[]): string[] {
  const vistos = new Set<string>();
  return lista.map(unaFrase).filter((s) => llano(s) && !vistos.has(llano(s)) && Boolean(vistos.add(llano(s))));
}

/** La frase corta: la que la persona dejó escrita o la armada con los campos. */
export function fraseDiferencia(d: Diferencia | undefined): string {
  if (!d) return "";
  if (d.frase) return d.frase;
  if (!d.aQuien || !d.que) return "";
  return `Ayudo a ${d.aQuien} que ${d.que}.${d.otros && d.yo ? ` A diferencia de ${d.otros}, yo ${d.yo}.` : ""}`;
}
