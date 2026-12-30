/**
 * Instala rustyfiles con un clic: el archivo oficial de su última versión en GitHub, comprobado con la
 * huella SHA-256 que publica GitHub. En Windows (y desde WSL) corre su instalador, que no pide
 * administrador; en Mac copia la app a Aplicaciones. Al terminar lo deja como explorador predeterminado
 * (`ponerPredeterminado`).
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { datosLocales, lanzar, LUGAR, rutaRustyfiles, type Lugar } from "./explorador";
import { bajar, copiarDeDmg, estadoDescarga, type EstadoInstalacion } from "./instalar-craft";
import { correr } from "./proceso";

const ULTIMA = "https://api.github.com/repos/gelenmedya/rustyfiles/releases/latest";

/** El instalador de esta computadora, o null donde rustyfiles todavía no sirve (Linux: es experimental). */
export function archivoRustyfiles(lugar: Lugar, arch: string): string | null {
  if (lugar === "linux") return null;
  if (lugar === "mac") return "rustyfiles-mac.dmg";
  return arch === "arm64" ? "rustyfiles-win-arm64-Setup.exe" : "rustyfiles-win-Setup.exe";
}

/** De los datos de la versión en GitHub, la dirección y la huella de `archivo`; null si falta alguna (función pura). */
export function descargaVerificable(version: unknown, archivo: string): { url: string; sha256: string } | null {
  const lista = (version as { assets?: { name?: string; digest?: string | null; browser_download_url?: string }[] } | null)?.assets;
  const a = Array.isArray(lista) ? lista.find((x) => x.name === archivo) : undefined;
  const sha256 = /^sha256:([a-f0-9]{64})$/i.exec(a?.digest ?? "")?.[1]?.toLowerCase();
  return sha256 && a?.browser_download_url?.startsWith("https://github.com/gelenmedya/rustyfiles/releases/") ? { url: a.browser_download_url, sha256 } : null;
}

const ID_MAC = "com.rustyfiles.mac";

/**
 * Las órdenes que dejan rustyfiles como explorador predeterminado (función pura).
 * - Mac: las mismas dos que su botón «Default file manager»: «Mostrar en Finder» y abrir carpetas. macOS 27
 *   rechaza la segunda (-50) para cualquier app: ahí las carpetas del escritorio siguen en Finder.
 * - Windows: abrirlo. En su primera ventana lo pregunta y basta un «Sí». Geeper no escribe esas claves del
 *   registro: hacerlo sin preguntar es lo que hacía que Defender tomara su instalador por un troyano.
 */
export function ordenesPredeterminado(lugar: Lugar, rustyfiles: string): [string, string[]][] {
  if (lugar !== "mac") return [[rustyfiles, []]];
  const carpetas = `ObjC.import("CoreServices"); $.LSSetDefaultRoleHandlerForContentType($("public.folder"), 0xFFFFFFFF, $("${ID_MAC}"))`;
  return [
    ["defaults", ["write", "-g", "NSFileViewer", "-string", ID_MAC]],
    ["osascript", ["-l", "JavaScript", "-e", carpetas]],
  ];
}

/** Si algo no se puede, rustyfiles queda instalado igual y Geeper lo usa: no es un fallo de la instalación. */
async function ponerPredeterminado(rustyfiles: string): Promise<void> {
  for (const orden of ordenesPredeterminado(LUGAR, rustyfiles)) {
    await (LUGAR === "mac" ? correr(...orden, { timeout: 30_000, signal: null }) : lanzar(orden))
      .catch((e: unknown) => console.error("rustyfiles como predeterminado:", e));
  }
}

// En globalThis: Next carga cada ruta por separado y el avance tiene que ser uno solo.
const g = globalThis as unknown as { __instaladorExplorador?: { estado: EstadoInstalacion; enCurso: boolean } };
const i = (g.__instaladorExplorador ??= { estado: { fase: "inactiva", progreso: 0, detalle: "" }, enCurso: false });

async function instalar(): Promise<void> {
  const archivo = archivoRustyfiles(LUGAR, process.arch);
  if (!archivo) throw new Error("rustyfiles todavía no está listo para este sistema.");
  const datos = await bajar(ULTIMA);
  if (!datos.ok) throw new Error(`El servidor respondió ${datos.status} al descargar`);
  const d = descargaVerificable(await datos.json(), archivo);
  if (!d) throw new Error("La release no publica la suma de ese archivo");
  const r = await bajar(d.url, 3, 2000, (bajado, total) => {
    i.estado = estadoDescarga(bajado, total);
  });
  if (!r.ok) throw new Error(`El servidor respondió ${r.status} al descargar`);
  const contenido = Buffer.from(await r.arrayBuffer());
  i.estado = { fase: "verificando", progreso: 1, detalle: "Verificando que el archivo sea el oficial…" };
  if (createHash("sha256").update(contenido).digest("hex") !== d.sha256) {
    throw new Error("El archivo descargado no coincide con la suma oficial: no se instaló (puede ser la red; prueba de nuevo)");
  }
  // Desde WSL el instalador va en el disco de Windows, que es donde corre.
  const tmp = await fs.mkdtemp(path.join(LUGAR === "mac" ? os.tmpdir() : path.join(await datosLocales(), "Temp"), "geeper-rustyfiles-"));
  try {
    const ruta = path.join(tmp, archivo);
    await fs.writeFile(ruta, contenido, { mode: 0o755 });
    i.estado = { fase: "descomprimiendo", progreso: 1, detalle: "Instalando…" };
    if (LUGAR === "mac") await copiarDeDmg(ruta, "/Applications", path.join(tmp, "montaje"));
    else await correr(ruta, ["--silent"], { timeout: 300_000, signal: null });
  } catch (e) {
    // El antivirus borra o bloquea el instalador, que aún no lleva firma (desde WSL se ve como EINVAL): no se esquiva.
    if (!existsSync(path.join(tmp, archivo)) || /EACCES|EPERM|EINVAL|virus/i.test(String(e))) throw new Error("El antivirus o el sistema no dejó instalar rustyfiles. Se sigue usando el explorador de siempre.");
    throw e;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
  const instalado = await rutaRustyfiles();
  if (!instalado) throw new Error("El instalador terminó, pero rustyfiles no quedó instalado.");
  await ponerPredeterminado(instalado);
  i.estado = { fase: "lista", progreso: 1, detalle: "" };
}

export async function estadoExplorador() {
  return { ...i.estado, instalado: !!(await rutaRustyfiles()), disponible: archivoRustyfiles(LUGAR, process.arch) !== null };
}

/** Arranca la instalación (si no hay otra en curso) y vuelve enseguida. */
export function instalarExplorador(): void {
  if (i.enCurso) return;
  i.enCurso = true;
  i.estado = { fase: "descargando", progreso: 0, detalle: "Empezando…" };
  void instalar()
    .catch((e: unknown) => {
      i.estado = { fase: "error", progreso: 0, detalle: e instanceof Error ? e.message : String(e) };
    })
    .finally(() => (i.enCurso = false));
}
