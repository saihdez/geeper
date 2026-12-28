import { json, manejar } from "@/lib/http";
import { AccionVigia, cambiarVigia, leerVigia, revisarPaginas } from "@/lib/vigia-disco";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ ...leerVigia(), sinInternet: false }));
}

/** Encender o apagar, sumar, quitar o visitar todas ahora. Devuelve cómo queda. */
export async function POST(req: Request) {
  return manejar(async () => {
    const c = AccionVigia.parse(await req.json());
    let sinInternet = false;
    if (c.accion === "revisar") sinInternet = (await revisarPaginas({ todas: true })).sinInternet;
    else cambiarVigia(c);
    return json({ ...leerVigia(), sinInternet });
  });
}
