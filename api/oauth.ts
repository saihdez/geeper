/**
 * Puente de OAuth de Geeper en Vercel (geeper.vercel.app/api/oauth/<accion>/<red>; vercel.json pasa la acción y la
 * red en la query). Toda la lógica está en src/lib/redes/puente-servidor.ts. Las claves secretas de las apps
 * de Dimerso van en las variables de entorno del proyecto de Vercel, nunca en el repo (docs/PUBLICAR.md §7b).
 */
import { manejarPuente, type EntornoPuente } from "../src/lib/redes/puente-servidor";

function atender(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  return manejarPuente(req, q.get("accion") ?? "", q.get("red") ?? "", process.env as EntornoPuente);
}

export function GET(req: Request) {
  return atender(req);
}

export function POST(req: Request) {
  return atender(req);
}
