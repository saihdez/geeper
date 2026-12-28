/**
 * «Qué funciona» desde la terminal, para cualquier proyecto. No guarda ni cambia nada.
 * Uso: que-funciona <cuenta> [otra…] [--red youtube|tiktok|instagram] [--comienzo "primera frase"]
 *      que-funciona --marca <nombre>   lo que Geeper ya aprendió para esa marca (sin internet)
 *      que-funciona --buscar "<tema>"  canales de YouTube que hablan de eso
 */
import { parseArgs } from "node:util";
import { leerNegocios } from "@/lib/perfil-disco";
import { comprobar, losQueDestacan, medir, patrones, REDES_REFERENTE, type EstadoPatron, type Referentes } from "@/lib/referentes";
import { leerReferentes } from "@/lib/referentes-disco";
import { buscarCuentas, mirarCuentas } from "@/servicios/referentes";
import es from "../mensajes/es/que-funciona.json";

const GRUPOS: [EstadoPatron, string][] = [["oportunidad", es.hacer.oportunidad.titulo], ["comun", es.hacer.comun.titulo], ["dejar", es.hacer.dejar.titulo]];
const formas = es.formas as Record<string, Record<string, string>>;

function informe(r: Referentes, comienzo?: string): string {
  const medidas = medir(r, Date.now());
  const todos = patrones(medidas);
  const grupos = GRUPOS.flatMap(([estado, titulo]) => {
    const suyos = todos.filter((p) => p.estado === estado);
    return suyos.length ? [`\n${titulo}`, ...suyos.map((p) => `  ${formas[p.rasgo]![p.valor]}: ${p.deCada10} de cada 10 destacan (lo normal, ${p.normal10}); ${p.videos} videos, ${p.cuentas} cuentas`)] : [];
  });
  const c = comienzo ? comprobar(comienzo, null, medidas) : null;
  return [
    ...r.cuentas.map((x) => `${x.nombre} (${x.red}): ${x.error || `${x.piezas.length} videos`}`),
    `${medidas.length} videos medidos.`,
    ...(grupos.length ? grupos : [`\n${es.hacer.nada}. No lo presentes como regla.`]),
    ...(medidas.length ? ["\nLos que destacaron (veces lo normal de su cuenta)", ...losQueDestacan(medidas, 8).map((m) => `  ${m.veces.toFixed(1)}×  ${m.texto.slice(0, 110)}\n        ${m.url}`)] : []),
    ...(r.preguntas.length ? ["\nQué pregunta la gente", ...r.preguntas.slice(0, 12).map((p) => `  ${p.texto}`)] : []),
    ...(c ? [`\nTu comienzo: ${es.comprobar.nivel[c.nivel]}`, ...(c.copia ? [`  Repite varias palabras seguidas de ${c.copia.url}`] : [])] : []),
  ].join("\n");
}

async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { red: { type: "string", default: "youtube" }, comienzo: { type: "string" }, marca: { type: "string" }, buscar: { type: "string" } } });
  if (v.buscar) return console.log((await buscarCuentas(v.buscar)).map((c) => `${c.nombre}\n  ${c.enlace}\n  ${c.ejemplo}`).join("\n") || es.sumar.nada);
  if (v.marca) {
    const negocios = leerNegocios().negocios;
    const n = negocios.find((x) => x.nombre.toLowerCase() === v.marca!.toLowerCase() || x.id === v.marca);
    if (!n) throw new Error(`No hay una marca con ese nombre. Están: ${negocios.map((x) => x.nombre).join(", ") || "ninguna"}`);
    const r = leerReferentes(n.id);
    return console.log(r.cuentas.length ? informe(r, v.comienzo) : `«${n.nombre}» todavía no sigue ninguna cuenta: se eligen en Geeper → Redes → Qué funciona.`);
  }
  const red = REDES_REFERENTE.find((x) => x === v.red);
  if (!positionals.length || !red) throw new Error("Uso: que-funciona <cuenta> [otra…] [--red youtube|tiktok|instagram] [--comienzo \"…\"] | --marca <nombre> | --buscar \"<tema>\"");
  console.log(informe(await mirarCuentas(positionals.map((enlace) => ({ enlace, red }))), v.comienzo));
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : String(e));
  process.exitCode = 1;
});
