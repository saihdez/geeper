/**
 * Uso: pnpm tsx scripts/editar-grabacion.ts <video> [--ritmo tranquilo|agil|rapido] [--como <enlace>] [--horizontal]
 *        [--titulo "…"] [--idioma es] [--plantilla <slug>] [--sin destacados,acercamientos,sonidos]
 *
 * «Tu grabación, editada sola» desde la terminal: copia el video a Geeper y lo deja en la fila. El worker lo edita
 * (procesador, sin la tarjeta). Se ve y se corrige en http://localhost:3300.
 */
import { openAsBlob } from "node:fs";
import { parseArgs } from "node:util";
import { db } from "../src/lib/db";
import { PedidoGrabacion } from "../src/lib/grabacion-pedido";
import { guardarSubido } from "../src/lib/subidos";
import { partesAprendidas } from "../src/servicios/grabacion";
import { crearGrabacion } from "../src/servicios/servicios";

async function main() {
  const texto = { type: "string" } as const;
  const { values: o, positionals: [video] } = parseArgs({
    allowPositionals: true,
    options: { ritmo: texto, como: texto, titulo: texto, idioma: texto, plantilla: texto, sin: texto, horizontal: { type: "boolean" } },
  });
  if (!video) throw new Error('Uso: editar-grabacion <video> [--ritmo tranquilo|agil|rapido] [--como <enlace>] [--horizontal] [--titulo "…"] [--idioma es] [--sin destacados,acercamientos,sonidos]');
  const plantilla = o.plantilla ?? (await db.plantilla.findFirst({ orderBy: { nombre: "asc" } }))?.slug;
  const pedido = PedidoGrabacion.parse({
    ritmo: o.ritmo, ejemplo: o.como, titulo: o.titulo, idioma: o.idioma, plantilla,
    formato: o.horizontal ? "16:9" : undefined, sin: o.sin ? o.sin.split(",") : await partesAprendidas(),
  });
  const cuerpo = await openAsBlob(video);
  const archivo = await guardarSubido(new Request("http://geeper", { method: "POST", body: cuerpo }), video, { maxGb: 10, muyGrande: "La grabación pasa de 10 GB." });
  const p = await crearGrabacion(pedido, archivo);
  console.log(`«${p.nombre}» en la fila: http://localhost:3300/proyectos/${p.id}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
