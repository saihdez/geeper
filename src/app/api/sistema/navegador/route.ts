import { abrirEnNavegador } from "@/lib/abrir-navegador";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

/** Abre «Grabar la pantalla» en el navegador: la app de escritorio no tiene permiso para capturarla (SEG-07). */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    // `exigirEstaPc` ya comprobó que Host es localhost; la ruta es fija.
    await abrirEnNavegador(`http://${req.headers.get("host")}/grabar`);
    return json({ ok: true });
  });
}
