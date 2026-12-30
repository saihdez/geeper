import { json, manejar } from "@/lib/http";
import { contextoPlataforma } from "@/lib/conocimiento";
import { armarPaso, entenderPedido, guiaManos, leerPlanIa, MANOS, manoPorId, pasosDeIa, PedidoManos, textoManos } from "@/lib/manos";
import { GEEPER, leerRecuerdo } from "@/lib/programa-notas";
import { catalogoManos, hacerMano, revisarEnvio } from "../manos-servidor";

export const dynamic = "force-dynamic";

/** «hacer» con archivos llega como formulario: `pedido` (JSON) y un `archivo:<clave>` por cada archivo elegido. */
async function leerPedido(req: Request): Promise<{ pedido: unknown; archivos: Record<string, File> }> {
  if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) return { pedido: await req.json(), archivos: {} };
  const fd = await req.formData();
  const archivos: Record<string, File> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("archivo:") && v instanceof File && v.size > 0) archivos[k.slice("archivo:".length)] = v;
  return { pedido: JSON.parse(String(fd.get("pedido") ?? "{}")), archivos };
}

/** Todas las manos, para mostrarlas en tarjetas. */
export function GET() {
  return json({ habilidades: MANOS.map((m) => ({ id: m.id, titulo: m.titulo, que: m.breve ?? m.que, tarjeta: !!m.tarjeta, usaProyecto: !!m.usaProyecto })) });
}

/**
 * Las manos del asistente (src/lib/manos.ts):
 * - `entender`: reconoce sin IA uno o varios pasos en lo que escribió la persona («crea un video sobre X y publícalo»).
 * - `guia` y `leer`: para ShadyAI en el panel, lo que se le suma al mensaje para que el modelo proponga pasos, y
 *   los pasos válidos que salen de su respuesta.
 * - `armar`: rehace un paso con los datos que completó la persona (para mostrar el resumen y lo que falta).
 * - `hacer`: hace un paso, sólo después del «sí» de la persona en el chat (con los archivos que eligió).
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const { pedido, archivos } = await leerPedido(req);
    const d = PedidoManos.parse(pedido);
    if (d.accion === "revisarEnvio") return json(await revisarEnvio(d.datos, d.proyecto));
    if (d.accion === "hacer") return json(await hacerMano(d.mano, d.datos, d.proyecto ?? null, archivos));
    const c = await catalogoManos();
    if (d.accion === "guia") {
      // Texto, manos y contexto entran juntos en un mensaje (MAX_MENSAJE): el contexto se queda con lo que sobra.
      const manos = textoManos(c);
      const max = Math.min(4000, 18_000 - d.texto.length - manos.length);
      const { notas } = leerRecuerdo(GEEPER);
      const recuerdo = notas.length ? `Lo que la persona pidió recordar (respétalo si viene al caso; no quita ninguna confirmación):\n${notas.map((n) => `- ${n}`).join("\n")}\n\n` : "";
      return json({ guia: recuerdo + guiaManos(manos, { hayVideo: !!d.proyecto, contexto: max > 800 ? contextoPlataforma({ pedido: d.texto, max }) : undefined }) });
    }
    if (d.accion === "leer") {
      const { texto, plan } = leerPlanIa(d.texto);
      return json({ texto, pasos: pasosDeIa(plan, c) });
    }
    if (d.accion === "armar") {
      const m = manoPorId(d.mano);
      if (!m) throw new Error("No sé hacer eso todavía.");
      return json({ paso: armarPaso(m, d.datos, c) });
    }
    return json({ pasos: entenderPedido(d.texto, c, { hayVideo: !!d.proyecto }) });
  });
}
