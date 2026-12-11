import { sincronizarEstiloNegocio } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { AccionNegocios } from "@/lib/negocios";
import { cambiarNegocios, leerNegocios, leerPerfil } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** «Mis negocios»: la lista y cuál está en uso. */
export async function GET() {
  return manejar(async () => json({ lista: leerNegocios() }));
}

/** Agregar o editar, elegir cuál usar y borrar. */
export async function POST(req: Request) {
  return manejar(async () => {
    const antes = leerPerfil();
    const lista = cambiarNegocios(AccionNegocios.parse(await req.json()));
    // El estilo «mi-negocio» sigue al que está en uso; si no se puede escribir, el cambio queda igual.
    await sincronizarEstiloNegocio(leerPerfil(), antes).catch((e: unknown) => console.error(e));
    return json({ lista });
  });
}
