import { json, manejar } from "@/lib/http";
import { listarImagenesShady, pedirImagenShady, PedidoShady } from "@/servicios/shady/imagenes";

export const dynamic = "force-dynamic";

/** `{ listo, trabajos, imagenes }`: si se puede dibujar, lo que está en curso y «Tus imágenes». */
export async function GET() {
  return manejar(async () => json(await listarImagenesShady()));
}

/** Pone una imagen en la cola: `{ pedido, formato?, cantidad?, clave }` → `{ trabajo }` (202). No genera nada por sí sola. */
export async function POST(req: Request) {
  return manejar(async () => json({ trabajo: await pedirImagenShady(PedidoShady.parse(await req.json())) }, 202));
}
