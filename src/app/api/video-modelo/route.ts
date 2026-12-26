import { enIdioma, json, manejar } from "@/lib/http";
import { exigirWan2gp, opcionesVideoModelo, PedidoModelo, pedirVideoModelo } from "@/servicios/video-modelo";

export const dynamic = "force-dynamic";

/** Lo que se puede elegir en este equipo, con lo recomendado. */
export async function GET() {
  return manejar(async () => {
    const o = opcionesVideoModelo();
    const estilos = await Promise.all(o.estilos.map(async (e) => ({ ...e, nombre: await enIdioma(e.nombre) })));
    const modelos = await Promise.all(o.modelos.map(async (m) => ({ ...m, nombre: await enIdioma(m.nombre), descripcion: await enIdioma(m.descripcion) })));
    return json({ ...o, estilos, modelos });
  });
}

/** «Video de modelo»: crea el proyecto y lo pone en la fila. Lo que no se manda sale con lo recomendado. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoModelo.parse(await req.json());
    exigirWan2gp();
    const p = await pedirVideoModelo(pedido);
    return json({ id: p.id }, 201);
  });
}
