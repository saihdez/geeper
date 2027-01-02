import { pedidoDeEstaPc } from "@/lib/solo-pc";
import { lectorGithub } from "@/servicios/shady/github";
import { reposSeguidos } from "@/servicios/shady/repos-github";
import { ghReal } from "../../../../../scripts/opiniones/gh-real";

export const dynamic = "force-dynamic";

const leer = lectorGithub((ruta) => ghReal.pedir("GET", ruta), reposSeguidos);

/** Issues y PR de los repos de la persona. Hay repos privados: sólo desde esta PC, con la sesión de GitHub del dueño. */
export async function GET(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!pedidoDeEstaPc(req)) return Response.json(null, { status: 403, headers });
  return Response.json(await leer(new URL(req.url).searchParams.has("ya")), { headers });
}
