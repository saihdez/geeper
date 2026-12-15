/**
 * El ícono oficial de cada app de Media, como en el ArtCraft Launcher. Las de la Craft App Suite lo traen en
 * el catálogo firmado (catalogo-launcher.ts: dirección y SHA-256); ArtCraft y Avnac Studio no están ahí y van
 * fijos, de su repo y en una versión exacta. Se baja una vez, se comprueba el SHA-256 y queda en
 * `<datos>/iconos-apps/<sha256>.png`: sin internet se sirve esa copia.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { catalogoLauncher } from "./catalogo-launcher";
import { dirDatos } from "./rutas";

export interface FuenteIcono { url: string; sha256: string }

/** Las que no están en el catálogo del Launcher. */
export const ICONOS_FIJOS: Readonly<Record<string, FuenteIcono>> = {
  artcraft: {
    url: "https://raw.githubusercontent.com/storytold/artcraft/07ebde1454d4bc99f0d9add90618fb4d871f6b1d/crates/desktop/artcraft/icons/128x128.png",
    sha256: "505f446e358ee82c73844e6054e54a7ea4734912da5f3a6109bac7442cbaa551",
  },
  avnac: {
    url: "https://raw.githubusercontent.com/striker561/Avnac-Studio/8db48f3bb1bb6e1d0123cd569d5e0077daa7c956/build/appicon.png",
    sha256: "5792ef8c8b90a5d32383c1f442a25b3a824f3b8636b52025e78e4ea913c2a983",
  },
};

const MAX_ICONO = 2 * 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** ¿Son los bytes del ícono esperado? (función pura). */
export function iconoValido(bytes: Buffer, sha256: string): boolean {
  return bytes.length > PNG.length && bytes.length <= MAX_ICONO && bytes.subarray(0, PNG.length).equals(PNG)
    && createHash("sha256").update(bytes).digest("hex") === sha256;
}

/** De dónde sale el ícono de la app `id`, o null si no tiene. */
export async function fuenteIcono(id: string): Promise<FuenteIcono | null> {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  if (Object.hasOwn(ICONOS_FIJOS, id)) return ICONOS_FIJOS[id]!;
  return (await catalogoLauncher())?.apps.find((a) => a.id === id)?.icono ?? null;
}

const pidiendo = new Map<string, Promise<Buffer | null>>();

/** Los bytes del ícono (PNG), de la copia en disco o bajándolo. null si no tiene o no se pudo. */
export async function iconoApp(id: string): Promise<Buffer | null> {
  const f = await fuenteIcono(id);
  if (!f) return null;
  const ruta = path.join(dirDatos(), "iconos-apps", `${f.sha256}.png`);
  const copia = await fs.readFile(ruta).catch(() => null);
  if (copia && iconoValido(copia, f.sha256)) return copia;
  let p = pidiendo.get(f.sha256);
  if (!p) {
    p = (async () => {
      try {
        const r = await fetch(f.url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "geeper-media" } });
        if (!r.ok) return null;
        const b = Buffer.from(await r.arrayBuffer());
        if (!iconoValido(b, f.sha256)) return null;
        await fs.mkdir(path.dirname(ruta), { recursive: true });
        await escribirAtomico(ruta, b);
        return b;
      } catch {
        return null;
      } finally {
        pidiendo.delete(f.sha256);
      }
    })();
    pidiendo.set(f.sha256, p);
  }
  return p;
}
