import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OBJETOS_3D } from "@/lib/escenas3d-catalogo";
import { dirEscenas3d } from "@/servicios/escenas3d";
import { manejar } from "@/lib/http";
import { armarObjeto } from "@/lib/sculta";

export const dynamic = "force-dynamic";

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Pedido = z.object({ objeto: z.enum(OBJETOS_3D.map((o) => o.id) as [string, ...string[]]), principal: Hex, acento: Hex });

/** Cuántas vistas previas se guardan (unos 30 KB cada una); al pasarse, se borran las más viejas. */
const MAX_PREVIAS = 200;

async function limpiarPrevias(raiz: string) {
  const dirs = await fs.readdir(raiz).catch(() => [] as string[]);
  if (dirs.length < MAX_PREVIAS) return;
  const conFecha = await Promise.all(dirs.map(async (d) => ({ d, t: (await fs.stat(path.join(raiz, d)).catch(() => null))?.mtimeMs ?? 0 })));
  conFecha.sort((a, b) => a.t - b.t);
  for (const { d } of conFecha.slice(0, dirs.length - MAX_PREVIAS + 1)) await fs.rm(path.join(raiz, d), { recursive: true, force: true }).catch(() => {});
}

/**
 * Vista previa de «Un objeto en 3D» con los colores elegidos: la forma tal como la arma Sculta, en menos de un
 * segundo y en el procesador (la primera vez baja Sculta, 1,6 MB). Se guarda por objeto y colores.
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = Object.fromEntries(new URL(req.url).searchParams);
    const p = Pedido.parse(q);
    const clave = createHash("sha256").update(`${p.objeto}|${p.principal}|${p.acento}`.toLowerCase()).digest("hex").slice(0, 16);
    const dir = path.join(dirEscenas3d(), ".previas-objeto", clave);
    const png = path.join(dir, "previa.png");
    if (!existsSync(png)) {
      await limpiarPrevias(path.dirname(dir));
      await armarObjeto(p.objeto as (typeof OBJETOS_3D)[number]["id"], p, dir, { log: (l) => console.info(`[objeto 3D] ${l}`), previa: true, tam: 384 });
    }
    const datos = await fs.readFile(png);
    return new Response(new Uint8Array(datos), { headers: { "content-type": "image/png", "cache-control": "private, max-age=3600", "content-length": String(datos.length) } });
  });
}
