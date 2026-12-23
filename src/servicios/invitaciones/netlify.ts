/**
 * Publicar una invitación en Netlify con un botón: la primera vez crea el sitio (o adopta el que ya se
 * subió a mano con Netlify Drop, si está en la cuenta conectada), guarda la dirección para el QR y la
 * vista previa de WhatsApp, y sube el ZIP. Después, «Actualizar» sube la versión nueva al mismo sitio.
 * Sólo servidor.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { buscarSitioPorUrl, crearSitio, llaveNetlifyActual, renombrarSitio, subirZip, type Sitio } from "../marketing/netlify";
import { asegurarVigente, dirInvitacion, leerInvitacion, ponerUrlPublica } from "@/lib/invitaciones/construir";
import { escribirAtomico } from "@/lib/archivos";
import { Invitacion, nombresEnlace } from "@/lib/invitaciones/esquema";

export interface ResultadoNetlify {
  inv: Invitacion;
  url: string;
  /** Primera vez en ese sitio. */
  nueva: boolean;
  avisos: string[];
}

/**
 * `nuevo`: en un sitio nuevo aunque ya tenga uno. `nombre`: cambia antes el nombre del sitio (su enlace).
 */
export async function publicarInvitacionNetlify(slug: string, op: { nuevo?: boolean; nombre?: string } = {}): Promise<ResultadoNetlify> {
  const llave = llaveNetlifyActual();
  if (!llave) throw new Error("Primero conecta tu cuenta de Netlify.");
  let inv = await leerInvitacion(slug);
  const avisos: string[] = [];
  let sitio: Sitio | null = null;
  let nueva = false;

  if (inv.netlify?.sitio && !op.nuevo) {
    sitio = { id: inv.netlify.sitio, url: inv.urlPublica ?? "" };
  } else if (inv.urlPublica && !op.nuevo) {
    sitio = await buscarSitioPorUrl(llave, inv.urlPublica);
    if (!sitio) {
      throw new Error(`No encontré ${new URL(inv.urlPublica).host} en tu cuenta de Netlify. Si la subiste con otra cuenta, conecta esa; o publícala en un sitio nuevo (cambia la dirección).`);
    }
  }
  if (!sitio) {
    sitio = await crearSitio(llave, nombresEnlace(inv), randomBytes(2).toString("hex"));
    nueva = true;
  }
  if (op.nombre && !nueva) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(op.nombre)) throw new Error("El nombre sólo puede llevar minúsculas, números y guiones.");
    sitio = await renombrarSitio(llave, sitio.id, op.nombre);
  }
  // La dirección va dentro del QR y de la vista previa de WhatsApp: se guarda antes de armar el ZIP.
  if (sitio.url && inv.urlPublica !== sitio.url.replace(/\/$/, "")) {
    const r = await ponerUrlPublica(slug, sitio.url);
    inv = r.inv;
    avisos.push(...r.avisos.filter((a) => !a.startsWith("Corregí")));
  } else {
    await asegurarVigente(slug);
  }
  const zip = await fs.readFile(path.join(dirInvitacion(slug), "publicar", "invitacion.zip"));
  const url = (await subirZip(llave, sitio.id, new Uint8Array(zip))) ?? inv.urlPublica ?? sitio.url;
  inv = Invitacion.parse({ ...(await leerInvitacion(slug)), netlify: { sitio: sitio.id, publicada: new Date().toISOString() } });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, url: inv.urlPublica ?? url, nueva, avisos };
}
