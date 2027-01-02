import { duenoEstilo, repartirIdentidades, sincronizarEstiloNegocio, slugEnUso } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { negocioActivo } from "@/lib/negocios";
import { guardarPerfil, leerNegocios, leerPerfil } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

const estilo = () => slugEnUso().catch(() => undefined);

/** «Tu negocio»: el perfil guardado (o null si todavía no hay) y el nombre de su estilo. */
export async function GET() {
  return manejar(async () => json({ perfil: leerPerfil(), estilo: await estilo() }));
}

/** Guarda el perfil; lo que no se manda se queda como estaba. */
export async function PUT(req: Request) {
  return manejar(async () => {
    await duenoEstilo().catch((e: unknown) => console.error(e));
    const antes = leerPerfil();
    const perfil = guardarPerfil(await req.json());
    // Si el estilo no se puede escribir, el perfil queda guardado igual.
    await sincronizarEstiloNegocio(negocioActivo(leerNegocios()), { antes }).catch((e: unknown) => console.error(e));
    await repartirIdentidades().catch((e: unknown) => console.error(e));
    return json({ perfil: leerPerfil() ?? perfil, estilo: await estilo() });
  });
}
