import { z } from "zod";
import { guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { nombradosEnVideo, sonidoLibre } from "@/lib/audio-libre";
import { db } from "@/lib/db";
import type { Proyecto } from "@/lib/esquema";
import { json, manejar, nombreEnIdioma } from "@/lib/http";
import { PISTA_AUTO } from "@/lib/diseno-sonido";
import { obtenerPlantilla } from "@/lib/plantillas";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { ponerSonidosSolos, quitarSonidosSolos, sonidosPara } from "@/lib/sonidos-auto";

export const dynamic = "force-dynamic";

const tarjetaDe = async (p: Proyecto) => (await obtenerPlantilla(p.plantilla)).datos.tarjetaFinal.duracion;

/** Cuántos sonidos puso «Poner sonidos solos», cuántos pondría ahora y qué cosas nombra la voz que tienen sonido. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) return json({ puestos: 0, posibles: 0, nombrados: [] });
    const { p } = await versionDeProyecto(id);
    const puestos = p.pistas.find((x) => x.id === PISTA_AUTO)?.clips.length ?? 0;
    const nombrados = await Promise.all(nombradosEnVideo(p).map(async (n) => ({ ...n, nombre: await nombreEnIdioma(sonidoLibre(n.id)!), muestra: `/api/audio-libre/${n.id}` })));
    return json({ puestos, posibles: sonidosPara(p, { nombrados: false, tarjeta: await tarjetaDe(p) }).length, nombrados });
  });
}

const Pedido = z.object({
  quitar: z.boolean().default(false),
  /** De las cosas que nombra la voz, cuáles suenan. Sin valor: todas. */
  nombrados: z.array(z.string().regex(/^[a-z0-9-]+$/)).max(20).optional(),
});

/**
 * Un clic: un sonido corto cuando aparece un texto, un barrido en los pocos cambios de escena que lo piden, lo que la voz nombra
 * y una nota en la tarjeta final, con los sonidos libres (sin tarjeta de video) y por debajo de la voz. Volver a pulsarlo los vuelve a poner; `quitar` los saca todos juntos.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const d = Pedido.parse(await req.json().catch(() => ({})));
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
    const { p } = await versionDeProyecto(id);
    if (d.quitar) {
      const version = await guardarProyecto(id, quitarSonidosSolos(p), "Sin los sonidos automáticos");
      return json({ version, puestos: 0 });
    }
    const r = await ponerSonidosSolos(dirProyecto(fila.slug), p, { nombrados: d.nombrados ?? true, tarjeta: await tarjetaDe(p) });
    if (!r.puestos) throw new Error("Este video tiene una sola escena y ningún texto en pantalla: no hay dónde poner sonidos.");
    const version = await guardarProyecto(id, r.p, `${r.puestos} sonidos automáticos`);
    await registrarAssetsEnDb(id, r.p);
    return json({ version, puestos: r.puestos });
  });
}
