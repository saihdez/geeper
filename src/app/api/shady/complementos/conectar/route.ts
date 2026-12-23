import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { correr } from "@/lib/proceso";
import { exigirEstaPc } from "@/lib/solo-pc";
import { complementos } from "@/servicios/shady/complementos";

const pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("actualizar") }),
  z.object({ accion: z.literal("conectar"), de: z.enum(["Claude Code", "Codex"]), id: z.string().min(1).max(250).regex(/^[^-\p{Cc}][^\p{Cc}]*$/u) }),
]);

/** El CLI gestiona el navegador y las credenciales. Nunca se devuelve su salida a la interfaz. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const p = pedido.parse(await req.json());
    let autorizado = false;
    if (p.accion === "conectar") {
      const { conectores } = await complementos();
      const c = conectores.find(c => c.de === p.de && c.id === p.id);
      if (!c || c.conectado === true) return json({ autorizado, conectores }, c ? 200 : 404);
      const cli = c.de === "Codex" ? "codex" : process.env.GEEPER_CLAUDE || "claude";
      const r = await correr(cli, ["mcp", "login", c.id], {
        permitirFallo: true, timeout: 120_000, signal: req.signal,
      }).catch(() => null);
      autorizado = r?.codigo === 0;
    }
    req.signal.throwIfAborted();
    return json({ autorizado, conectores: (await complementos(true)).conectores });
  });
}
