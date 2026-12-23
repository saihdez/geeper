/**
 * Escenas con física: con GEEPER_PRUEBAS_REALES=1 arma cada una dos veces con Blender (en el procesador, sin
 * dibujar) y comprueba que las piezas terminan en las mismas posiciones y que ninguna bolita se sale.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { binBlender, entornoBlender, versionBlender } from "@/lib/blender";
import { Pedido3d, pedidoParaBlender } from "@/servicios/escenas3d";
import { correr } from "@/lib/proceso";
import { RAIZ_REPO } from "@/lib/rutas";
import { pruebasReales } from "./ayudas/reales";

const colores = { fondo: "#101010", fondo2: null, principal: "#ff0000", acento: "#ffffff" };

async function finales(dir: string, extra: Record<string, unknown>): Promise<number[][]> {
  const pedido = pedidoParaBlender(Pedido3d.parse({ colores, texto: "Hola mundo", ...extra }), { dir, cuadros: path.join(dir, "cuadros"), hdri: null, dispositivo: "cpu" });
  const archivo = path.join(dir, "pedido.json");
  writeFileSync(archivo, JSON.stringify({ ...pedido, solo_armar: true }));
  const r = await correr(binBlender(), ["-b", "--factory-startup", "--python", path.join(RAIZ_REPO, "py", "blender", "escena3d.py"), "--", archivo], { env: entornoBlender(), timeout: 300_000 });
  const linea = r.stdout.split("\n").find((l) => l.startsWith("GEEPER_FINAL "));
  return JSON.parse(linea!.slice(13)) as number[][];
}

describe.skipIf(!pruebasReales)("física en Blender", () => {
  it.each(["domino", "torre", "frasco"])("%s: dos corridas dan lo mismo", async (plantilla) => {
    expect(await versionBlender()).not.toBeNull();
    const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-fisica-"));
    try {
      const a = await finales(dir, { plantilla, porcentaje: 100 });
      expect(await finales(dir, { plantilla, porcentaje: 100 })).toEqual(a);
      if (plantilla === "frasco") {
        expect(a).toHaveLength(100);
        for (const [x, y, z] of a) {
          expect(Math.hypot(x!, y!)).toBeLessThan(0.9);
          expect(z).toBeGreaterThan(0);
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 700_000);
});
