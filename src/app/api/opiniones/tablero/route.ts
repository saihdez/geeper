import { vistaTablero } from "../../../../../scripts/opiniones/aprobar-tablero";
import { homedir } from "node:os";
import { join } from "node:path";
import { pedidoDeEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

// Solo la proyección pública del automatizador local. Nunca abrir planes ni usar la sesión de gh desde la web.
export async function GET(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const dir = join(homedir(), ".local/share/geeper/opiniones");
    return Response.json(await vistaTablero(dir, pedidoDeEstaPc(req)), { headers });
  } catch (error) {
    return Response.json(null, { status: (error as NodeJS.ErrnoException).code === "ENOENT" ? 200 : 503, headers });
  }
}
