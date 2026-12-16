import { CATEGORIAS, listarBiblioteca } from "@/lib/biblioteca";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/biblioteca/todo → todo lo hecho con Geeper, por categorías, de lo más nuevo a lo más viejo. */
export async function GET() {
  return manejar(async () => json({ categorias: CATEGORIAS, ...(await listarBiblioteca()) }));
}
