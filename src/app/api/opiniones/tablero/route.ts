import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { esquemaTablero } from "@/lib/shady/entregas";

export const dynamic = "force-dynamic";

// Solo la proyección pública del automatizador local. Nunca abrir planes ni usar la sesión de gh desde la web.
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const archivo = join(homedir(), ".local/share/geeper/opiniones/tablero.json");
    return Response.json(esquemaTablero.parse(JSON.parse(await readFile(archivo, "utf8"))), { headers });
  } catch (error) {
    return Response.json(null, { status: (error as NodeJS.ErrnoException).code === "ENOENT" ? 200 : 503, headers });
  }
}
