import { duenoEstilo, repartirIdentidades, sincronizarEstiloNegocio } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { AccionNegocios, negocioActivo } from "@/lib/negocios";
import { memoriaDe } from "@/lib/memoria-disco";
import { cambiarNegocios, leerNegocios } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** «Mis negocios»: la lista, cuál está en uso y qué página tiene cada uno (si se sabe). */
export async function GET() {
  return manejar(async () => {
    const lista = leerNegocios();
    const paginas = Object.fromEntries(lista.negocios.flatMap((n) => {
      const p = memoriaDe(n.id).pagina;
      return p ? [[n.id, { situacion: p.situacion, url: p.url }]] : [];
    }));
    return json({ lista, paginas });
  });
}

/** Agregar o editar, elegir cuál usar y borrar. */
export async function POST(req: Request) {
  return manejar(async () => {
    const accion = AccionNegocios.parse(await req.json());
    // Antes de cambiar nada: quién se queda con «mi-negocio».
    await duenoEstilo().catch((e: unknown) => console.error(e));
    const antes = accion.accion === "guardar" && accion.id ? leerNegocios().negocios.find((n) => n.id === accion.id) : undefined;
    const lista = cambiarNegocios(accion);
    // Al editar, el estilo del editado; si no, sólo se crea el del que está en uso. Borrar no toca estilos.
    const negocio = antes ? lista.negocios.find((n) => n.id === antes.id) : negocioActivo(lista);
    // Si el estilo no se puede escribir, el cambio queda igual.
    await sincronizarEstiloNegocio(negocio ?? null, { antes }).catch((e: unknown) => console.error(e));
    if (accion.accion !== "activar") await repartirIdentidades().catch((e: unknown) => console.error(e));
    return json({ lista: leerNegocios() });
  });
}
