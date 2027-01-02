import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { eliminar, restaurar } from "@/servicios/papelera";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["eliminar", "restaurar"]), clave: z.string().max(200) });

/** POST {accion, clave} → manda a la papelera algo de la Biblioteca, o lo devuelve. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { accion, clave } = Pedido.parse(await req.json());
    await (accion === "eliminar" ? eliminar : restaurar)(clave);
    return json({ ok: true });
  });
}
