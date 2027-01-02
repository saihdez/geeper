import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { estadoExplorador, instalarExplorador } from "@/lib/instalar-explorador";
import { exigirEstaPc } from "@/lib/solo-pc";
import { abrirMiCarpeta, apagarMiCarpeta, leerEstado, ordenarMiCarpeta, posponerMiCarpeta, prepararMiCarpeta } from "@/servicios/mi-carpeta";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["preparar", "despues", "abrir", "apagar"]) }).strict();

async function estado() {
  const { activa, pospuesta, aviso } = await leerEstado();
  return { activa, pospuesta, aviso, explorador: await estadoExplorador() };
}

/** «Mis creaciones de Geeper»: si está encendida, y cómo va rustyfiles, con el que se abre. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estado());
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { accion } = Pedido.parse(await req.json());
    if (accion === "despues") await posponerMiCarpeta();
    if (accion === "apagar") await apagarMiCarpeta();
    if (accion === "preparar") {
      await prepararMiCarpeta();
      const e = await estadoExplorador();
      if (e.disponible && !e.instalado) instalarExplorador();
    }
    if (accion === "abrir") await abrirMiCarpeta();
    // Copiar puede tardar: sigue solo, y lo que falle lo vuelve a intentar el worker.
    if (accion === "preparar" || accion === "abrir") void ordenarMiCarpeta().catch((e: unknown) => console.error("mi carpeta:", e));
    return json(await estado());
  });
}
