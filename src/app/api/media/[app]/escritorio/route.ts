import { z } from "zod";
import { abrirArtcraft, ARTCRAFT, instalarArtcraft } from "@/servicios/artcraft";
import { abrirAvnac, AVNAC, instalarAvnac } from "@/lib/avnac";
import { abrirEscritorio, appEscritorio, instalarEscritorio, usarVersionEscritorio } from "@/lib/craft-escritorio";
import { versionParaInstalar } from "@/lib/craft-web";
import { json, jsonError, manejar } from "@/lib/http";
import { cerrarIntegrada, integradaAbierta, motivoSinIntegrar } from "@/lib/ventana-integrada";

export const dynamic = "force-dynamic";

/** `donde`: «dentro» de Geeper (lo normal) o en su propia «ventana» (si la persona lo eligió). */
const Pedido = z.object({ accion: z.enum(["instalar", "abrir", "cerrar"]), donde: z.enum(["dentro", "ventana"]).default("dentro"),
  /** Abrirla sin usar la tarjeta de video. */
  compatible: z.boolean().optional(),
  /** Instalar esta versión en vez de la fijada. */
  version: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
  /** Volver a una versión ya instalada, sin descargar. */
  usar: z.string().regex(/^\d+\.\d+\.\d+$/).optional() }).strict();

/** GET → si el programa está abierto dentro de Geeper (su puerto) y, si no se puede, por qué. */
export async function GET(_req: Request, ctx: { params: Promise<{ app: string }> }) {
  return manejar(async () => json({ puerto: integradaAbierta((await ctx.params).app), sinIntegrar: motivoSinIntegrar() }));
}

/**
 * Instala (vuelve enseguida; el avance sale en GET /api/media), abre o cierra el programa de escritorio de
 * una app. Abrir responde `{ donde: "dentro", puerto }` o `{ donde: "ventana", motivo? }`.
 */
export async function POST(req: Request, ctx: { params: Promise<{ app: string }> }) {
  return manejar(async () => {
    const app = (await ctx.params).app;
    const texto = await req.text();
    const { accion, donde, compatible, version, usar } = Pedido.parse(texto ? JSON.parse(texto) : {});
    if (accion === "cerrar") {
      cerrarIntegrada(app);
      return json({ ok: true });
    }
    if (app === AVNAC.id) {
      if (accion === "abrir") return json(await abrirAvnac(donde));
      return json(instalarAvnac(), 202);
    }
    if (app === ARTCRAFT.id) {
      if (accion === "abrir") return json(await abrirArtcraft(donde));
      return json(instalarArtcraft(), 202);
    }
    const a = appEscritorio(app);
    if (!a) return await jsonError("Esa app no es de escritorio", 404);
    if (accion === "abrir") return json(await abrirEscritorio(a, donde, compatible));
    if (usar) {
      await usarVersionEscritorio(a, usar);
      return json({ ok: true });
    }
    // «Instalar» sin versión: la estable del catálogo, si es más nueva que la fijada.
    return json(instalarEscritorio(a, version ?? (await versionParaInstalar(a))), 202);
  });
}
