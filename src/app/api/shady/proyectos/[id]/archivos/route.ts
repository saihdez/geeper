import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { quitarArchivo, subirArchivo } from "@/servicios/shady/proyectos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Sube un archivo de texto: { nombre, texto }. Si ya hay uno con ese nombre, lo reemplaza. */
export async function POST(req: Request, { params }: Ctx) {
  return manejar(async () => {
    const d = z.object({ nombre: z.string().max(300), texto: z.string().max(2_000_000) }).parse(await req.json());
    return json(subirArchivo((await params).id, d.nombre, d.texto));
  });
}

/** Quita un archivo: ?archivo=<id>. */
export async function DELETE(req: Request, { params }: Ctx) {
  return manejar(async () => json(quitarArchivo((await params).id, new URL(req.url).searchParams.get("archivo") ?? "")));
}
