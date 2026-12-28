/**
 * Tableros de ideas: imágenes de referencia y notas sueltas sobre un lienzo libre, para crear a partir de ellas
 * (estudio-imagenes.ts, herramienta «tablero»). Se guardan en `<datos>/_artcraft/tableros.json`, al lado de la
 * biblioteca: a diferencia del moodboard de ArtCraft, no se pierde nada al cerrar.
 * Las imágenes son tokens de la biblioteca; el tablero sólo guarda dónde va cada una.
 */
import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { listaJson } from "@/lib/lista-json";
import { dirMotor, ES_TOKEN } from "./artcraft-motor/medios";
import { anotarNegocio } from "@/lib/pertenencia";

export const MAX_PIEZAS = 200;
export const MAX_TABLEROS = 100;
/** El lienzo: las piezas no pueden salirse de aquí (en píxeles del tablero). */
export const LIENZO = { ancho: 4000, alto: 3000 } as const;
export const ES_TABLERO = /^tab_[a-f0-9]{16}$/;
const ES_PIEZA = /^p_[a-z0-9]{4,24}$/;

const posicion = {
  x: z.number().min(0).max(LIENZO.ancho),
  y: z.number().min(0).max(LIENZO.alto),
  ancho: z.number().min(80).max(1200),
};

export const Pieza = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("imagen"), id: z.string().regex(ES_PIEZA), token: z.string().regex(ES_TOKEN), ...posicion }),
  z.object({ tipo: z.literal("nota"), id: z.string().regex(ES_PIEZA), texto: z.string().max(500), ...posicion }),
]);
export type Pieza = z.infer<typeof Pieza>;

export const CambioTablero = z.object({
  nombre: z.string().trim().min(1, "Ponle un nombre al tablero.").max(60),
  piezas: z.array(Pieza).max(MAX_PIEZAS, `Un tablero tiene hasta ${MAX_PIEZAS} piezas.`),
});

const Tablero = CambioTablero.extend({ id: z.string().regex(ES_TABLERO), creado: z.string(), actualizado: z.string() });
export type Tablero = z.infer<typeof Tablero>;
const { leer, cambiar } = listaJson(() => path.join(dirMotor(), "tableros.json"), "tableros", Tablero);

export const listarTableros = async () => (await leer()).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
export const leerTablero = async (id: string) => (ES_TABLERO.test(id) ? (await leer()).find((t) => t.id === id) ?? null : null);

export async function crearTablero(nombre: string): Promise<Tablero> {
  const { nombre: limpio } = CambioTablero.pick({ nombre: true }).parse({ nombre });
  return cambiar((lista) => {
    if (lista.length >= MAX_TABLEROS) throw new Error(`Puedes tener hasta ${MAX_TABLEROS} tableros: borra alguno que ya no uses.`);
    const ahora = new Date().toISOString();
    const t: Tablero = { id: `tab_${randomBytes(8).toString("hex")}`, nombre: limpio, piezas: [], creado: ahora, actualizado: ahora };
    lista.push(t);
    anotarNegocio(`tableros:${t.id}`);
    return t;
  });
}

export async function guardarTablero(id: string, datos: unknown): Promise<Tablero> {
  const cambio = CambioTablero.parse(datos);
  if (new Set(cambio.piezas.map((p) => p.id)).size !== cambio.piezas.length) throw new Error("Hay dos piezas con el mismo id.");
  return cambiar((lista) => {
    const t = lista.find((x) => x.id === id);
    if (!t) throw new Error("Ese tablero ya no está.");
    Object.assign(t, cambio, { actualizado: new Date().toISOString() });
    return t;
  });
}

/** Vuelve a poner uno que se eliminó. */
export async function reponerTablero(t: Tablero): Promise<void> {
  await cambiar((lista) => {
    if (lista.length >= MAX_TABLEROS) throw new Error(`Puedes tener hasta ${MAX_TABLEROS} tableros: borra alguno que ya no uses.`);
    if (!lista.some((x) => x.id === t.id)) lista.push(t);
  });
}

export async function borrarTablero(id: string): Promise<boolean> {
  return cambiar((lista) => {
    const i = lista.findIndex((x) => x.id === id);
    if (i >= 0) lista.splice(i, 1);
    return i >= 0;
  });
}
