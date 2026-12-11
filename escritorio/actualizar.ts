/**
 * Actualizaciones de la app de escritorio sin reinstalar (docs/ESCRITORIO.md, «Actualizar»): las reglas
 * puras. El cableado con electron-updater está en main.ts.
 *
 * Cómo funciona: cada build de GitHub lleva escrita la dirección de su canal (la release `integracion`
 * o la última versión publicada). Geeper mira ahí al abrir y cada pocas horas; si hay una versión mayor,
 * la baja en segundo plano (sólo los pedazos que cambiaron cuando puede) y pregunta si reiniciar ya o al
 * cerrar. Instalar no toca los datos ni las herramientas. Windows y Linux (AppImage): en macOS hace falta una
 * firma de pago para que una app se reemplace sola, y el .deb lo actualiza el gestor de paquetes.
 */

/** Cada cuánto vuelve a mirar si hay versión nueva con la app abierta. */
export const CADA_CUANTO_MS = 4 * 60 * 60_000;

/** Sólo se acepta un canal de releases de GitHub por https: lo que bajo y ejecuto no puede venir de otro lado. */
const CANAL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/(?:latest\/download|download\/[\w.-]+)$/;

/**
 * Dirección del canal de actualizaciones de esta instalación, o null si no se actualiza sola: builds
 * locales o a mano (no traen canal), macOS y Linux, o una dirección que no es de releases de GitHub. En Linux sólo el AppImage se reemplaza solo
 * (`esAppImage`, que la carcasa saca de APPIMAGE): el .deb no.
 */
export function canalDe(pkg: unknown, plataforma: NodeJS.Platform, esAppImage = false): string | null {
  if (plataforma === "linux" ? !esAppImage : plataforma !== "win32") return null;
  const url = (pkg as { geeper?: { actualizaciones?: unknown } } | null)?.geeper?.actualizaciones;
  return typeof url === "string" && CANAL.test(url) ? url : null;
}

/** ¿Hay tareas en cola o en curso? Con la respuesta de /api/trabajos/activos; ante la duda, sí. */
export function hayTareasEnMarcha(respuesta: unknown): boolean {
  const t = (respuesta as { trabajos?: unknown } | null)?.trabajos;
  if (!Array.isArray(t)) return true;
  return t.some((x) => ["pendiente", "corriendo"].includes((x as { estado?: unknown })?.estado as string));
}

/** El cuadro que avisa que la versión nueva ya está bajada. El botón 0 reinicia ya; el 1, al cerrar. */
export function cuadroListo(version: string, enMarcha: boolean) {
  return {
    type: "info" as const,
    title: "Hay una versión nueva de Geeper",
    message: `La versión nueva de Geeper (${version}) ya está lista.`,
    detail: enMarcha
      ? "Hay tareas en marcha: si reinicias ahora, se detienen y tendrás que volver a lanzarlas. Mejor deja que se instale cuando cierres Geeper.\n\nTus proyectos no se tocan."
      : "Se instala en unos segundos y Geeper vuelve a abrir solo. Tus proyectos no se tocan.",
    buttons: ["Reiniciar y actualizar", "Al cerrar Geeper"],
    defaultId: enMarcha ? 1 : 0,
    cancelId: 1,
    noLink: true,
  };
}

/** Lo que responde «Buscar actualizaciones» del menú cuando no hay nada que bajar (o no se pudo mirar). */
export function cuadroSinNovedad(como: "al-dia" | "sin-canal" | "fallo", version: string) {
  const detalle = {
    "al-dia": `Tienes la versión más nueva (${version}).`,
    "sin-canal": "Esta instalación no se actualiza sola. Para tener la versión nueva, instálala encima: tus proyectos no se tocan.",
    fallo: "No se pudo mirar si hay una versión nueva. Revisa la conexión a internet y vuelve a intentarlo más tarde.",
  }[como];
  return { type: "info" as const, title: "Actualizaciones", message: como === "al-dia" ? "Geeper está al día." : "Actualizaciones", detail: detalle, buttons: ["Entendido"], noLink: true };
}
