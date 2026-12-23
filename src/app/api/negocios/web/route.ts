import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { cambiarMarketing, leerMarketing } from "@/lib/marketing/disco";
import { llaveNetlifyActual, nombreDeSitio, publicarEnNetlify } from "@/servicios/marketing/netlify";
import { leerNegocios } from "@/lib/perfil-disco";
import { dirWeb, leerWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/** Si se puede publicar con un botón (hay llave de Netlify). No dice la llave. */
export async function GET() {
  return manejar(async () => json({ netlify: llaveNetlifyActual() !== null }));
}

/** Publica (o vuelve a publicar) la web principal del negocio y guarda su dirección como destino. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { negocio: id } = z.object({ negocio: z.string().min(1) }).parse(await req.json());
    const llave = llaveNetlifyActual();
    if (!llave) throw new Error("Para publicar con un botón conecta Netlify (en Invitaciones → Compártela). Mientras, usa «Descargar» y Netlify Drop.");
    const negocio = leerNegocios().negocios.find((n) => n.id === id);
    if (!negocio) throw new Error("Ese negocio ya no existe. Recarga la página.");
    const m = leerMarketing(id);
    if (!m.web.id) throw new Error("Elige primero cuál es la web del negocio.");
    await leerWeb(m.web.id);
    const zip = await fs.readFile(path.join(dirWeb(m.web.id), "sitio.zip")).catch(() => {
      throw new Error("La web todavía no está lista para publicar: ábrela y termina el paso «Revisa».");
    });
    const r = await publicarEnNetlify({ zip: new Uint8Array(zip), sitio: m.web.sitioNetlify || null, nombre: nombreDeSitio(negocio.nombre, randomBytes(3).toString("hex")), llave });
    const nuevo = cambiarMarketing(id, (x) => ({ ...x, web: { ...x.web, sitioNetlify: r.sitio, url: r.url, publicada: new Date().toISOString() } }));
    return json({ web: nuevo.web });
  });
}
