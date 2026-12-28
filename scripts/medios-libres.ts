/**
 * Fotos y sonidos libres desde la terminal, para cualquier proyecto.
 * Uso: medios-libres "<qué>" [--audio [--musica]] [--credito] [--bajar 1,3] [--en carpeta]
 */
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { creditoLibre } from "@/lib/medios-libres";
import { bajarLibre, buscarLibres } from "@/servicios/medios-libres";

const CREDITOS = "CREDITOS-MEDIOS.md";

async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { audio: { type: "boolean" }, musica: { type: "boolean" }, credito: { type: "boolean" }, pagina: { type: "string", default: "1" }, bajar: { type: "string" }, en: { type: "string", default: "." } } });
  const q = positionals.join(" ");
  if (!q) throw new Error('Uso: medios-libres "<qué>" [--audio [--musica]] [--credito] [--pagina N] [--bajar 1,3] [--en carpeta]');
  const audio = v.audio || v.musica;
  const { medios, buscado } = await buscarLibres({ q, tipo: audio ? "audio" : "imagen", uso: v.musica ? "musica" : audio ? "efecto" : undefined, sinCredito: !v.credito, pagina: Number(v.pagina) }, { openverse: audio ? "siempre" : "si-falta", paciencia: 45_000 });
  if (!medios.length) return console.log(`Nada libre con «${buscado}». Prueba una sola palabra, otra parecida${v.credito ? "" : " o --credito"}.`);
  if (!v.bajar) {
    console.log(`Buscado: ${buscado}\n${medios.map((m, i) => `${i + 1}. ${m.titulo || "Sin título"} · ${audio ? `${m.segundos?.toFixed(1) ?? "?"} s` : `${m.ancho}×${m.alto}`} · ${m.licenciaNombre}${m.autor ? ` · ${m.autor}` : ""}\n   ${m.pagina}`).join("\n")}`);
    return;
  }
  const dir = path.resolve(v.en);
  for (const n of v.bajar.split(",").map(Number)) {
    const m = medios[n - 1];
    if (!m) throw new Error(`No hay un resultado ${n}: van del 1 al ${medios.length}.`);
    const nombre = await bajarLibre(m, dir);
    const linea = `- \`${nombre}\`: ${creditoLibre(m) ?? `${m.titulo || "Sin título"}, ${m.autor ?? "autor sin nombre"}, ${m.licenciaNombre} (no pide crédito). ${m.pagina}`}`;
    const ruta = path.join(dir, CREDITOS);
    const antes = await fs.readFile(ruta, "utf8").catch(() => "# De dónde salen las fotos y los sonidos\n\n");
    if (!antes.includes(`\`${nombre}\``)) await fs.writeFile(ruta, `${antes}${linea}\n`);
    console.log(`${path.join(dir, nombre)}\n  ${linea.slice(2)}`);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : String(e));
  process.exitCode = 1;
});
