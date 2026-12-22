/**
 * Actualizaciones de la app de escritorio sin reinstalar (docs/ESCRITORIO.md, «Actualizar»): las reglas
 * puras. El cableado con electron-updater está en main.ts.
 *
 * Cómo funciona: cada build de GitHub lleva escrita la dirección de su canal (la release `integracion`
 * o la última versión publicada). Geeper mira ahí al abrir y cada pocas horas; si hay una versión mayor,
 * la baja en segundo plano (entera: GitHub no da varios pedazos en un pedido) y la interfaz muestra el aviso
 * flotante con «Actualizar» (src/components/aviso-version.tsx); si no se toca, se instala al cerrar. Instalar no
 * toca los datos ni las herramientas. Windows y Linux (AppImage) con electron-updater;
 * macOS con escritorio/actualizar-mac.ts (el de electron-updater pide una firma de Apple de pago): baja el
 * .zip de la release y, al cerrar, cambia la app por la nueva. El .deb también usa electron-updater,
 * pero sólo cuando la persona lo pide: Linux le pide la contraseña del equipo para instalarlo.
 */

/** Cada cuánto vuelve a mirar si hay versión nueva con la app abierta. */
export const CADA_CUANTO_MS = 60 * 60_000;

/** Sólo se acepta un canal de releases de GitHub por https: lo que bajo y ejecuto no puede venir de otro lado. */
const CANAL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/(?:latest\/download|download\/[\w.-]+)$/;

/** El canal de los instaladores armados a mano: el de las ramas de integración. */
export const CANAL_INTEGRACION = "https://github.com/saihdez/geeper/releases/download/integracion";

/** ¿Se armó a mano (no en GitHub)? Se actualiza sólo si la persona lo pide: al cerrar pisaría lo que se está probando. */
export function armadaAMano(pkg: unknown): boolean {
  return (pkg as { geeper?: { aMano?: unknown } } | null)?.geeper?.aMano === true;
}

export type PaqueteLinux = "appimage" | "deb";

/**
 * Cómo se instaló Geeper en Linux: APPIMAGE la pone el propio AppImage; `tipo` es el archivo
 * resources/package-type que deja electron-builder. APPIMAGE manda: los dos se arman desde la misma carpeta y
 * ese archivo puede colarse en el AppImage.
 */
export function paqueteLinux(appImage: string | undefined, tipo: string | null): PaqueteLinux | null {
  if (appImage) return "appimage";
  return tipo?.trim() === "deb" ? "deb" : null;
}

/**
 * Dirección del canal de actualizaciones de esta instalación, o null si no se actualiza sola: un
 * instalador viejo sin canal, otro sistema, o una dirección que no es de releases de GitHub. En Linux
 * hace falta saber cómo se instaló (`paquete`, de paqueteLinux).
 */
export function canalDe(pkg: unknown, plataforma: NodeJS.Platform, paquete: PaqueteLinux | null = null): string | null {
  if (plataforma === "linux" ? !paquete : plataforma !== "win32" && plataforma !== "darwin") return null;
  const url = (pkg as { geeper?: { actualizaciones?: unknown } } | null)?.geeper?.actualizaciones;
  return typeof url === "string" && CANAL.test(url) ? url : null;
}

/** ¿Hay tareas en cola o en curso? Con la respuesta de /api/trabajos/activos; ante la duda, sí. */
export function hayTareasEnMarcha(respuesta: unknown): boolean {
  const t = (respuesta as { trabajos?: unknown } | null)?.trabajos;
  if (!Array.isArray(t)) return true;
  return t.some((x) => ["pendiente", "corriendo"].includes((x as { estado?: unknown })?.estado as string));
}

/**
 * El cuadro de Ayuda → Buscar actualizaciones con la versión nueva ya bajada. El botón 0 reinicia ya; el 1, al
 * cerrar (o «Más tarde» si al cerrar no se instala: el .deb pide la contraseña y una armada a mano se cuida).
 */
