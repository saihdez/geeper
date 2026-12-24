import { json, manejar } from "@/lib/http";
import { desconectarGoogle, estadoGoogle, guardarAppGoogle, quitarAppGoogle } from "@/servicios/invitaciones/google";

export const dynamic = "force-dynamic";

/** Carga la app de Google (ID de cliente y secreto). Nunca se devuelven. */
export async function PUT(req: Request) {
  return manejar(async () => {
    guardarAppGoogle(await req.json());
    return json({ google: estadoGoogle() });
  });
}

/** Quita el permiso de Google (lo revoca en Google y borra el token de esta PC); con ?app=1 también la app. */
export async function DELETE(req: Request) {
  return manejar(async () => {
    if (new URL(req.url).searchParams.get("app") === "1") await quitarAppGoogle();
    else await desconectarGoogle();
    return json({ google: estadoGoogle() });
  });
}
