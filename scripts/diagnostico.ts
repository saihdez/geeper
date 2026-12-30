/**
 * El mismo diagnóstico de la app desde la terminal, para revisar las páginas de cualquier proyecto. No guarda nada.
 * Uso: pnpm diagnostico <enlace> [otro enlace…]
 */
import { calificar, porArreglar } from "@/lib/diagnostico/tipos";
import { revisarPagina } from "@/servicios/diagnostico";
import es from "../mensajes/es/diagnostico.json";

const enlaces = process.argv.slice(2);
if (!enlaces.length) {
  console.error("Uso: pnpm diagnostico <enlace> [otro enlace…]");
  process.exit(1);
}
const textos = es.revisiones as Record<string, { que: string; arreglo: string }>;
async function revisar(enlace: string): Promise<string> {
  try {
    const r = await revisarPagina(enlace);
    const { nota, primero } = calificar(r.tipo, r.revisiones);
    const faltas = porArreglar(r.tipo, r.revisiones, primero).map((x) => `  ${x.veredicto === "mal" ? "✗" : "·"} ${textos[x.id]!.que}${x.pruebas?.length ? ` [${x.pruebas.join(" | ").slice(0, 160)}]` : ""}\n      ${textos[x.id]!.arreglo}`);
    const sinDatos = r.revisiones.filter((x) => x.veredicto === "sinDatos").map((x) => x.id);
    return [`\n${enlace} — ${nota ?? "–"} de 100`, ...faltas, ...(sinDatos.length ? [`  No se pudo comprobar: ${sinDatos.join(", ")}`] : [])].join("\n");
  } catch (e) {
    process.exitCode = 1;
    return `\n${enlace} — no se pudo revisar: ${e instanceof Error ? e.message : String(e)}`;
  }
}

void Promise.all(enlaces.map(revisar)).then((salidas) => console.log(salidas.join("\n")));