export function cuadroListo(version: string, enMarcha: boolean, alCerrar = true) {
  return {
    type: "info" as const,
    title: "Hay una versión nueva de Geeper",
    message: `La versión nueva de Geeper (${version}) ya está lista.`,
    detail: enMarcha
      ? `Hay tareas en marcha: si reinicias ahora, se detienen y tendrás que volver a lanzarlas. Mejor ${alCerrar ? "deja que se instale cuando cierres Geeper" : "espera a que terminen"}.\n\nTus proyectos no se tocan.`
      : "Se instala en unos segundos y Geeper vuelve a abrir solo. Tus proyectos no se tocan.",
    buttons: ["Reiniciar y actualizar", alCerrar ? "Al cerrar Geeper" : "Más tarde"],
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

/** Las etapas de «Reiniciar y actualizar», con cuánto lleva la barra en cada una. */
export const PASOS_ACTUALIZANDO = {
  cerrando: { pct: 15, texto: "Guardando tu trabajo y cerrando el estudio…" },
  instalando: { pct: 70, texto: "Instalando la versión nueva…" },
  instalandoWindows: { pct: 70, texto: "Instalando la versión nueva: sigue en la barra del instalador…" },
  abriendo: { pct: 95, texto: "Listo. Abriendo Geeper otra vez…" },
} as const;
export type PasoActualizando = keyof typeof PASOS_ACTUALIZANDO;

/** Lo que el proceso principal le manda a la ventanita para avanzar la barra. */
export function guionPaso(paso: PasoActualizando): string {
  const { pct, texto } = PASOS_ACTUALIZANDO[paso];
  return `paso(${pct}, ${JSON.stringify(texto)})`;
}

/**
 * La ventanita de «Reiniciar y actualizar» (Windows, Linux y Mac): a qué versión va, en qué etapa está y una
 * barra que avanza con cada una (guionPaso). Entre etapas la barra sigue avanzando despacio, sin pasar la
 * siguiente, para que no parezca colgada.
 */
export function paginaActualizando(version: string | null): string {
  const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const titulo = version ? `Actualizando Geeper a la versión ${escapar(version)}` : "Actualizando Geeper";
  const inicio = PASOS_ACTUALIZANDO.cerrando;
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>${titulo}</title><style>
body{margin:0;font:14px system-ui,sans-serif;background:#141414;color:#eee;padding:22px 24px;user-select:none;-webkit-app-region:drag}
h1{font-size:16px;margin:0 0 6px}p{margin:0 0 14px;color:#aaa;line-height:1.4;min-height:2.8em}
.fila{display:flex;align-items:center;gap:12px}.barra{flex:1;height:6px;border-radius:3px;background:#2a2a2a;overflow:hidden}
.barra i{display:block;height:100%;width:0;border-radius:3px;background:#1a73e8;transition:width .4s cubic-bezier(.23,1,.32,1)}
b{font-weight:500;font-variant-numeric:tabular-nums;color:#ccc;min-width:3ch;text-align:right}
</style><h1>${titulo}</h1><p id="t">${inicio.texto}</p>
<div class="fila"><div class="barra" role="progressbar" aria-label="${titulo}" aria-valuemin="0" aria-valuemax="100"><i id="b"></i></div><b id="n"></b></div>
<script>
let actual=0,tope=0;const b=document.getElementById("b"),n=document.getElementById("n"),t=document.getElementById("t"),r=document.querySelector(".barra");
function pintar(){b.style.width=actual+"%";n.textContent=Math.round(actual)+" %";r.setAttribute("aria-valuenow",Math.round(actual));}
function paso(pct,texto){actual=Math.max(actual,pct);tope=pct>=95?100:pct+(pct>=70?24:50);t.textContent=texto;pintar();}
setInterval(()=>{if(actual<tope-1){actual+=(tope-actual)*0.04;pintar();}},250);
paso(${inicio.pct},${JSON.stringify(inicio.texto)});
</script></html>`;
}
