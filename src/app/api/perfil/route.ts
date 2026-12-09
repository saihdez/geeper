import { json, manejar } from "@/lib/http";
import { guardarPerfil, leerPerfil } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** «Tu negocio»: el perfil guardado (o null si todavía no hay). */
export async function GET() {
  return manejar(async () => json({ perfil: leerPerfil() }));
}

/** Guarda el perfil; lo que no se manda se queda como estaba. */
export async function PUT(req: Request) {
  return manejar(async () => json({ perfil: guardarPerfil(await req.json()) }));
}
