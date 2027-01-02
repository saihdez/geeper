/** «Arma un tablero de mi idea»: un tablero nuevo con fotos libres de internet y una nota con la idea y sus créditos. */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { creditoLibre } from "@/lib/medios-libres";
import { guardarMedio } from "./artcraft-motor/medios";
import { bajarLibre, buscarLibres } from "./medios-libres";
import { crearTablero, guardarTablero, type Pieza, type Tablero } from "./tableros";

const FOTOS = 8;

export async function tableroDeIdea(idea: string, signal?: AbortSignal): Promise<Tablero> {
  const { medios } = await buscarLibres({ q: idea, tipo: "imagen" }, { signal });
  if (!medios.length) throw new Error("No encontré fotos de eso. Escríbelo con otras palabras, más cortas.");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-idea-"));
  try {
    // De a cuatro, y con algunas de repuesto por si una no baja.
    const listas: { token: string; credito: string | null }[] = [];
    const cola = medios.slice(0, FOTOS * 2);
    const bajar = async () => {
      for (let m = cola.shift(); m && listas.length < FOTOS; m = cola.shift()) {
        signal?.throwIfAborted();
        try {
          const ruta = path.join(dir, await bajarLibre(m, dir, signal));
          const { token } = await guardarMedio({ ruta }, { origen: "subido", nombre: m.titulo.slice(0, 120) });
          listas.push({ token, credito: creditoLibre(m) });
        } catch (e) {
          if (signal?.aborted) throw e;
        }
      }
    };
    await Promise.all([bajar(), bajar(), bajar(), bajar()]);
    if (!listas.length) throw new Error("No pude bajar las fotos. Prueba en un minuto.");
    const creditos = listas.slice(0, FOTOS).flatMap((x) => x.credito ?? []);
    const nota = (texto: string, n: number): Pieza => ({ tipo: "nota", id: `p_nota${n}`, texto: texto.slice(0, 500), x: 40, y: 40 + n * 320, ancho: 280 });
    const piezas: Pieza[] = [
      nota(idea, 0),
      ...(creditos.length ? [nota(`Fotos de: ${creditos.join("; ")}`, 1)] : []),
      ...listas.slice(0, FOTOS).map(({ token }, i): Pieza => ({ tipo: "imagen", id: `p_foto${i}`, token, x: 360 + (i % 4) * 320, y: 40 + Math.floor(i / 4) * 320, ancho: 300 })),
    ];
    const t = await crearTablero(idea.slice(0, 60));
    return await guardarTablero(t.id, { nombre: t.nombre, piezas });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
