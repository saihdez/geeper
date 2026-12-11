import { json, manejar } from "@/lib/http";
import { sincronizarEstiloNegocio } from "@/lib/estilo-negocio";
import { guardarPerfil, leerPerfil } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** «Tu negocio»: el perfil guardado (o null si todavía no hay). */
export async function GET() {
  return manejar(async () => json({ perfil: leerPerfil() }));
}

/** Guarda el perfil; lo que no se manda se queda como estaba. */
export async function PUT(req: Request) {
  return manejar(async () => {
    const antes = leerPerfil();
    const perfil = guardarPerfil(await req.json());
    // Si el estilo no se puede escribir, el perfil queda guardado igual.
    await sincronizarEstiloNegocio(perfil, antes).catch((e: unknown) => console.error(e));
    return json({ perfil });
  });
}
