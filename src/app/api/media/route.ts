import { ARTCRAFT, ARTCRAFT_INSTALABLE, COMANDO_DECODIFICADOR, faltaDecodificador, instalacionArtcraft, paginaArtcraft, versionArtcraft } from "@/lib/artcraft";
import { AVNAC, AVNAC_INSTALABLE, estadoAvnac, instalacionAvnac, paginaAvnac } from "@/lib/avnac";
import { ESCRITORIO_CRAFT, instalacionEscritorio, versionEscritorio } from "@/lib/craft-escritorio";
import { APPS_CRAFT, instalacionWeb, paginaRelease, versionesWeb, versionWeb } from "@/lib/craft-web";
import { json, manejar } from "@/lib/http";
import { leerCache } from "@/lib/novedades";
import { SISTEMA } from "@/lib/plataforma";
import { appConChat } from "@/lib/programa-chat";

export const dynamic = "force-dynamic";

/** Las apps Craft de Media: qué son, si están instaladas, si hay una versión nueva y cómo va su instalación. */
export async function GET() {
  return manejar(async () => {
    const nov = new Map((await leerCache())?.novedades.map((n) => [n.id, n]) ?? []);
    const avnac = await estadoAvnac();
    const craft = await Promise.all(
        APPS_CRAFT.map(async (a) => ({
          ...a,
          release: paginaRelease(a),
          instalada: a.soloEscritorio ? await versionEscritorio(a.app) : await versionWeb(a.app),
          versiones: a.soloEscritorio ? [] : await versionesWeb(a.app),
          ultima: nov.get(a.app)?.nuevas[0] ?? null,
          instalacion: a.soloEscritorio ? instalacionEscritorio(a) : instalacionWeb(a),
          // Las que no tienen versión web se instalan como programa (Windows y Linux; macOS: descarga).
          escritorio: a.soloEscritorio ? ESCRITORIO_CRAFT : undefined,
          // En Linux cada programa se puede abrir de escritorio con un asistente al lado (programa-chat.ts).
          asistente: SISTEMA === "linux" && ESCRITORIO_CRAFT && appConChat(a.app) !== null,
        })),
      );
    // Avnac Studio: otra app de diseño (no es de storytold), con su programa oficial.
    const filaAvnac = {
      app: AVNAC.id,
      nombre: AVNAC.nombre,
      accion: "Diseñar una portada o un póster",
      peso: "unos 20 MB",
      version: AVNAC.version,
      grupo: "Imagen y diseño" as const,
      que: "Diseño de portadas, pósters y piezas para redes: textos, formas, fotos, capas y varias páginas.",
      comoA: "Canva",
      paraGeeper: "Diseñar a mano la portada o un póster del video; exporta PNG para subirlo como imagen.",
      soloEscritorio: true,
      release: paginaAvnac,
      instalada: avnac.instalada,
      falta: avnac.falta,
      versiones: [],
      ultima: null,
      instalacion: instalacionAvnac(),
      escritorio: AVNAC_INSTALABLE,
    };
    // ArtCraft: es de storytold, pero no sigue el molde de las apps Craft (artcraft.ts).
    const filaArtcraft = {
      app: ARTCRAFT.id,
      nombre: ARTCRAFT.nombre,
      accion: "Crear imágenes y video con IA",
      version: ARTCRAFT.version,
      grupo: "Imagen y diseño" as const,
      que: "Arma la escena en un lienzo o en 3D y crea la imagen, el video, la música o una voz.",
      usaTarjeta: true,
      paraGeeper: "todo se crea en esta computadora, gratis, y espera su turno en Trabajos. Ábrela siempre desde aquí. Verás los nombres de modelos de ArtCraft, pero los que trabajan son los de esta PC.",
      sugerencia: ARTCRAFT_INSTALABLE && faltaDecodificador() ? { texto: "Para ver los videos dentro de ArtCraft a esta computadora le falta una pieza. Pídele a quien administra el equipo que corra esto una vez en una terminal:", comando: COMANDO_DECODIFICADOR } : null,
      comoA: "Adobe Firefly",
      soloEscritorio: true,
      peso: `unos ${ARTCRAFT.mb} MB`,
      release: paginaArtcraft,
      instalada: versionArtcraft(),
      versiones: [],
      ultima: null,
      instalacion: instalacionArtcraft(),
      escritorio: ARTCRAFT_INSTALABLE,
    };
    return json([...craft.slice(0, 1), filaAvnac, filaArtcraft, ...craft.slice(1)]);
  });
}
