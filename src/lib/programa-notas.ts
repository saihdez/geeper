/**
 * Lo que el asistente recuerda de cada programa: notas de la persona («la letra es Inter») y lo último que pidió ahí.
 * Las notas sólo viajan con los pedidos de ese programa y no quitan ninguna confirmación. En un archivo privado por programa.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { traeSecreto } from "./pantalla-riesgo";
import { ESTUDIO } from "./rutas";

/** El propio Geeper, para lo que se le pide recordar fuera de un programa. */
export const GEEPER = "geeper";
const MAX_NOTAS = 5;
const LARGO_NOTA = 200;
const MAX_PEDIDOS = 3;
const LARGO_PEDIDO = 120;

const Recuerdo = z.object({ notas: z.array(z.string()).default([]), pedidos: z.array(z.string()).default([]) });
export type Recuerdo = z.infer<typeof Recuerdo>;

const una = (t: string) => t.replace(/\s+/g, " ").trim();
const archivo = (app: string, base: string) => path.join(base, app, "recuerdo.json");
const BASE = path.join(ESTUDIO, "asistente-programas");

export function leerRecuerdo(app: string, base = BASE): Recuerdo {
  let texto: string;
  try {
    texto = readFileSync(archivo(app, base), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { notas: [], pedidos: [] };
    throw e;
  }
  return Recuerdo.parse(JSON.parse(texto));
}

function guardar(app: string, base: string, r: Recuerdo): void {
  const a = archivo(app, base);
  mkdirSync(path.dirname(a), { recursive: true, mode: 0o700 });
  writeFileSync(`${a}.nuevo`, JSON.stringify(r), { mode: 0o600 });
  renameSync(`${a}.nuevo`, a);
}

/** Guarda una nota; lanza con el motivo, en palabras, si no se puede. */
export function anotar(app: string, texto: string, base = BASE): void {
  const nota = una(texto);
  const r = leerRecuerdo(app, base);
  if (r.notas.includes(nota)) return;
  if (nota.length > LARGO_NOTA) throw new Error("Es muy largo para recordarlo. Dímelo en una frase corta.");
  if (traeSecreto(nota)) throw new Error("No guardo claves ni tarjetas.");
  if (r.notas.length >= MAX_NOTAS) throw new Error("Ya recuerdo cinco cosas aquí. Quita una y vuelve a decírmelo.");
  guardar(app, base, { ...r, notas: [...r.notas, nota] });
}

export function olvidar(app: string, nota: string, base = BASE): void {
  const r = leerRecuerdo(app, base);
  guardar(app, base, { ...r, notas: r.notas.filter((n) => n !== nota) });
}

/** Lo último que pidió, para repetirlo con un toque. Lo muy corto («sí», «listo») o largo no sirve de atajo. */
export function anotarPedido(app: string, texto: string, base = BASE): void {
  const pedido = una(texto);
  if (pedido.length < 12 || pedido.length > LARGO_PEDIDO || traeSecreto(pedido)) return;
  const r = leerRecuerdo(app, base);
  guardar(app, base, { ...r, pedidos: [pedido, ...r.pedidos.filter((p) => p !== pedido)].slice(0, MAX_PEDIDOS) });
}
