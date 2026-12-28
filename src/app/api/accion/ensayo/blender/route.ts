import { z } from "zod";
import { conEnsayo, PlanAccion } from "@/lib/accion";
import { Formato } from "@/lib/esquema";
import { manejar } from "@/lib/http";
import { exportarEnsayo } from "@/servicios/ensayo-blender";

const Pedido = z.object({ plan: PlanAccion, formato: Formato });
let ocupado = false;

export async function POST(req: Request) {
  return manejar(async () => {
    const { plan, formato } = Pedido.parse(await req.json());
    if (ocupado) throw new Error("Ya se está exportando otro ensayo. Espera a que termine.");
    ocupado = true;
    try {
      const zip = await exportarEnsayo(conEnsayo(plan), formato, req.signal);
      return new Response(new Uint8Array(zip), { headers: { "Content-Type": "application/zip", "Content-Disposition": "attachment; filename=ensayo.zip" } });
    } finally {
      ocupado = false;
    }
  });
}
