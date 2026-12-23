import { z } from "zod";
import { json, jsonError, manejar } from "@/lib/http";
import { agregarNota, editarNota, leerProyecto, quitarNota } from "@/servicios/shady/proyectos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const Texto = z.object({ texto: z.string().max(2_000) });

/** Las notas de la memoria. */
export async function GET(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    const p = leerProyecto((await params).id);
    return p ? json({ memoria: p.memoria }) : await jsonError("Ese proyecto ya no existe.", 404);
  });
}

/** Suma una nota: { texto }. */
export async function POST(req: Request, { params }: Ctx) {
  return manejar(async () => json(agregarNota((await params).id, Texto.parse(await req.json()).texto)));
}

/** Edita una nota: { nota, texto }. */
export async function PATCH(req: Request, { params }: Ctx) {
  return manejar(async () => {
    const d = Texto.extend({ nota: z.string().max(40) }).parse(await req.json());
    return json(editarNota((await params).id, d.nota, d.texto));
  });
}

/** Borra una nota: ?nota=<id>. */
export async function DELETE(req: Request, { params }: Ctx) {
  return manejar(async () => json(quitarNota((await params).id, new URL(req.url).searchParams.get("nota") ?? "")));
}
