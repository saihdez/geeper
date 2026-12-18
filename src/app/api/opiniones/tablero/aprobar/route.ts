import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { pedidoDeEstaPc } from "@/lib/solo-pc";
import { aprobarDesdeTablero } from "../../../../../../scripts/opiniones/aprobar-tablero";
import { ghReal } from "../../../../../../scripts/opiniones/gh-real";

const pedido = z.strictObject({ numero: z.number().int().positive(), revision: z.string().regex(/^[a-f0-9]{64}$/) });

export async function POST(req: Request) {
  const host = req.headers.get("host");
  const origen = req.headers.get("origin");
  if (!pedidoDeEstaPc(req) || (origen !== "http://" + host && origen !== "https://" + host) ||
    req.headers.get("sec-fetch-site") !== "same-origin" || req.headers.get("content-type") !== "application/json")
    return Response.json(null, { status: 403 });
  const datos = pedido.safeParse(await req.json().catch(() => null));
  if (!datos.success) return Response.json(null, { status: 400 });
  try {
    const dir = join(homedir(), ".local/share/geeper/opiniones");
    const status = await aprobarDesdeTablero(ghReal, dir, datos.data.numero, datos.data.revision);
    return Response.json({ ok: status === 200 }, { status });
  } catch {
    return Response.json(null, { status: 502 });
  }
}
