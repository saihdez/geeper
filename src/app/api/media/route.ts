import { ARTCRAFT, ARTCRAFT_INSTALABLE, COMANDO_DECODIFICADOR, faltaDecodificador, instalacionArtcraft, paginaArtcraft, versionArtcraft } from "@/lib/artcraft";
import { AVNAC, AVNAC_INSTALABLE, estadoAvnac, instalacionAvnac, paginaAvnac } from "@/lib/avnac";
import { ESCRITORIO_CRAFT, eligeVersion, escritorioDisponible, instalacionEscritorio, versionesEscritorio, versionEscritorio } from "@/lib/craft-escritorio";
import { catalogoLauncher } from "@/lib/catalogo-launcher";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { APPS_CRAFT, instalacionWeb, paginaRelease, repoDe, versionesWeb, versionWeb } from "@/lib/craft-web";
import { json, manejar } from "@/lib/http";
import { ICONOS_FIJOS } from "@/lib/iconos-apps";
import { leerCache } from "@/lib/novedades";
import { SISTEMA } from "@/lib/plataforma";
import { appConChat } from "@/lib/programa-chat";
import { motivoSinIntegrar } from "@/lib/ventana-integrada";

export const dynamic = "force-dynamic";

/** «anicraft-cli 0.2.1» → «0.2.1»; las nocturnas y las compiladas quedan como las dice el programa. */
async function instaladaEscritorio(a: (typeof APPS_CRAFT)[number]): Promise<string | null> {
  const v = await versionEscritorio(a.app);
  return v && eligeVersion(a) ? (/\d+\.\d+\.\d+$/.exec(v)?.[0] ?? v) : v;
}

/**
 * Las apps Craft de Media: qué son, si están instaladas, si hay una versión nueva y cómo va su instalación.
 * La última versión y su fecha salen del catálogo firmado del ArtCraft Launcher (`?revisar=1` lo vuelve a
 * pedir ya); sin él, de las novedades que revisa Geeper.
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const { frase, mensaje } = await contextoIdioma();
    // Con la interfaz en inglés: lo que dice cada app (acción, qué es, a qué se parece) sale de «media.apps.catalogo».
    const textos = <T extends { app: string; accion: string; que: string; comoA: string; paraGeeper?: string; peso?: string; sugerencia?: { texto: string; comando: string } | null; instalacion: { detalle?: string } | null }>(a: T): T => ({
      ...a,
      accion: mensaje("media.apps.catalogo", `${a.app}.accion`) ?? a.accion,
      que: mensaje("media.apps.catalogo", `${a.app}.que`) ?? a.que,
      comoA: mensaje("media.apps.catalogo", `${a.app}.comoA`) ?? a.comoA,
      ...(a.paraGeeper ? { paraGeeper: mensaje("media.apps.catalogo", `${a.app}.paraGeeper`) ?? a.paraGeeper } : {}),
      ...(a.peso ? { peso: frase(a.peso) } : {}),
      ...(a.sugerencia ? { sugerencia: { ...a.sugerencia, texto: frase(a.sugerencia.texto) } } : {}),
      instalacion: a.instalacion?.detalle ? { ...a.instalacion, detalle: frase(a.instalacion.detalle) } : a.instalacion,
    });
    const [informe, catalogo, avnac] = await Promise.all([leerCache(), catalogoLauncher({ forzar: new URL(req.url).searchParams.get("revisar") === "1" }), estadoAvnac()]);
    const nov = new Map(informe?.novedades.map((n) => [n.id, n]) ?? []);
    const delCatalogo = (a: (typeof APPS_CRAFT)[number]) => catalogo?.apps.find((x) => x.id === a.app && x.repo.toLowerCase() === repoDe(a).toLowerCase());
    const comprobado = catalogo?.comprobado ?? null;
    const craft = await Promise.all(
        APPS_CRAFT.map(async (a) => {
          const c = delCatalogo(a);
          return {
          ...a,
          release: paginaRelease(a),
          repo: repoDe(a),
          editor: c?.editor ?? a.editor ?? "ArtCraft",
          color: c?.color ?? null,
          icono: c?.icono?.sha256 ?? null,
          comprobado,
          instalada: a.soloEscritorio ? await instaladaEscritorio(a) : await versionWeb(a.app),
          versiones: a.soloEscritorio ? await versionesEscritorio(a) : await versionesWeb(a.app),
          sitio: c?.sitio ?? null,
          // De la versión web, si la release la publica; las de escritorio con versión estable, del mismo catálogo.
          ultima: a.soloEscritorio
            ? (eligeVersion(a) && escritorioDisponible(a) && c?.version && c.url ? { version: c.version, fecha: c.fecha?.slice(0, 10) ?? "", url: c.url, notas: "" } : null)
            : c?.version && c.url && c.web
            ? { version: c.version, fecha: c.fecha?.slice(0, 10) ?? "", url: c.url, notas: "" }
            : (nov.get(a.app)?.nuevas[0] ?? null),
          actualizada: c?.fecha ?? null,
          instalacion: a.soloEscritorio ? instalacionEscritorio(a) : instalacionWeb(a),
          // Las que no tienen versión web se instalan como programa (Windows y Linux; macOS: descarga).
          escritorio: a.soloEscritorio ? escritorioDisponible(a) : undefined,
          eligeVersion: eligeVersion(a),
          // En esta computadora no se puede mostrar dentro de Geeper: se abre siempre en su ventana.
          soloVentana: a.soloEscritorio ? motivoSinIntegrar() !== null : undefined,
          modoCompatible: !!a.soloEscritorio && SISTEMA === "linux",
          // En Linux cada programa se puede abrir de escritorio con un asistente al lado (programa-chat.ts).
          asistente: SISTEMA === "linux" && ESCRITORIO_CRAFT && appConChat(a.app) !== null,
          };
        }),
      );
    // Avnac Studio: otra app de diseño (no es de storytold), con su programa oficial.
    const filaAvnac = {
      app: AVNAC.id,
      nombre: AVNAC.nombre,
      editor: "Avnac",
      repo: AVNAC.repo,
      sitio: null,
      soloVentana: motivoSinIntegrar() !== null,
      color: null,
      icono: ICONOS_FIJOS.avnac?.sha256 ?? null,
      comprobado,
      actualizada: null,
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
      editor: "ArtCraft",
      repo: "storytold/artcraft",
      sitio: "https://getartcraft.com",
      soloVentana: motivoSinIntegrar() !== null,
      color: null,
      icono: ICONOS_FIJOS.artcraft?.sha256 ?? null,
      comprobado,
      actualizada: null,
      accion: "Crear imágenes y video con IA",
      version: ARTCRAFT.version,
      grupo: "Imagen y diseño" as const,
      que: "Arma la escena en un lienzo o en 3D y crea la imagen, el video, la música o una voz.",
      usaTarjeta: true,
      paraGeeper: "todo se crea en esta computadora, gratis, y espera su turno en Trabajos. Ábrela siempre desde aquí. Verás los nombres de modelos de ArtCraft, pero los que trabajan son los de esta PC.",
      sugerencia: ARTCRAFT_INSTALABLE && faltaDecodificador() ? { texto: "Para ver los videos dentro de ArtCraft a esta computadora le falta una pieza.", comando: COMANDO_DECODIFICADOR } : null,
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
    return json([...craft.slice(0, 1), filaAvnac, filaArtcraft, ...craft.slice(1)].map(textos));
  });
}
