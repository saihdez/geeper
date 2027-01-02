import fs from "node:fs";
import path from "node:path";
import { dirBrag, PedidoBrag } from "@/lib/brag";
import { faltaCaja, instruccionesBrag } from "@/lib/brag-caja";
import { carpetaElegible } from "@/lib/carpetas";
import { haySuscripcionClaude } from "@/servicios/claude-texto";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

async function falta(): Promise<string | null> {
  const caja = faltaCaja();
  if (caja) return caja;
  try {
    instruccionesBrag();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return (await haySuscripcionClaude()) ? null : "Para esto necesitas Claude Code en esta PC, con tu suscripción iniciada.";
}

/** Los últimos videos pedidos y si se puede pedir otro. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const trabajos = await db.trabajo.findMany({ where: { tipo: "brag.crear" }, orderBy: { creado: "desc" }, take: 12 });
    const videos = trabajos.map((t) => {
      const salida = path.join(dirBrag(t.id), "salida");
      const ver = (n: string) => (fs.existsSync(path.join(salida, n)) ? `_brag/${t.id}/salida/${n}` : null);
      return {
        id: t.id,
        estado: t.estado,
        etapa: t.etapa,
        progreso: t.progreso,
        error: t.estado === "fallido" || t.estado === "interrumpido" ? t.error : null,
        proyecto: (t.resultado as { proyecto?: { id?: string } | null } | null)?.proyecto?.id ?? null,
        carpeta: path.basename(String((t.payload as { carpeta?: unknown }).carpeta ?? "")),
        video: ver("brag.mp4"),
        portada: ver("brag.jpg"),
        texto: ver("share-copy.txt") ? fs.readFileSync(path.join(salida, "share-copy.txt"), "utf8").slice(0, 2000) : null,
      };
    });
    return json({ falta: await falta(), videos });
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const pedido = PedidoBrag.parse(await req.json());
    const motivo = await falta();
    if (motivo) throw new Error(motivo);
    if (await db.trabajo.count({ where: { tipo: "brag.crear", estado: { in: ["pendiente", "corriendo"] } } })) throw new Error("Ya hay un video haciéndose. Espera a que termine.");
    const carpeta = await carpetaElegible(pedido.carpeta);
    const t = await encolar(null, "brag.crear", { ...pedido, carpeta });
    return json({ id: t.id }, 201);
  });
}

/** Quita de la lista un intento que falló o se canceló (no toca los videos hechos ni los que corren). */
export async function DELETE(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const t = await db.trabajo.findFirst({ where: { id, tipo: "brag.crear", estado: { in: ["fallido", "interrumpido", "cancelado"] } } });
    if (!t) throw new Error("Ese intento ya no está.");
    fs.rmSync(dirBrag(t.id), { recursive: true, force: true });
    await db.trabajo.delete({ where: { id: t.id } });
    return json({ ok: true });
  });
}
