import { ARTCRAFT, versionArtcraft } from "@/servicios/artcraft";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { opcionesPara } from "@/lib/conocimiento";
import { versionEscritorio } from "@/lib/craft-escritorio";
import { APPS_CRAFT, versionWeb } from "@/lib/craft-web";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** ArtCraft no está en APPS_CRAFT (tiene su propio instalador): sus textos, como en /api/media. */
const TEXTOS_ARTCRAFT = { que: "Arma la escena en un lienzo o en 3D y crea la imagen, el video, la música o una voz.", comoA: "Adobe Firefly" };

/**
 * «¿Qué uso para esto?» del chat del asistente, sin IA: lo que escribió la persona contra el mapa de toda la
 * plataforma (conocimiento.ts): secciones, lo que se hace dentro de un video y las apps de Media (craft.wiki).
 * `proyecto`: el video abierto, para llevar ahí lo que se hace dentro de uno.
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").slice(0, 500);
    const proyecto = url.searchParams.get("proyecto");
    const { idioma, mensaje } = await contextoIdioma();
    // El mapa (plataforma-mapa.ts) está en español: en otro idioma va sólo el nombre, que sí está traducido.
    const enEspanol = idioma === "es";
    const ops = opcionesPara(q, 3);
    // Sólo las que están cerca de la mejor: una opción floja al lado de una clara confunde.
    const cerca = ops.filter((o) => o.puntos >= (ops[0]?.puntos ?? 0) * 0.8);
    const out = [];
    for (const o of cerca) {
      if (o.tipo === "app") {
        const a = APPS_CRAFT.find((x) => x.app === o.id);
        if (!a && o.id !== ARTCRAFT.id) continue;
        const base = a ?? { ...TEXTOS_ARTCRAFT, nombre: ARTCRAFT.nombre };
        const instalada = !a ? versionArtcraft() : a.soloEscritorio ? await versionEscritorio(a.app) : await versionWeb(a.app);
        out.push({
          tipo: o.tipo,
          nombre: base.nombre,
          que: mensaje("media.apps.catalogo", `${o.id}.que`) ?? base.que,
          comoA: mensaje("media.apps.catalogo", `${o.id}.comoA`) ?? base.comoA,
          instalada: Boolean(instalada),
          href: instalada ? `/media/${o.id}` : "/media",
        });
      } else if (o.tipo === "seccion") {
        out.push({ tipo: o.tipo, nombre: mensaje("destinos", `${o.id}.titulo`) ?? o.nombre, que: enEspanol ? o.que : "", href: o.href! });
      } else {
        // Dentro de un video: el abierto, o la lista para elegir uno.
        out.push({ tipo: o.tipo, nombre: o.nombre, que: enEspanol ? o.que : "", href: proyecto && /^[\w-]{1,64}$/.test(proyecto) ? `/proyectos/${proyecto}` : "/videos" });
      }
    }
    return json({ opciones: out });
  });
}
