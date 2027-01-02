import { CambioCliente, PedidoBusqueda } from "@/lib/clientes";
import { json, manejar } from "@/lib/http";
import { buscarClientes, cambiarCliente, listarClientes } from "@/servicios/clientes";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json(await listarClientes()));
}

/** Busca en el mapa y suma los que no estaban. No le escribe a nadie. */
export async function POST(req: Request) {
  return manejar(async () => json(await buscarClientes(PedidoBusqueda.parse(await req.json()))));
}

export async function PATCH(req: Request) {
  return manejar(async () => {
    await cambiarCliente(CambioCliente.parse(await req.json()));
    return json({ ok: true });
  });
}
