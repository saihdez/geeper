/**
 * Actualizaciones de la app de escritorio sin reinstalar (docs/ESCRITORIO.md, «Actualizar»): las reglas
 * puras. El cableado con electron-updater está en main.ts.
 *
 * Cómo funciona: cada build de GitHub lleva escrita la dirección de su canal (la release `integracion`
 * o la última versión publicada). Geeper mira ahí al abrir y cada pocas horas; si hay una versión mayor,
 * la baja en segundo plano (entera: GitHub no da varios pedazos en un pedido) y pregunta si reiniciar ya o al
 * cerrar. Instalar no toca los datos ni las herramientas. Windows y Linux (AppImage) con electron-updater;
 * macOS con escritorio/actualizar-mac.ts (el de electron-updater pide una firma de Apple de pago): baja el
 * .zip de la release y, al cerrar, cambia la app por la nueva. El .deb lo actualiza el gestor de paquetes.
 */

/** Cada cuánto vuelve a mirar si hay versión nueva con la app abierta. */
export const CADA_CUANTO_MS = 4 * 60 * 60_000;

/** Sólo se acepta un canal de releases de GitHub por https: lo que bajo y ejecuto no puede venir de otro lado. */
const CANAL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/(?:latest\/download|download\/[\w.-]+)$/;

/**
 * Dirección del canal de actualizaciones de esta instalación, o null si no se actualiza sola: builds
 * locales o a mano (no traen canal), otro sistema, o una dirección que no es de releases de GitHub. En Linux
 * sólo el AppImage se reemplaza solo (`esAppImage`, que la carcasa saca de APPIMAGE): el .deb no.
 */
export function canalDe(pkg: unknown, plataforma: NodeJS.Platform, esAppImage = false): string | null {
  if (plataforma === "linux" ? !esAppImage : plataforma !== "win32" && plataforma !== "darwin") return null;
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

/** ¿`nueva` es mayor que `actual`? Por números («0.1.100» > «0.1.99»); lo que va tras un «-» no cuenta. */
export function esMayor(nueva: string, actual: string): boolean {
  const partes = (v: string) => v.trim().replace(/^v/, "").split("-")[0]!.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = partes(nueva);
  const b = partes(actual);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

export interface VersionMac { version: string; archivo: string; sha512: string; tamano: number | null }

/**
 * La versión nueva para macOS, de `latest-mac.yml` (lo escribe electron-builder junto al .zip): su número y el
 * .zip de esta arquitectura, con su huella. Sin YAML completo: sólo las líneas que se usan. Sólo se acepta un
 * nombre de archivo simple (nada de rutas ni otra dirección): el archivo se baja del mismo canal.
 */
export function leerVersionMac(yml: string, arch: string): VersionMac | null {
  const version = yml.match(/^version:\s*['"]?([\w.-]+)['"]?\s*$/m)?.[1];
  if (!version) return null;
  const archivos: { archivo: string; sha512: string; tamano: number | null }[] = [];
  for (const bloque of yml.split(/^\s*-\s+url:\s*/m).slice(1)) {
    const archivo = bloque.match(/^['"]?([^\s'"]+)['"]?/)?.[1] ?? "";
    const sha512 = bloque.match(/^\s*sha512:\s*['"]?([A-Za-z0-9+/=]+)['"]?\s*$/m)?.[1];
    const tamano = Number(bloque.match(/^\s*size:\s*(\d+)\s*$/m)?.[1]) || null;
    if (/^[\w.-]+\.zip$/.test(archivo) && sha512) archivos.push({ archivo, sha512, tamano });
  }
  const elegido = archivos.find((a) => a.archivo.includes(`-${arch}`)) ?? archivos.find((a) => !/-(arm64|x64|universal)/.test(a.archivo));
  return elegido ? { version, ...elegido } : null;
}

/** La carpeta .app de la que corre la carcasa en macOS (…/Geeper.app/Contents/MacOS/Geeper), o null. */
export function appDeMac(execPath: string): string | null {
  const m = execPath.match(/^(.*?\.app)\/Contents\/MacOS\/[^/]+$/);
  return m ? m[1]! : null;
}

/**
 * ¿Esta app de macOS se puede cambiar sola? No si corre «traslocada» (abierta desde la descarga o desde el
 * .dmg: macOS la copia a una carpeta temporal de sólo lectura) ni desde el propio .dmg.
 */
export function macReemplazable(app: string | null): boolean {
  return !!app && !app.includes("/AppTranslocation/") && !app.startsWith("/Volumes/");
}
