import { ARTCRAFT, versionArtcraft } from "@/lib/artcraft";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { versionEscritorio } from "@/lib/craft-escritorio";
import { APPS_CRAFT, versionWeb } from "@/lib/craft-web";
import { programasPara } from "@/lib/craft-wiki";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** ArtCraft no está en APPS_CRAFT (tiene su propio instalador): sus textos, como en /api/media. */
const TEXTOS_ARTCRAFT = { que: "Arma la escena en un lienzo o en 3D y crea la imagen, el video, la música o una voz.", comoA: "Adobe Firefly" };

/**
 * El programa que conviene para lo que escribió la persona en el chat del asistente, sin IA: lo elige con lo
 * que dice craft.wiki de cada app (src/lib/craft-wiki.ts). Sólo los que Geeper puede abrir (los de Media).
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 500);
    const { mensaje } = await contextoIdioma();
    const out = [];
    for (const p of programasPara(q, 3)) {
      const a = APPS_CRAFT.find((x) => x.app === p.app);
      if (!a && p.app !== ARTCRAFT.id) continue;
      const base = a ?? { ...TEXTOS_ARTCRAFT, nombre: ARTCRAFT.nombre };
      const instalada = !a ? versionArtcraft() : a.soloEscritorio ? await versionEscritorio(a.app) : await versionWeb(a.app);
      out.push({
        app: p.app,
        nombre: base.nombre,
        que: mensaje("media.apps.catalogo", `${p.app}.que`) ?? base.que,
        comoA: mensaje("media.apps.catalogo", `${p.app}.comoA`) ?? base.comoA,
        instalada: Boolean(instalada),
        href: instalada ? `/media/${p.app}` : "/media",
      });
      if (out.length === 2) break;
    }
    return json({ programas: out });
  });
}
